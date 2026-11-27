import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://postgres@localhost:54329/sb_e2e";

export const testEnv = {
  DATABASE_URL: DB,
  AUTH_MODE: "test",
  ALLOW_TEST_AUTH: "1",
  TEST_AUTH_SECRET: "e2e-test-secret-0123456789",
  TEST_OWNER_ID: "11111111-1111-4111-8111-111111111111",
  TEST_OWNER_EMAIL: "owner@example.test",
  TEST_OWNER_PASSWORD: "correct horse battery staple",
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:9",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "not-used-in-test-mode",
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    // Optional: reuse a preinstalled Chromium (e.g. PW_CHROMIUM_PATH=/opt/pw-browsers/chromium).
    ...(process.env.PW_CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } }, testIgnore: /responsive\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: process.env.E2E_SERVER_CMD ?? `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: testEnv,
  },
});
