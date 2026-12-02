import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4173";

export default defineConfig({
  testMatch: "tests/browser/*.e2e.ts",
  timeout: 45_000,
  use: { baseURL, browserName: "chromium" },
  webServer: {
    command: "bun run start --hostname 127.0.0.1 --port 4173",
    url: `${baseURL}/api/health`,
  },
});
