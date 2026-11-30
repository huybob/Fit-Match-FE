import { expect, test, type Page } from "@playwright/test";

interface MockOptions {
  reports?: Array<{
    id: number;
    status: "OPEN" | "RESOLVED" | "DISMISSED";
    reason: string;
    reportedBy: string;
    review: {
      id: number;
      status: "VISIBLE" | "HIDDEN" | "REMOVED";
      customerName: string;
      gymName: string;
      rating: number;
      comment: string;
    };
  }>;
}

async function mockAdmin(page: Page, origin: string, role: string, options: MockOptions = {}) {
  await page.context().addCookies([
    { name: "fitmatch.session", value: "1", url: origin },
    { name: "fitmatch.locale", value: "vi", url: origin },
  ]);
  const reviews = [
    {
      id: 17, status: "VISIBLE" as "VISIBLE" | "HIDDEN" | "REMOVED",
      customerName: "Hội viên QA", gymName: "Gym QA", rating: 4,
      comment: "Đánh giá chưa được báo cáo",
    },
  ];
  const reports = options.reports ?? [];
  const calls: Array<{ path: string; method: string; body: unknown }> = [];

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    let data: unknown = {};
    switch (url.pathname) {
      case "/api/auth/refresh":
        data = { accessToken: "moderation-qa", expiresIn: 3600000 };
        break;
      case "/api/user/profile":
        data = { id: 1, role, username: "qa", fullName: "QA", emailVerified: true };
        break;
      case "/api/notifications/unread-count":
        data = { count: 0 };
        break;
      case "/api/admin/reviews":
        data = { content: reviews, totalPages: 1, totalElements: reviews.length };
        break;
      case "/api/admin/reviews/reports": {
        const filterStatus = url.searchParams.get("status") ?? "OPEN";
        const filtered = reports.filter((r) => r.status === filterStatus);
        data = { content: filtered, totalPages: filtered.length ? 1 : 0, totalElements: filtered.length };
        break;
      }
      default: {
        const moderateMatch = url.pathname.match(/^\/api\/admin\/reviews\/(\d+)\/moderate$/);
        const resolveMatch = url.pathname.match(/^\/api\/admin\/reviews\/reports\/(\d+)\/(resolve|dismiss)$/);
        if (moderateMatch) {
          expect(method).toBe("POST");
          const body = request.postDataJSON();
          calls.push({ path: url.pathname, method, body });
          const targetId = Number(moderateMatch[1]);
          const found = reviews.find((r) => r.id === targetId);
          if (found) found.status = body.status;
          for (const rep of reports) {
            if (rep.review.id === targetId) rep.review.status = body.status;
          }
          data = { ...(found ?? reports.find((r) => r.review.id === targetId)?.review), status: body.status };
        } else if (resolveMatch) {
          expect(method).toBe("POST");
          const body = request.postDataJSON();
          calls.push({ path: url.pathname, method, body });
          const reportId = Number(resolveMatch[1]);
          const action = resolveMatch[2];
          const rep = reports.find((r) => r.id === reportId);
          if (rep) rep.status = action === "dismiss" ? "DISMISSED" : "RESOLVED";
          data = rep ?? { id: reportId, status: action === "dismiss" ? "DISMISSED" : "RESOLVED" };
        }
        break;
      }
    }
    await route.fulfill({ json: { success: true, data } });
  });
  return calls;
}

test("an admin can hide and restore a review without a report", async ({ page, baseURL }) => {
  const calls = await mockAdmin(page, baseURL!, "ROLE_ADMIN");
  await page.goto("/admin/reviews");
  await expect(page.getByRole("link", { name: "Kiểm duyệt đánh giá" }).filter({ visible: true })).toBeVisible();
  const review = page.getByRole("article").filter({ hasText: "Đánh giá chưa được báo cáo" });
  await expect(review).toBeVisible();
  await review.getByRole("button", { name: "Ẩn", exact: true }).click();
  await page.getByRole("dialog").locator("textarea").fill("Tạm ẩn kiểm tra");
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận" }).click();
  await expect(review.getByText(/Đã ẩn$/)).toBeVisible();
  await review.getByRole("button", { name: "Hiện lại", exact: true }).click();
  await page.getByRole("dialog").locator("textarea").fill("Khôi phục hiển thị");
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận" }).click();
  await expect(review.getByText(/Đang hiển thị$/)).toBeVisible();
  expect(calls).toEqual([
    { path: "/api/admin/reviews/17/moderate", method: "POST", body: { status: "HIDDEN", note: "Tạm ẩn kiểm tra" } },
    { path: "/api/admin/reviews/17/moderate", method: "POST", body: { status: "VISIBLE", note: "Khôi phục hiển thị" } },
  ]);
  await page.getByRole("tab", { name: "Báo cáo vi phạm" }).click();
  await expect(page.getByText("Không có báo cáo", { exact: true })).toBeVisible();
});

test("a moderator can access review moderation and remove a review permanently", async ({ page, baseURL }) => {
  const calls = await mockAdmin(page, baseURL!, "ROLE_MODERATOR");
  await page.goto("/admin/reviews");
  await expect(page.getByRole("link", { name: "Kiểm duyệt đánh giá" }).filter({ visible: true })).toBeVisible();
  const review = page.getByRole("article").filter({ hasText: "Đánh giá chưa được báo cáo" });
  await review.getByRole("button", { name: "Gỡ", exact: true }).click();
  await page.getByRole("dialog").locator("textarea").fill("Vi phạm tiêu chuẩn cộng đồng");
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận" }).click();
  await expect(review.getByText(/Đã gỡ$/)).toBeVisible();
  await expect(review.getByRole("button", { name: "Ẩn", exact: true })).toHaveCount(0);
  await expect(review.getByRole("button", { name: "Gỡ", exact: true })).toHaveCount(0);
  await expect(review.getByRole("button", { name: "Hiện lại", exact: true })).toHaveCount(0);
  expect(calls).toEqual([
    { path: "/api/admin/reviews/17/moderate", method: "POST", body: { status: "REMOVED", note: "Vi phạm tiêu chuẩn cộng đồng" } },
  ]);
});

test("a moderator can resolve and dismiss reported reviews in the reports tab", async ({ page, baseURL }) => {
  const calls = await mockAdmin(page, baseURL!, "ROLE_MODERATOR", {
    reports: [
      {
        id: 31, status: "OPEN", reason: "Ngôn từ không phù hợp", reportedBy: "gym.owner",
        review: {
          id: 17, status: "VISIBLE", customerName: "Hội viên 1", gymName: "Gym QA", rating: 2,
          comment: "Nội dung bị báo cáo lần 1",
        },
      },
      {
        id: 32, status: "OPEN", reason: "Báo cáo nhầm", reportedBy: "pt.user",
        review: {
          id: 18, status: "VISIBLE", customerName: "Hội viên 2", gymName: "Gym QA", rating: 5,
          comment: "Nội dung bị báo cáo lần 2",
        },
      },
    ],
  });
  await page.goto("/admin/reviews");
  await page.getByRole("tab", { name: "Báo cáo vi phạm" }).click();

  const firstReport = page.getByRole("article").filter({ hasText: "Báo cáo #31" });
  await expect(firstReport).toBeVisible();
  await firstReport.getByRole("button", { name: "Giữ nguyên", exact: true }).click();
  await page.getByRole("dialog").locator("textarea").fill("Đánh giá hợp lệ");
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận" }).click();
  await expect(firstReport).toHaveCount(0);

  const secondReport = page.getByRole("article").filter({ hasText: "Báo cáo #32" });
  await expect(secondReport).toBeVisible();
  await secondReport.getByRole("button", { name: "Bỏ qua", exact: true }).click();
  await expect(page.getByText("Không có báo cáo", { exact: true })).toBeVisible();

  expect(calls).toEqual([
    { path: "/api/admin/reviews/17/moderate", method: "POST", body: { status: "VISIBLE", note: "Đánh giá hợp lệ" } },
    { path: "/api/admin/reviews/reports/31/resolve", method: "POST", body: { note: "Đánh giá hợp lệ" } },
    { path: "/api/admin/reviews/reports/32/dismiss", method: "POST", body: { note: "" } },
  ]);
});

test("a finance admin cannot load the review moderation list", async ({ page, baseURL }) => {
  await mockAdmin(page, baseURL!, "ROLE_FINANCE_ADMIN");
  const reviews: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/admin/reviews") reviews.push(request.url());
  });
  await page.goto("/admin/reviews");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền vào trang này" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kiểm duyệt đánh giá" })).toHaveCount(0);
  expect(reviews).toHaveLength(0);
});
