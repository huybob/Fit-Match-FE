import { expect, test, type Page } from "@playwright/test";

async function setupPendingCertReview(page: Page, baseURL: string, expectedApproved: boolean) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([
    { name: "fitmatch.session", value: "1", url: baseURL },
    { name: "fitmatch.locale", value: "vi", url: baseURL },
  ]);
  const notification = {
    id: 41, category: "WORKFORCE", title: "Chứng chỉ PT chờ duyệt",
    body: "HLV thử đã gửi chứng chỉ NASM.", link: "/gym/pts#pending-certifications",
    createdAt: "2026-11-26T07:00:00", read: false,
  };
  const pending = { ptId: 7, ptName: "HLV thử", certificate: {
    id: 3, name: "NASM", issuingOrganization: "Đơn vị cấp thử",
    credentialUrl: "/api/files/documents/qa.png", reviewStatus: "PENDING",
  } };
  const state = { reviewed: false, markedRead: false };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/notifications/41/read") {
      expect(request.method()).toBe("POST");
      state.markedRead = true;
      return route.fulfill({ json: { success: true, message: "OK" } });
    }
    let data: unknown = [];
    if (path === "/api/auth/refresh") data = { accessToken: "test-token", expiresIn: 60000 };
    if (path === "/api/user/profile") data = { id: 1, username: "gym", role: "ROLE_GYM_OPERATOR" };
    if (path === "/api/gym/verification-status") data = { verificationStatus: "APPROVED" };
    if (path === "/api/gym/branches") data = [];
    if (path === "/api/user/notification-preferences") {
      data = { emailEnabled: true, pushEnabled: true, marketingEnabled: false, bookingReminders: true };
    }
    if (path === "/api/notifications/unread-count") data = { count: state.markedRead ? 0 : 1 };
    if (path === "/api/notifications") data = {
      content: [{ ...notification, read: state.markedRead }], totalPages: 1, totalElements: 1,
    };
    if (path === "/api/gym/pts") data = { content: [], totalPages: 0, totalElements: 0 };
    if (path === "/api/gym/pts/certifications/pending") data = {
      content: state.reviewed ? [] : [pending],
      totalPages: state.reviewed ? 0 : 1,
      totalElements: state.reviewed ? 0 : 1,
    };
    if (path === "/api/gym/pts/7/certifications/3/review") {
      expect(request.method()).toBe("PUT");
      expect(request.postDataJSON()).toEqual({ approved: expectedApproved });
      state.reviewed = true;
      data = { ...pending.certificate, reviewStatus: expectedApproved ? "APPROVED" : "REJECTED" };
    }
    await route.fulfill({ json: { success: true, data } });
  });
  return state;
}

test("gym notification opens the pending certificates queue and approving a certificate clears it", async ({ page, baseURL }) => {
  const state = await setupPendingCertReview(page, baseURL!, true);
  await page.goto("/notifications");
  await page.getByRole("link", { name: /Chứng chỉ PT chờ duyệt/ }).click();
  await expect(page).toHaveURL(/\/gym\/pts#pending-certifications$/);
  const queue = page.getByRole("region", { name: /Chứng chỉ PT chờ duyệt/ });
  await expect(queue.getByText("NASM", { exact: true })).toBeVisible();
  await expect(queue.getByRole("button", { name: "Xem tệp" })).toBeEnabled();
  await queue.getByRole("button", { name: "Duyệt chứng chỉ" }).click();
  await expect(queue.getByText("Không có chứng chỉ nào đang chờ duyệt.")).toBeVisible();
  expect(state.markedRead).toBe(true);
  expect(state.reviewed).toBe(true);
});

test("gym can reject a pending trainer certificate from the review queue", async ({ page, baseURL }) => {
  const state = await setupPendingCertReview(page, baseURL!, false);
  await page.goto("/gym/pts#pending-certifications");
  const queue = page.getByRole("region", { name: /Chứng chỉ PT chờ duyệt/ });
  await expect(queue.getByText("NASM", { exact: true })).toBeVisible();
  await queue.getByRole("button", { name: "Từ chối" }).click();
  await expect(queue.getByText("Không có chứng chỉ nào đang chờ duyệt.")).toBeVisible();
  await expect(page.getByText("Đã từ chối", { exact: true })).toBeVisible();
  expect(state.reviewed).toBe(true);
});
