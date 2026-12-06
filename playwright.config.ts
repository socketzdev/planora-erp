import { randomBytes, randomUUID } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { defineConfig, devices } from "@playwright/test"

const dbPath = join(tmpdir(), "planora-e2e-" + process.pid + "-" + randomUUID() + ".sqlite")
const origin = "http://127.0.0.1:5173"
const apiEnv = {
  NODE_ENV: "test",
  APP_ORIGIN: origin,
  AUTH_PORT: "8787",
  AUTH_HOST: "127.0.0.1",
  AUTH_DATABASE_PATH: dbPath,
  MFA_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  // Shared E2E server/user exceeds production API rate limits by design;
  // config.mjs only accepts this in NODE_ENV=test.
  API_RATE_LIMIT_DISABLED: "1",
}

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: "**/browser-compat.spec.ts",
  // Scrypt login (N=2^17) + Vite dev cold-transform of ~100 modules + the
  // recharts chunk make the Playwright defaults (45s/10s) too tight on a
  // cold start; the suite is slow but not hung.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  projects: [{ name: "chromium" }],
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/playwright-junit.xml" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: origin,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node tests/e2e/server.mjs",
      url: "http://127.0.0.1:8787/api/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: apiEnv,
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
      url: origin,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
