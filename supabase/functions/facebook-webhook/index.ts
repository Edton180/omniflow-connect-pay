/**
 * Facebook Messenger & Instagram Webhook Handler
 * OmniFlow v8.9.7 - Self-contained (shared modules inlined)
 * 
 * Standardized to Deno 0.208.0 + Supabase-JS 2.74.0
 * Facebook Graph API v24.0
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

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
function evaluateBusinessHours(channel: any, now = new Date()) {
  const businessHours = channel?.business_hours || channel?.chatbot_config?.business_hours || null;
  if (!businessHours?.enabled) return { businessHours, withinBusinessHours: true };
  const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const daySchedule = businessHours?.[dayNames[now.getDay()]];
  if (!daySchedule?.enabled) return { businessHours, withinBusinessHours: false };
  const [startHour, startMinute] = String(daySchedule.start || "00:00").split(":").map(Number);
  const [endHour, endMinute] = String(daySchedule.end || "23:59").split(":").map(Number);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  return { businessHours, withinBusinessHours: currentMinutes >= startHour * 60 + startMinute && currentMinutes <= endHour * 60 + endMinute };
}
function getOfflineMessageByChannel(channel: any): string {
  const channelType = (channel?.type || "").toLowerCase();
  return channel?.chatbot_config?.offline_message || channel?.config?.offline_message || CHANNEL_OFFLINE_DEFAULTS[channelType] || DEFAULT_OFFLINE_MESSAGE;
}
async function recordDecisionMetadata(params: { supabaseAdmin: any; ticketId: string; channelId: string; contactId: string; decision: { stage: string; outcome: string; details?: Record<string, any> } }) {
  const { supabaseAdmin, ticketId, channelId, contactId, decision } = params;
  try {
    const { data: cur } = await supabaseAdmin.from("conversation_metadata").select("id, metadata").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const meta = { ...(cur?.metadata || {}), channel_decision: { ...(cur?.metadata?.channel_decision || {}), stage: decision.stage, outcome: decision.outcome, details: decision.details || {}, updated_at: new Date().toISOString() } };
    if (cur?.id) { await supabaseAdmin.from("conversation_metadata").update({ metadata: meta }).eq("id", cur.id); }
    else { await supabaseAdmin.from("conversation_metadata").insert({ ticket_id: ticketId, channel_id: channelId, contact_id: contactId, metadata: meta }); }
    const { data: ct } = await supabaseAdmin.from("tickets").select("bot_state").eq("id", ticketId).maybeSingle();
    await supabaseAdmin.from("tickets").update({ bot_state: { ...(ct?.bot_state || {}), channel_decision: { stage: decision.stage, outcome: decision.outcome, details: decision.details || {}, updated_at: new Date().toISOString() } } }).eq("id", ticketId);
  } catch (e) { console.log("⚠️ Could not record decision metadata:", e); }
}

// ==================== INLINED: menu-routing.ts ====================
function isUuid(value: string | null | undefined): boolean { if (!value) return false; return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
function normalizeChoice(input: string): string { return (input || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u20E3]/g, "").replace(/[^\p{L}\p{N}\s._-]/gu, "").trim().toLowerCase(); }
function normalizeTextValue(input: unknown): string { if (typeof input !== "string") return ""; const v = input.trim(); if (!v) return ""; const l = v.toLowerCase(); if (l === "undefined" || l === "null") return ""; return v; }
function normalizeActionType(actionType: string | null | undefined): string { const n = normalizeChoice(actionType || ""); const a: Record<string, string> = { queue: "forward_to_queue", assistant: "assistant_gpt", message: "send_message", file: "send_file", webhook: "send_message" }; return a[n] || n; }
function parseIncomingChoice(rawChoice: string): string[] { const c = normalizeChoice(rawChoice); if (!c) return []; const np = c.match(/(\d+)/)?.[1]; const nc = [c]; if (np && np !== c) nc.push(normalizeChoice(np)); return Array.from(new Set(nc)); }
function interpolateQueueRoutingMessage(template: string, queueName: string): string { return template.replace(/\{queue_name\}/g, () => queueName); }
function getResolvedOptionLabel(item: any, fallbackMap: Record<string, string>): string { const dl = normalizeTextValue(item.option_label || item.label || item.name); if (dl) return dl; if (item.target_id) { const ml = normalizeTextValue(fallbackMap[item.target_id]); if (ml) return ml; } return "Opção"; }

async function buildMenuText(supabaseAdmin: any, menu: any): Promise<string> {
  const items = (menu.menu_items || []).filter((i: any) => i.is_active !== false).sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
  const fallbackMap: Record<string, string> = {};
  const qIds = Array.from(new Set(items.filter((i: any) => normalizeActionType(i.action_type) === "forward_to_queue" && i.target_id).map((i: any) => i.target_id)));
  if (qIds.length > 0) { const { data: qs } = await supabaseAdmin.from("queues").select("id, name").in("id", qIds); for (const q of qs || []) { const n = normalizeTextValue(q.name); if (q.id && n) fallbackMap[q.id] = n; } }
  console.log(`[menu-routing] buildMenuText: ${items.length} items, labels: ${JSON.stringify(items.map((i: any) => ({ key: i.option_key, label: i.option_label, name: i.name })))}`);
  const body = items.map((i: any) => `${i.option_key ?? "-"}. ${getResolvedOptionLabel(i, fallbackMap)}`).join("\n");
  return body ? `📋 Escolha uma opção:\n\n${body}` : "";
}
async function getActiveMenu(supabaseAdmin: any, channelId: string, menuId?: string | null) {
  let q = supabaseAdmin.from("channel_menus").select("*, menu_items(*)").eq("channel_id", channelId).eq("is_active", true);
  if (menuId) q = q.eq("id", menuId); else q = q.order("level", { ascending: true }).order("position", { ascending: true }).limit(1);
  const { data } = await q.maybeSingle(); return data;
}
async function upsertConversationMetadata(supabaseAdmin: any, payload: Record<string, any>, ticketId: string) {
  const { data: cur, error: selectError } = await supabaseAdmin.from("conversation_metadata").select("id").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (selectError) console.error("[menu-routing] metadata select error:", selectError);
  if (cur?.id) { const { error } = await supabaseAdmin.from("conversation_metadata").update(payload).eq("id", cur.id); if (error) console.error("[menu-routing] metadata update error:", error); }
  else { const { error } = await supabaseAdmin.from("conversation_metadata").insert({ ...payload, ticket_id: ticketId }); if (error) console.error("[menu-routing] metadata insert error:", error); }
}
async function processMenuRouting(context: { supabaseAdmin: any; channelId: string; tenantId: string; ticketId: string; contactId: string; messageContent: string; isNewTicket: boolean; senderDisplayName?: string; sendMessage: (msg: string) => Promise<void> }): Promise<boolean> {
  const { supabaseAdmin, channelId, ticketId, contactId, messageContent, isNewTicket, sendMessage, senderDisplayName } = context;
  const incomingChoices = parseIncomingChoice(messageContent);
  const { data: metadata } = await supabaseAdmin.from("conversation_metadata").select("*").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const activeMenu = await getActiveMenu(supabaseAdmin, channelId, metadata?.menu_id || null);
  if (!activeMenu) return false;
  const menuText = await buildMenuText(supabaseAdmin, activeMenu);
  if (isNewTicket) {
    if (activeMenu.greeting_message) { const pg = senderDisplayName ? activeMenu.greeting_message.replace("{name}", senderDisplayName) : activeMenu.greeting_message; await sendMessage(`✨ ${pg}`); }
    if (menuText) await sendMessage(menuText);
    await upsertConversationMetadata(supabaseAdmin, { channel_id: channelId, contact_id: contactId, menu_id: activeMenu.id, conversation_state: "in_menu" }, ticketId);
    return true;
  }
  if (incomingChoices.length === 0) return false;
  const menuItems = (activeMenu.menu_items || []).filter((i: any) => i.is_active !== false).sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
  const selectedItem = menuItems.find((i: any) => { const k = normalizeChoice(i.option_key); const l = normalizeChoice(normalizeTextValue(i.option_label || i.label || i.name)); return incomingChoices.includes(k) || incomingChoices.includes(l); });
  if (!selectedItem) return false;
  const actionType = normalizeActionType(selectedItem.action_type);
  await upsertConversationMetadata(supabaseAdmin, { channel_id: channelId, contact_id: contactId, menu_id: activeMenu.id, menu_item_id: selectedItem.id, user_choice: messageContent, routed_via: "menu" }, ticketId);
  if (actionType === "forward_to_queue" && selectedItem.target_id) {
    if (!isUuid(selectedItem.target_id)) { await sendMessage("❌ Fila inválida. Tente novamente."); return true; }
    const { data: queue } = await supabaseAdmin.from("queues").select("id, name, routing_message, is_active").eq("id", selectedItem.target_id).maybeSingle();
    if (!queue?.id || queue.is_active === false) { await sendMessage("⚠️ Esta fila está indisponível no momento. Escolha outra opção."); return true; }
    console.log("[menu-routing] forward_to_queue", { ticketId, queueId: queue.id, queueName: queue.name });
    try { await supabaseAdmin.rpc("route_ticket_transaction", { p_ticket_id: ticketId, p_queue_id: queue.id, p_conversation_id: metadata?.conversation_id || null, p_metadata: { routed_via: "menu", menu_item_id: selectedItem.id } }); } catch (rpcErr) { console.log("[menu-routing] RPC fallback:", rpcErr); await supabaseAdmin.from("tickets").update({ queue_id: queue.id, updated_at: new Date().toISOString() }).eq("id", ticketId); }
    await upsertConversationMetadata(supabaseAdmin, { routed_to: "queue", routed_target_id: queue.id, conversation_state: "routed_to_queue" }, ticketId);
    const rn = normalizeTextValue(queue.name) || normalizeTextValue(selectedItem.option_label || selectedItem.label || selectedItem.name) || "fila";
    await sendMessage(`✅ ${interpolateQueueRoutingMessage(queue.routing_message || "🔀 Você foi direcionado para a fila {queue_name}.", rn)}`);
    return true;
  }
  if (actionType === "submenu" && selectedItem.target_id) {
    const sub = await getActiveMenu(supabaseAdmin, channelId, selectedItem.target_id);
    if (sub) { await upsertConversationMetadata(supabaseAdmin, { menu_id: sub.id, menu_item_id: selectedItem.id }, ticketId); if (sub.greeting_message) await sendMessage(`📚 ${sub.greeting_message}`); const st = await buildMenuText(supabaseAdmin, sub); if (st) await sendMessage(st); return true; }
  }
  if (actionType === "send_message") { await sendMessage(selectedItem.target_data?.message || "💬 Mensagem enviada com sucesso."); return true; }
  if (actionType === "send_file") { const mu = selectedItem.target_data?.media_url; const mt = selectedItem.target_data?.message || "📎 Aqui está o arquivo solicitado."; await sendMessage(mu ? `${mt}\n${mu}` : mt); return true; }
  if (actionType === "end_conversation") { await supabaseAdmin.from("tickets").update({ status: "closed", updated_at: new Date().toISOString() }).eq("id", ticketId); await sendMessage("👋 Conversa encerrada. Se precisar, é só chamar novamente."); return true; }
  if (["forward_to_agent", "forward_to_bot", "assistant_gpt", "assistant_gemini", "assistant_grok", "send_evaluation"].includes(actionType)) {
    const fb: Record<string, string> = { forward_to_agent: "👨‍💼 Certo! Vou encaminhar você para um atendente.", forward_to_bot: "🤖 Perfeito!", assistant_gpt: "🧠 Assistente GPT acionado.", assistant_gemini: "✨ Assistente Gemini acionado.", assistant_grok: "🚀 Assistente Grok acionado.", send_evaluation: "⭐ Sua avaliação é muito importante!" };
    await sendMessage(selectedItem.target_data?.message || fb[actionType] || "✅ Opção processada."); return true;
  }
  return false;
}
// ==================== END INLINED SHARED MODULES ====================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GRAPH_API_VERSION = "v24.0";

// Helper function to download media from Facebook/Instagram
async function downloadFacebookMedia(url: string, accessToken: string): Promise<{ buffer: ArrayBuffer; mimeType: string } | null> {
  try {
    console.log(`📥 Downloading media from: ${url}`);
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      console.error("Failed to download media:", await response.text());
      return null;
    }

    const buffer = await response.arrayBuffer();
    const mimeType = response.headers.get("content-type") || "application/octet-stream";

    console.log(`✅ Media downloaded. Size: ${buffer.byteLength} bytes, Type: ${mimeType}`);
    return { buffer, mimeType };
  } catch (error) {
    console.error("Error downloading media:", error);
    return null;
  }
}

// Get file extension from mime type
function getExtensionFromMimeType(mimeType: string): string {
  const mimeMap: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "audio/mpeg": "mp3",
    "audio/aac": "aac",
    "audio/ogg": "ogg",
  };
  return mimeMap[mimeType] || "bin";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // GET request - Webhook verification
    if (req.method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      console.log("🔐 Facebook webhook verification:", { mode, hasToken: !!token });

      // Get verify token from channel_configs
      const { data: configs } = await supabaseAdmin
        .from("channel_configs")
        .select("config")
        .in("config_type", ["facebook", "instagram"])
        .eq("is_active", true)
        .limit(1);

      if (!configs || configs.length === 0) {
        console.error("❌ No active Facebook/Instagram config found");
        return new Response("No active config", { status: 403 });
      }

      const verifyToken = configs[0].config?.verify_token;

      if (mode === "subscribe" && token === verifyToken) {
        console.log("✅ Facebook webhook verified successfully");
        return new Response(challenge, { status: 200 });
      }

      return new Response("Forbidden", { status: 403 });
    }

    // POST request - Process webhook
    const body = await req.json();
    console.log("📨 Facebook webhook received:", JSON.stringify(body).substring(0, 500));

    if (body.entry) {
      for (const entry of body.entry) {
        // Process Messenger messages
        if (entry.messaging) {
          for (const event of entry.messaging) {
            if (event.message) {
              await processMessengerMessage(supabaseAdmin, event, "facebook");
            }
            if (event.delivery) {
              console.log("📬 Message delivered:", event.delivery.mids);
            }
            if (event.read) {
              console.log("👁️ Message read at:", event.read.watermark);
            }
          }
        }

        // Process Instagram messages
        if (entry.changes) {
          for (const change of entry.changes) {
            if (change.field === "messages" && change.value) {
              await processInstagramMessage(supabaseAdmin, change.value);
            }
            if (change.field === "comments") {
              console.log("💬 Instagram comment received:", change.value);
            }
            if (change.field === "mentions") {
              console.log("📢 Instagram mention received:", change.value);
            }
          }
        }
      }
    }

    // Always return 200 OK to prevent Meta from retrying
    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("❌ Error processing Facebook webhook:", error);
    return new Response(
      JSON.stringify({ received: true, error: error instanceof Error ? error.message : "Unknown error" }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  }
});

async function processMessengerMessage(supabaseAdmin: any, event: any, channelType: string) {
  const senderId = event.sender.id;
  const messageText = event.message.text || "";
  const attachments = event.message.attachments || [];

  console.log(`📱 Processing Messenger message from ${senderId}`);

  // Get active channel
  const { data: channels } = await supabaseAdmin
    .from("channels")
    .select("*, config")
    .eq("type", channelType)
    .eq("status", "active")
    .limit(1);

  if (!channels || channels.length === 0) {
    console.log(`⚠️ No active ${channelType} channel found`);
    return;
  }

  const channel = channels[0];
  const tenantId = channel.tenant_id;
  const accessToken = channel.config?.page_access_token;

  // Fetch user profile from Facebook Graph API
  let userName = `Messenger User ${senderId}`;
  let profilePicture: string | undefined;
  
  if (accessToken) {
    try {
      const profileResponse = await fetch(
        `https://graph.facebook.com/${GRAPH_API_VERSION}/${senderId}?fields=name,profile_pic&access_token=${accessToken}`
      );
      if (profileResponse.ok) {
        const profileData = await profileResponse.json();
        userName = profileData.name || userName;
        profilePicture = profileData.profile_pic;
        console.log(`👤 User profile fetched: ${userName}`);
      }
    } catch (error) {
      console.error("Failed to fetch user profile:", error);
    }
  }

  // Find or create contact
  let contact;
  const { data: existingContacts } = await supabaseAdmin
    .from("contacts")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("metadata->>messenger_id", senderId)
    .maybeSingle();

  if (existingContacts) {
    contact = existingContacts;
    if (profilePicture && contact.avatar_url !== profilePicture) {
      await supabaseAdmin
        .from("contacts")
        .update({
          name: userName,
          avatar_url: profilePicture,
          metadata: {
            ...contact.metadata,
            last_seen: new Date().toISOString(),
          },
        })
        .eq("id", contact.id);
    }
  } else {
    const { data: newContact } = await supabaseAdmin
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: userName,
        avatar_url: profilePicture,
        metadata: {
          messenger_id: senderId,
          source: "messenger",
          created_via: "facebook_webhook",
        },
      })
      .select()
      .single();
    contact = newContact;
    console.log(`✅ New contact created: ${contact?.id}`);
  }

  if (!contact) return;

  // Find or create ticket
  let ticket;
  const { data: existingTickets } = await supabaseAdmin
    .from("tickets")
    .select("*")
    .eq("contact_id", contact.id)
    .in("status", ["open", "in_progress", "pending"])
    .maybeSingle();

  if (existingTickets) {
    ticket = existingTickets;
    await supabaseAdmin
      .from("tickets")
      .update({ last_message: messageText || "[attachment]", updated_at: new Date().toISOString() })
      .eq("id", ticket.id);
  } else {
    const { data: newTicket } = await supabaseAdmin
      .from("tickets")
      .insert({
        tenant_id: tenantId,
        contact_id: contact.id,
        channel: channelType,
        status: "open",
        priority: "medium",
        last_message: messageText || "[attachment]",
      })
      .select()
      .single();
    ticket = newTicket;
    console.log(`✅ New ticket created: ${ticket?.id}`);
  }

  if (!ticket) return;

  // Process text message
  if (messageText) {
    await supabaseAdmin.from("messages").insert({
      ticket_id: ticket.id,
      contact_id: contact.id,
      content: messageText,
      is_from_contact: true,
    });
  }

  // Process attachments
  for (const attachment of attachments) {
    const messageData: any = {
      ticket_id: ticket.id,
      contact_id: contact.id,
      content: attachment.type === "fallback" ? attachment.title || "[attachment]" : `[${attachment.type}]`,
      is_from_contact: true,
    };

    if (attachment.type === "image" && attachment.payload?.url) {
      messageData.media_type = "image";
      
      if (accessToken) {
        const mediaResult = await downloadFacebookMedia(attachment.payload.url, accessToken);
        if (mediaResult) {
          const extension = getExtensionFromMimeType(mediaResult.mimeType);
          const fileName = `${tenantId}/${ticket.id}/${Date.now()}.${extension}`;

          const { error: uploadError } = await supabaseAdmin.storage
            .from("ticket-media")
            .upload(fileName, mediaResult.buffer, {
              contentType: mediaResult.mimeType,
            });

          if (!uploadError) {
            const { data: publicUrlData } = supabaseAdmin.storage
              .from("ticket-media")
              .getPublicUrl(fileName);
            messageData.media_url = publicUrlData.publicUrl;
          } else {
            messageData.media_url = attachment.payload.url;
          }
        } else {
          messageData.media_url = attachment.payload.url;
        }
      } else {
        messageData.media_url = attachment.payload.url;
      }
    } else if (attachment.type === "video" && attachment.payload?.url) {
      messageData.media_type = "video";
      messageData.media_url = attachment.payload.url;
    } else if (attachment.type === "audio" && attachment.payload?.url) {
      messageData.media_type = "audio";
      messageData.media_url = attachment.payload.url;
    } else if (attachment.type === "file" && attachment.payload?.url) {
      messageData.media_type = "document";
      messageData.media_url = attachment.payload.url;
    } else if (attachment.type === "location" && attachment.payload?.coordinates) {
      messageData.content = `📍 Location: ${attachment.payload.coordinates.lat}, ${attachment.payload.coordinates.long}`;
    }

    await supabaseAdmin.from("messages").insert(messageData);
    console.log(`✅ Attachment saved: ${attachment.type}`);
  }

  console.log(`✅ ${channelType} message processed for ticket ${ticket.id}`);

  const isNewTicket = !existingTickets;

  // Unified: business-hours validation -> menu routing -> chatbot fallback (ALL tickets)
  const { withinBusinessHours } = evaluateBusinessHours(channel);
    if (!withinBusinessHours) {
      await supabaseAdmin.functions.invoke("send-facebook-message", {
        body: {
          platform: channelType === "instagram" ? "instagram" : "facebook",
          recipientId: senderId,
          channelId: channel.id,
          message: getOfflineMessageByChannel(channel),
        },
      });
      await recordDecisionMetadata({
        supabaseAdmin,
        ticketId: ticket.id,
        channelId: channel.id,
        contactId: contact.id,
        decision: {
          stage: "business_hours",
          outcome: "outside_hours",
          details: { channel: channelType, offlineMessageSent: true },
        },
      });
      return;
    }

    let menuHandled = false;
    try {
      menuHandled = await processMenuRouting({
        supabaseAdmin,
        channelId: channel.id,
        tenantId,
        ticketId: ticket.id,
        contactId: contact.id,
        messageContent: messageText,
        isNewTicket,
        senderDisplayName: userName,
        sendMessage: async (text: string) => {
          await supabaseAdmin.functions.invoke("send-facebook-message", {
            body: {
              platform: channelType === "instagram" ? "instagram" : "facebook",
              recipientId: senderId,
              channelId: channel.id,
              message: text,
            },
          });
        },
      });
    } catch (menuError) {
      console.log("⚠️ Menu routing unavailable on Messenger:", menuError);
    }

    if (menuHandled) {
      await recordDecisionMetadata({
        supabaseAdmin,
        ticketId: ticket.id,
        channelId: channel.id,
        contactId: contact.id,
        decision: {
          stage: "menu_routing",
          outcome: "handled",
          details: { channel: channelType },
        },
      });
      return;
    }

    if (isNewTicket) try {
      const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
        body: {
          message: messageText,
          tenantId,
          contactId: contact.id,
          ticketId: ticket.id,
          channel: channelType,
        },
      });

      if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
        await supabaseAdmin.functions.invoke("send-facebook-message", {
          body: {
            platform: channelType === "instagram" ? "instagram" : "facebook",
            recipientId: senderId,
            channelId: channel.id,
            message: chatbotResponse.data.response,
          },
        });
        await recordDecisionMetadata({
          supabaseAdmin,
          ticketId: ticket.id,
          channelId: channel.id,
          contactId: contact.id,
          decision: {
            stage: "chatbot",
            outcome: "responded",
            details: { channel: channelType },
          },
        });
      } else {
        await supabaseAdmin.functions.invoke("send-auto-message", {
          body: {
            channelId: channel.id,
            contactId: contact.id,
            ticketId: ticket.id,
            messageType: "greeting",
          },
        });
        await recordDecisionMetadata({
          supabaseAdmin,
          ticketId: ticket.id,
          channelId: channel.id,
          contactId: contact.id,
          decision: {
            stage: "fallback",
            outcome: "greeting_message",
            details: { channel: channelType },
          },
        });
      }
    } catch (autoError) {
      console.error("⚠️ Error sending auto/chatbot message:", autoError);
    }
}

async function processInstagramMessage(supabaseAdmin: any, value: any) {
  const senderId = value.sender?.id || value.from?.id;
  const messageText = value.message?.text || "";
  const attachments = value.message?.attachments || [];

  if (!senderId) {
    console.log("⚠️ No sender ID in Instagram message");
    return;
  }

  console.log(`📸 Processing Instagram message from ${senderId}`);

  // Get active Instagram channel
  const { data: channels } = await supabaseAdmin
    .from("channels")
    .select("*, config")
    .eq("type", "instagram")
    .eq("status", "active")
    .limit(1);

  if (!channels || channels.length === 0) {
    console.log("⚠️ No active Instagram channel found");
    return;
  }

  const channel = channels[0];
  const tenantId = channel.tenant_id;
  const accessToken = channel.config?.access_token;

  // Fetch Instagram user info
  let userName = value.from?.username || `Instagram User ${senderId}`;
  let profilePicture: string | undefined;

  if (accessToken) {
    try {
      const userResponse = await fetch(
        `https://graph.facebook.com/${GRAPH_API_VERSION}/${senderId}?fields=name,username,profile_pic&access_token=${accessToken}`
      );
      if (userResponse.ok) {
        const userData = await userResponse.json();
        userName = userData.name || userData.username || userName;
        profilePicture = userData.profile_pic;
        console.log(`👤 Instagram user info: ${userName}`);
      }
    } catch (error) {
      console.error("Failed to fetch Instagram user info:", error);
    }
  }

  // Find or create contact
  let contact;
  const { data: existingContacts } = await supabaseAdmin
    .from("contacts")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("metadata->>instagram_id", senderId)
    .maybeSingle();

  if (existingContacts) {
    contact = existingContacts;

    if (userName !== contact.name || (profilePicture && contact.avatar_url !== profilePicture)) {
      const { data: updatedContact } = await supabaseAdmin
        .from("contacts")
        .update({
          name: userName,
          avatar_url: profilePicture || contact.avatar_url,
          metadata: {
            ...contact.metadata,
            instagram_id: senderId,
            instagram_username: value.from?.username,
            last_seen: new Date().toISOString(),
          },
        })
        .eq("id", contact.id)
        .select()
        .maybeSingle();

      contact = updatedContact || contact;
    }
  } else {
    const { data: newContact } = await supabaseAdmin
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: userName,
        avatar_url: profilePicture,
        metadata: {
          instagram_id: senderId,
          instagram_username: value.from?.username,
          source: "instagram",
          created_via: "instagram_webhook",
        },
      })
      .select()
      .single();
    contact = newContact;
    console.log(`✅ New Instagram contact created: ${contact?.id}`);
  }

  if (!contact) return;

  // Find or create ticket
  let ticket;
  const { data: existingTickets } = await supabaseAdmin
    .from("tickets")
    .select("*")
    .eq("contact_id", contact.id)
    .in("status", ["open", "in_progress", "pending"])
    .maybeSingle();

  if (existingTickets) {
    ticket = existingTickets;
    await supabaseAdmin
      .from("tickets")
      .update({ last_message: messageText || "[attachment]", updated_at: new Date().toISOString() })
      .eq("id", ticket.id);
  } else {
    const { data: newTicket } = await supabaseAdmin
      .from("tickets")
      .insert({
        tenant_id: tenantId,
        contact_id: contact.id,
        channel: "instagram",
        status: "open",
        priority: "medium",
        last_message: messageText || "[attachment]",
      })
      .select()
      .single();
    ticket = newTicket;
    console.log(`✅ New Instagram ticket created: ${ticket?.id}`);
  }

  if (!ticket) return;

  // Create text message
  if (messageText) {
    await supabaseAdmin.from("messages").insert({
      ticket_id: ticket.id,
      contact_id: contact.id,
      content: messageText,
      is_from_contact: true,
    });
  }

  // Process Instagram attachments
  for (const attachment of attachments) {
    const messageData: any = {
      ticket_id: ticket.id,
      contact_id: contact.id,
      content: `[${attachment.type}]`,
      is_from_contact: true,
    };

    if (attachment.type === "image" || attachment.type === "story_mention") {
      messageData.media_type = "image";
      messageData.media_url = attachment.payload?.url;
    } else if (attachment.type === "video" || attachment.type === "reel") {
      messageData.media_type = "video";
      messageData.media_url = attachment.payload?.url;
    } else if (attachment.type === "audio") {
      messageData.media_type = "audio";
      messageData.media_url = attachment.payload?.url;
    } else if (attachment.type === "share") {
      messageData.content = `📎 Shared: ${attachment.payload?.url || "[Instagram post]"}`;
      messageData.media_url = attachment.payload?.url;
    }

    await supabaseAdmin.from("messages").insert(messageData);
    console.log(`✅ Instagram attachment saved: ${attachment.type}`);
  }

  console.log(`✅ Instagram message processed for ticket ${ticket.id}`);

  const isNewTicket = !existingTickets;

  // Unified: business-hours -> menu routing -> chatbot (ALL tickets)
  const { withinBusinessHours } = evaluateBusinessHours(channel);
    if (!withinBusinessHours) {
      await supabaseAdmin.functions.invoke("send-instagram-message", {
        body: {
          recipientId: senderId,
          channelId: channel.id,
          message: getOfflineMessageByChannel(channel),
          type: "text",
        },
      });
      await recordDecisionMetadata({
        supabaseAdmin,
        ticketId: ticket.id,
        channelId: channel.id,
        contactId: contact.id,
        decision: {
          stage: "business_hours",
          outcome: "outside_hours",
          details: { channel: "instagram", offlineMessageSent: true },
        },
      });
      return;
    }

    let menuHandled = false;
    try {
      menuHandled = await processMenuRouting({
        supabaseAdmin,
        channelId: channel.id,
        tenantId,
        ticketId: ticket.id,
        contactId: contact.id,
        messageContent: messageText,
        isNewTicket,
        senderDisplayName: userName,
        sendMessage: async (text: string) => {
          await supabaseAdmin.functions.invoke("send-instagram-message", {
            body: {
              recipientId: senderId,
              channelId: channel.id,
              message: text,
              type: "text",
            },
          });
        },
      });
    } catch (menuError) {
      console.log("⚠️ Menu routing unavailable on Instagram:", menuError);
    }

    if (menuHandled) {
      await recordDecisionMetadata({
        supabaseAdmin,
        ticketId: ticket.id,
        channelId: channel.id,
        contactId: contact.id,
        decision: {
          stage: "menu_routing",
          outcome: "handled",
          details: { channel: "instagram" },
        },
      });
      return;
    }

    if (isNewTicket) try {
      const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
        body: {
          message: messageText,
          tenantId,
          contactId: contact.id,
          ticketId: ticket.id,
          channel: "instagram",
        },
      });

      if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
        await supabaseAdmin.functions.invoke("send-instagram-message", {
          body: {
            recipientId: senderId,
            channelId: channel.id,
            message: chatbotResponse.data.response,
            type: "text",
          },
        });
        await recordDecisionMetadata({
          supabaseAdmin,
          ticketId: ticket.id,
          channelId: channel.id,
          contactId: contact.id,
          decision: {
            stage: "chatbot",
            outcome: "responded",
            details: { channel: "instagram" },
          },
        });
      } else {
        await supabaseAdmin.functions.invoke("send-auto-message", {
          body: {
            channelId: channel.id,
            contactId: contact.id,
            ticketId: ticket.id,
            messageType: "greeting",
          },
        });
        await recordDecisionMetadata({
          supabaseAdmin,
          ticketId: ticket.id,
          channelId: channel.id,
          contactId: contact.id,
          decision: {
            stage: "fallback",
            outcome: "greeting_message",
            details: { channel: "instagram" },
          },
        });
      }
    } catch (autoError) {
      console.error("⚠️ Error sending auto/chatbot message:", autoError);
    }
}
