import { expect, test, type Page } from "@playwright/test";

interface MockPaymentTxn {
  id: number;
  externalId: string;
  amount: number;
  refCode?: string;
  rawDescription?: string;
  reconStatus: "APPLIED" | "NEEDS_REVIEW" | "RESOLVED_APPLIED" | "RESOLVED_REFUNDED" | "RESOLVED_IGNORED";
  anomaly?: "UNMATCHED" | "UNDERPAID" | "OVERPAID" | "LATE_ARRIVAL" | "DUPLICATE";
  ticketId?: number;
  customerUsername?: string;
  amountDifference?: number;
  resolutionNote?: string;
  resolvedBy?: string;
}

const SAMPLE_TXNS: MockPaymentTxn[] = [
  {
    id: 101,
    externalId: "CASSO-UNM-101",
    amount: 500_000,
    rawDescription: "CK SAI NOI DUNG",
    reconStatus: "NEEDS_REVIEW",
    anomaly: "UNMATCHED",
  },
  {
    id: 102,
    externalId: "CASSO-UND-102",
    amount: 200_000,
    refCode: "FM55",
    rawDescription: "FM55 CHUYEN THIEU",
    reconStatus: "NEEDS_REVIEW",
    anomaly: "UNDERPAID",
    ticketId: 55,
    customerUsername: "member_under",
    amountDifference: -50_000,
  },
  {
    id: 103,
    externalId: "CASSO-OVR-103",
    amount: 300_000,
    refCode: "FM56",
    rawDescription: "FM56 CHUYEN THUA",
    reconStatus: "NEEDS_REVIEW",
    anomaly: "OVERPAID",
    ticketId: 56,
    customerUsername: "member_over",
    amountDifference: 50_000,
  },
  {
    id: 104,
    externalId: "CASSO-DUP-104",
    amount: 250_000,
    refCode: "FM57",
    rawDescription: "FM57 CHUYEN TRUNG",
    reconStatus: "NEEDS_REVIEW",
    anomaly: "DUPLICATE",
    ticketId: 57,
    customerUsername: "member_dup",
  },
  {
    id: 105,
    externalId: "CASSO-LATE-105",
    amount: 250_000,
    refCode: "FM58",
    rawDescription: "FM58 VAO MUON",
    reconStatus: "NEEDS_REVIEW",
    anomaly: "LATE_ARRIVAL",
    ticketId: 58,
    customerUsername: "member_late",
  },
  {
    id: 106,
    externalId: "CASSO-DONE-106",
    amount: 150_000,
    refCode: "FM59",
    rawDescription: "FM59 DA HOAN",
    reconStatus: "RESOLVED_REFUNDED",
    anomaly: "LATE_ARRIVAL",
    ticketId: 59,
    customerUsername: "member_done",
    resolutionNote: "FT999999",
    resolvedBy: "finance_qa",
  },
];

async function mockAdminPayments(
  page: Page,
  baseURL: string,
  handlers: {
    onList?: (params: URLSearchParams) => MockPaymentTxn[];
    onApply?: (id: number, body: { ticketId: number; allowAmountMismatch?: boolean; note?: string }) => MockPaymentTxn;
    onResolve?: (id: number, body: { resolution: string; note: string }) => MockPaymentTxn;
  } = {},
) {
  await page.context().addCookies([
    { name: "fitmatch.session", value: "1", url: baseURL },
    { name: "fitmatch.locale", value: "vi", url: baseURL },
  ]);

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    let data: unknown = {};

    if (pathname === "/api/auth/refresh") {
      data = { accessToken: "finance-qa-token", expiresIn: 3_600_000 };
    } else if (pathname === "/api/user/profile") {
      data = {
        id: 2,
        role: "ROLE_FINANCE_ADMIN",
        username: "finance_qa",
        fullName: "Finance QA",
        emailVerified: true,
      };
    } else if (pathname === "/api/notifications/unread-count") {
      data = { count: 0 };
    } else if (pathname === "/api/admin/pending-counts") {
      data = { reconciliation: 5 };
    } else if (pathname === "/api/admin/payments/reconciliation/summary") {
      data = {
        needsReviewCount: 5,
        needsReviewAmount: 1_500_000,
        byAnomaly: [
          { anomaly: "UNMATCHED", count: 1, amount: 500_000 },
          { anomaly: "UNDERPAID", count: 1, amount: 200_000 },
          { anomaly: "OVERPAID", count: 1, amount: 300_000 },
          { anomaly: "LATE_ARRIVAL", count: 1, amount: 250_000 },
          { anomaly: "DUPLICATE", count: 1, amount: 250_000 },
        ],
      };
    } else if (pathname === "/api/admin/payments/reconciliation") {
      const content = handlers.onList
        ? handlers.onList(searchParams)
        : SAMPLE_TXNS.filter((txn) => {
            const reconStatus = searchParams.get("reconStatus");
            const anomaly = searchParams.get("anomaly");
            const matchStatus = !reconStatus || reconStatus === "ALL" || txn.reconStatus === reconStatus;
            const matchAnomaly = !anomaly || txn.anomaly === anomaly;
            return matchStatus && matchAnomaly;
          });
      data = { content, totalPages: 1, totalElements: content.length };
    } else if (/^\/api\/admin\/payments\/reconciliation\/\d+\/apply$/.test(pathname)) {
      const id = Number(pathname.split("/")[5]);
      const body = request.postDataJSON() as { ticketId: number; allowAmountMismatch?: boolean; note?: string };
      data = handlers.onApply?.(id, body) ?? { ...SAMPLE_TXNS[1], id, reconStatus: "RESOLVED_APPLIED" };
    } else if (/^\/api\/admin\/payments\/reconciliation\/\d+\/resolve$/.test(pathname)) {
      const id = Number(pathname.split("/")[5]);
      const body = request.postDataJSON() as { resolution: string; note: string };
      data = handlers.onResolve?.(id, body) ?? {
        ...SAMPLE_TXNS[2],
        id,
        reconStatus: body.resolution,
        resolutionNote: body.note,
      };
    }

    await route.fulfill({ json: { success: true, data } });
  });
}

test("loads /admin/payments with NEEDS_REVIEW default and filters by ALL status and anomaly", async ({
  page,
  baseURL,
}) => {
  const listCalls: Array<{ reconStatus: string | null; anomaly: string | null }> = [];

  await mockAdminPayments(page, baseURL!, {
    onList: (params) => {
      const reconStatus = params.get("reconStatus");
      const anomaly = params.get("anomaly");
      listCalls.push({ reconStatus, anomaly });
      return SAMPLE_TXNS.filter((txn) => {
        const matchStatus = !reconStatus || reconStatus === "ALL" || txn.reconStatus === reconStatus;
        const matchAnomaly = !anomaly || txn.anomaly === anomaly;
        return matchStatus && matchAnomaly;
      });
    },
  });

  await page.goto("/admin/payments");
  await expect(page.getByRole("heading", { name: "Đối soát thanh toán" })).toBeVisible();

  const statusSelect = page.getByRole("combobox").nth(0);
  const anomalySelect = page.getByRole("combobox").nth(1);
  await expect(statusSelect).toContainText("Chờ đối soát");
  await expect(anomalySelect).toContainText("Tất cả bất thường");

  await expect(page.getByText("CASSO-UNM-101")).toBeVisible();
  await expect(page.getByText("CASSO-DONE-106")).toHaveCount(0);
  expect(listCalls[0]).toEqual({ reconStatus: "NEEDS_REVIEW", anomaly: null });

  await statusSelect.click();
  await page.getByRole("option", { name: "Tất cả trạng thái", exact: true }).click();
  await expect(page.getByText("CASSO-DONE-106")).toBeVisible();
  expect(listCalls).toContainEqual({ reconStatus: "ALL", anomaly: null });

  await anomalySelect.click();
  await page.getByRole("option", { name: "Chuyển thiếu", exact: true }).click();
  await expect(page.getByText("CASSO-UND-102")).toBeVisible();
  await expect(page.getByText("CASSO-UNM-101")).toHaveCount(0);
  await expect(page.getByText("CASSO-DONE-106")).toHaveCount(0);
  expect(listCalls).toContainEqual({ reconStatus: "ALL", anomaly: "UNDERPAID" });
});

test("hides Link booking action for OVERPAID, DUPLICATE, and LATE_ARRIVAL rows", async ({
  page,
  baseURL,
}) => {
  await mockAdminPayments(page, baseURL!);
  await page.goto("/admin/payments");

  for (const linkableId of ["CASSO-UNM-101", "CASSO-UND-102"]) {
    const row = page.locator("tr").filter({ hasText: linkableId });
    await expect(row.getByRole("button", { name: "Gắn booking", exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Tất toán", exact: true })).toBeVisible();
  }

  for (const nonLinkableId of ["CASSO-OVR-103", "CASSO-DUP-104", "CASSO-LATE-105"]) {
    const row = page.locator("tr").filter({ hasText: nonLinkableId });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "Gắn booking", exact: true })).toHaveCount(0);
    await expect(row.getByRole("button", { name: "Tất toán", exact: true })).toBeVisible();
  }
});

test("ApplyDialog requires reconciliation note when allowAmountMismatch is checked", async ({
  page,
  baseURL,
}) => {
  let applyRequest: { id: number; body: unknown } | null = null;

  await mockAdminPayments(page, baseURL!, {
    onApply: (id, body) => {
      applyRequest = { id, body };
      return { ...SAMPLE_TXNS[1], id, reconStatus: "RESOLVED_APPLIED" };
    },
  });

  await page.goto("/admin/payments");
  const underpaidRow = page.locator("tr").filter({ hasText: "CASSO-UND-102" });
  await underpaidRow.getByRole("button", { name: "Gắn booking", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Gắn giao dịch #102 vào booking")).toBeVisible();

  const confirmBtn = dialog.getByRole("button", { name: "Xác nhận gắn booking" });
  await expect(dialog.getByPlaceholder("Nhập ID vé cần gắn")).toHaveValue("55");
  await expect(confirmBtn).toBeEnabled();

  await dialog.getByRole("checkbox", { name: /Chấp nhận giao dịch nhỏ hơn số phải trả/ }).click();
  await expect(dialog.getByText("Bỏ qua kiểm tra số tiền thì phải ghi rõ lý do.")).toBeVisible();
  await expect(confirmBtn).toBeDisabled();

  const noteInput = dialog.getByPlaceholder("Bắt buộc: giải trình đối soát...");
  await noteInput.fill("   ");
  await expect(confirmBtn).toBeDisabled();

  await noteInput.fill("Khách đã chuyển bổ sung phần còn thiếu");
  await expect(dialog.getByText("Bỏ qua kiểm tra số tiền thì phải ghi rõ lý do.")).toHaveCount(0);
  await expect(confirmBtn).toBeEnabled();
  await confirmBtn.click();

  await expect.poll(() => applyRequest).toEqual({
    id: 102,
    body: {
      ticketId: 55,
      allowAmountMismatch: true,
      note: "Khách đã chuyển bổ sung phần còn thiếu",
    },
  });
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Đã gắn giao dịch vào booking")).toBeVisible();
});

test("ResolveDialog requires note before confirming resolution", async ({ page, baseURL }) => {
  let resolveRequest: { id: number; body: unknown } | null = null;

  await mockAdminPayments(page, baseURL!, {
    onResolve: (id, body) => {
      resolveRequest = { id, body };
      return {
        ...SAMPLE_TXNS[2],
        id,
        reconStatus: body.resolution as MockPaymentTxn["reconStatus"],
        resolutionNote: body.note,
      };
    },
  });

  await page.goto("/admin/payments");
  const overpaidRow = page.locator("tr").filter({ hasText: "CASSO-OVR-103" });
  await overpaidRow.getByRole("button", { name: "Tất toán", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Tất toán giao dịch #103")).toBeVisible();

  const confirmBtn = dialog.getByRole("button", { name: "Xác nhận", exact: true });
  await expect(confirmBtn).toBeDisabled();

  const noteInput = dialog.getByPlaceholder("Bắt buộc: mã giao dịch chuyển trả / lý do bỏ qua...");
  await noteInput.fill("   ");
  await expect(confirmBtn).toBeDisabled();

  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "Không cần hành động", exact: true }).click();

  await noteInput.fill("Đã đối chiếu ngoại tuyến với khách");
  await expect(confirmBtn).toBeEnabled();
  await confirmBtn.click();

  await expect.poll(() => resolveRequest).toEqual({
    id: 103,
    body: {
      resolution: "RESOLVED_IGNORED",
      note: "Đã đối chiếu ngoại tuyến với khách",
    },
  });
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Đã tất toán giao dịch")).toBeVisible();
});
