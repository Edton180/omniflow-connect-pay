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

/** Chama a API como a tela chama: mesma sessão, cookie e token CSRF. */
export async function api(page: Page, path: string, body?: unknown, method = body === undefined ? "GET" : "POST") {
  return page.evaluate(
    async ({ path, body, method }) => {
      const m = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
      const r = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-XSRF-TOKEN": m ? decodeURIComponent(m[1]) : "",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let json: any = null;
      try {
        json = await r.json();
      } catch {
        /* sem corpo */
      }
      return { status: r.status, json };
    },
    { path, body, method },
  );
}

/** Lê uma tabela pela API de dados (com as regras de acesso do perfil logado). */
export async function select(page: Page, table: string, filters: { column: string; op: string; value: unknown }[] = [], limit = 50) {
  const r = await api(page, "/data", { table, op: "select", select: "*", filters, limit });
  expect(r.status, `select ${table}`).toBe(200);
  return (r.json?.data ?? r.json) as any[];
}
