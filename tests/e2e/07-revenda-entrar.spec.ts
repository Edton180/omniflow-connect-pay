import { test, expect, as, open, select } from "./fixtures";
import { USERS } from "./users";

async function login(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/auth");
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 30_000 });
}

/** Painel de um parceiro aberto pelo super admin em Revenda › Abrir painel. */
async function openPartnerPanel(page: import("@playwright/test").Page) {
  await open(page, "/admin/revenda");
  const partners = (await select(page, "tenants")).filter((t: { is_partner?: boolean }) => t.is_partner);
  expect(partners.length).toBeGreaterThan(0);
  await open(page, `/partner/clients?parceiro=${partners[0].id}`);
  await expect(page.getByRole("button", { name: "Entrar", exact: true }).first()).toBeVisible();
}

test.describe("revenda: clientes de um parceiro (Super Admin)", () => {
  as("superAdmin");

  test("os outros botões do cartão e as abas respondem", async ({ page }) => {
    await openPartnerPanel(page);
    const card = page.locator("div.rounded-lg.border").filter({ has: page.getByRole("button", { name: "Entrar", exact: true }) }).last();

    await card.getByRole("button", { name: "Plano" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await card.getByRole("button", { name: "Suspender" }).click();
    await expect(card.getByText("Suspenso")).toBeVisible();
    await card.getByRole("button", { name: "Reativar" }).click();
    await expect(card.getByText("Ativo")).toBeVisible();

    await card.getByRole("button", { name: "Aplicar minha marca" }).click();
    await expect(page.getByText("Não deu certo")).toHaveCount(0);

    for (const tab of ["Planos e preços", "Faturas", "Carteira", "Clientes"]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("data-state", "active");
    }
  });
});

test.describe("revenda: entrar no cliente (sessão própria, para não trocar a sessão gravada)", () => {
  test("Entrar abre a empresa do cliente como o administrador dela", async ({ page }) => {
    await login(page, USERS.superAdmin.email, USERS.superAdmin.password);
    await openPartnerPanel(page);
    await page.getByRole("button", { name: "Entrar", exact: true }).first().click();
    await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Voltar ao super admin" })).toBeVisible();
    await expect(page.getByText("Painel Super Admin")).toHaveCount(0);
    await page.getByRole("button", { name: "Voltar ao super admin" }).click();
    await expect(page.getByRole("button", { name: "Voltar ao super admin" })).toHaveCount(0, { timeout: 20_000 });
  });

  test("Entrar troca para a empresa do cliente e Voltar retorna", async ({ page }) => {
    await login(page, "parceiro@demo.omniflow", "demo12345");
    await open(page, "/partner/clients");
    await page.getByRole("button", { name: "Entrar", exact: true }).first().click();
    await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Voltar para minha empresa" })).toBeVisible();
    await page.getByRole("button", { name: "Voltar para minha empresa" }).click();
    await page.waitForURL(/\/partner\/clients/, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Voltar para minha empresa" })).toHaveCount(0);
  });
});
