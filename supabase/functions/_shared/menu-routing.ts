interface MenuRoutingContext {
  supabaseAdmin: any;
  channelId: string;
  tenantId: string;
  ticketId: string;
  contactId: string;
  messageContent: string;
  isNewTicket: boolean;
  senderDisplayName?: string;
  sendMessage: (message: string) => Promise<void>;
}


function isUuid(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function normalizeChoice(input: string): string {
  return (input || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u20E3]/g, "")
    .replace(/[^\p{L}\p{N}\s._-]/gu, "")
    .trim()
    .toLowerCase();
}

function normalizeTextValue(input: unknown): string {
  if (typeof input !== "string") return "";
  const value = input.trim();
  if (!value) return "";

  const lowered = value.toLowerCase();
  if (lowered === "undefined" || lowered === "null") return "";

  return value;
}

function normalizeActionType(actionType: string | null | undefined): string {
  const normalized = normalizeChoice(actionType || "");
  const aliases: Record<string, string> = {
    queue: "forward_to_queue",
    assistant: "assistant_gpt",
    message: "send_message",
    file: "send_file",
    webhook: "send_message",
  };

  return aliases[normalized] || normalized;
}

function parseIncomingChoice(rawChoice: string): string[] {
  const choice = normalizeChoice(rawChoice);
  if (!choice) return [];

  const numericPrefix = choice.match(/(\d+)/)?.[1];
  const normalizedChoices = [choice];
  if (numericPrefix && numericPrefix !== choice) {
    normalizedChoices.push(normalizeChoice(numericPrefix));
  }

  return Array.from(new Set(normalizedChoices));
}

function interpolateQueueRoutingMessage(template: string, queueName: string): string {
  return template.replace(/\{queue_name\}/g, () => queueName);
}

function getResolvedOptionLabel(item: any, fallbackMap: Record<string, string>): string {
  const directLabel = normalizeTextValue(item.option_label || item.label || item.name);
  if (directLabel) return directLabel;

  if (item.target_id) {
    const mappedLabel = normalizeTextValue(fallbackMap[item.target_id]);
    if (mappedLabel) return mappedLabel;
  }

  return "Opção";
}

async function buildMenuText(supabaseAdmin: any, menu: any): Promise<string> {
  const items = (menu.menu_items || [])
    .filter((item: any) => item.is_active !== false)
    .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));

  const fallbackMap: Record<string, string> = {};
  const queueTargetIds = Array.from(new Set(
    items
      .filter((item: any) => normalizeActionType(item.action_type) === "forward_to_queue" && item.target_id)
      .map((item: any) => item.target_id),
  ));

  if (queueTargetIds.length > 0) {
    const { data: queues } = await supabaseAdmin
      .from("queues")
      .select("id, name")
      .in("id", queueTargetIds);

    for (const queue of queues || []) {
      const queueName = normalizeTextValue(queue.name);
      if (queue.id && queueName) {
        fallbackMap[queue.id] = queueName;
      }
    }
  }

  console.log(`[menu-routing] buildMenuText: ${items.length} items, labels: ${JSON.stringify(items.map((i: any) => ({ key: i.option_key, label: i.option_label, name: i.name })))}`);

  const body = items
    .map((item: any) => {
      const optionKey = item.option_key ?? "-";
      const optionLabel = getResolvedOptionLabel(item, fallbackMap);
      return `${optionKey}. ${optionLabel}`;
    })
    .join("\n");

  return body ? `📋 Escolha uma opção:\n\n${body}` : "";
}

async function getActiveMenu(supabaseAdmin: any, channelId: string, menuId?: string | null) {
  let query = supabaseAdmin
    .from("channel_menus")
    .select("*, menu_items(*)")
    .eq("channel_id", channelId)
    .eq("is_active", true);

  if (menuId) {
    query = query.eq("id", menuId);
  } else {
    query = query.order("level", { ascending: true }).order("position", { ascending: true }).limit(1);
  }

  const { data } = await query.maybeSingle();
  return data;
}

async function upsertConversationMetadata(
  supabaseAdmin: any,
  payload: Record<string, any>,
  ticketId: string,
) {
  const { data: current, error: selectError } = await supabaseAdmin
    .from("conversation_metadata")
    .select("id")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (selectError) console.error("[menu-routing] metadata select error:", selectError);

  if (current?.id) {
    const { error } = await supabaseAdmin
      .from("conversation_metadata")
      .update(payload)
      .eq("id", current.id);
    if (error) console.error("[menu-routing] metadata update error:", error);
  } else {
    const { error } = await supabaseAdmin
      .from("conversation_metadata")
      .insert({
        ...payload,
        ticket_id: ticketId,
      });
    if (error) console.error("[menu-routing] metadata insert error:", error);
  }
}

export async function processMenuRouting(context: MenuRoutingContext): Promise<boolean> {
  const {
    supabaseAdmin,
    channelId,
    ticketId,
    contactId,
    messageContent,
    isNewTicket,
    sendMessage,
    senderDisplayName,
  } = context;

  const incomingChoices = parseIncomingChoice(messageContent);
  const { data: metadata } = await supabaseAdmin
    .from("conversation_metadata")
    .select("*")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const activeMenu = await getActiveMenu(supabaseAdmin, channelId, metadata?.menu_id || null);

  if (!activeMenu) {
    return false;
  }

  const menuText = await buildMenuText(supabaseAdmin, activeMenu);

  if (isNewTicket) {
    if (activeMenu.greeting_message) {
      const personalizedGreeting = senderDisplayName
        ? activeMenu.greeting_message.replace("{name}", senderDisplayName)
        : activeMenu.greeting_message;
      await sendMessage(`✨ ${personalizedGreeting}`);
    }

    if (menuText) {
      await sendMessage(menuText);
    }

    await upsertConversationMetadata(
      supabaseAdmin,
      {
        channel_id: channelId,
        contact_id: contactId,
        menu_id: activeMenu.id,
        conversation_state: "in_menu",
      },
      ticketId,
    );

    return true;
  }

  if (incomingChoices.length === 0) return false;

  const menuItems = (activeMenu.menu_items || [])
    .filter((item: any) => item.is_active !== false)
    .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));

  const selectedItem = menuItems.find((item: any) => {
    const key = normalizeChoice(item.option_key);
    const label = normalizeChoice(normalizeTextValue(item.option_label || item.label || item.name));
    return incomingChoices.includes(key) || incomingChoices.includes(label);
  });

  if (!selectedItem) {
    return false;
  }

  const actionType = normalizeActionType(selectedItem.action_type);

  await upsertConversationMetadata(
    supabaseAdmin,
    {
      channel_id: channelId,
      contact_id: contactId,
      menu_id: activeMenu.id,
      menu_item_id: selectedItem.id,
      user_choice: messageContent,
      routed_via: "menu",
    },
    ticketId,
  );

  if (actionType === "forward_to_queue" && selectedItem.target_id) {
    if (!isUuid(selectedItem.target_id)) {
      await sendMessage("❌ Fila inválida. Tente novamente.");
      return true;
    }

    const { data: queue } = await supabaseAdmin
      .from("queues")
      .select("id, name, routing_message, is_active")
      .eq("id", selectedItem.target_id)
      .maybeSingle();

    if (!queue?.id || queue.is_active === false) {
      await sendMessage("⚠️ Esta fila está indisponível no momento. Escolha outra opção.");
      return true;
    }

    if (queue?.id) {
      console.log("[menu-routing] forward_to_queue", {
        ticketId,
        queueId: queue.id,
        queueName: queue.name,
        selectedItemId: selectedItem.id,
      });

      try {
        await supabaseAdmin.rpc("route_ticket_transaction", {
          p_ticket_id: ticketId,
          p_queue_id: queue.id,
          p_conversation_id: metadata?.conversation_id || null,
          p_metadata: {
            routed_via: "menu",
            menu_item_id: selectedItem.id,
          },
        });
      } catch (rpcError) {
        console.log("[menu-routing] RPC fallback, updating ticket directly:", rpcError);
        await supabaseAdmin
          .from("tickets")
          .update({ queue_id: queue.id, updated_at: new Date().toISOString() })
          .eq("id", ticketId);
      }

      await upsertConversationMetadata(
        supabaseAdmin,
        {
          routed_to: "queue",
          routed_target_id: queue.id,
          conversation_state: "routed_to_queue",
        },
        ticketId,
      );

      const resolvedQueueName = normalizeTextValue(queue.name)
        || normalizeTextValue(selectedItem.option_label || selectedItem.label || selectedItem.name)
        || "fila";
      const queueRoutingTemplate = queue.routing_message || "🔀 Você foi direcionado para a fila {queue_name}.";
      const routingMessage = interpolateQueueRoutingMessage(queueRoutingTemplate, resolvedQueueName);
      await sendMessage(`✅ ${routingMessage}`);
      return true;
    }
  }

  if (actionType === "submenu" && selectedItem.target_id) {
    const submenu = await getActiveMenu(supabaseAdmin, channelId, selectedItem.target_id);
    if (submenu) {
      await upsertConversationMetadata(
        supabaseAdmin,
        {
          menu_id: submenu.id,
          menu_item_id: selectedItem.id,
        },
        ticketId,
      );

      if (submenu.greeting_message) {
        await sendMessage(`📚 ${submenu.greeting_message}`);
      }
      const submenuText = await buildMenuText(supabaseAdmin, submenu);
      if (submenuText) {
        await sendMessage(submenuText);
      }
      return true;
    }
  }

  if (actionType === "send_message") {
    const customMessage = selectedItem.target_data?.message || "💬 Mensagem enviada com sucesso.";
    await sendMessage(customMessage);
    return true;
  }

  if (actionType === "send_file") {
    const mediaUrl = selectedItem.target_data?.media_url;
    const mediaText = selectedItem.target_data?.message || "📎 Aqui está o arquivo solicitado.";
    await sendMessage(mediaUrl ? `${mediaText}\n${mediaUrl}` : mediaText);
    return true;
  }

  if (actionType === "end_conversation") {
    await supabaseAdmin
      .from("tickets")
      .update({ status: "closed", updated_at: new Date().toISOString() })
      .eq("id", ticketId);
    await sendMessage("👋 Conversa encerrada. Se precisar, é só chamar novamente.");
    return true;
  }

  if (["forward_to_agent", "forward_to_bot", "assistant_gpt", "assistant_gemini", "assistant_grok", "send_evaluation"].includes(actionType)) {
    const fallback = {
      forward_to_agent: "👨‍💼 Certo! Vou encaminhar você para um atendente.",
      forward_to_bot: "🤖 Perfeito! Vou transferir você para o bot especializado.",
      assistant_gpt: "🧠 Assistente GPT acionado.",
      assistant_gemini: "✨ Assistente Gemini acionado.",
      assistant_grok: "🚀 Assistente Grok acionado.",
      send_evaluation: "⭐ Sua avaliação é muito importante para nós!",
    } as Record<string, string>;

    await sendMessage(selectedItem.target_data?.message || fallback[actionType] || "✅ Opção processada com sucesso.");
    return true;
  }

  return false;
}
