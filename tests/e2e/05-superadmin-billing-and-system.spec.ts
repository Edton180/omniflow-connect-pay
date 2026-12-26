import { test, expect, as, open, api, select } from "./fixtures";

test.describe("empresas e cobrança (Super Admin)", () => {
  as("superAdmin");

  test("lista as empresas da demonstração", async ({ page }) => {
    await open(page, "/admin/tenants");
    await expect(page.getByText("Bella Moda Atacado").first()).toBeVisible();
    const tenants = await select(page, "tenants");
    expect(tenants.length).toBeGreaterThan(1);
  });

  for (const path of ["/admin/revenue", "/admin/invoices", "/payments", "/admin/payment-proofs", "/financial-reports"]) {
    test(`cobrança: abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }

  test("webhook de pagamento sem assinatura é recusado (sem 500)", async ({ request }) => {
    for (const gateway of ["asaas", "mercadopago", "stripe", "paypal", "pagbank", "pagarme", "efi", "openpix", "cryptomus", "cakto"]) {
      const r = await request.post(`/api/webhooks/pagamentos/${gateway}`, { data: { event: "PAYMENT_RECEIVED", id: "falso" } });
      expect(r.status(), `gateway ${gateway}`).toBeLessThan(500);
    }
  });

  test("webhook de canal com segredo errado é recusado", async ({ request }) => {
    const r = await request.post(`/api/webhooks/canais/00000000-0000-0000-0000-000000000000/${"a".repeat(32)}`, { data: { x: 1 } });
    expect(r.status()).toBeGreaterThanOrEqual(400);
    expect(r.status()).toBeLessThan(500);
  });
});

test.describe("sistema (Super Admin)", () => {
  as("superAdmin");

  test("saúde do sistema responde", async ({ page }) => {
    await open(page, "/admin/saude");
  });

  for (const path of ["/admin/settings", "/admin/ai-config", "/admin/backup", "/admin/atualizacao", "/admin/dominios", "/admin/whatsapp-bob", "/admin/evolution-go", "/audit-logs", "/admin/users"]) {
    test(`abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }

  test("rotas internas do motor recusam chamada sem assinatura", async ({ page }) => {
    await open(page, "/admin/saude");
    const r = await api(page, "/engine/campaigns/active", {});
    expect(r.status).toBe(401);
  });

  test("Admin da Empresa não lê empresas de outros", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: "tests/e2e/.auth/tenantAdmin.json" });
    const page = await ctx.newPage();
    await open(page, "/dashboard");
    const tenants = await select(page, "tenants");
    expect(tenants.length).toBeLessThanOrEqual(1);
    await ctx.close();
  });
});

test.describe("empresa guardada no navegador (Super Admin)", () => {
  as("superAdmin");

  test("empresa apagada ou de outro banco não quebra Configurações da empresa", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("omniflow_sa_tenant", "00000000-0000-4000-8000-000000000000"));
    await open(page, "/tenant/settings");
    await expect(page.getByRole("heading", { name: "Configurações da Empresa" })).toBeVisible();
    await expect(page.getByText("Algo deu errado")).toHaveCount(0);
  });
});
