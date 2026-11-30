import { expect, test, type Page } from "@playwright/test";
import { toDataURL } from "qrcode";

const date = "2026-11-27";
const session = {
  id: 31, ticketId: 42, dayIndex: 1, sessionDate: date, status: "SCHEDULED",
  ptProfileId: 5, ptName: "PT thử", customerName: "Hội viên thử",
  ptSlotStart: "17:00:00", ptSlotEnd: "17:45:00",
};
const ticket = {
  id: 42, gymProfileId: 2, gymBranchId: 3, gymName: "Gym thử", gymBranchName: "Chi nhánh thử",
  ticketTypeName: "Gói tập thử", kind: "PACKAGE", dayCount: 3, scheduledDays: 3, minutesPerDay: 45,
  withPt: true, status: "ACTIVE", settlementStatus: "HELD", payableAmount: 100000,
};

async function mockAccount(
  page: Page,
  baseURL: string,
  role: string,
  responses: Record<string, (request: { method: string; body: unknown }) => unknown>,
) {
  await page.context().addCookies([
    { name: "fitmatch.locale", value: "vi", url: baseURL },
    { name: "fitmatch.session", value: "1", url: baseURL },
  ]);
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const status = path === "/api/pt/leave-requests" && request.method() === "POST" ? 201 : 200;
    const data = path === "/api/auth/refresh" ? { accessToken: "customer-feedback-test", expiresIn: 3600000 }
      : path === "/api/user/profile" ? { id: 1, role, username: "feedback-test", fullName: "QA", emailVerified: true }
      : responses[path]?.({ method: request.method(), body: request.postDataJSON() })
        ?? (path === "/api/notifications/unread-count" ? { count: 0 }
          : path === "/api/disputes" ? { content: [], page: 0, size: 20, totalPages: 0, totalElements: 0, last: true }
          : []);
    return route.fulfill({ status, json: { success: true, data } });
  });
}

test("a customer opens the attendance QR from a scheduled ticket", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T17:00:00+07:00`));
  const code = "FMATT:" + "A".repeat(32);
  await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
    "/api/tickets/my": () => ({ content: [ticket], totalPages: 1 }),
    "/api/sessions/my": () => [session],
    "/api/sessions/31/attendance/qr": ({ method }) => {
      expect(method).toBe("POST");
      return { code, expiresAt: `${date}T17:02:00+07:00` };
    },
  });
  await page.goto(`/schedule?date=${date}&sessionId=31`);
  await page.getByRole("button", { name: "Hiện mã QR điểm danh" }).click();
  const qr = page.getByRole("img", { name: "Mã QR điểm danh buổi tập" });
  await expect(qr).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(page.getByText(code, { exact: true })).toBeVisible();
});

test("gym scans the attendance QR and explicitly confirms the session", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T17:00:00+07:00`));
  const code = "FMATT:" + "A".repeat(32);
  const image = await toDataURL(code, { width: 256 });
  await page.addInitScript((source) => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => {
      const qr = new Image();
      qr.src = source;
      await qr.decode();
      const canvas = document.createElement("canvas");
      canvas.width = qr.width;
      canvas.height = qr.height;
      const context = canvas.getContext("2d")!;
      const stream = canvas.captureStream(15);
      const render = () => context.drawImage(qr, 0, 0);
      render();
      const timer = setInterval(render, 50);
      stream.getVideoTracks()[0].addEventListener("ended", () => clearInterval(timer), { once: true });
      return stream;
    } });
  }, image);
  let confirmed = false;
  const entry = {
    ...session, sessionId: 31, ticketName: "Gói tập thử", ticketKind: "PACKAGE", dayCount: 3,
    slotStart: session.ptSlotStart, slotEnd: session.ptSlotEnd,
  };
  await mockAccount(page, baseURL!, "ROLE_GYM_OPERATOR", {
    "/api/gym/verification-status": () => ({ verificationStatus: "APPROVED" }),
    "/api/gym/branches": () => [{ id: 3, name: "Chi nhánh thử", active: true }],
    "/api/gym/calendar": () => [{ date, sessions: [{ ...entry, checkedInAt: confirmed ? `${date}T17:00:00` : null }] }],
    "/api/gym/sessions/31/attendance/confirm-qr": ({ method, body }) => {
      expect(method).toBe("POST");
      expect(body).toEqual({ code });
      confirmed = true;
      return { ...session, checkedInAt: `${date}T17:00:00`, attendanceStatus: "PRESENT" };
    },
  });
  await page.goto("/gym/calendar");
  await page.getByRole("button").filter({ hasText: "Hội viên thử" }).click();
  await page.getByRole("button", { name: "Quét QR của học viên" }).click();
  const dialog = page.getByRole("dialog", { name: "Quét QR của học viên" });
  await dialog.getByRole("button", { name: "Quét QR của học viên" }).click();
  await expect(dialog.getByText("Đã đọc mã.", { exact: false })).toBeVisible();
  expect(confirmed).toBe(false);
  await dialog.getByRole("button", { name: "Xác nhận điểm danh" }).click();
  await expect(dialog).toHaveCount(0);
  expect(confirmed).toBe(true);
});

test("a checked-out PT session is available for review in My Reviews", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T19:00:00+07:00`));
  let reviewSubmitted = false;
  const checkedOut = { ...session, checkedOutAt: `${date}T17:45:00` };
  await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
    "/api/tickets/my": () => ({ content: [ticket], totalPages: 1 }),
    "/api/reviews/me": () => ({ content: [], totalPages: 1 }),
    "/api/sessions/my": () => [checkedOut],
    "/api/sessions/31/review": ({ method, body }) => {
      expect(method).toBe("POST");
      expect(body).toMatchObject({ rating: 5 });
      reviewSubmitted = true;
      return { id: 6, sessionId: 31 };
    },
  });
  await page.goto("/profile/reviews");
  await page.getByRole("button", { name: "Về huấn luyện viên" }).click();
  await page.getByRole("button", { name: "Đánh giá HLV" }).click();
  await page.getByRole("button", { name: "Chấm 5 trên 5 sao" }).click();
  await page.getByRole("button", { name: "Gửi đánh giá" }).click();
  await expect.poll(() => reviewSubmitted).toBe(true);
});

for (const [time, allowed] of [["05:00:00", true], ["05:01:00", false]] as const) {
  test(`a package is only editable within its booked date and observes the 12-hour boundary at ${time}`, async ({ page, baseURL }) => {
    await page.clock.setFixedTime(new Date(`${date}T${time}+07:00`));
    let changedBranch = false;
    await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
      "/api/tickets/my": () => ({ content: [ticket], totalPages: 1 }),
      "/api/sessions/my": () => [session],
      "/api/reviews/me": () => ({ content: [], totalPages: 1 }),
      "/api/marketplace/gyms/2/branches": () =>
        [{ id: 3, name: "Chi nhánh thử" }, { id: 4, name: "Chi nhánh B" }],
      "/api/sessions/31/reschedule-slots": () =>
        [{ ptProfileId: 5, ptName: "PT thử", startTime: "16:00:00", endTime: "16:45:00" }],
      "/api/sessions/31/date": ({ method, body }) => {
        expect(method).toBe("PUT");
        expect(body).toMatchObject({ date, branchId: 4, ptId: 5, slotStart: "16:00:00" });
        changedBranch = true;
        return { ...session, gymBranchId: 4, ptSlotStart: "16:00:00", ptSlotEnd: "16:45:00" };
      },
    });
    await page.goto(`/schedule?date=${date}&sessionId=${session.id}`);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Gói tập thử")).toBeVisible();
    const changeBranch = dialog.getByRole("button", { name: "Đổi chi nhánh", exact: true });
    if (allowed) {
      await changeBranch.click();
      await expect(dialog.getByText("Đổi chi nhánh", { exact: true })).toBeVisible();
      await expect(dialog.getByText("Vé nhiều ngày giữ nguyên ngày tập đã đặt.")).toBeVisible();
      await expect(dialog.getByLabel("Chọn ngày mới")).toHaveCount(0);
      await dialog.getByRole("combobox", { name: "Đổi chi nhánh" }).click();
      await page.getByRole("option", { name: "Chi nhánh B" }).click();
      await dialog.getByRole("combobox", { name: "Chọn giờ còn trống" }).click();
      await page.getByRole("option", { name: "16:00–16:45" }).click();
      await dialog.getByRole("button", { name: "Xác nhận dời" }).click();
      await expect.poll(() => changedBranch).toBe(true);
    } else {
      await expect(changeBranch).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: "Đổi khung giờ", exact: true })).toHaveCount(0);
      await expect(dialog.getByText(/ít nhất 12 giờ/)).toBeVisible();
    }
  });
}

test("a two-day ticket changes only the time with its current trainer and branch", async ({ page, baseURL }) => {
  const day = "2026-12-02";
  await page.clock.setFixedTime(new Date("2026-11-27T16:41:00+07:00"));
  const current = { ...session, sessionDate: day, gymBranchId: 77, gymBranchName: "Cơ sở ban đầu",
    ptProfileId: 72, ptName: "HLV ban đầu", ptSlotStart: "10:00:00", ptSlotEnd: "11:00:00" };
  const ownTicket = { ...ticket, gymBranchId: 77, gymBranchName: current.gymBranchName, dayCount: 2,
    scheduledDays: 2, minutesPerDay: 60, settlementStatus: "NONE", expiresAt: "2027-02-25T16:06:38" };
  await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
    "/api/tickets/my": () => ({ content: [ownTicket], totalPages: 1 }),
    "/api/sessions/my": () => [current],
    "/api/reviews/me": () => ({ content: [], totalPages: 1 }),
    "/api/marketplace/gyms/2/branches": () => [{ id: 77, name: current.gymBranchName }, { id: 78, name: "Cơ sở khác" }],
    "/api/sessions/31/reschedule-slots": () =>
      [{ ptProfileId: 72, ptName: current.ptName, startTime: "10:00:00", endTime: "11:00:00" },
       { ptProfileId: 72, ptName: current.ptName, startTime: "11:00:00", endTime: "12:00:00" }],
    "/api/sessions/31/date": ({ body }) => ({ ...current, ptSlotStart: (body as { slotStart: string }).slotStart, ptSlotEnd: "12:00:00" }),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/schedule?date=${day}&sessionId=31`);
  const dialog = page.getByRole("dialog");
  const originalBranchQuery = page.waitForRequest(request => request.url().includes("/sessions/31/reschedule-slots?"));
  await dialog.getByRole("button", { name: "Đổi chi nhánh", exact: true }).click();
  const query = new URL((await originalBranchQuery).url()).searchParams;
  expect(query.get("date")).toBe(day);
  expect(query.get("branchId")).toBeNull();
  await expect(dialog.getByRole("combobox", { name: "Đổi chi nhánh" })).toContainText(current.gymBranchName);
  await expect(dialog.getByRole("combobox", { name: "Chọn huấn luyện viên" })).toContainText(current.ptName);
  await dialog.getByRole("combobox", { name: "Chọn giờ còn trống" }).click();
  await expect(page.getByRole("option", { name: "10:00–11:00" })).toHaveCount(0);
  await page.getByRole("option", { name: "11:00–12:00" }).click();
  const put = page.waitForRequest(request=>request.method()==="PUT" && request.url().endsWith("/sessions/31/date"));
  await dialog.getByRole("button", { name: "Xác nhận dời" }).click();
  expect((await put).postDataJSON()).toEqual({ date: day, ptId: 72, slotStart: "11:00:00" });
  await expect(dialog).not.toBeVisible();
});

test("booking a package without choosing a trainer explicitly defers the trainer selection", async ({ page, baseURL }) => {
  const day = "2026-12-02";
  await page.clock.setFixedTime(new Date("2026-12-01T10:00:00+07:00"));
  let booked = false;
  const packageTicket = { ...ticket, dayCount: 2, scheduledDays: 0 };
  const pending = { ...session, sessionDate: day, ptProfileId: null, ptName: null,
    ptSlotStart: null, ptSlotEnd: null };
  await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
    "/api/tickets/my": () => ({ content: [{ ...packageTicket, scheduledDays: booked ? 2 : 0 }], totalPages: 1 }),
    "/api/sessions/my": () => booked ? [pending] : [],
    "/api/marketplace/gyms/2/branches": () => [{ id: 3, name: "Chi nhánh thử" }],
    "/api/tickets/42/schedule": ({ method, body }) => {
      expect(method).toBe("POST");
      expect(body).toEqual({ startDate: day, days: [] });
      booked = true;
      return { ...packageTicket, scheduledDays: 2 };
    },
  });
  await page.goto(`/schedule?date=${day}&ticketId=42&mode=book`);
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Chọn PT cho/ })).toBeVisible();
  await page.getByRole("button", { name: "Đặt ngày, chọn PT sau" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Chọn PT và giờ tập" })).toBeVisible();
});

test("a paid two-day package can add a trainer to an already booked day", async ({ page, baseURL }) => {
  const day = "2026-12-02";
  await page.clock.setFixedTime(new Date("2026-12-01T18:00:00+07:00"));
  const pending = { ...session, sessionDate: day, ptProfileId: null, ptName: null,
    ptSlotStart: null, ptSlotEnd: null };
  await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
    "/api/tickets/my": () => ({ content: [{ ...ticket, dayCount: 2, scheduledDays: 2, minutesPerDay: 60 }], totalPages: 1 }),
    "/api/sessions/my": () => [pending],
    "/api/reviews/me": () => ({ content: [], totalPages: 1 }),
    "/api/marketplace/gyms/2/branches": () => [{ id: 3, name: "Chi nhánh thử" }],
    "/api/pt-availability/grid": () =>
      [{ date: day, ptProfileId: 5, ptName: "PT thử", startTime: "11:00:00", endTime: "12:00:00" }],
    "/api/sessions/31/pt": ({ body }) => {
      const { ptId, slotStart } = body as { ptId: number; slotStart: string };
      return { ...pending, ptProfileId: ptId, ptName: "PT thử", ptSlotStart: slotStart, ptSlotEnd: "12:00:00" };
    },
  });
  await page.goto(`/schedule?date=${day}&sessionId=${pending.id}`);
  const details = page.getByRole("dialog");
  await expect(details.getByText("Gói tập thử")).toBeVisible();
  await expect(details.getByText("Chưa chọn PT", { exact: true })).toBeVisible();
  await expect(details.getByText("Buổi tự tập, không có PT")).toHaveCount(0);
  await details.getByRole("button", { name: "Chọn PT và giờ tập" }).click();
  await page.getByRole("button", { name: "11:00–12:00" }).click();
  const update = page.waitForRequest((request) =>
    request.method() === "PUT" && request.url().endsWith("/sessions/31/pt"));
  await details.getByRole("button", { name: "Xác nhận chọn PT" }).click();
  expect((await update).postDataJSON()).toEqual({ ptId: 5, slotStart: "11:00:00" });
  await expect(details).not.toBeVisible();
});

test("a multi-day session at a single branch still offers a time-slot change", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T04:00:00+07:00`));
  await mockAccount(page, baseURL!, "ROLE_CUSTOMER", {
    "/api/tickets/my": () => ({ content: [ticket], totalPages: 1 }),
    "/api/sessions/my": () => [session],
    "/api/reviews/me": () => ({ content: [], totalPages: 1 }),
    "/api/marketplace/gyms/2/branches": () => [{ id: 3, name: "Chi nhánh thử" }],
    "/api/sessions/31/reschedule-slots": () => [],
  });
  await page.goto(`/schedule?date=${date}&sessionId=${session.id}`);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Đổi khung giờ", exact: true }).click();
  await expect(dialog.getByText("Đổi khung giờ", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Đổi chi nhánh" })).toHaveCount(0);
});

test("a trainer can submit a busy request for a new day", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T10:00:00+07:00`));
  const requestedDate = "2026-11-29";
  let submitted = false;
  await mockAccount(page, baseURL!, "ROLE_PT", {
    "/api/pt/leave-requests": ({ method, body }) => {
      if (method === "POST") {
        expect(body).toMatchObject({ type: "BUSY", fromDate: requestedDate, toDate: requestedDate });
        submitted = true;
        return { id: 4, status: "PENDING" };
      }
      return { content: [], totalPages: 1 };
    },
  });
  await page.goto("/trainer/availability");
  await page.getByRole("button", { name: /Xin nghỉ \/ báo bận/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Loại", exact: true }).click();
  await page.getByRole("option", { name: "Bận việc riêng" }).click();
  await dialog.getByLabel("Từ ngày").fill(requestedDate);
  await expect(dialog.getByLabel("Đến ngày")).toHaveValue(requestedDate);
  await dialog.getByLabel("Lý do").fill("Có lịch hẹn gia đình");
  await dialog.getByRole("button", { name: "Gửi đơn" }).click();
  await expect.poll(() => submitted).toBe(true);
});

test("a short sick-leave reason submits only a rostered shift in the selected date range", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T10:00:00+07:00`));
  const requestedDate = "2026-11-30";
  const shifts = [
    { shiftId: 17, date: "2026-11-29", branchName: "Chi nhánh A", shiftName: "Ca chiều" },
    { shiftId: 18, date: requestedDate, branchName: "Chi nhánh B", shiftName: "Ca chiều" },
  ].map(shift => ({
    ...shift,
    branchId: 1,
    startTime: "16:00:00",
    endTime: "18:00:00",
    slotMinutes: 60,
    onLeave: false,
    bookedSessions: 0,
  }));
  let submitted = false;
  await mockAccount(page, baseURL!, "ROLE_PT", {
    "/api/pt/shifts": () => shifts,
    "/api/pt/leave-requests": ({ method, body }) => {
      if (method === "POST") {
        expect(body).toMatchObject({
          type: "SICK", scope: "SHIFT", fromDate: requestedDate, toDate: requestedDate,
          shiftIds: [18], reason: "Ốm",
        });
        submitted = true;
        return { id: 8, status: "PENDING" };
      }
      return { content: [], totalPages: 1 };
    },
  });
  await page.goto("/trainer/availability");
  await page.getByRole("button", { name: /Xin nghỉ \/ báo bận/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Từ ngày").fill(requestedDate);
  await dialog.getByRole("combobox", { name: "Loại", exact: true }).click();
  await page.getByRole("option", { name: "Ốm", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Phạm vi", exact: true }).click();
  await page.getByRole("option", { name: "Theo ca", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /Chi nhánh A/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: /Chi nhánh B.*Ca chiều/ }).click();
  const submit = dialog.getByRole("button", { name: "Gửi đơn" });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel("Lý do").fill("Ốm");
  await submit.click();
  await expect.poll(() => submitted).toBe(true);
});

test("trainer sessions leave attendance and acknowledgement available with no cancellation button", async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${date}T10:00:00+07:00`));
  await mockAccount(page, baseURL!, "ROLE_PT", { "/api/pt/sessions": () => [session] });
  await page.goto("/trainer/sessions");
  await expect(page.getByText("Hội viên thử", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xác nhận đã nhận lịch" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Hủy buổi dạy" })).toHaveCount(0);
});
