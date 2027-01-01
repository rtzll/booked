import { defineConfig, devices } from "@playwright/test"

const baseURL = "http://127.0.0.1:4196"

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.e2e.ts",
  // Leave room for other work on a shared machine.
  workers: process.env.CI ? undefined : 2,
  use: { baseURL, reducedMotion: "reduce", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--mute-audio"] } } },
    { name: "mobile", use: devices["iPhone 13"] },
  ],
  webServer: {
    command: "bun run build && bun run preview --host 127.0.0.1 --port 4196 --strictPort",
    url: baseURL,
  },
})
