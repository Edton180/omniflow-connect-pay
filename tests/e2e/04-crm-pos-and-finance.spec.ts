import { test, expect, as, open, api, select } from "./fixtures";

test.describe("CRM e contatos (Atendente)", () => {
  as("agent");

  test("funil de vendas com as colunas da demonstração", async ({ page }) => {
    await open(page, "/crm");
    await expect(page.getByText("Em negociação").first()).toBeVisible();
  });

  test("cria, encontra e apaga um contato", async ({ page }) => {
    await open(page, "/contacts");
    const [any] = await select(page, "contacts", [], 1);
    const name = `Contato E2E ${Date.now()}`;
    const created = await api(page, "/data", {
      table: "contacts", op: "insert", select: "*", single: true,
      values: { tenant_id: any.tenant_id, name, phone: `5511${String(Date.now()).slice(-9)}` },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    await page.reload();
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const found = await select(page, "contacts", [{ column: "name", op: "eq", value: name }]);
    expect(found).toHaveLength(1);
    const del = await api(page, "/data", { table: "contacts", op: "delete", filters: [{ column: "id", op: "eq", value: found[0].id }] });
    expect(del.status).toBe(200);
  });

  test("não grava contato em outra empresa", async ({ page }) => {
    await open(page, "/contacts");
    const r = await api(page, "/data", {
      table: "contacts", op: "insert", values: { tenant_id: "00000000-0000-0000-0000-000000000000", name: "Invasor", phone: "5511000000000" },
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });

  test("agenda e tarefas abrem", async ({ page }) => {
    await open(page, "/calendar");
    // A semana mostrada depende do dia em que o teste roda: confere os compromissos pela API
    const appointments = await select(page, "appointments");
    expect(appointments.map((a) => a.title)).toContain("Reunião com fornecedor");
    await open(page, "/tasks");
  });
});

test.describe("PDV, catálogo e financeiro (Admin da Empresa)", () => {
  as("tenantAdmin");

  test("catálogo mostra os produtos e o estoque", async ({ page }) => {
    await open(page, "/products");
    await expect(page.getByText("Vestido midi azul").first()).toBeVisible();
  });

  test("ordens de serviço e PDV abrem", async ({ page }) => {
    await open(page, "/service-orders");
  });

  for (const path of ["/accounts-receivable", "/invoices", "/tenant/invoices", "/transactions", "/fiscal-reports", "/export-reports"]) {
    test(`financeiro: abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }
});
