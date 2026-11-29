import { loadEnvConfig } from "@next/env"
import { defineConfig, devices } from "@playwright/test"

// Same env files as the app (.env.local), so live tests can reach Supabase.
loadEnvConfig(process.cwd())

const PORT = Number(process.env.PORT ?? 3100)

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testIgnore: /live-.*\.spec\.ts/ },
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Always build and serve the current code: a reused server can silently test a stale build.
    reuseExistingServer: false,
    timeout: 240_000,
  },
})
