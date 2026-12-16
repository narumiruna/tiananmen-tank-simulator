import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.pw.ts",
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: "http://127.0.0.1:5174",
    // Keep the CSS viewports intact, but shade a quarter as many pixels in software.
    deviceScaleFactor: 0.5,
    // On macOS the headless shell rejects even a trusted pointer-lock request.
    channel: process.platform === "darwin" ? "chromium" : undefined,
    actionTimeout: 45_000,
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5174 --strictPort --bypass-lock --mode test",
    url: "http://127.0.0.1:5174",
  },
})
