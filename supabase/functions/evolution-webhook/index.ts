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

    // Find channel by instance name
    const { data: channels } = await supabaseAdmin
      .from("channels")
      .select("*")
      .eq("type", "evolution")
      .eq("status", "active");

    const channel = channels?.find(c => {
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
        // New message received
        const message = data.message;
        if (!message) break;

        // Ignore outgoing messages (sent by us)
        if (message.key?.fromMe) {
          console.log("📤 Ignoring outgoing message");
          break;
        }

        const remoteJid = message.key?.remoteJid;
        if (!remoteJid || remoteJid.includes("@g.us")) {
          // Ignore group messages for now
          console.log("⚠️ Ignoring group or invalid JID");
          break;
        }

        const phoneNumber = remoteJid.replace("@s.whatsapp.net", "").replace("@c.us", "");
        const pushName = message.pushName || phoneNumber;
        const messageId = message.key?.id;

        console.log(`📱 Processing message from ${phoneNumber} (${pushName})`);

        // Extract message content
        let messageContent = "";
        let mediaUrl: string | null = null;
        let mediaType: string | null = null;

        const messageData = message.message;
        if (messageData) {
          if (messageData.conversation) {
            messageContent = messageData.conversation;
          } else if (messageData.extendedTextMessage) {
            messageContent = messageData.extendedTextMessage.text;
          } else if (messageData.imageMessage) {
            messageContent = messageData.imageMessage.caption || "[Imagem]";
            mediaType = "image";
            mediaUrl = data.media?.url; // Evolution API provides media URL
          } else if (messageData.videoMessage) {
            messageContent = messageData.videoMessage.caption || "[Vídeo]";
            mediaType = "video";
            mediaUrl = data.media?.url;
          } else if (messageData.audioMessage || messageData.pttMessage) {
            messageContent = "[Áudio]";
            mediaType = "audio";
            mediaUrl = data.media?.url;
          } else if (messageData.documentMessage) {
            messageContent = messageData.documentMessage.fileName || "[Documento]";
            mediaType = "document";
            mediaUrl = data.media?.url;
          } else if (messageData.stickerMessage) {
            messageContent = "[Figurinha]";
            mediaType = "sticker";
          } else if (messageData.locationMessage) {
            const loc = messageData.locationMessage;
            messageContent = `📍 ${loc.name || "Localização"}: ${loc.degreesLatitude}, ${loc.degreesLongitude}`;
          } else if (messageData.contactMessage) {
            messageContent = `👤 Contato: ${messageData.contactMessage.displayName}`;
          } else if (messageData.buttonsResponseMessage) {
            messageContent = `[Botão] ${messageData.buttonsResponseMessage.selectedButtonId}`;
          } else if (messageData.listResponseMessage) {
            messageContent = `[Lista] ${messageData.listResponseMessage.title}`;
          } else {
            messageContent = "[Mensagem não suportada]";
          }
        }

        // Find or create contact
        let contact;
        const { data: existingContact } = await supabaseAdmin
          .from("contacts")
          .select("*")
          .eq("tenant_id", tenantId)
          .eq("phone", phoneNumber)
          .maybeSingle();

        if (existingContact) {
          contact = existingContact;
          // Update contact metadata
          if (pushName !== contact.name) {
            await supabaseAdmin
              .from("contacts")
              .update({
                name: pushName,
                metadata: {
                  ...contact.metadata,
                  evolution_jid: remoteJid,
                  last_seen: new Date().toISOString(),
                },
              })
              .eq("id", contact.id);
          }
        } else {
          const { data: newContact, error: contactError } = await supabaseAdmin
            .from("contacts")
            .insert({
              tenant_id: tenantId,
              name: pushName,
              phone: phoneNumber,
              metadata: {
                evolution_jid: remoteJid,
                evolution_instance: instance,
                source: "evolution",
                created_via: "evolution_webhook",
              },
            })
            .select()
            .single();

          if (contactError) {
            console.error("❌ Error creating contact:", contactError);
            break;
          }
          contact = newContact;
          console.log("✅ New contact created:", contact.id);
        }

        // Find or create ticket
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
          const { data: newTicket, error: ticketError } = await supabaseAdmin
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

          if (ticketError) {
            console.error("❌ Error creating ticket:", ticketError);
            break;
          }
          ticket = newTicket;
          console.log("✅ New ticket created:", ticket.id);
        }

        // Create message
        const { error: msgError } = await supabaseAdmin.from("messages").insert({
          ticket_id: ticket.id,
          contact_id: contact.id,
          content: messageContent,
          is_from_contact: true,
          media_url: mediaUrl,
          media_type: mediaType,
          status: "received",
        });

        if (msgError) {
          console.error("❌ Error creating message:", msgError);
        } else {
          console.log("✅ Message saved for ticket:", ticket.id);
        }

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
              details: { channel: "evolution", offlineMessageSent: true },
            },
          });
          break;
        }

        // Menu routing flow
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
            sendMessage: async (message: string) => {
              await supabaseAdmin.functions.invoke("send-evolution-message", {
                body: {
                  channelId: channel.id,
                  to: phoneNumber,
                  message,
                },
              });
            },
          });
        } catch (menuError) {
          console.log("⚠️ Menu routing not applied:", menuError);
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
              details: { channel: "evolution" },
            },
          });
          break;
        }

        // Try AI chatbot for new tickets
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
              console.log("🤖 AI Chatbot responded");
              await supabaseAdmin.functions.invoke("send-evolution-message", {
                body: {
                  channelId: channel.id,
                  to: phoneNumber,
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
                  details: { channel: "evolution" },
                },
              });
            } else {
              await recordDecisionMetadata({
                supabaseAdmin,
                ticketId: ticket.id,
                channelId: channel.id,
                contactId: contact.id,
                decision: {
                  stage: "chatbot",
                  outcome: "no_response",
                  details: { channel: "evolution" },
                },
              });
            }
          } catch (chatbotError) {
            console.log("⚠️ AI Chatbot not available:", chatbotError);
            await recordDecisionMetadata({
              supabaseAdmin,
              ticketId: ticket.id,
              channelId: channel.id,
              contactId: contact.id,
              decision: {
                stage: "chatbot",
                outcome: "error",
                details: { channel: "evolution" },
              },
            });
          }
        }
        break;
      }

      case "messages.update": {
        // Message status update
        const updates = Array.isArray(data) ? data : [data];
        for (const update of updates) {
          const status = update.status;
          const messageKey = update.key?.id;

          if (messageKey) {
            // Map Evolution status to our status
            let newStatus = status;
            if (status === "DELIVERY_ACK") newStatus = "delivered";
            else if (status === "READ") newStatus = "read";
            else if (status === "PLAYED") newStatus = "read";

            console.log(`📊 Message ${messageKey} status: ${newStatus}`);

            // Update message status
            await updateMessageStatusByExternalId(
              supabaseAdmin,
              messageKey,
              newStatus,
              "evolution",
            );
          }
        }
        break;
      }

      case "connection.update": {
        // Connection status changed
        const state = data.state;
        console.log(`🔗 Connection update for ${instance}: ${state}`);

        // Update channel status
        let channelStatus = "inactive";
        if (state === "open") channelStatus = "active";
        else if (state === "connecting") channelStatus = "pending";
        else if (state === "close") channelStatus = "inactive";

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
        // QR Code updated (for authentication)
        console.log(`📱 QR Code updated for ${instance}`);
        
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
    // Always return 200 to prevent retries
    return new Response(JSON.stringify({ ok: true, error: String(error) }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  }
});
