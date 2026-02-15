/**
 * Evolution API Webhook Handler
 * OmniFlow v8.4.0
 *
 * Receives webhooks from Evolution API v2
 * Events: MESSAGES_UPSERT, MESSAGES_UPDATE, CONNECTION_UPDATE, QRCODE_UPDATED
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { processMenuRouting } from "../_shared/menu-routing.ts";
import { updateMessageStatusByExternalId } from "../_shared/message-status.ts";
import { evaluateBusinessHours, getOfflineMessageByChannel, recordDecisionMetadata } from "../_shared/business-hours.ts";
import { upsertEvolutionContactWithEnrichment } from "../_shared/evolution-contact.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    let body;
    try {
      body = await req.json();
    } catch {
      console.error("❌ Failed to parse webhook body");
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    console.log("📨 Evolution webhook received:", JSON.stringify(body, null, 2));

    const event = body.event;
    const instance = body.instance;
    const data = body.data;

    const { data: channels } = await supabaseAdmin
      .from("channels")
      .select("*")
      .eq("type", "evolution")
      .eq("status", "active");

    const channel = channels?.find((c) => {
      const config = c.config as { instance_name?: string };
      return config?.instance_name === instance;
    });

    if (!channel) {
      console.log("⚠️ No matching Evolution channel found for instance:", instance);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const tenantId = channel.tenant_id;
    console.log("📡 Channel found:", channel.id, "Tenant:", tenantId);

    switch (event) {
      case "messages.upsert": {
        const message = data.message;
        if (!message) break;

        if (message.key?.fromMe) break;

        const remoteJid = message.key?.remoteJid;
        if (!remoteJid || remoteJid.includes("@g.us")) break;

        const phoneNumber = remoteJid.replace("@s.whatsapp.net", "").replace("@c.us", "");
        const pushName = message.pushName || phoneNumber;
        const messageId = message.key?.id;

        let messageContent = "";
        let mediaUrl: string | null = null;
        let mediaType: string | null = null;

        const messageData = message.message;
        if (messageData?.conversation) {
          messageContent = messageData.conversation;
        } else if (messageData?.extendedTextMessage) {
          messageContent = messageData.extendedTextMessage.text;
        } else if (messageData?.imageMessage) {
          messageContent = messageData.imageMessage.caption || "[Imagem]";
          mediaType = "image";
          mediaUrl = data.media?.url;
        } else if (messageData?.videoMessage) {
          messageContent = messageData.videoMessage.caption || "[Vídeo]";
          mediaType = "video";
          mediaUrl = data.media?.url;
        } else if (messageData?.audioMessage || messageData?.pttMessage) {
          messageContent = "[Áudio]";
          mediaType = "audio";
          mediaUrl = data.media?.url;
        } else if (messageData?.documentMessage) {
          messageContent = messageData.documentMessage.fileName || "[Documento]";
          mediaType = "document";
          mediaUrl = data.media?.url;
        } else if (messageData?.stickerMessage) {
          messageContent = "[Figurinha]";
          mediaType = "sticker";
        } else {
          messageContent = "[Mensagem não suportada]";
        }

        let contact;
        try {
          contact = await upsertEvolutionContactWithEnrichment({
            supabaseAdmin,
            tenantId,
            phoneNumber,
            fallbackName: pushName,
            channelConfig: channel.config || {},
            enrichment: { remoteJid, phoneNumber },
          });
        } catch (error) {
          console.error("❌ Error creating contact:", error);
          break;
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
          await supabaseAdmin
            .from("tickets")
            .update({
              last_message: messageContent,
              updated_at: new Date().toISOString(),
            })
            .eq("id", ticket.id);
        } else {
          isNewTicket = true;
          const { data: newTicket } = await supabaseAdmin
            .from("tickets")
            .insert({
              tenant_id: tenantId,
              contact_id: contact.id,
              channel: "evolution",
              status: "open",
              priority: "medium",
              last_message: messageContent,
            })
            .select()
            .single();
          ticket = newTicket;
        }

        await supabaseAdmin.from("messages").insert({
          ticket_id: ticket.id,
          contact_id: contact.id,
          content: messageContent,
          external_id: messageId,
          is_from_contact: true,
          media_url: mediaUrl,
          media_type: mediaType,
          status: "received",
        });

        const { withinBusinessHours } = evaluateBusinessHours(channel);

        if (!withinBusinessHours) {
          await supabaseAdmin.functions.invoke("send-evolution-message", {
            body: {
              channelId: channel.id,
              to: phoneNumber,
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
              details: { channel: "evolution" },
            },
          });
          break;
        }

        let menuHandled = false;

        try {
          menuHandled = await processMenuRouting({
            supabaseAdmin,
            channelId: channel.id,
            tenantId,
            ticketId: ticket.id,
            contactId: contact.id,
            messageContent,
            isNewTicket,
            senderDisplayName: pushName,
            sendMessage: async (text: string) => {
              await supabaseAdmin.functions.invoke("send-evolution-message", {
                body: {
                  channelId: channel.id,
                  to: phoneNumber,
                  message: text,
                },
              });
            },
          });
        } catch {}

        if (menuHandled) {
          await recordDecisionMetadata({
            supabaseAdmin,
            ticketId: ticket.id,
            channelId: channel.id,
            contactId: contact.id,
            decision: {
              stage: "menu_routing",
              outcome: "handled",
              details: { channel: "evolution" },
            },
          });
          break;
        }

        if (isNewTicket) {
          try {
            const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
              body: {
                message: messageContent,
                tenantId,
                contactId: contact.id,
                ticketId: ticket.id,
                channel: "evolution",
              },
            });

            if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
              await supabaseAdmin.functions.invoke("send-evolution-message", {
                body: {
                  channelId: channel.id,
                  to: phoneNumber,
                  message: chatbotResponse.data.response,
                },
              });
            }
          } catch {}
        }

        break;
      }

      case "messages.update": {
        const updates = Array.isArray(data) ? data : [data];
        for (const update of updates) {
          const status = update.status;
          const messageKey = update.key?.id;
          if (!messageKey) continue;

          let newStatus = status;
          if (status === "DELIVERY_ACK") newStatus = "delivered";
          else if (status === "READ" || status === "PLAYED") newStatus = "read";

          await updateMessageStatusByExternalId(
            supabaseAdmin,
            messageKey,
            newStatus,
            "evolution",
          );
        }
        break;
      }

      case "connection.update": {
        const state = data.state;
        let channelStatus = "inactive";
        if (state === "open") channelStatus = "active";
        else if (state === "connecting") channelStatus = "pending";

        await supabaseAdmin
          .from("channels")
          .update({
            status: channelStatus,
            config: {
              ...channel.config,
              connection_state: state,
              last_connection_update: new Date().toISOString(),
            },
          })
          .eq("id", channel.id);
        break;
      }

      case "qrcode.updated": {
        await supabaseAdmin
          .from("channels")
          .update({
            config: {
              ...channel.config,
              qr_code: data.qrcode?.base64,
              qr_code_updated_at: new Date().toISOString(),
            },
          })
          .eq("id", channel.id);
        break;
      }

      default:
        console.log(`ℹ️ Unhandled event: ${event}`);
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("❌ Error processing Evolution webhook:", error);
    return new Response(JSON.stringify({ ok: true, error: String(error) }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  }
});