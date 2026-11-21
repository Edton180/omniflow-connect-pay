/*
 * Base de todos os testes: falha se a página lançar erro de JavaScript (pageerror) ou se
 * qualquer chamada à API (/api/...) ou ao motor (/go-webhooks/...) responder 500 ou mais.
 */
import { test as base, expect, type Page } from "@playwright/test";
import { type Role, authFile } from "./users";

type Problems = { list: string[] };

export const test = base.extend<{ problems: Problems; guard: void }>({
  problems: async ({}, use) => {
    await use({ list: [] });
  },
  guard: [
    async ({ page, problems }, use) => {
      page.on("pageerror", (e) => problems.list.push(`pageerror: ${e.message.split("\n")[0]}`));
      page.on("response", (r) => {
        const path = new URL(r.url()).pathname;
        if ((path.startsWith("/api/") || path.startsWith("/go-webhooks/")) && r.status() >= 500) {
          problems.list.push(`HTTP ${r.status()} ${r.request().method()} ${path}`);
        }
      });
      await use();
      expect(problems.list, "erros de página ou respostas 5xx durante o teste").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Usa a sessão gravada do perfil em todo o arquivo de teste. */
export const as = (role: Role) => test.use({ storageState: authFile(role) });

/** Abre a rota e espera a tela assentar (sem ficar na tela de login nem em branco). */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  await expect(page).not.toHaveURL(/\/auth(\?|$)/);
  await expect(page.locator("body")).not.toBeEmpty();
  const text = (await page.locator("body").innerText()).trim();
  expect(text.length, `a tela ${path} ficou em branco`).toBeGreaterThan(20);
}
