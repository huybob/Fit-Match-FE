import { test, expect } from "@playwright/test";

/** Read-only UI tests with deterministic API projections; no application DB is used. */
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    let data: unknown = [];
    if (url.pathname === "/api/marketplace/pts/11") data = {
      id: 11, displayName: "Trainer Test", gymId: 1, gymName: "Gym Test", branches: [{ id: 22, name: "Branch A" }],
      certifications: [], averageRating: 4.8, reviewCount: 1, verified: true,
    };
    if (url.pathname === "/api/reviews/pt/11") data = {
      content: [{
        id: 101, targetType: "PT", ptProfileId: 11, ptName: "Trainer Test", gymName: "Gym Test",
        customerName: "Hội viên thử", rating: 5, comment: "Hướng dẫn kỹ và đúng giờ.",
        status: "VISIBLE", createdAt: "2026-10-12T09:00:00",
      }],
      page: 0, size: 5, totalPages: 1, totalElements: 1, last: true,
    };
    if (url.pathname === "/api/reviews/pt/11/rating") data = {
      targetType: "PT", targetId: 11, averageRating: 4.8, totalReviews: 1,
      rating1Count: 0, rating2Count: 0, rating3Count: 0, rating4Count: 0, rating5Count: 1,
    };
    if (url.pathname === "/api/notifications/unread-count") data = { count: 0 };
    if (url.pathname === "/api/marketplace/pts/11/schedule") {
      const date = url.searchParams.get("from")!;
      data = { ptId: 11, branchId: 22, timezone: "Asia/Ho_Chi_Minh", updatedAt: "2026-10-13T10:00:00",
        branches: [{ id: 22, name: "Branch A" }], days: [{ date, status: "WORKING",
          workingHours: [{ start: "08:00:00", end: "11:00:00" }],
          slots: [{ start: "08:00:00", end: "09:00:00", status: "FREE" },
            { start: "09:00:00", end: "10:00:00", status: "BUSY" },
            { start: "10:00:00", end: "11:00:00", status: "LEAVE" }],
        }],
      };
    }
    await route.fulfill({ json: { success: true, data } });
  });
});

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`guest sees schedule and navigates weeks at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/trainers/11");
    const calendar = page.getByRole("region", { name: /Lịch làm việc PT|Trainer schedule/ });
    const visibleSlot = (time: string) => calendar.getByText(time, { exact: true }).filter({ visible: true });
    await expect(calendar).toBeVisible();
    await expect(visibleSlot("08:00–09:00")).toBeVisible();
    await expect(visibleSlot("09:00–10:00")).toBeVisible();
    await expect(visibleSlot("10:00–11:00")).toBeVisible();
    const changed = page.waitForRequest(request => request.url().includes("/schedule?") && request.method() === "GET");
    await calendar.getByRole("button", { name: /Tuần sau|Next week/ }).click();
    await changed;
    await expect(visibleSlot("08:00–09:00")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test.describe("business timezone", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  test("Vietnam Monday uses the current week even when the browser is still Sunday", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-10-18T18:30:00Z"));
    const request = page.waitForRequest(r => r.url().includes("/schedule?"));
    await page.goto("/trainers/11");
    expect(new URL((await request).url()).searchParams.get("from")).toBe("2026-10-19");
  });
});
