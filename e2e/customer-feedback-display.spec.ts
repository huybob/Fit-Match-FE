import { expect, test } from "@playwright/test";

for (const gymId of [22, null]) {
  test(`trainer profile approval notice matches management model (gym=${gymId})`, async ({ page, baseURL }) => {
    await page.context().addCookies([
      { name: "fitmatch.session", value: "1", url: baseURL! },
      { name: "fitmatch.locale", value: "vi", url: baseURL! },
    ]);
    await page.route("**/api/**", async route => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      if (pathname === "/api/auth/refresh") data = { accessToken: "test-token", expiresIn: 60_000 };
      if (pathname === "/api/user/profile") data = { id: 11, username: "trainer", role: "ROLE_PT" };
      if (pathname === "/api/notifications/unread-count") data = { count: 0 };
      if (pathname === "/api/media") data = [];
      if (pathname === "/api/pt/profile/preview") data = { id: 11, displayName: "Trainer Test", gymId };
      if (pathname === "/api/pt/verification-status") data = { verificationStatus: "PENDING" };
      if (pathname === "/api/pt/certifications") data = [{ id: 4, name: "Test Certificate", reviewStatus: "PENDING" }];
      if (pathname === "/api/pt/schedule") data = {
        ptId: 11, timezone: "Asia/Ho_Chi_Minh", updatedAt: "2026-11-26T08:00:00", branches: [], days: [],
      };
      await route.fulfill({ json: { success: true, data } });
    });
    await page.goto("/trainer");
    await expect(page.getByRole("heading", { name: "Trainer Test" })).toBeVisible();
    await expect(page.getByText("Test Certificate", { exact: true })).toBeVisible();
    await expect(page.getByText("Đang chờ duyệt", { exact: true })).toHaveCount(gymId === null ? 1 : 0);
    await expect(page.getByText("Chờ phòng gym duyệt", { exact: true })).toBeVisible();
  });
}

test("package card labels daily PT surcharge separately from base and total prices", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: "fitmatch.locale", value: "vi", url: baseURL! }]);
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/marketplace/catalog") {
      return route.fulfill({
        json: {
          success: true,
          data: {
            content: [
              {
                id: 1, name: "Vé một ngày", description: null, kind: "DAY", dayCount: 1,
                minutesPerDay: 60, price: 1000, ptSurchargePerDay: 10000, priceWithPt: 11000,
                gymId: 1, gymName: "Test Gym", gymCity: "Hà Nội", gymDistrict: "Ba Đình",
                branches: [{ id: 1, name: "Test Branch" }], groupClass: null,
              },
              {
                id: 2, name: "Gói mười ngày", description: null, kind: "PACKAGE", dayCount: 10,
                minutesPerDay: 60, price: 1000, ptSurchargePerDay: 10000, priceWithPt: 101000,
                gymId: 1, gymName: "Test Gym", gymCity: "Hà Nội", gymDistrict: "Ba Đình",
                branches: [{ id: 1, name: "Test Branch" }], groupClass: null,
              },
              {
                id: 3, name: "Vé không kèm PT", description: null, kind: "DAY", dayCount: 1,
                minutesPerDay: null, price: 1000, ptSurchargePerDay: 0, priceWithPt: 1000,
                gymId: 1, gymName: "Test Gym", gymCity: "Hà Nội", gymDistrict: "Ba Đình",
                branches: [{ id: 1, name: "Test Branch" }], groupClass: null,
              },
            ],
            page: 0, size: 12, totalPages: 1, totalElements: 3, last: true,
          },
        },
      });
    }
    if (pathname === "/api/notifications/unread-count") {
      return route.fulfill({ json: { success: true, data: { count: 0 } } });
    }
    if (pathname === "/api/media") {
      return route.fulfill({ json: { success: true, data: [] } });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.goto("/packages");
  const single = page.getByRole("article").filter({ hasText: "Vé một ngày" });
  const multi = page.getByRole("article").filter({ hasText: "Gói mười ngày" });
  const noPt = page.getByRole("article").filter({ hasText: "Vé không kèm PT" });
  await expect(single.getByText(/Giá vé bình quân: 1\.000\s*₫\/ngày/)).toBeVisible();
  await expect(single.getByText(/Phụ phí PT: \+10\.000\s*₫\/ngày/)).toBeVisible();
  await expect(single.getByText(/Tổng kèm PT: 11\.000\s*₫/)).toBeVisible();
  await expect(multi.getByText(/Phụ phí PT: \+10\.000\s*₫\/ngày/)).toBeVisible();
  await expect(multi.getByText(/Tổng kèm PT: 101\.000\s*₫/)).toBeVisible();
  await expect(noPt.getByText(/Phụ phí PT|Tổng kèm PT/)).toHaveCount(0);
});
