// OmniFlow v8.9.7 - Menu routing fix
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { processMenuRouting } from "../_shared/menu-routing.ts";
import { evaluateBusinessHours, getOfflineMessageByChannel, recordDecisionMetadata } from "../_shared/business-hours.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;

async function fetchWithRetry(url: string, options: RequestInit, retries = MAX_RETRIES): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);

      if (response.ok || attempt === retries) return response;

      if (response.status >= 500) {
        const delay = RETRY_DELAY * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }

      return response;
    } catch (error: any) {
      if (attempt === retries) throw error;
      const delay = RETRY_DELAY * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw new Error("Max retries exceeded");
}

async function getTelegramProfilePhotoUrl(botToken: string, userId?: number): Promise<string | null> {
  if (!botToken || !userId) return null;

  try {
    const photosResponse = await fetch(
      `https://api.telegram.org/bot${botToken}/getUserProfilePhotos?user_id=${userId}&limit=1`,
    );

    if (!photosResponse.ok) {
      console.log("⚠️ Telegram profile photos API unavailable:", await photosResponse.text());
      return null;
    }

    const photosData = await photosResponse.json();
    const firstPhoto = photosData?.result?.photos?.[0];
    const fileId = firstPhoto?.[firstPhoto.length - 1]?.file_id;

    if (!fileId) return null;

    const fileResponse = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`);
    if (!fileResponse.ok) {
      console.log("⚠️ Telegram getFile API unavailable:", await fileResponse.text());
      return null;
    }

    const fileData = await fileResponse.json();
    const filePath = fileData?.result?.file_path;

    return filePath ? `https://api.telegram.org/file/bot${botToken}/${filePath}` : null;
  } catch (error) {
    console.log("⚠️ Could not fetch Telegram profile photo:", error);
    return null;
  }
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
    try {
      update = await req.json();
    } catch {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    if (!update.message) {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const message = update.message;
    const chatId = message.chat.id.toString();
    const from = message.from || {};
    const fromUsername = from.username || null;
    const fromFirstName = from.first_name || "Cliente";
    const fromLastName = from.last_name || "";

    const { data: channels } = await supabaseAdmin
      .from("channels")
      .select("*")
      .eq("type", "telegram")
      .eq("status", "active");

    if (!channels || channels.length === 0) {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const channel = channels[0];
    const tenantId = channel.tenant_id;
    const chatbotConfig = channel.chatbot_config || {};
    const botToken = channel.config?.bot_token || channel.config?.access_token || channel.config?.token || "";

    const contactName = `${fromFirstName}${fromLastName ? ` ${fromLastName}` : ""}`;
    const contactPhone = fromUsername ? `@${fromUsername}` : chatId;
    const avatarUrl = await getTelegramProfilePhotoUrl(botToken, from.id);

    let contact;
    const { data: existingContact } = await supabaseAdmin
      .from("contacts")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("phone", contactPhone)
      .maybeSingle();

    if (existingContact) {
      contact = existingContact;
      const shouldUpdateName = existingContact.name !== contactName;
      const shouldUpdateAvatar = avatarUrl && existingContact.avatar_url !== avatarUrl;

      if (shouldUpdateName || shouldUpdateAvatar || existingContact.metadata?.telegram_username !== fromUsername) {
        const { data: updatedContact } = await supabaseAdmin
          .from("contacts")
          .update({
            name: contactName,
            avatar_url: shouldUpdateAvatar ? avatarUrl : existingContact.avatar_url,
            metadata: {
              ...existingContact.metadata,
              telegram_chat_id: chatId,
              telegram_username: fromUsername,
              telegram_user_id: from.id,
              last_seen: new Date().toISOString(),
            },
          })
          .eq("id", existingContact.id)
          .select()
          .maybeSingle();

        contact = updatedContact || existingContact;
      }
    } else {
      const { data: newContact } = await supabaseAdmin
        .from("contacts")
        .insert({
          tenant_id: tenantId,
          name: contactName,
          phone: contactPhone,
          avatar_url: avatarUrl,
          metadata: {
            telegram_chat_id: chatId,
            telegram_username: fromUsername,
            telegram_user_id: from.id,
            last_seen: new Date().toISOString(),
          },
        })
        .select()
        .single();

      contact = newContact;
    }

    let ticket;
    let isNewTicket = false;

    const { data: existingTicket } = await supabaseAdmin
      .from("tickets")
      .select("*")
      .eq("contact_id", contact.id)
      .in("status", ["open", "in_progress", "pending"])
      .maybeSingle();

    if (existingTicket) {
      ticket = existingTicket;
    } else {
      isNewTicket = true;
      const { data: newTicket } = await supabaseAdmin
        .from("tickets")
        .insert({
          tenant_id: tenantId,
          contact_id: contact.id,
          channel: "telegram",
          status: "open",
          priority: "medium",
          bot_state: { step: "initial", timestamp: new Date().toISOString() },
        })
        .select()
        .single();

      ticket = newTicket;
    }

    await supabaseAdmin.from("messages").insert({
      ticket_id: ticket.id,
      contact_id: contact.id,
      content: message.text || "[Mensagem]",
      is_from_contact: true,
      status: "delivered",
    });

    const { withinBusinessHours } = evaluateBusinessHours(channel);
    if (!withinBusinessHours) {
      const offlineMessage = getOfflineMessageByChannel(channel);
      await supabaseAdmin.functions.invoke("send-telegram-media", {
        body: { chatId, message: offlineMessage },
      });

      await recordDecisionMetadata({
        supabaseAdmin,
        ticketId: ticket.id,
        channelId: channel.id,
        contactId: contact.id,
        decision: {
          stage: "business_hours",
          outcome: "outside_hours",
          details: { channel: "telegram", offlineMessageSent: true },
        },
      });

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    try {
      const menuHandled = await processMenuRouting({
        supabaseAdmin,
        channelId: channel.id,
        tenantId,
        ticketId: ticket.id,
        contactId: contact.id,
        messageContent: message.text || "",
        isNewTicket,
        senderDisplayName: fromFirstName || fromUsername || "Cliente",
        sendMessage: async (text: string) => {
          await supabaseAdmin.functions.invoke("send-telegram-media", {
            body: { chatId, message: text },
          });
        },
      });

      if (menuHandled) {
        await recordDecisionMetadata({
          supabaseAdmin,
          ticketId: ticket.id,
          channelId: channel.id,
          contactId: contact.id,
          decision: {
            stage: "menu_routing",
            outcome: "handled",
            details: { channel: "telegram" },
          },
        });

        return new Response(JSON.stringify({ ok: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } catch {}

    if (!isNewTicket) {
      await recordDecisionMetadata({
        supabaseAdmin,
        ticketId: ticket.id,
        channelId: channel.id,
        contactId: contact.id,
        decision: {
          stage: "chatbot",
          outcome: "skipped_existing_ticket",
          details: { channel: "telegram" },
        },
      });
    }

    if (isNewTicket) {
      try {
        const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
          body: {
            message: message.text || "",
            tenantId,
            contactId: contact.id,
            ticketId: ticket.id,
            channel: "telegram",
          },
        });

        if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
          await supabaseAdmin.functions.invoke("send-telegram-media", {
            body: {
              chatId,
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
              details: { channel: "telegram" },
            },
          });
        } else if (chatbotConfig.welcome_message) {
          await supabaseAdmin.functions.invoke("send-telegram-media", {
            body: {
              chatId,
              message: `👋 ${chatbotConfig.welcome_message}`,
            },
          });

          await recordDecisionMetadata({
            supabaseAdmin,
            ticketId: ticket.id,
            channelId: channel.id,
            contactId: contact.id,
            decision: {
              stage: "fallback",
              outcome: "welcome_message",
              details: { channel: "telegram" },
            },
          });
        }
      } catch {
        if (chatbotConfig.welcome_message) {
          await supabaseAdmin.functions.invoke("send-telegram-media", {
            body: {
              chatId,
              message: `👋 ${chatbotConfig.welcome_message}`,
            },
          });
        }

        await recordDecisionMetadata({
          supabaseAdmin,
          ticketId: ticket.id,
          channelId: channel.id,
          contactId: contact.id,
          decision: {
            stage: "chatbot",
            outcome: "error",
            details: { channel: "telegram" },
          },
        });
      }
    }

    const duration = Date.now() - startTime;

    return new Response(JSON.stringify({ ok: true, duration }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ ok: true, error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  }
});
