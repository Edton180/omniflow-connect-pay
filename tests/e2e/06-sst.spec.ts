/*
 * Segurança do Trabalho: abre cada tela do módulo com a demonstração (clínica com 3 empresas
 * atendidas, funcionários, médicos, ASO, EPI, CIPA, eSocial...) e passa por todas as abas.
 * Falha com erro de JavaScript, resposta 5xx (fixture) ou recusa 4xx da API numa tela que o
 * administrador pode abrir.
 */
import { test, expect, as, open } from "./fixtures";
import type { Page } from "@playwright/test";

/** Botões que abrem formulário: cada um precisa abrir a janela (e fechar sem salvar). */
const OPENERS = /^(Nov[oa]|Adicionar|Cadastrar|Registrar|Agendar|Lançar|Entregar|Criar|Editar)\b/i;
/** Estes fazem a ação direto, sem janela. */
const ACTIONS = new Set(["Nova conversa", "Adicionar exames comuns", "Lançar e avisar no WhatsApp", "Criar link", "Novo link"]);

async function tryOpeners(page: Page, path: string) {
  const failed: string[] = [];
  const buttons = page.locator("main").getByRole("button", { name: OPENERS });
  const names = [...new Set((await buttons.allInnerTexts()).map((t) => t.trim()).filter((t) => t && !ACTIONS.has(t) && !(path === "/sst/faturamento" && t === "Lançar")))];
  for (const name of names) {
    const btn = page.locator("main").getByRole("button", { name, exact: true }).first();
    if (!(await btn.isVisible().catch(() => false)) || !(await btn.isEnabled().catch(() => false))) continue;
    if (!(await btn.click({ timeout: 8_000 }).then(() => true).catch(() => false))) {
      failed.push(`${name} (não clicável)`);
      continue;
    }
    // Janela de cadastro ou menu de opções (ex.: Novo documento › PGR, PCMSO...)
    const dialog = page.getByRole("dialog").or(page.getByRole("menu")).last();
    if (!(await dialog.isVisible({ timeout: 5_000 }).catch(() => false))) {
      failed.push(name);
      continue;
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog").or(page.getByRole("menu"))).toHaveCount(0, { timeout: 5_000 });
  }
  return { names, failed };
}

export const SST_ROUTES = [
  "/sst", "/sst/empresas", "/sst/funcionarios", "/sst/profissionais", "/sst/matriz", "/sst/exames", "/sst/agenda",
  "/sst/afastamentos", "/sst/epi", "/sst/treinamentos", "/sst/cipa", "/sst/inspecoes", "/sst/psicossocial", "/sst/esocial",
  "/sst/portais", "/sst/indicadores", "/sst/faturamento", "/sst/integracao", "/clinica-sst",
];

function watch4xx(page: Page) {
  const refused: string[] = [];
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/") && r.status() >= 400 && r.status() < 500) refused.push(`HTTP ${r.status()} ${r.request().method()} ${path}`);
  });
  return refused;
}

/** Clica em cada aba visível da tela (e nas abas que aparecem dentro delas). */
async function visitTabs(page: Page, path = "", failed: string[] = []) {
  const seen = new Set<string>();
  for (let round = 0; round < 3; round++) {
    const tabs = page.getByRole("tab");
    const count = await tabs.count();
    let clicked = 0;
    for (let i = 0; i < count; i++) {
      const tab = tabs.nth(i);
      const name = (await tab.innerText().catch(() => "")).trim();
      if (!name || seen.has(name) || !(await tab.isVisible().catch(() => false))) continue;
      seen.add(name);
      await tab.click({ timeout: 10_000 });
      clicked++;
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
      const r = await tryOpeners(page, path);
      failed.push(...r.failed.map((f) => `${name} › ${f}`));
      if (process.env.SST_DEBUG && r.names.length) console.log(path, name, "botões", r.names.join(", "));
    }
    if (!clicked) break;
  }
  return seen.size;
}

test.describe("Segurança do Trabalho (administrador da empresa)", () => {
  as("tenantAdmin");
  for (const path of SST_ROUTES) {
    test(`abre ${path} e todas as abas`, async ({ page }) => {
      const refused = watch4xx(page);
      await open(page, path);
      const tabFailed: string[] = [];
      const n = await visitTabs(page, path, tabFailed);
      expect(tabFailed, `botões das abas que não abriram a janela em ${path}`).toEqual([]);
      await page.goto(path);
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
      const { names, failed } = await tryOpeners(page, path);
      if (process.env.SST_DEBUG) console.log(path, "botões", names.join(", "));
      expect(failed, `botões que não abriram a janela em ${path}`).toEqual([]);
      if (process.env.SST_DEBUG) console.log(path, n, (await page.locator('main').innerText()).slice(0, 120).replace(/\n/g, ' | '));
      expect(refused, `recusas da API em ${path}`).toEqual([]);
    });
  }

  test("ficha de cada empresa atendida abre com todas as abas", async ({ page }) => {
    test.setTimeout(300_000);
    const refused = watch4xx(page);
    await open(page, "/sst/empresas");
    const links = page.locator('a[href^="/sst/empresas/"]');
    await expect(links.first()).toBeVisible();
    const hrefs = [...new Set(await links.evaluateAll((els) => els.map((e) => e.getAttribute("href") as string)))];
    expect(hrefs.length).toBeGreaterThanOrEqual(3);
    for (const href of hrefs) {
      await open(page, href);
      const tabFailed: string[] = [];
      expect(await visitTabs(page, href, tabFailed), `abas em ${href}`).toBeGreaterThan(3);
      expect(tabFailed, `botões das abas em ${href}`).toEqual([]);
    }
    expect(refused).toEqual([]);
  });
});
