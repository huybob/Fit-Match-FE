import { expect, test, type Page } from "@playwright/test";

const SHARED_SIDEBAR_LINKS = [
  "Bảng điều khiển",
  "Tài khoản ngân hàng",
  "Hồ sơ",
  "Bảo mật",
] as const;

const CUSTOMER_ONLY_SIDEBAR_LINKS = [
  "Vé của tôi",
  "Đánh giá của tôi",
  "Tiến trình",
  "Yêu thích",
  "Ví của tôi",
] as const;

const NON_CUSTOMER_ROLES = [
  { role: "ROLE_PT", homePath: "/trainer" },
  { role: "ROLE_GYM_OPERATOR", homePath: "/gym" },
  { role: "ROLE_ADMIN", homePath: "/admin" },
] as const;

const CUSTOMER_ONLY_ROUTES = [
  "/profile/tickets",
  "/profile/reviews",
  "/profile/loyalty",
  "/profile/measurements",
] as const;

const BLOCKED_CUSTOMER_API_PATHS = [
  "/api/tickets/my",
  "/api/reviews/me",
  "/api/loyalty",
  "/api/measurements",
] as const;

async function mockProfileApi(
  page: Page,
  baseURL: string,
  role: string,
  options: {
    onProfileUpdate?: (body: Record<string, unknown>) => Record<string, unknown>;
    onCustomerApiHit?: (pathname: string) => void;
  } = {},
) {
  await page.context().addCookies([
    { name: "fitmatch.session", value: "1", url: baseURL },
    { name: "fitmatch.locale", value: "vi", url: baseURL },
  ]);

  let currentUser = {
    id: 1,
    role,
    username: "qa_user",
    fullName: "Nguyễn QA",
    email: "qa@fitmatch.local",
    emailVerified: true,
    phone: "0909000111",
    createdAt: "2026-01-15T00:00:00Z",
    emergencyContact: {
      name: "",
      relationship: "",
      phone: "",
    },
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    let data: unknown = {};

    if (BLOCKED_CUSTOMER_API_PATHS.some((blocked) => pathname.startsWith(blocked))) {
      options.onCustomerApiHit?.(pathname);
    }

    if (pathname === "/api/auth/refresh") {
      data = { accessToken: `token-${role}`, expiresIn: 3_600_000 };
    } else if (pathname === "/api/user/profile") {
      if (request.method() === "PUT") {
        const body = request.postDataJSON() as Record<string, unknown>;
        const patch = options.onProfileUpdate?.(body) ?? body;
        currentUser = { ...currentUser, ...patch };
      }
      data = currentUser;
    } else if (pathname === "/api/notifications/unread-count") {
      data = { count: 0 };
    } else if (pathname === "/api/me/bank-accounts" || pathname === "/api/me/bank-accounts/banks") {
      data = [];
    } else if (pathname === "/api/gym/verification-status") {
      data = { verificationStatus: "APPROVED" };
    } else if (pathname === "/api/gym/tickets" || pathname === "/api/admin/audit-logs") {
      data = { content: [], totalPages: 0, totalElements: 0 };
    } else if (pathname === "/api/pt/sessions" || pathname === "/api/pt/group-classes") {
      data = [];
    } else if (pathname === "/api/admin/pending-counts") {
      data = {};
    } else if (pathname.includes("reports")) {
      data = {
        totalBookings: 0,
        releasedNet: 0,
        walletAvailable: 0,
        bookingsByStatus: {},
        revenueByDay: [],
      };
    }

    await route.fulfill({ json: { success: true, data } });
  });
}

for (const { role, homePath } of NON_CUSTOMER_ROLES) {
  test(`${role} is allowed on /profile and /profile/bank-accounts with only shared sidebar links`, async ({
    page,
    baseURL,
  }) => {
    await mockProfileApi(page, baseURL!, role);

    for (const allowedRoute of ["/profile", "/profile/bank-accounts"]) {
      await page.goto(allowedRoute);
      await expect(page).toHaveURL(new RegExp(`${allowedRoute}$`));

      const sidebar = page.locator("aside");
      await expect(sidebar).toBeVisible();

      for (const label of SHARED_SIDEBAR_LINKS) {
        await expect(sidebar.getByRole("link", { name: label, exact: true })).toBeVisible();
      }
      await expect(sidebar.getByRole("link", { name: "Bảng điều khiển", exact: true })).toHaveAttribute(
        "href",
        homePath,
      );
      for (const customerLink of CUSTOMER_ONLY_SIDEBAR_LINKS) {
        await expect(sidebar.getByRole("link", { name: customerLink, exact: true })).toHaveCount(0);
      }
      await expect(sidebar.getByRole("link", { name: /Tìm phòng gym/ })).toHaveCount(0);
    }
  });

  test(`${role} is redirected off customer-only /profile/* routes without firing customer APIs`, async ({
    page,
    baseURL,
  }) => {
    const blockedApiCalls: string[] = [];
    await mockProfileApi(page, baseURL!, role, {
      onCustomerApiHit: (pathname) => blockedApiCalls.push(pathname),
    });

    for (const restrictedRoute of CUSTOMER_ONLY_ROUTES) {
      await page.goto(restrictedRoute);
      await expect(page).toHaveURL(new RegExp(`${homePath}$`));
    }

    expect(blockedApiCalls).toHaveLength(0);
  });
}

test("EmergencyContactCard accepts blank optional phone and rejects invalid Vietnam phone", async ({
  page,
  baseURL,
}) => {
  const submittedUpdates: Array<Record<string, unknown>> = [];

  await mockProfileApi(page, baseURL!, "ROLE_CUSTOMER", {
    onProfileUpdate: (body) => {
      submittedUpdates.push(body);
      return body;
    },
  });

  await page.goto("/profile");

  const card = page
    .locator("div.bg-card")
    .filter({ has: page.getByRole("heading", { name: "Liên hệ khẩn cấp" }) });
  await expect(card).toBeVisible();

  const nameInput = card.getByPlaceholder("Nguyễn Văn B");
  const relationInput = card.getByPlaceholder("Vợ/Chồng");
  const phoneInput = card.getByPlaceholder("0901 234 567");
  const saveButton = card.getByRole("button", { name: "Lưu liên hệ" });

  await nameInput.fill("Nguyễn Văn An");
  await relationInput.fill("Anh trai");

  // Invalid Vietnam phone must trigger inline validation and prevent submit.
  await phoneInput.fill("12345");
  await expect(
    card.getByText("Số điện thoại không hợp lệ. Dùng số Việt Nam, ví dụ 0901 234 567 hoặc 028 3822 1234."),
  ).toBeVisible();
  await saveButton.click();
  expect(submittedUpdates).toHaveLength(0);

  // Blank optional phone ("") must clear the error and submit without a phone value.
  await phoneInput.fill("");
  await expect(
    card.getByText("Số điện thoại không hợp lệ. Dùng số Việt Nam, ví dụ 0901 234 567 hoặc 028 3822 1234."),
  ).toHaveCount(0);
  await saveButton.click();

  await expect.poll(() => submittedUpdates.length).toBe(1);
  expect(submittedUpdates[0]).toMatchObject({
    emergencyContact: {
      name: "Nguyễn Văn An",
      relationship: "Anh trai",
    },
  });
  const blankPhone = (submittedUpdates[0].emergencyContact as { phone?: string }).phone;
  expect(blankPhone ?? "").toBe("");
  await expect(page.getByText("Cập nhật liên hệ khẩn cấp thành công!")).toBeVisible();

  // Valid Vietnam phone must be accepted and sent in payload.
  await phoneInput.fill("0901 234 567");
  await saveButton.click();
  await expect.poll(() => submittedUpdates.length).toBe(2);
  expect(submittedUpdates[1]).toEqual({
    emergencyContact: {
      name: "Nguyễn Văn An",
      relationship: "Anh trai",
      phone: "0901 234 567",
    },
  });
});
