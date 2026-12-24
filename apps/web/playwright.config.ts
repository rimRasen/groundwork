import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the real API (with the database) and the Vite dev server.
// Start the database first: `docker compose up -d --wait db && pnpm db:migrate`.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:5173", trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @groundwork/api start",
      // Saved answers only, whatever .env says: a browser test never asks a real model.
      env: { LLM_MODE: "replay" },
      url: "http://localhost:8000/health",
      reuseExistingServer: !process.env.CI,
      cwd: "../..",
    },
    {
      command: "pnpm --filter @groundwork/web dev",
      url: "http://localhost:5173",
      reuseExistingServer: !process.env.CI,
      cwd: "../..",
    },
  ],
});
