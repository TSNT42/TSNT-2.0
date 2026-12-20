import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests-browser",
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173/games/cache-cache/",
    browserName: "chromium",
    headless: true,
  },
  webServer: {
    command: "python3 -m http.server 4173 --directory ../..",
    url: "http://127.0.0.1:4173/games/cache-cache/",
    reuseExistingServer: !process.env.CI,
    timeout: 15000,
  },
});
