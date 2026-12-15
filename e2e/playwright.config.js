// Playwright settings. FIXRIGHT_ENV=local runs against the local dev servers
// (bash scripts/dev-all.sh); the default runs against the deployed sites.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 240000,
  expect: {timeout: 30000},
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    headless: true,
    viewport: {width: 1280, height: 900},
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {name: "chromium", use: {browserName: "chromium"}},
    {name: "firefox", use: {browserName: "firefox"}, testMatch: /(pages|errors)\.spec\.js/},
  ],
});
