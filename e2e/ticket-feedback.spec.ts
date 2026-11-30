import { expect, test } from "@playwright/test";

const date = "2026-11-22";

test("a past session shows the trainer review and any unresolved PT payment", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date("2026-11-23T03:00:00Z"));
  await page.context().addCookies([
    { name: "fitmatch.locale", value: "vi", url: baseURL! },
    { name: "fitmatch.session", value: "1", url: baseURL! },
  ]);
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    let data: unknown = [];
    switch (url.pathname) {
      case "/api/auth/refresh":
        data = { accessToken: "ticket-feedback-test", expiresIn: 3_600_000 };
        break;
      case "/api/user/profile":
        data = { id: 1, username: "customer-test", fullName: "Khách thử", role: "ROLE_CUSTOMER", emailVerified: true };
        break;
      case "/api/tickets/my":
        data = { content: [{
          id: 42, gymProfileId: 2, gymBranchId: 3, gymName: "Gym thử", gymBranchName: "Chi nhánh thử",
          ticketTypeName: "Vé PT 45 phút", kind: "DAY", dayCount: 1, scheduledDays: 1, minutesPerDay: 45,
          withPt: true, status: "USED_UP", settlementStatus: "HELD", payableAmount: 100000,
        }] };
        break;
      case "/api/sessions/my":
        data = [{
          id: 31, ticketId: 42, dayIndex: 1, sessionDate: date, status: "DONE",
          ptProfileId: 5, ptName: "PT thử", ptSlotStart: "08:00:00", ptSlotEnd: "08:45:00",
        }];
        break;
      case "/api/reviews/me": {
        const pageNumber = Number(url.searchParams.get("page"));
        data = { content: pageNumber === 1 ? [{ sessionId: 31 }] : [], totalPages: 2 };
        break;
      }
      case "/api/sessions/31/pt-addons":
        data = [{ id: 7, status: "CANCELLED", paymentNeedsReview: true, paymentOrder: { refCode: "FMTEST07" } }];
        break;
    }
    await route.fulfill({ json: { success: true, data } });
  });

  await page.goto(`/schedule?date=${date}&sessionId=31`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("link", { name: "Đã đánh giá HLV" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Đánh giá HLV" })).toHaveCount(0);
  await expect(dialog.getByText(/FMTEST07.*chờ đối soát/)).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Thời lượng mua thêm" })).toHaveCount(0);
});

test("adding PT queries the branch of the rescheduled session", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T19:30:00Z"));
  await page.context().addCookies([
    { name: "fitmatch.locale", value: "vi", url: baseURL! },
    { name: "fitmatch.session", value: "1", url: baseURL! },
  ]);
  const sessionDate = "2026-11-28";
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === "/api/auth/refresh" ? { accessToken: "branch-test", expiresIn: 3_600_000 }
      : path === "/api/user/profile" ? { id: 1, role: "ROLE_CUSTOMER", username: "customer" }
      : path === "/api/tickets/my" ? { content: [{
        id: 42, gymProfileId: 2, gymBranchId: 3, gymBranchName: "Chi nhánh cũ", gymName: "Gym thử",
        ticketTypeName: "Vé ngày", kind: "DAY", dayCount: 1, scheduledDays: 1, status: "ACTIVE",
        withPt: false, settlementStatus: "HELD", minutesPerDay: 45, payableAmount: 100000,
      }], totalPages: 1 }
      : path === "/api/sessions/my" ? [{
        id: 31, ticketId: 42, dayIndex: 1, sessionDate, status: "SCHEDULED",
        gymBranchId: 9, gymBranchName: "Chi nhánh mới",
      }]
      : [];
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto(`/schedule?date=${sessionDate}&sessionId=31`);
  const search = page.waitForRequest(req => new URL(req.url()).pathname === "/api/pt-availability/grid");
  await page.getByRole("button", { name: "Chọn PT và giờ tập", exact: true }).click();
  const params = new URL((await search).url()).searchParams;
  expect(params.get("branchId")).toBe("9");
  expect(params.get("from")).toBe(sessionDate);
});

test("a new measurement uses the current date in Vietnam after local midnight", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T19:30:00Z"));
  await page.context().addCookies([
    { name: "fitmatch.locale", value: "vi", url: baseURL! },
    { name: "fitmatch.session", value: "1", url: baseURL! },
  ]);
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const data = path === "/api/auth/refresh" ? { accessToken: "date-test", expiresIn: 3_600_000 }
      : path === "/api/user/profile" ? { id: 1, role: "ROLE_CUSTOMER", username: "customer" }
      : path === "/api/measurements" && request.method() === "POST" ? { id: 1, ...request.postDataJSON() }
      : { content: [], totalPages: 1 };
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto("/profile/measurements");
  await page.getByRole("button", { name: "Thêm số đo", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("72.5").fill("72.5");
  const saved = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/measurements"));
  await dialog.getByRole("button", { name: "Lưu số đo" }).click();
  expect((await saved).postDataJSON()).toMatchObject({ measuredAt: "2026-11-27", weightKg: 72.5 });
});
