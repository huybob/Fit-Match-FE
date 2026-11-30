import { expect, test, type Page } from "@playwright/test";

async function prepareGym(page: Page) {
  const writes: Record<string, unknown>[] = [];
  await page.clock.setFixedTime(new Date("2026-11-26T01:00:00Z"));
  const origin = test.info().project.use.baseURL!;
  await page.context().addCookies([
    { name: "fitmatch.session", value: "1", url: origin },
    { name: "fitmatch.locale", value: "vi", url: origin },
  ]);
  await page.route("**/api/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    let data: unknown = [];
    if (pathname === "/api/auth/refresh") data = { accessToken: "test-token", expiresIn: 60_000 };
    if (pathname === "/api/user/profile") data = { id: 1, username: "gym", role: "ROLE_GYM_OPERATOR" };
    if (pathname === "/api/gym/verification-status") data = { verificationStatus: "APPROVED" };
    if (pathname === "/api/notifications/unread-count") data = { count: 0 };
    if (pathname === "/api/gym/branches") data = [{ id: 22, name: "Branch A", active: true }];
    if (pathname === "/api/gym/pts/certifications/pending") data = { content: [], totalElements: 0, totalPages: 0 };
    if (pathname.endsWith("/11/schedule")) data = {
      ptId: 11, timezone: "Asia/Ho_Chi_Minh", updatedAt: "2026-11-26T08:00:00",
      branches: [], days: [],
    };
    if (pathname === "/api/gym/pts" && request.method() === "GET") data = {
      content: [{ id: 11, displayName: "Trainer Test", phone: "0901234567", email: "old@example.test", experienceYears: 3, status: "ACTIVE" }],
      totalPages: 1, totalElements: 1,
    };
    if (pathname === "/api/gym/pts" && request.method() === "POST") {
      const body = request.postDataJSON();
      writes.push(body);
      return route.fulfill({
        status: 201,
        json: {
          success: true,
          data: {
            id: 12,
            username: body.username,
            email: body.email,
            emailVerified: false,
            phone: body.phone ?? null,
            displayName: body.displayName,
            bio: body.bio ?? null,
            specialization: body.specialization ?? null,
            serviceArea: body.serviceArea ?? null,
            experienceYears: body.experienceYears ?? null,
            birthDate: body.birthDate ?? null,
            status: "ACTIVE",
            gymProfileId: 1,
            branches: [{ id: 22, name: "Branch A", active: true }],
          },
        },
      });
    }
    if (pathname === "/api/gym/pts/11" && request.method() === "PUT") {
      const body = request.postDataJSON();
      writes.push(body);
      data = {
        id: 11,
        username: "trainer11",
        email: body.email ?? "old@example.test",
        emailVerified: true,
        phone: body.phone ?? "0901234567",
        displayName: body.displayName ?? "Trainer Test",
        experienceYears: body.experienceYears ?? 3,
        birthDate: body.birthDate ?? null,
        status: "ACTIVE",
        gymProfileId: 1,
        branches: [{ id: 22, name: "Branch A", active: true }],
      };
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto("/gym/pts");
  return writes;
}

test("the gym can update a trainer email after validating the new address", async ({ page }) => {
  const writes = await prepareGym(page);
  await page.getByRole("button", { name: /^Sửa$|^Edit$/ }).click();
  const dialog = page.getByRole("dialog");
  const email = dialog.locator("#gym-pt-email");
  const save = dialog.getByRole("button", { name: /^Lưu$|^Save$/ });
  await expect(email).toHaveValue("old@example.test");
  await email.fill("invalid");
  await save.click();
  await expect(email).toBeFocused();
  expect(writes).toHaveLength(0);
  await email.fill("new@example.test");
  await save.click();
  await expect(dialog).toBeHidden();
  expect(writes[0]).toMatchObject({ email: "new@example.test" });
});

test("editing blocks invalid experience and stores a value at the age limit", async ({ page }) => {
  const writes = await prepareGym(page);
  await page.getByRole("button", { name: /^Sửa$|^Edit$/ }).click();
  const dialog = page.getByRole("dialog");
  const birthDate = dialog.getByLabel(/Ngày sinh|Date of birth/);
  const experience = dialog.getByLabel(/Số năm kinh nghiệm|Years of experience/);
  const save = dialog.getByRole("button", { name: /^Lưu$|^Save$/ });

  await experience.fill("100");
  await save.click();
  await expect(birthDate).toBeFocused();
  expect(writes).toHaveLength(0);
  await birthDate.fill("2003-11-27");
  for (const invalid of ["100", "0", "1.5", "-1"]) {
    await experience.fill(invalid);
    await save.click();
    await expect(experience).toHaveAttribute("aria-invalid", "true");
    await expect(experience).toBeFocused();
    expect(writes).toHaveLength(0);
  }
  await experience.fill("4");
  await save.click();
  await expect(dialog).toBeHidden();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ birthDate: "2003-11-27", experienceYears: 4 });
});

test("mobile creation rejects underage trainers and accepts an 18-year-old without experience", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = await prepareGym(page);
  await page.getByRole("button", { name: /Thêm PT|Add trainer/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#gym-pt-username").fill("new.trainer");
  await dialog.locator("#gym-pt-email").fill("trainer@example.test");
  await dialog.locator("#gym-pt-password").fill("Example123");
  await dialog.locator("#gym-pt-display-name").fill("New Trainer");
  const birthDate = dialog.getByLabel(/Ngày sinh|Date of birth/);
  const experience = dialog.getByLabel(/Số năm kinh nghiệm|Years of experience/);
  const save = dialog.getByRole("button", { name: /^Lưu$|^Save$/ });

  await birthDate.fill("2008-11-27");
  await save.click();
  await expect(birthDate).toHaveAttribute("aria-invalid", "true");
  await birthDate.fill("2008-11-26");
  await experience.fill("1");
  await save.click();
  await expect(experience).toHaveAttribute("aria-invalid", "true");
  expect(writes).toHaveLength(0);
  await experience.fill("");
  await save.click();
  await expect(dialog).toBeHidden();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ birthDate: "2008-11-26", branchIds: [22] });
  expect(writes[0]).not.toHaveProperty("experienceYears");
});

test("gym can jump to certificate dates and must correct an expiry before the issue date", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareGym(page);
  await page.getByRole("button", { name: "Thêm PT" }).click();
  const dialog = page.getByRole("dialog");
  const issued = dialog.getByLabel("Ngày cấp", { exact: true });
  const expires = dialog.getByLabel("Ngày hết hạn", { exact: true });
  const add = dialog.getByRole("button", { name: "Thêm vào danh sách" });

  await expect(issued).toHaveAttribute("type", "date");
  await expect(expires).toHaveAttribute("type", "date");
  await dialog.getByPlaceholder("Tên chứng chỉ (vd: NASM-CPT)").fill("Test certificate");
  await issued.fill("2018-05-26");
  await expect(expires).toHaveAttribute("min", "2018-05-26");
  await expires.fill("2018-05-25");
  await expect(add).toBeDisabled();
  await expires.fill("2032-11-26");
  await add.click();
  await expect(dialog.getByText("Test certificate", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/2018-05-26/)).toBeVisible();
});

test("gym can edit and clear dates on an existing certificate", async ({ page }) => {
  await prepareGym(page);
  const endpoint = "**/api/gym/pts/11/certifications";
  await page.route(endpoint, route => route.fulfill({
    json: { success: true, data: [{
      id: 4, name: "Existing Certificate", reviewStatus: "APPROVED",
      issueDate: "2018-05-26", expiryDate: "2032-11-26",
    }] },
  }));
  await page.route(endpoint + "/4", route => route.fulfill({ json: { success: true, data: { id: 4 } } }));
  await page.getByRole("button", { name: "Chứng chỉ & tài liệu" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Sửa chứng chỉ" }).click();
  const issue = dialog.getByLabel("Ngày cấp", { exact: true });
  const expiry = dialog.getByLabel("Ngày hết hạn", { exact: true });

  await expect(issue).toHaveValue("2018-05-26");
  await expect(expiry).toHaveValue("2032-11-26");
  await issue.fill("2015-05-26");
  await expiry.clear();
  const updated = page.waitForRequest(request => request.method() === "PUT" && request.url().endsWith("/certifications/4"));
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  expect((await updated).postDataJSON()).toMatchObject({ issueDate: "2015-05-26" });
  expect((await updated).postDataJSON()).not.toHaveProperty("expiryDate");
});
