/*
 * OmniFlow - testes de ponta a ponta (Playwright).
 *
 *   npm run build          # a interface servida pelo Laravel (public/build)
 *   npm run test:e2e       # cria o banco de testes, sobe o php artisan serve e roda tests/e2e
 *
 * Banco: E2E_DB_DATABASE (padrão omniflow_e2e) no MySQL do .env. É apagado e recriado a cada rodada.
 */
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 8010);
const BASE_URL = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;

// O mesmo ambiente vale para o preparo (global-setup) e para o servidor
export const e2eEnv: Record<string, string> = {
  APP_ENV: "local",
  APP_DEBUG: "false",
  APP_URL: BASE_URL,
  DB_DATABASE: process.env.E2E_DB_DATABASE || "omniflow_e2e",
  SESSION_DRIVER: "file",
  SESSION_SECURE_COOKIE: "false",
  CACHE_STORE: "file",
  QUEUE_CONNECTION: "database",
  MAIL_MAILER: "array",
  LOG_CHANNEL: "single",
  OMNIFLOW_ENGINE_ENABLED: process.env.OMNIFLOW_ENGINE_ENABLED || "false",
  EVOLUTION_GO_ENABLED: "false",
  WHATSAPP_BOB_ENABLED: "false",
  // A suíte inteira usa poucos logins em paralelo; o limite por usuário de produção dava 429 no meio da rodada
  API_RATE_LIMIT: "100000",
};
Object.entries(e2eEnv).forEach(([k, v]) => {
  if (process.env[k] === undefined) process.env[k] = v;
});

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: BASE_URL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `php artisan serve --host=127.0.0.1 --port=${PORT} --no-reload`,
        url: `${BASE_URL}/up`,
        env: { ...e2eEnv, ...Object.fromEntries(Object.keys(e2eEnv).map((k) => [k, process.env[k] as string])) },
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
