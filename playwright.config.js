// Frontend end-to-end tests (ADR-0024). Dev dependency only; never part of the production image.
import { defineConfig, devices } from "@playwright/test";

const port = process.env.E2E_PORT || "3100";
// The core waits for the audio clock, which stands still while the machine's sound device sleeps.
const launchOptions = { args: ["--disable-audio-output"] };

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.mjs",
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure", storageState: ".e2e-data/state.json" },
  webServer: {
    command: "node e2e/server.mjs",
    url: `http://localhost:${port}/healthz`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { E2E_PORT: port },
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, launchOptions } },
    { name: "iphone-webkit", use: { ...devices["iPhone 13"] } },
    { name: "pixel-chromium", use: { ...devices["Pixel 7"], launchOptions } },
  ],
});
