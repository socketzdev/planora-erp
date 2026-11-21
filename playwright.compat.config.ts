import { defineConfig, devices } from "@playwright/test"
import main from "./playwright.config"

export default defineConfig({
  ...main,
  testIgnore: [],
  testMatch: "**/browser-compat.spec.ts",
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"] } },
    { name: "chromium-mobile", use: { ...devices["Pixel 7"] } },
    { name: "webkit-iphone", use: { ...devices["iPhone 15"] } },
  ],
  reporter: process.env.CI
    ? [["list"], ["junit", { outputFile: "test-results/compat-junit.xml" }]]
    : "list",
})
