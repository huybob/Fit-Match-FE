import { expect, test, type Page } from "@playwright/test";

const SESSION_DATE = "2026-11-27";

function makeGroupClass(overrides: Record<string, unknown> = {}) {
  return {
    id: 501,
    name: "Yoga buổi sáng",
    branchId: 22,
    branchName: "Chi nhánh Quận 1",
    ptId: 11,
    ptName: "HLV Minh",
    date: SESSION_DATE,
    startTime: "17:00",
    endTime: "18:00",
    durationMinutes: 60,
    price: 150_000,
    ticketPrice: 100_000,
    ptPrice: 50_000,
    minParticipants: 2,
    capacity: 10,
    seatsLeft: 4,
    confirmedParticipants: 6,
    state: "OPEN",
    editable: false,
    description: "Lớp giãn cơ buổi tối",
    ...overrides,
  };
}

async function mockCustomerApi(
  page: Page,
  baseURL: string,
  handlers: {
    onCatalog?: (params: URLSearchParams) => unknown;
    onGroupBranches?: (params: URLSearchParams) => unknown;
    onCheckout?: (groupId: number) => unknown;
    onTicketPayment?: (ticketId: number) => unknown;
    onTicketDetail?: (ticketId: number) => unknown;
    onMyTickets?: () => unknown;
    onMySessions?: () => unknown;
    onAlternatives?: (sessionId: number) => unknown;
    onCancelQuote?: () => unknown;
    onCancel?: (sessionId: number, reason: string) => unknown;
    onTransfer?: (sessionId: number, body: { groupClassId: number }) => unknown;
  },
) {
  await page.context().addCookies([
    { name: "fitmatch.session", value: "1", url: baseURL },
    { name: "fitmatch.locale", value: "vi", url: baseURL },
  ]);

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname, searchParams } = url;
    let data: unknown = {};

    if (pathname === "/api/auth/refresh") {
      data = { accessToken: "group-class-customer-token", expiresIn: 3_600_000 };
    } else if (pathname === "/api/user/profile") {
      data = {
        id: 10,
        username: "customer_qa",
        fullName: "Hội viên Nhóm",
        role: "ROLE_CUSTOMER",
        emailVerified: true,
      };
    } else if (pathname === "/api/notifications/unread-count") {
      data = { count: 0 };
    } else if (pathname === "/api/marketplace/catalog") {
      data = handlers.onCatalog?.(searchParams) ?? { content: [], totalElements: 0, totalPages: 1 };
    } else if (pathname === "/api/marketplace/catalog/group-branches") {
      data = handlers.onGroupBranches?.(searchParams) ?? [];
    } else if (/^\/api\/group-classes\/\d+\/checkout$/.test(pathname)) {
      const groupId = Number(pathname.split("/")[3]);
      data = handlers.onCheckout?.(groupId) ?? {};
    } else if (/^\/api\/tickets\/\d+\/payment$/.test(pathname)) {
      const ticketId = Number(pathname.split("/")[3]);
      data = handlers.onTicketPayment?.(ticketId) ?? {};
    } else if (/^\/api\/tickets\/\d+$/.test(pathname)) {
      const ticketId = Number(pathname.split("/")[3]);
      data = handlers.onTicketDetail?.(ticketId) ?? {};
    } else if (pathname === "/api/tickets/my") {
      data = handlers.onMyTickets?.() ?? { content: [], totalPages: 1 };
    } else if (pathname === "/api/sessions/my") {
      data = handlers.onMySessions?.() ?? [];
    } else if (pathname === "/api/sessions/pt-cancellations") {
      data = [];
    } else if (/^\/api\/sessions\/\d+\/pt-addons$/.test(pathname)) {
      data = [];
    } else if (/^\/api\/marketplace\/gyms\/\d+\/branches$/.test(pathname)) {
      data = [];
    } else if (/^\/api\/sessions\/\d+\/cancel-quote$/.test(pathname)) {
      data = handlers.onCancelQuote?.() ?? {};
    } else if (/^\/api\/sessions\/\d+\/cancel$/.test(pathname) && request.method() === "POST") {
      const sessionId = Number(pathname.split("/")[3]);
      data = handlers.onCancel?.(sessionId, request.postDataJSON().reason) ?? {};
    } else if (/^\/api\/sessions\/\d+\/group-class-alternatives$/.test(pathname)) {
      const sessionId = Number(pathname.split("/")[3]);
      data = handlers.onAlternatives?.(sessionId) ?? [];
    } else if (/^\/api\/sessions\/\d+\/group-class$/.test(pathname) && request.method() === "PUT") {
      const sessionId = Number(pathname.split("/")[3]);
      data = handlers.onTransfer?.(sessionId, request.postDataJSON() as { groupClassId: number }) ?? {};
    } else if (pathname === "/api/reviews/me" || pathname === "/api/disputes") {
      data = { content: [], totalPages: 1 };
    }

    await route.fulfill({ json: { success: true, data } });
  });
}

test("filters /packages by kind=GROUP and branch via catalog and group-branches APIs", async ({
  page,
  baseURL,
}) => {
  const catalogQueries: Array<{ kind: string | null; branchId: string | null }> = [];
  let branchListCalls = 0;

  const dayItem = {
    id: 1,
    name: "Vé ngày thường",
    description: "Tập tự do trong ngày",
    kind: "DAY",
    dayCount: 1,
    price: 80_000,
    ptSurchargePerDay: null,
    priceWithPt: 80_000,
    gymId: 2,
    gymName: "FitMatch Gym",
    gymCity: "TP.HCM",
    gymDistrict: "Quận 1",
    branches: [{ id: 22, name: "Chi nhánh Quận 1" }],
    groupClass: null,
  };

  const groupItemQ1 = {
    id: 2,
    name: "Yoga buổi sáng",
    kind: "DAY",
    dayCount: 1,
    price: 150_000,
    priceWithPt: 150_000,
    gymId: 2,
    gymName: "FitMatch Gym",
    branches: [{ id: 22, name: "Chi nhánh Quận 1" }],
    groupClass: makeGroupClass({ id: 501, name: "Yoga buổi sáng", branchId: 22, branchName: "Chi nhánh Quận 1" }),
  };

  const groupItemQ3 = {
    id: 3,
    name: "Pilates buổi chiều",
    kind: "DAY",
    dayCount: 1,
    price: 180_000,
    priceWithPt: 180_000,
    gymId: 2,
    gymName: "FitMatch Gym",
    branches: [{ id: 23, name: "Chi nhánh Quận 3" }],
    groupClass: makeGroupClass({ id: 502, name: "Pilates buổi chiều", branchId: 23, branchName: "Chi nhánh Quận 3" }),
  };

  await mockCustomerApi(page, baseURL!, {
    onGroupBranches: () => {
      branchListCalls += 1;
      return [
        { id: 22, name: "Chi nhánh Quận 1", gymName: "FitMatch Gym" },
        { id: 23, name: "Chi nhánh Quận 3", gymName: "FitMatch Gym" },
      ];
    },
    onCatalog: (params) => {
      const kind = params.get("kind");
      const branchId = params.get("branchId");
      catalogQueries.push({ kind, branchId });
      if (kind !== "GROUP") {
        return { content: [dayItem, groupItemQ1, groupItemQ3], totalElements: 3, totalPages: 1 };
      }
      const groupItems = [groupItemQ1, groupItemQ3].filter(
        (item) => !branchId || String(item.groupClass.branchId) === branchId,
      );
      return { content: groupItems, totalElements: groupItems.length, totalPages: 1 };
    },
  });

  await page.goto("/packages");
  await expect(page.getByText("Vé ngày thường", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Chi nhánh tập" })).toHaveCount(0);

  await page.getByRole("combobox", { name: "Loại vé" }).click();
  await page.getByRole("option", { name: "Vé nhóm", exact: true }).click();

  await expect.poll(() => branchListCalls).toBe(1);
  await expect(page.getByText("Yoga buổi sáng", { exact: true })).toBeVisible();
  await expect(page.getByText("Pilates buổi chiều", { exact: true })).toBeVisible();
  await expect(page.getByText("Vé ngày thường", { exact: true })).toHaveCount(0);

  const branchSelect = page.getByRole("combobox", { name: "Chi nhánh tập" });
  await expect(branchSelect).toBeVisible();
  await branchSelect.click();
  await page.getByRole("option", { name: "Chi nhánh Quận 3 · FitMatch Gym" }).click();

  await expect(page.getByText("Pilates buổi chiều", { exact: true })).toBeVisible();
  await expect(page.getByText("Yoga buổi sáng", { exact: true })).toHaveCount(0);
  expect(catalogQueries).toContainEqual({ kind: "GROUP", branchId: "23" });
});

test("completes group seat checkout from /packages through /checkout?ticketId= to /schedule", async ({
  page,
  baseURL,
}) => {
  let checkoutGroupId: number | null = null;
  let paymentPollCount = 0;

  const groupItem = {
    id: 2,
    name: "Yoga buổi sáng",
    kind: "DAY",
    dayCount: 1,
    price: 150_000,
    priceWithPt: 150_000,
    gymId: 2,
    gymName: "FitMatch Gym",
    branches: [{ id: 22, name: "Chi nhánh Quận 1" }],
    groupClass: makeGroupClass({ id: 501, name: "Yoga buổi sáng" }),
  };

  const ticket = {
    id: 901,
    groupClassId: 501,
    customerId: 10,
    customerName: "Hội viên Nhóm",
    ticketTypeId: 2,
    ticketTypeName: "Yoga buổi sáng",
    gymProfileId: 2,
    gymName: "FitMatch Gym",
    gymBranchId: 22,
    gymBranchName: "Chi nhánh Quận 1",
    kind: "DAY",
    dayCount: 1,
    scheduledDays: 1,
    withPt: true,
    unitPrice: 100_000,
    ptSurchargePerDay: 50_000,
    totalAmount: 150_000,
    payableAmount: 150_000,
    status: "ACTIVE",
    settlementStatus: "HELD",
  };

  const session = {
    id: 31,
    ticketId: 901,
    groupClassId: 501,
    groupClassName: "Yoga buổi sáng",
    gymBranchId: 22,
    gymBranchName: "Chi nhánh Quận 1",
    dayIndex: 1,
    sessionDate: SESSION_DATE,
    status: "SCHEDULED",
    ptProfileId: 11,
    ptName: "HLV Minh",
    ptSlotStart: "17:00:00",
    ptSlotEnd: "18:00:00",
  };

  await mockCustomerApi(page, baseURL!, {
    onGroupBranches: () => [{ id: 22, name: "Chi nhánh Quận 1", gymName: "FitMatch Gym" }],
    onCatalog: () => ({ content: [groupItem], totalElements: 1, totalPages: 1 }),
    onCheckout: (groupId) => {
      checkoutGroupId = groupId;
      return {
        ticket: { ...ticket, status: "PENDING_PAYMENT" },
        paymentOrder: {
          id: 801,
          ticketId: 901,
          refCode: "FMGRP901",
          amount: 150_000,
          status: "PENDING",
          expiresAt: "2099-11-27T18:00:00",
        },
      };
    },
    onTicketPayment: () => {
      paymentPollCount += 1;
      return {
        id: 801,
        ticketId: 901,
        refCode: "FMGRP901",
        amount: 150_000,
        status: paymentPollCount >= 2 ? "PAID" : "PENDING",
        expiresAt: "2099-11-27T18:00:00",
      };
    },
    onTicketDetail: () => ticket,
    onMyTickets: () => ({ content: [ticket], totalPages: 1 }),
    onMySessions: () => [session],
  });

  await page.goto("/packages");
  await page.getByRole("combobox", { name: "Loại vé" }).click();
  await page.getByRole("option", { name: "Vé nhóm", exact: true }).click();

  await page.getByRole("button", { name: "Đặt 1 suất" }).click();
  const bookingDialog = page.getByRole("dialog");
  await expect(bookingDialog.getByText("Tổng mỗi người")).toBeVisible();
  await expect(bookingDialog.getByText(/hệ thống kiểm tra số học viên trước giờ tập 3 tiếng/i)).toBeVisible();
  await bookingDialog.getByRole("button", { name: "Tiếp tục thanh toán" }).click();

  await expect.poll(() => checkoutGroupId).toBe(501);
  await expect(page).toHaveURL(/\/checkout\?ticketId=901$/);

  const paymentDialog = page.getByRole("dialog");
  await expect(paymentDialog.getByText("Quét mã để thanh toán")).toBeVisible();
  await expect(paymentDialog.getByText("FMGRP901")).toBeVisible();

  await expect(paymentDialog.getByText("Đã thanh toán")).toBeVisible({ timeout: 10_000 });
  await expect(
    paymentDialog.getByText("Suất của bạn đã được xác nhận và đã có trong lịch tập."),
  ).toBeVisible();

  await paymentDialog.getByRole("button", { name: "Xem lịch tập" }).click();
  await expect(page).toHaveURL(/\/schedule$/);
});

test("transfers a scheduled group class session via alternatives and PUT /api/sessions/{id}/group-class", async ({
  page,
  baseURL,
}) => {
  await page.clock.setFixedTime(new Date(`${SESSION_DATE}T04:00:00+07:00`));
  let transferredGroupClassId: number | null = null;

  const ticket = {
    id: 901,
    groupClassId: 501,
    ticketTypeName: "Yoga buổi sáng",
    gymProfileId: 2,
    gymName: "FitMatch Gym",
    gymBranchId: 22,
    gymBranchName: "Chi nhánh Quận 1",
    kind: "DAY",
    dayCount: 1,
    scheduledDays: 1,
    withPt: true,
    status: "ACTIVE",
    settlementStatus: "HELD",
    payableAmount: 150_000,
  };

  const session = {
    id: 31,
    ticketId: 901,
    groupClassId: 501,
    groupClassName: "Yoga buổi sáng",
    gymBranchId: 22,
    gymBranchName: "Chi nhánh Quận 1",
    dayIndex: 1,
    sessionDate: SESSION_DATE,
    status: "SCHEDULED",
    ptProfileId: 11,
    ptName: "HLV Minh",
    ptSlotStart: "17:00:00",
    ptSlotEnd: "18:00:00",
  };

  await mockCustomerApi(page, baseURL!, {
    onMyTickets: () => ({ content: [ticket], totalPages: 1 }),
    onMySessions: () => [session],
    onAlternatives: () => [
      makeGroupClass({
        id: 502,
        name: "Yoga buổi tối",
        date: "2026-11-28",
        startTime: "19:00",
        endTime: "20:00",
        ptName: "HLV Lan",
      }),
      makeGroupClass({
        id: 503,
        name: "Pilates phục hồi",
        date: "2026-11-29",
        startTime: "09:00",
        endTime: "10:00",
        ptName: "HLV Hùng",
      }),
    ],
    onTransfer: (_sessionId, body) => {
      transferredGroupClassId = body.groupClassId;
      return { ...session, groupClassId: body.groupClassId, groupClassName: "Yoga buổi tối" };
    },
  });

  await page.goto(`/schedule?date=${SESSION_DATE}&sessionId=31`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Yoga buổi sáng")).toBeVisible();

  await expect(dialog.getByRole("button", { name: "Hủy suất lớp nhóm", exact: true })).toBeVisible();
  await expect(dialog.getByText(/hệ thống kiểm tra số học viên trước giờ tập 3 tiếng/i)).toBeVisible();

  await dialog.getByRole("button", { name: "Dời lịch", exact: true }).click();
  await expect(dialog.getByText("Chọn lớp tương đương")).toBeVisible();
  await expect(dialog.getByText("Yoga buổi tối")).toBeVisible();
  await expect(dialog.getByText("Pilates phục hồi")).toBeVisible();

  const confirmBtn = dialog.getByRole("button", { name: "Xác nhận dời", exact: true });
  await expect(confirmBtn).toBeDisabled();

  await dialog.getByRole("radio", { name: /Yoga buổi tối/ }).check();
  await expect(confirmBtn).toBeEnabled();
  await confirmBtn.click();

  await expect.poll(() => transferredGroupClassId).toBe(502);
  await expect(dialog).not.toBeVisible();
});

test("a customer sees the refund before cancelling their group class seat", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${SESSION_DATE}T04:00:00+07:00`));
  const ticket = {
    id: 901, groupClassId: 501, ticketTypeName: "Yoga buổi sáng", gymProfileId: 2,
    gymBranchId: 22, gymName: "FitMatch Gym", kind: "DAY", dayCount: 1,
    scheduledDays: 1, withPt: true, status: "ACTIVE", settlementStatus: "HELD",
  };
  const session = {
    id: 31, ticketId: 901, groupClassId: 501, groupClassName: "Yoga buổi sáng",
    gymBranchId: 22, dayIndex: 1, sessionDate: SESSION_DATE, status: "SCHEDULED",
    ptProfileId: 11, ptName: "HLV Minh", ptSlotStart: "22:00:00", ptSlotEnd: "23:00:00",
  };
  const quote = {
    sessionId: 31, cancellable: true, hoursAhead: 18, refundAmount: 75_000,
    refundPercent: 50, fullRefundHours: 24, partialRefundHours: 12, partialRefundPercent: 50,
  };
  let request: { sessionId: number; reason: string } | undefined;
  await mockCustomerApi(page, baseURL!, {
    onMyTickets: () => ({ content: [ticket], totalPages: 1 }),
    onMySessions: () => [session],
    onCancelQuote: () => quote,
    onCancel: (sessionId, reason) => {
      request = { sessionId, reason };
      return quote;
    },
  });

  await page.goto(`/schedule?date=${SESSION_DATE}&sessionId=31`);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Hủy suất lớp nhóm", exact: true }).click();
  await expect(dialog.getByText(/Hoàn lại 75.000/)).toBeVisible();
  await dialog.getByPlaceholder("Lý do huỷ (không bắt buộc)").fill("Tôi bận");
  await dialog.getByRole("button", { name: "Xác nhận huỷ" }).click();
  await expect.poll(() => request).toEqual({ sessionId: 31, reason: "Tôi bận" });
  await expect(dialog).not.toBeVisible();
});

test("hides group class transfer and shows 12-hour notice within 12 hours of session start", async ({
  page,
  baseURL,
}) => {
  await page.clock.setFixedTime(new Date(`${SESSION_DATE}T05:01:00+07:00`));
  const alternativeRequests: string[] = [];

  page.on("request", (request) => {
    if (request.url().includes("group-class-alternatives")) {
      alternativeRequests.push(request.url());
    }
  });

  const ticket = {
    id: 901,
    groupClassId: 501,
    ticketTypeName: "Yoga buổi sáng",
    gymProfileId: 2,
    gymName: "FitMatch Gym",
    gymBranchId: 22,
    gymBranchName: "Chi nhánh Quận 1",
    kind: "DAY",
    dayCount: 1,
    scheduledDays: 1,
    withPt: true,
    status: "ACTIVE",
    settlementStatus: "HELD",
    payableAmount: 150_000,
  };

  const session = {
    id: 31,
    ticketId: 901,
    groupClassId: 501,
    groupClassName: "Yoga buổi sáng",
    gymBranchId: 22,
    gymBranchName: "Chi nhánh Quận 1",
    dayIndex: 1,
    sessionDate: SESSION_DATE,
    status: "SCHEDULED",
    ptProfileId: 11,
    ptName: "HLV Minh",
    ptSlotStart: "17:00:00",
    ptSlotEnd: "18:00:00",
  };

  await mockCustomerApi(page, baseURL!, {
    onMyTickets: () => ({ content: [ticket], totalPages: 1 }),
    onMySessions: () => [session],
  });

  await page.goto(`/schedule?date=${SESSION_DATE}&sessionId=31`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Yoga buổi sáng")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Dời lịch", exact: true })).toHaveCount(0);
  await expect(
    dialog.getByText("Cần dời lịch trước giờ bắt đầu buổi tập ít nhất 12 giờ."),
  ).toBeVisible();
  expect(alternativeRequests).toHaveLength(0);
});
