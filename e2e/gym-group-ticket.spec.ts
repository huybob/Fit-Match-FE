import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`gym filters tickets and creates a group ticket at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2026-11-26T01:00:00Z"));
    await page.context().addCookies([
      { name: "fitmatch.session", value: "1", url: baseURL! },
      { name: "fitmatch.locale", value: "vi", url: baseURL! },
    ]);
    let created: Record<string, unknown> | undefined;
    let cancelled = false;
    let deleted = false;
    const branch = { id: 22, name: "Chi nhánh A", active: true, capacity: 10 };
    await page.route("**/api/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      let data: unknown = [];
      if (path === "/api/auth/refresh") data = { accessToken: "test-token", expiresIn: 60_000 };
      if (path === "/api/user/profile") data = { id: 1, username: "gym", role: "ROLE_GYM_OPERATOR" };
      if (path === "/api/gym/verification-status") data = { verificationStatus: "APPROVED" };
      if (path === "/api/gym/branches") data = [branch];
      if (path === "/api/gym/pricing-limits") data = { maxTicketPrice: 70000, maxPtSurchargePerDay: 50000 };
      if (path === "/api/gym/group-classes/7" && request.method() === "DELETE") deleted = true;
      if (path === "/api/gym/group-classes/7/cancel") { cancelled = true; data = { state: "CANCELLED" }; }
      if (path === "/api/gym/pts") data = { content: [{ id: 11, displayName: "HLV thử", status: "ACTIVE" }] };
      if (path === "/api/gym/ticket-types") {
        const common = { price: 25000, branches: [branch], status: "PUBLISHED", active: true };
        data = [
          { ...common, id: 1, name: "Vé ngày thử", kind: "DAY", dayCount: 1 },
          { ...common, id: 2, name: "Vé tháng thử", kind: "PACKAGE", dayCount: 30 },
        ];
      }
      if (path === "/api/gym/group-classes") {
        if (request.method() === "POST") created = request.postDataJSON();
        const group = created && { ...created, id: 7, branchName: branch.name, ptName: "HLV thử",
          startTime: "17:00", endTime: "18:00", ticketPrice: created.price, price: Number(created.price) + Number(created.ptPrice),
          seatsLeft: 8, confirmedParticipants: 0, state: cancelled ? "CANCELLED" : "OPEN", editable: !cancelled, deletable: true };
        data = request.method() === "POST" ? group : group && !deleted ? [group] : [];
      }
      return route.fulfill({ json: { success: true, data } });
    });
    await page.goto("/gym/packages");
    await expect(page.getByText("Vé ngày thử", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Vé tháng", exact: true }).click();
    await expect(page.getByText("Vé tháng thử", { exact: true })).toBeVisible();
    await expect(page.getByText("Vé ngày thử", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Vé nhóm", exact: true }).click();
    await expect(page.getByText("Chưa có vé nhóm.")).toBeVisible();
    await page.getByRole("button", { name: "Tạo vé nhóm", exact: true }).click();
    const form = page.getByRole("dialog");
    await expect(form.getByText("Vé một ngày, có PT phụ trách và lịch tập cố định.")).toBeVisible();
    await form.getByLabel("Tên loại lớp").fill("Yoga nhóm thử");
    await form.getByLabel("Mô tả").fill("Tập giãn cơ vừa sức");
    await form.getByLabel("Huấn luyện viên").selectOption("11");
    await form.getByLabel("Ngày tập").fill("2026-11-28");
    await form.getByLabel("Giờ bắt đầu").fill("17:00");
    await form.getByLabel("Giá vé mỗi người").fill("40000");
    await form.getByLabel("Giá PT mỗi người").fill("30000");
    await form.getByLabel("Số người tối thiểu").fill("9");
    await form.getByLabel("Số người tối đa").fill("8");
    const save = form.getByRole("button", { name: "Lưu buổi lớp" });
    await save.click();
    await expect(form.getByRole("alert")).toContainText("không được vượt");
    expect(created).toBeUndefined();
    await form.getByLabel("Số người tối thiểu").fill("3");
    await form.getByLabel("Số người tối đa").fill("11");
    await save.click();
    await expect(form.getByRole("alert")).toContainText("tối đa 10 người");
    await form.getByLabel("Số người tối đa").fill("8");
    await form.getByLabel("Giá vé mỗi người").fill("70001");
    await save.click();
    await expect(form.getByRole("alert")).toContainText("Giá vé không vượt");
    await form.getByLabel("Giá vé mỗi người").fill("40000");
    await form.getByLabel("Ngày tập").fill("2026-11-26");
    await form.getByLabel("Giờ bắt đầu").fill("07:59");
    await save.click();
    await expect(form.getByRole("alert")).toContainText("giờ bắt đầu chưa qua");
    await form.getByLabel("Ngày tập").fill("2026-11-28");
    await form.getByLabel("Giờ bắt đầu").fill("17:00");
    await form.getByLabel("Tên loại lớp").fill("   ");
    await save.click();
    await expect(form.getByRole("alert")).toContainText("Nhập tên lớp");
    expect(created).toBeUndefined();
    await form.getByLabel("Tên loại lớp").fill("Yoga nhóm thử");
    await save.click();
    await expect(page.getByText("Yoga nhóm thử", { exact: true })).toBeVisible();
    await expect(page.getByText("Tối thiểu 3 người · Tối đa 8 người")).toBeVisible();
    expect(created).toMatchObject({ branchId: 22, ptId: 11, price: 40000, ptPrice: 30000,
      minParticipants: 3, capacity: 8, date: "2026-11-28" });
    await page.getByRole("button", { name: "Danh sách học viên" }).click();
    const roster = page.getByRole("dialog");
    await roster.getByRole("button", { name: "Hủy lớp" }).click();
    await roster.getByRole("button", { name: "Hủy lớp" }).click();
    await expect(page.getByText("Đã hủy", { exact: true })).toBeVisible();
    expect(cancelled).toBe(true);
    await page.getByRole("button", { name: "Xóa vé nhóm", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Xóa vé nhóm", exact: true }).click();
    await expect(page.getByText("Yoga nhóm thử", { exact: true })).toHaveCount(0);
    expect(deleted).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
