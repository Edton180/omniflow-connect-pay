import { test, expect, as, open, api, select } from "./fixtures";

test.describe("canais (Admin da Empresa)", () => {
  as("tenantAdmin");

  test("lista os canais da demonstração", async ({ page }) => {
    await open(page, "/channels");
    await expect(page.getByText("WhatsApp Vendas").first()).toBeVisible();
    await expect(page.getByText("Chat do site").first()).toBeVisible();
  });

  test("abre a configuração de um canal", async ({ page }) => {
    await open(page, "/dashboard");
    const [channel] = await select(page, "channels", [{ column: "type", op: "eq", value: "webchat" }], 1);
    await open(page, `/channels/${channel.id}/config`);
  });

  test("configuração do canal fica salva: mensagem em branco, respostas desligadas e horário ligado", async ({ page }) => {
    await open(page, "/dashboard");
    const [channel] = await select(page, "channels", [{ column: "type", op: "eq", value: "webchat" }], 1);
    await open(page, `/channels/${channel.id}/config`);

    await page.locator("#greeting").fill("");
    await page.locator("#chatbot_active").click();
    await page.getByRole("button", { name: /Salvar/ }).first().click();
    await expect(page.getByText("Configurações do chatbot salvas com sucesso!")).toBeVisible();

    await page.getByRole("tab", { name: /Horários/ }).click();
    await page.locator("#business-hours-active").click();
    await page.getByRole("button", { name: "Salvar Horários" }).click();
    await expect(page.getByText("Horários salvos com sucesso!").first()).toBeVisible();

    await page.reload();
    await expect(page.locator("#greeting")).toHaveValue("");
    await expect(page.locator("#chatbot_active")).toHaveAttribute("aria-checked", "false");
    await page.getByRole("tab", { name: /Horários/ }).click();
    await expect(page.locator("#business-hours-active")).toHaveAttribute("aria-checked", "true");
  });

  test("instalação do chat do site", async ({ page }) => {
    await open(page, "/webchat-setup");
  });
});

test.describe("disparos em massa", () => {
  as("tenantAdmin");

  test("histórico mostra as campanhas e o andamento", async ({ page }) => {
    await open(page, "/broadcast");
    await page.getByRole("tab", { name: "Histórico" }).click();
    await expect(page.getByText("Coleção de verão").first()).toBeVisible();
  });

  test("status de uma campanha pela função do servidor", async ({ page }) => {
    await open(page, "/broadcast");
    const [campaign] = await select(page, "broadcast_campaigns", [], 1);
    const r = await api(page, "/functions/broadcast", { action: "status", id: campaign.id });
    expect(r.status).toBe(200);
    expect(r.json.campaign?.id ?? r.json.data?.campaign?.id).toBe(campaign.id);
  });

  test("mensagens agendadas abrem", async ({ page }) => {
    await open(page, "/scheduled-messages");
  });
});

test.describe("inteligência artificial", () => {
  as("tenantAdmin");

  test("agentes de IA e configurações do chatbot abrem", async ({ page }) => {
    await open(page, "/ai-agents");
    await open(page, "/chatbot-settings");
  });

  test("respostas rápidas da empresa", async ({ page }) => {
    await open(page, "/dashboard");
    const replies = await select(page, "quick_replies");
    expect(replies.map((r) => r.shortcut)).toContain("/pix");
  });
});

test.describe("integrações", () => {
  as("tenantAdmin");

  for (const path of ["/n8n-integration", "/typebot-integration", "/whatsapp-templates", "/whatsapp-flows", "/api-tokens"]) {
    test(`abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }
});
