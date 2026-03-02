// OmniFlow v8.9.7 - Self-contained Telegram Webhook (shared modules inlined)
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ==================== INLINED: business-hours.ts ====================
const DEFAULT_OFFLINE_MESSAGE = "🌙 Estamos fora do horário de atendimento.";
const CHANNEL_OFFLINE_DEFAULTS: Record<string, string> = {
  telegram: "🌙 Estamos offline no momento. Em breve retornamos seu atendimento.",
  evolution: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.",
  waba: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.",
  whatsapp: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.",
  facebook: "🌙 Estamos fora do horário no Messenger. Retornaremos assim que possível.",
  instagram: "🌙 Estamos fora do horário no Instagram. Retornaremos assim que possível.",
  twilio: "🌙 Atendimento indisponível no momento. Retornaremos no próximo horário útil.",
};

function isWithinBusinessHoursWindow(businessHours: any, now = new Date()): boolean {
  if (!businessHours?.enabled) return true;
  const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const daySchedule = businessHours?.[dayNames[now.getDay()]];
  if (!daySchedule?.enabled) return false;
  const [startHour, startMinute] = String(daySchedule.start || "00:00").split(":").map(Number);
  const [endHour, endMinute] = String(daySchedule.end || "23:59").split(":").map(Number);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  return currentMinutes >= startHour * 60 + startMinute && currentMinutes <= endHour * 60 + endMinute;
}

function evaluateBusinessHours(channel: any, now = new Date()) {
  const businessHours = channel?.business_hours || channel?.chatbot_config?.business_hours || null;
  return { businessHours, withinBusinessHours: isWithinBusinessHoursWindow(businessHours, now) };
}

function getOfflineMessageByChannel(channel: any): string {
  const channelType = (channel?.type || "").toLowerCase();
  const chatbotConfig = channel?.chatbot_config || {};
  const channelConfig = channel?.config || {};
  return chatbotConfig.offline_message || channelConfig.offline_message || CHANNEL_OFFLINE_DEFAULTS[channelType] || DEFAULT_OFFLINE_MESSAGE;
}

async function recordDecisionMetadata(params: { supabaseAdmin: any; ticketId: string; channelId: string; contactId: string; decision: { stage: string; outcome: string; details?: Record<string, any> } }) {
  const { supabaseAdmin, ticketId, channelId, contactId, decision } = params;
  try {
    const { data: currentConversation } = await supabaseAdmin.from("conversation_metadata").select("id, metadata").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const nextMetadata = { ...(currentConversation?.metadata || {}), channel_decision: { ...(currentConversation?.metadata?.channel_decision || {}), stage: decision.stage, outcome: decision.outcome, details: decision.details || {}, updated_at: new Date().toISOString() } };
    if (currentConversation?.id) {
      await supabaseAdmin.from("conversation_metadata").update({ metadata: nextMetadata }).eq("id", currentConversation.id);
    } else {
      await supabaseAdmin.from("conversation_metadata").insert({ ticket_id: ticketId, channel_id: channelId, contact_id: contactId, metadata: nextMetadata });
    }
    const { data: currentTicket } = await supabaseAdmin.from("tickets").select("bot_state").eq("id", ticketId).maybeSingle();
    await supabaseAdmin.from("tickets").update({ bot_state: { ...(currentTicket?.bot_state || {}), channel_decision: { stage: decision.stage, outcome: decision.outcome, details: decision.details || {}, updated_at: new Date().toISOString() } } }).eq("id", ticketId);
  } catch (error) { console.log("⚠️ Could not record decision metadata:", error); }
}

// ==================== INLINED: menu-routing.ts ====================
interface MenuRoutingContext {
  supabaseAdmin: any; channelId: string; tenantId: string; ticketId: string; contactId: string;
  messageContent: string; isNewTicket: boolean; senderDisplayName?: string;
  sendMessage: (message: string) => Promise<void>;
}

function isUuid(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function normalizeChoice(input: string): string {
  return (input || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u20E3]/g, "").replace(/[^\p{L}\p{N}\s._-]/gu, "").trim().toLowerCase();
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
  const aliases: Record<string, string> = { queue: "forward_to_queue", assistant: "assistant_gpt", message: "send_message", file: "send_file", webhook: "send_message" };
  return aliases[normalized] || normalized;
}

function parseIncomingChoice(rawChoice: string): string[] {
  const choice = normalizeChoice(rawChoice);
  if (!choice) return [];
  const numericPrefix = choice.match(/(\d+)/)?.[1];
  const normalizedChoices = [choice];
  if (numericPrefix && numericPrefix !== choice) normalizedChoices.push(normalizeChoice(numericPrefix));
  return Array.from(new Set(normalizedChoices));
}

function interpolateQueueRoutingMessage(template: string, queueName: string): string {
  return template.replace(/\{queue_name\}/g, () => queueName);
}

function getResolvedOptionLabel(item: any, fallbackMap: Record<string, string>): string {
  const directLabel = normalizeTextValue(item.option_label || item.label || item.name);
  if (directLabel) return directLabel;
  if (item.target_id) { const mappedLabel = normalizeTextValue(fallbackMap[item.target_id]); if (mappedLabel) return mappedLabel; }
  return "Opção";
}

async function buildMenuText(supabaseAdmin: any, menu: any): Promise<string> {
  const items = (menu.menu_items || []).filter((item: any) => item.is_active !== false).sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
  const fallbackMap: Record<string, string> = {};
  const queueTargetIds = Array.from(new Set(items.filter((item: any) => normalizeActionType(item.action_type) === "forward_to_queue" && item.target_id).map((item: any) => item.target_id)));
  if (queueTargetIds.length > 0) {
    const { data: queues } = await supabaseAdmin.from("queues").select("id, name").in("id", queueTargetIds);
    for (const queue of queues || []) { const queueName = normalizeTextValue(queue.name); if (queue.id && queueName) fallbackMap[queue.id] = queueName; }
  }
  console.log(`[menu-routing] buildMenuText: ${items.length} items, labels: ${JSON.stringify(items.map((i: any) => ({ key: i.option_key, label: i.option_label, name: i.name })))}`);
  const body = items.map((item: any) => { const optionKey = item.option_key ?? "-"; const optionLabel = getResolvedOptionLabel(item, fallbackMap); return `${optionKey}. ${optionLabel}`; }).join("\n");
  return body ? `📋 Escolha uma opção:\n\n${body}` : "";
}

async function getActiveMenu(supabaseAdmin: any, channelId: string, menuId?: string | null) {
  let query = supabaseAdmin.from("channel_menus").select("*, menu_items(*)").eq("channel_id", channelId).eq("is_active", true);
  if (menuId) { query = query.eq("id", menuId); } else { query = query.order("level", { ascending: true }).order("position", { ascending: true }).limit(1); }
  const { data } = await query.maybeSingle();
  return data;
}

async function upsertConversationMetadata(supabaseAdmin: any, payload: Record<string, any>, ticketId: string) {
  const { data: current, error: selectError } = await supabaseAdmin.from("conversation_metadata").select("id").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (selectError) console.error("[menu-routing] metadata select error:", selectError);
  if (current?.id) { const { error } = await supabaseAdmin.from("conversation_metadata").update(payload).eq("id", current.id); if (error) console.error("[menu-routing] metadata update error:", error); }
  else { const { error } = await supabaseAdmin.from("conversation_metadata").insert({ ...payload, ticket_id: ticketId }); if (error) console.error("[menu-routing] metadata insert error:", error); }
}

async function processMenuRouting(context: MenuRoutingContext): Promise<boolean> {
  const { supabaseAdmin, channelId, ticketId, contactId, messageContent, isNewTicket, sendMessage, senderDisplayName } = context;
  const incomingChoices = parseIncomingChoice(messageContent);
  const { data: metadata } = await supabaseAdmin.from("conversation_metadata").select("*").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const activeMenu = await getActiveMenu(supabaseAdmin, channelId, metadata?.menu_id || null);
  if (!activeMenu) return false;

  const menuText = await buildMenuText(supabaseAdmin, activeMenu);

  if (isNewTicket) {
    if (activeMenu.greeting_message) {
      const personalizedGreeting = senderDisplayName ? activeMenu.greeting_message.replace("{name}", senderDisplayName) : activeMenu.greeting_message;
      await sendMessage(`✨ ${personalizedGreeting}`);
    }
    if (menuText) await sendMessage(menuText);
    await upsertConversationMetadata(supabaseAdmin, { channel_id: channelId, contact_id: contactId, menu_id: activeMenu.id, conversation_state: "in_menu" }, ticketId);
    return true;
  }

  if (incomingChoices.length === 0) return false;

  const menuItems = (activeMenu.menu_items || []).filter((item: any) => item.is_active !== false).sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
  const selectedItem = menuItems.find((item: any) => {
    const key = normalizeChoice(item.option_key);
    const label = normalizeChoice(normalizeTextValue(item.option_label || item.label || item.name));
    return incomingChoices.includes(key) || incomingChoices.includes(label);
  });
  if (!selectedItem) return false;

  const actionType = normalizeActionType(selectedItem.action_type);
  await upsertConversationMetadata(supabaseAdmin, { channel_id: channelId, contact_id: contactId, menu_id: activeMenu.id, menu_item_id: selectedItem.id, user_choice: messageContent, routed_via: "menu" }, ticketId);

  if (actionType === "forward_to_queue" && selectedItem.target_id) {
    if (!isUuid(selectedItem.target_id)) { await sendMessage("❌ Fila inválida. Tente novamente."); return true; }
    const { data: queue } = await supabaseAdmin.from("queues").select("id, name, routing_message, is_active").eq("id", selectedItem.target_id).maybeSingle();
    if (!queue?.id || queue.is_active === false) { await sendMessage("⚠️ Esta fila está indisponível no momento. Escolha outra opção."); return true; }
    if (queue?.id) {
      console.log("[menu-routing] forward_to_queue", { ticketId, queueId: queue.id, queueName: queue.name, selectedItemId: selectedItem.id });
      try {
        await supabaseAdmin.rpc("route_ticket_transaction", { p_ticket_id: ticketId, p_queue_id: queue.id, p_conversation_id: metadata?.conversation_id || null, p_metadata: { routed_via: "menu", menu_item_id: selectedItem.id } });
      } catch (rpcError) {
        console.log("[menu-routing] RPC fallback, updating ticket directly:", rpcError);
        await supabaseAdmin.from("tickets").update({ queue_id: queue.id, updated_at: new Date().toISOString() }).eq("id", ticketId);
      }
      await upsertConversationMetadata(supabaseAdmin, { routed_to: "queue", routed_target_id: queue.id, conversation_state: "routed_to_queue" }, ticketId);
      const resolvedQueueName = normalizeTextValue(queue.name) || normalizeTextValue(selectedItem.option_label || selectedItem.label || selectedItem.name) || "fila";
      const queueRoutingTemplate = queue.routing_message || "🔀 Você foi direcionado para a fila {queue_name}.";
      const routingMessage = interpolateQueueRoutingMessage(queueRoutingTemplate, resolvedQueueName);
      await sendMessage(`✅ ${routingMessage}`);
      return true;
    }
  }

  if (actionType === "submenu" && selectedItem.target_id) {
    const submenu = await getActiveMenu(supabaseAdmin, channelId, selectedItem.target_id);
    if (submenu) {
      await upsertConversationMetadata(supabaseAdmin, { menu_id: submenu.id, menu_item_id: selectedItem.id }, ticketId);
      if (submenu.greeting_message) await sendMessage(`📚 ${submenu.greeting_message}`);
      const submenuText = await buildMenuText(supabaseAdmin, submenu);
      if (submenuText) await sendMessage(submenuText);
      return true;
    }
  }

  if (actionType === "send_message") { await sendMessage(selectedItem.target_data?.message || "💬 Mensagem enviada com sucesso."); return true; }
  if (actionType === "send_file") { const mediaUrl = selectedItem.target_data?.media_url; const mediaText = selectedItem.target_data?.message || "📎 Aqui está o arquivo solicitado."; await sendMessage(mediaUrl ? `${mediaText}\n${mediaUrl}` : mediaText); return true; }
  if (actionType === "end_conversation") { await supabaseAdmin.from("tickets").update({ status: "closed", updated_at: new Date().toISOString() }).eq("id", ticketId); await sendMessage("👋 Conversa encerrada. Se precisar, é só chamar novamente."); return true; }

  if (["forward_to_agent", "forward_to_bot", "assistant_gpt", "assistant_gemini", "assistant_grok", "send_evaluation"].includes(actionType)) {
    const fallback: Record<string, string> = { forward_to_agent: "👨‍💼 Certo! Vou encaminhar você para um atendente.", forward_to_bot: "🤖 Perfeito! Vou transferir você para o bot especializado.", assistant_gpt: "🧠 Assistente GPT acionado.", assistant_gemini: "✨ Assistente Gemini acionado.", assistant_grok: "🚀 Assistente Grok acionado.", send_evaluation: "⭐ Sua avaliação é muito importante para nós!" };
    await sendMessage(selectedItem.target_data?.message || fallback[actionType] || "✅ Opção processada com sucesso.");
    return true;
  }

  return false;
}

// ==================== TELEGRAM WEBHOOK HANDLER ====================
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;

async function getTelegramProfilePhotoUrl(botToken: string, userId?: number): Promise<string | null> {
  if (!botToken || !userId) return null;
  try {
    const photosResponse = await fetch(`https://api.telegram.org/bot${botToken}/getUserProfilePhotos?user_id=${userId}&limit=1`);
    if (!photosResponse.ok) return null;
    const photosData = await photosResponse.json();
    const firstPhoto = photosData?.result?.photos?.[0];
    const fileId = firstPhoto?.[firstPhoto.length - 1]?.file_id;
    if (!fileId) return null;
    const fileResponse = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`);
    if (!fileResponse.ok) return null;
    const fileData = await fileResponse.json();
    const filePath = fileData?.result?.file_path;
    return filePath ? `https://api.telegram.org/file/bot${botToken}/${filePath}` : null;
  } catch { return null; }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    let update;
    try { update = await req.json(); } catch {
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
    }

    if (!update.message) {
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const message = update.message;
    const chatId = message.chat.id.toString();
    const from = message.from || {};
    const fromUsername = from.username || null;
    const fromFirstName = from.first_name || "Cliente";
    const fromLastName = from.last_name || "";

    console.log(`📨 [Telegram] Webhook received at ${new Date().toISOString()}`);
    console.log(`👤 [Telegram] Processing message from chat: ${chatId} user: ${fromUsername}`);

    const { data: channels } = await supabaseAdmin.from("channels").select("*").eq("type", "telegram").eq("status", "active");

    if (!channels || channels.length === 0) {
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const channel = channels[0];
    const tenantId = channel.tenant_id;
    const chatbotConfig = channel.chatbot_config || {};
    const botToken = channel.config?.bot_token || channel.config?.access_token || channel.config?.token || "";

    console.log(`📡 [Telegram] Using channel: ${channel.id} tenant: ${tenantId}`);

    const contactName = `${fromFirstName}${fromLastName ? ` ${fromLastName}` : ""}`;
    const contactPhone = fromUsername ? `@${fromUsername}` : chatId;
    const avatarUrl = await getTelegramProfilePhotoUrl(botToken, from.id);

    let contact;
    const { data: existingContact } = await supabaseAdmin.from("contacts").select("*").eq("tenant_id", tenantId).eq("phone", contactPhone).maybeSingle();

    if (existingContact) {
      contact = existingContact;
      const shouldUpdateName = existingContact.name !== contactName;
      const shouldUpdateAvatar = avatarUrl && existingContact.avatar_url !== avatarUrl;
      if (shouldUpdateName || shouldUpdateAvatar || existingContact.metadata?.telegram_username !== fromUsername) {
        const { data: updatedContact } = await supabaseAdmin.from("contacts").update({
          name: contactName,
          avatar_url: shouldUpdateAvatar ? avatarUrl : existingContact.avatar_url,
          metadata: { ...existingContact.metadata, telegram_chat_id: chatId, telegram_username: fromUsername, telegram_user_id: from.id, last_seen: new Date().toISOString() },
        }).eq("id", existingContact.id).select().maybeSingle();
        contact = updatedContact || existingContact;
      }
    } else {
      const { data: newContact } = await supabaseAdmin.from("contacts").insert({
        tenant_id: tenantId, name: contactName, phone: contactPhone, avatar_url: avatarUrl,
        metadata: { telegram_chat_id: chatId, telegram_username: fromUsername, telegram_user_id: from.id, last_seen: new Date().toISOString() },
      }).select().single();
      contact = newContact;
    }

    let ticket;
    let isNewTicket = false;
    const { data: existingTicket } = await supabaseAdmin.from("tickets").select("*").eq("contact_id", contact.id).in("status", ["open", "in_progress", "pending"]).maybeSingle();

    if (existingTicket) {
      ticket = existingTicket;
    } else {
      isNewTicket = true;
      const { data: newTicket } = await supabaseAdmin.from("tickets").insert({
        tenant_id: tenantId, contact_id: contact.id, channel: "telegram", status: "open", priority: "medium",
        bot_state: { step: "initial", timestamp: new Date().toISOString() },
      }).select().single();
      ticket = newTicket;
      console.log(`✅ [Telegram] New ticket created: ${ticket.id}`);
    }

    await supabaseAdmin.from("messages").insert({
      ticket_id: ticket.id, contact_id: contact.id, content: message.text || "[Mensagem]", is_from_contact: true, status: "delivered",
    });

    const { withinBusinessHours } = evaluateBusinessHours(channel);
    if (!withinBusinessHours) {
      const offlineMessage = getOfflineMessageByChannel(channel);
      await supabaseAdmin.functions.invoke("send-telegram-media", { body: { chatId, message: offlineMessage } });
      await recordDecisionMetadata({ supabaseAdmin, ticketId: ticket.id, channelId: channel.id, contactId: contact.id, decision: { stage: "business_hours", outcome: "outside_hours", details: { channel: "telegram", offlineMessageSent: true } } });
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    try {
      const menuHandled = await processMenuRouting({
        supabaseAdmin, channelId: channel.id, tenantId, ticketId: ticket.id, contactId: contact.id,
        messageContent: message.text || "", isNewTicket,
        senderDisplayName: fromFirstName || fromUsername || "Cliente",
        sendMessage: async (text: string) => {
          await supabaseAdmin.functions.invoke("send-telegram-media", { body: { chatId, message: text } });
        },
      });
      if (menuHandled) {
        await recordDecisionMetadata({ supabaseAdmin, ticketId: ticket.id, channelId: channel.id, contactId: contact.id, decision: { stage: "menu_routing", outcome: "handled", details: { channel: "telegram" } } });
        console.log(`✅ [Telegram] Menu routing handled for ticket ${ticket.id}`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    } catch (menuError) {
      console.log("⚠️ [Telegram] Menu routing error:", menuError);
    }

    if (!isNewTicket) {
      await recordDecisionMetadata({ supabaseAdmin, ticketId: ticket.id, channelId: channel.id, contactId: contact.id, decision: { stage: "chatbot", outcome: "skipped_existing_ticket", details: { channel: "telegram" } } });
    }

    if (isNewTicket) {
      try {
        const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", { body: { message: message.text || "", tenantId, contactId: contact.id, ticketId: ticket.id, channel: "telegram" } });
        if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
          await supabaseAdmin.functions.invoke("send-telegram-media", { body: { chatId, message: chatbotResponse.data.response } });
          await recordDecisionMetadata({ supabaseAdmin, ticketId: ticket.id, channelId: channel.id, contactId: contact.id, decision: { stage: "chatbot", outcome: "responded", details: { channel: "telegram" } } });
        } else if (chatbotConfig.welcome_message) {
          await supabaseAdmin.functions.invoke("send-telegram-media", { body: { chatId, message: `👋 ${chatbotConfig.welcome_message}` } });
          await recordDecisionMetadata({ supabaseAdmin, ticketId: ticket.id, channelId: channel.id, contactId: contact.id, decision: { stage: "fallback", outcome: "welcome_message", details: { channel: "telegram" } } });
        }
      } catch {
        if (chatbotConfig.welcome_message) {
          await supabaseAdmin.functions.invoke("send-telegram-media", { body: { chatId, message: `👋 ${chatbotConfig.welcome_message}` } });
        }
        await recordDecisionMetadata({ supabaseAdmin, ticketId: ticket.id, channelId: channel.id, contactId: contact.id, decision: { stage: "chatbot", outcome: "error", details: { channel: "telegram" } } });
      }
    }

    const duration = Date.now() - startTime;
    console.log(`✅ [Telegram] Webhook processed in ${duration}ms`);
    return new Response(JSON.stringify({ ok: true, duration }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
  } catch (error: any) {
    console.error("❌ [Telegram] Webhook error:", error.message);
    return new Response(JSON.stringify({ ok: true, error: error.message }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
  }
});
