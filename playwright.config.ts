import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * One browser path (CH-16.R5; CH-08 re-scoped): `npm run test:e2e`, not part of `npm test`. It builds the
 * pages, then starts its own server in demo mode with zero keys on E2E_PORT (default 8126) and its own data
 * folder; the spec resets the demo data first. Once per machine: `npx playwright install chromium`.
 */
const port = Number(process.env.E2E_PORT ?? 8126);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL, locale: "en-IN", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    // `&&` runs in cmd.exe and sh alike; plain node reads no .env, so no key is ever used.
    command: "npm run build && node server/main.ts",
    url: `${baseURL}/readyz`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      PORT: String(port),
      DATA_DIR: join(tmpdir(), "dictora-e2e"),
      DEMO_MODE: "on",
      LLM_MODE: "rules",
      GEMINI_API_KEY: "",
      SPEECH_API_KEY: "",
      STT_PROVIDER: "browser",
      PUBLIC_URL: "",
      RAILWAY_PUBLIC_DOMAIN: "",
      LOG_LEVEL: "warn",
    },
  },
});
