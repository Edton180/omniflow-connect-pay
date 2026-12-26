import { test, expect, as, open, api, select } from "./fixtures";
import { pixCode } from "../../src/lib/pixCode";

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

  test("mesa aberta pela tela lança o item com a observação", async ({ page }) => {
    await open(page, "/pdv/mesas");
    await page.getByRole("button", { name: /Abrir mesa ou comanda/ }).click();
    const numero = String(900 + Math.floor(Math.random() * 99));
    await page.locator("[role=dialog]").getByRole("textbox").first().fill(numero);
    await page.getByRole("button", { name: "Abrir", exact: true }).click();
    const mesa = page.locator("[role=dialog]").first();
    await expect(mesa.getByText(`Mesa ${numero}`)).toBeVisible();
    await mesa.getByPlaceholder("Observação para a cozinha (ex.: sem cebola, ao ponto)").fill("sem gelo");
    await mesa.getByPlaceholder("Buscar produto para lançar").fill("Vestido");
    await mesa.getByRole("button", { name: /Vestido midi azul/ }).first().click();
    await expect(mesa.getByText("sem gelo")).toBeVisible();
    const r = await api(page, "/functions/pdv", { action: "tabs" });
    expect(r.status).toBe(200);
    const aberta = (r.json.tabs as any[]).find((t) => t.number === numero);
    // O vestido não está marcado "Vai para a cozinha": entra direto como entregue e fica fora da fila
    expect(aberta.items[0]).toMatchObject({ notes: "sem gelo", kitchen_status: "delivered" });
    const fila = await api(page, "/functions/pdv", { action: "kitchen" });
    expect((fila.json.items as any[]).some((i) => i.number === numero)).toBe(false);
  });

  test("cardápio digital liga, mostra o QR da mesa e abre para o cliente", async ({ page }) => {
    await open(page, "/pdv/mesas");
    await page.getByRole("button", { name: /Cardápio QR/ }).click();
    const dialog = page.locator("[role=dialog]").first();
    const r = await api(page, "/functions/pdv", { action: "menu_settings_save", menu_enabled: true });
    expect(r.status).toBe(200);
    const token = r.json.menu.menu_token as string;
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Cardápio QR/ }).click();
    await expect(dialog.getByText("Mesa 1", { exact: true })).toBeVisible();
    await page.goto(`/cardapio/${token}?mesa=12`);
    await expect(page.getByText(/^Mesa 12/)).toBeVisible();
  });

  test("delivery registra o pedido pago na entrega e avança para o preparo", async ({ page }) => {
    await open(page, "/pdv/delivery");
    await page.getByRole("button", { name: /Novo pedido/ }).click();
    const dialog = page.locator("[role=dialog]").first();
    const cliente = `Cliente ${Date.now() % 100000}`;
    await dialog.getByLabel("Cliente").fill(cliente);
    await dialog.getByLabel("Endereço").fill("Rua das Flores, 100");
    await dialog.getByPlaceholder("Buscar produto").fill("Vestido");
    await dialog.getByRole("button", { name: /Vestido midi azul/ }).first().click();
    await dialog.getByRole("button", { name: "Registrar pedido" }).click();
    const card = page.locator("div.rounded-lg", { hasText: cliente });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Começar preparo" }).click();
    await expect(page.locator("div.rounded-xl", { hasText: "Em preparo" }).getByText(cliente)).toBeVisible();
  });

  test("Pix do caixa: código igual ao exemplo do Banco Central", async () => {
    expect(pixCode({ key: "123e4567-e12b-12d1-a456-426655440000", name: "Fulano de Tal", city: "BRASILIA" }))
      .toBe("00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D");
    expect(pixCode({ key: "a@b.com", name: "Padaria São João", city: "São Paulo", amount: 12.5 })).toContain("540512.50");
  });

  test("caixa avisa quando a internet cai", async ({ page }) => {
    await open(page, "/service-orders");
    await page.context().setOffline(true);
    await expect(page.getByText(/Sem internet\. O caixa continua vendendo/)).toBeVisible();
    await page.context().setOffline(false);
    await expect(page.getByText(/Sem internet\. O caixa continua vendendo/)).toBeHidden();
  });

  test("ordens de serviço e PDV abrem", async ({ page }) => {
    await open(page, "/service-orders");
    await expect(page.getByText("Venda 1002").first()).toBeVisible();
  });

  test("venda com item avulso que vira produto do estoque e paga em duas formas", async ({ page }) => {
    await open(page, "/service-orders");
    await page.getByRole("button", { name: /Nova venda/i }).first().click();
    await page.getByRole("button", { name: /Item avulso/ }).click();
    // Digitar no item avulso lista os produtos do estoque
    await page.keyboard.type("Vestido midi");
    await page.getByRole("option", { name: /Vestido midi azul/ }).first().click();
    await page.getByLabel("Quantidade do item 1").fill("2");
    // Item avulso de verdade: texto livre com preço digitado (vírgula aceita)
    await page.getByRole("button", { name: /Item avulso/ }).click();
    await page.keyboard.type("Ajuste de barra");
    await page.getByLabel("Preço do item 2").fill("15,50");
    await page.keyboard.press("F2");
    const pagamento = page.locator("[role=dialog]").last();
    await pagamento.getByLabel("Valor da próxima forma de pagamento").fill("50");
    await pagamento.getByRole("button", { name: /PIX \(Manual\)/ }).click();
    await pagamento.getByRole("button", { name: /Dinheiro/ }).click();
    await pagamento.getByRole("button", { name: /Fechar venda/ }).click();
    await expect(page.getByText(/Venda Nº \d+ registrada/).first()).toBeVisible();
    const ultima = await api(page, "/data", { table: "service_orders", op: "select", select: "*", order: [{ column: "order_number", ascending: false }], limit: 1 });
    const venda = (ultima.json?.data ?? ultima.json)[0];
    const formas = typeof venda.payment_details === "string" ? JSON.parse(venda.payment_details) : venda.payment_details;
    expect(formas.map((f: any) => f.method)).toEqual(["pix_manual", "cash"]);
    expect(formas[0].amount).toBe(50);
    expect(Math.round((formas[0].amount + formas[1].amount) * 100) / 100).toBe(Number(venda.total_value));
    const itens = await select(page, "service_order_items", [{ column: "service_order_id", op: "eq", value: venda.id }]);
    expect(itens.find((i) => i.description === "Vestido midi azul")?.product_id).toBeTruthy();
    expect(itens.find((i) => i.description === "Ajuste de barra")?.product_id ?? null).toBeNull();
  });

  test("ordem de serviço paga em duas formas e calcula o troco do dinheiro", async ({ page }) => {
    await open(page, "/service-orders");
    await page.getByRole("button", { name: /Nova OS/i }).first().click();
    await page.getByRole("button", { name: /Item avulso/ }).click();
    await page.keyboard.type("Vestido midi");
    await page.getByRole("option", { name: /Vestido midi azul/ }).first().click();
    await page.keyboard.press("F2");
    const pagamento = page.locator("[role=dialog]").last();
    await pagamento.getByLabel("Valor da próxima forma de pagamento").fill("20");
    await pagamento.getByRole("button", { name: /PIX \(Manual\)/ }).click();
    await pagamento.getByRole("button", { name: /Dinheiro/ }).click();
    await pagamento.getByLabel("Dinheiro recebido").fill("500");
    await expect(pagamento.getByText(/Troco: R\$/).first()).toBeVisible();
    await pagamento.getByRole("button", { name: /Fechar venda|Salvar/ }).click();
    // O comprovante sai com as duas formas e o troco
    await expect(page.getByText("TROCO", { exact: true })).toBeVisible();
    const ultima = await api(page, "/data", { table: "service_orders", op: "select", select: "*", order: [{ column: "order_number", ascending: false }], limit: 1 });
    const os = (ultima.json?.data ?? ultima.json)[0];
    const formas = typeof os.payment_details === "string" ? JSON.parse(os.payment_details) : os.payment_details;
    expect(formas.map((f: any) => f.method)).toEqual(["pix_manual", "cash"]);
    expect(formas[0].amount).toBe(20);
    expect(formas[1].received).toBe(500);
    expect(Math.round((formas[1].received - formas[1].amount) * 100) / 100).toBe(formas[1].change);
    expect(Math.round((formas[0].amount + formas[1].amount) * 100) / 100).toBe(Number(os.total_value));
  });

  test("maquininhas do PDV listam a maquininha da loja", async ({ page }) => {
    await open(page, "/service-orders");
    await page.locator("button[aria-haspopup=menu]", { hasText: "Configurar" }).click();
    await page.getByRole("menuitem", { name: /Maquininhas/ }).click();
    const dialog = page.locator("[role=dialog]").first();
    await expect(dialog.getByText("Maquininha do caixa 1")).toBeVisible();
    // A simulada avisa, na própria tela, que não movimenta dinheiro
    await expect(dialog.getByText(/não movimenta dinheiro/i)).toBeVisible();
  });

  test("conciliação mostra o que passou na maquininha", async ({ page }) => {
    await open(page, "/service-orders");
    await page.locator("button[aria-haspopup=menu]", { hasText: "Relatórios" }).click();
    await page.getByRole("menuitem", { name: /Conciliação/ }).click();
    const dialog = page.locator("[role=dialog]").first();
    await expect(dialog.getByText("Vendas aprovadas")).toBeVisible();
    await expect(dialog.getByText("Líquido a receber")).toBeVisible();
  });

  test("venda no cartão guarda NSU e autorização, e a nota aparece na venda", async ({ page }) => {
    await open(page, "/service-orders");
    const pagas = await select(page, "service_orders", [{ column: "order_number", op: "eq", value: "1002" }], 1);
    expect(pagas).toHaveLength(1);
    const pagamento = (typeof pagas[0].payment_details === "string" ? JSON.parse(pagas[0].payment_details) : pagas[0].payment_details)[0];
    expect(pagamento.tef_nsu).toBeTruthy();
    expect(pagamento.tef_authorization).toBeTruthy();
    const fiscal = typeof pagas[0].fiscal_data === "string" ? JSON.parse(pagas[0].fiscal_data) : pagas[0].fiscal_data;
    expect(fiscal.status).toBe("autorizado");
    await page.getByText("Venda 1002").first().click({ force: true });
    await expect(page.getByText("Autorizada").first()).toBeVisible();
  });

  test("não lê a maquininha de outra empresa", async ({ page }) => {
    await open(page, "/service-orders");
    const r = await api(page, "/functions/tef", { action: "terminals", tenant_id: "00000000-0000-0000-0000-000000000000" });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });

  test("a tela da nota oferece os modelos do provedor da empresa", async ({ page }) => {
    await open(page, "/service-orders");
    const r = await api(page, "/functions/pdv", { action: "fiscal_providers" });
    expect(r.status).toBe(200);
    const atual = (r.json.providers as any[]).find((p) => p.provider === r.json.provider);
    expect(atual?.models).toContain("nfce");
  });

  for (const path of ["/accounts-receivable", "/invoices", "/tenant/invoices", "/transactions", "/fiscal-reports", "/export-reports"]) {
    test(`financeiro: abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }
});
