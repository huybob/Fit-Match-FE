import { defineConfig } from "@playwright/test";

/**
 * Cấu hình Playwright E2E.
 *
 * - Project mặc định `chromium`: chạy các spec dùng API giả (độc lập, không cần
 *   backend 8090 hay DB). Bỏ qua `a0-setup.spec.ts`.
 * - Project `live-setup`: chạy `a0-setup.spec.ts` khi cần dựng dữ liệu nền lên
 *   backend test thật (`npx playwright test --project=live-setup`).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["line"]],
  use: {
    baseURL: process.env.E2E_WEB_URL ?? "http://localhost:3100",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    locale: "vi-VN",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: ["**/a0-setup.spec.ts"],
      use: { browserName: "chromium" },
    },
    {
      name: "live-setup",
      testMatch: ["**/a0-setup.spec.ts"],
      use: { browserName: "chromium" },
    },
  ],
});
