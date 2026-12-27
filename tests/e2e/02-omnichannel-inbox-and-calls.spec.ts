import { test, expect, as, open, api, select } from "./fixtures";

test.describe("caixa de entrada omnichannel (Atendente)", () => {
  as("agent");

  test("lista os atendimentos da empresa com as conversas", async ({ page }) => {
    await open(page, "/tickets");
    await expect(page.getByText("Ana Carolina Souza").first()).toBeVisible();
    const tickets = await select(page, "tickets");
    expect(tickets.length).toBeGreaterThan(0);
    // Só atendimentos da própria empresa
    expect(new Set(tickets.map((t) => t.tenant_id)).size).toBe(1);
  });

  test("abre um atendimento e mostra o histórico", async ({ page }) => {
    await open(page, "/dashboard");
    const [ticket] = await select(page, "tickets", [{ column: "status", op: "eq", value: "open" }], 1);
    expect(ticket, "há atendimento aberto na demonstração").toBeTruthy();
    await open(page, `/tickets/${ticket.id}`);
    const messages = await select(page, "messages", [{ column: "ticket_id", op: "eq", value: ticket.id }]);
    expect(messages.length).toBeGreaterThan(0);
    await expect(page.getByText(messages[0].content, { exact: false }).first()).toBeVisible();
  });

  test("Espiar abre a conversa aguardando sem assumir e permite aceitar dali", async ({ page }) => {
    await open(page, "/view-tickets");
    const waiting = (await select(page, "tickets", [{ column: "status", op: "eq", value: "pending" }])).filter((t) => !t.assigned_to);
    expect(waiting.length, "há atendimento aguardando na demonstração").toBeGreaterThan(0);
    await page.getByRole("button", { name: "Espiar" }).first().click();
    await expect(page.getByTestId("espiando")).toBeVisible();
    const still = (await select(page, "tickets", [{ column: "status", op: "eq", value: "pending" }])).filter((t) => !t.assigned_to);
    expect(still.length, "espiar não assume o atendimento").toBe(waiting.length);
    await page.getByTestId("espiando").getByRole("button", { name: "Aceitar" }).click();
    await expect(page.getByTestId("espiando")).toBeHidden();
    const mine = (await select(page, "tickets", [{ column: "status", op: "eq", value: "pending" }])).filter((t) => !t.assigned_to);
    expect(mine.length).toBe(waiting.length - 1);
  });

  test("quadro kanban de atendimentos carrega", async ({ page }) => {
    await open(page, "/ticket-kanban");
  });

  test("tempo real: sem o motor em Go a tela usa a consulta periódica", async ({ page }) => {
    await open(page, "/dashboard");
    const info = await api(page, "/realtime/token");
    expect(info.status).toBe(200);
    if (process.env.OMNIFLOW_ENGINE_ENABLED !== "true") {
      expect(info.json).toEqual({ enabled: false, mode: "polling" });
    } else {
      expect(info.json.mode).toBe("websocket");
      expect(info.json.token).toBeTruthy();
    }
    const first = await api(page, "/realtime?since=0&tables=tickets,messages");
    expect(first.status).toBe(200);
    expect(typeof first.json.cursor).toBe("number");
  });

  test("chat interno abre", async ({ page }) => {
    await open(page, "/internal-chat");
  });
});

test.describe("chamadas de voz e vídeo", () => {
  as("agent");

  test("tela de chamadas e servidores ICE respondem sem erro", async ({ page }) => {
    await open(page, "/calls");
    const channels = await api(page, "/calls/channels");
    expect(channels.status).toBe(200);
    const ice = await api(page, "/calls/ice-servers");
    expect(ice.status).toBeLessThan(500);
  });

  test("chamada para canal inexistente é recusada com mensagem (sem 500)", async ({ page }) => {
    await open(page, "/calls");
    const r = await api(page, "/calls/start", { channel_id: "00000000-0000-0000-0000-000000000000", number: "5511999999999", video: false, sdp: "v=0" });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });
});
