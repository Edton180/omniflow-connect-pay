/**
 * WhatsApp Business API Webhook Handler
 * OmniFlow v8.8.0
 * 
 * Receives incoming messages and status updates from Meta
 * Documentation: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks
 * Updated to Graph API v24.0
 * 
 * UPDATED: Deno 0.208.0 + Supabase-JS 2.74.0
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { processMenuRouting } from "../_shared/menu-routing.ts";
import { evaluateBusinessHours, getOfflineMessageByChannel, recordDecisionMetadata } from "../_shared/business-hours.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Helper function to download media from WhatsApp Cloud API (Graph API v24.0)
async function downloadWhatsAppMedia(mediaId: string, accessToken: string): Promise<{ buffer: ArrayBuffer; mimeType: string } | null> {
  try {
    console.log(`📥 Fetching media URL for ID: ${mediaId}`);
    const mediaResponse = await fetch(
      `https://graph.facebook.com/v24.0/${mediaId}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!mediaResponse.ok) {
      console.error("Failed to get media URL:", await mediaResponse.text());
      return null;
    }

    const mediaInfo = await mediaResponse.json();
    console.log("📍 Media URL obtained:", mediaInfo.url);

    const downloadResponse = await fetch(mediaInfo.url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!downloadResponse.ok) {
      console.error("Failed to download media:", await downloadResponse.text());
      return null;
    }

    const buffer = await downloadResponse.arrayBuffer();
    const mimeType = downloadResponse.headers.get("content-type") || "application/octet-stream";

    console.log(`✅ Media downloaded successfully. Size: ${buffer.byteLength} bytes, Type: ${mimeType}`);
    return { buffer, mimeType };
  } catch (error) {
    console.error("Error downloading media:", error);
    return null;
  }
}

// Helper function to get file extension from mime type
function getExtensionFromMimeType(mimeType: string): string {
  const mimeMap: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/3gpp": "3gp",
    "audio/aac": "aac",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/amr": "amr",
    "audio/ogg": "ogg",
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  };
  return mimeMap[mimeType] || "bin";
}


function extractContactAvatar(contactPayload: Record<string, any> | undefined): string | null {
  if (!contactPayload) return null;

  const profile = contactPayload.profile || {};
  const candidates = [
    profile.photo,
    profile.picture,
    profile.avatar,
    profile.profile_photo,
    profile.profile_picture,
    contactPayload.photo,
    contactPayload.picture,
    contactPayload.avatar,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const value = candidate.trim();
      if (value && value.toLowerCase() !== "undefined" && value.toLowerCase() !== "null") {
        return value;
      }
    }
  }

  return null;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // GET request - Webhook verification from Meta
    if (req.method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      console.log("🔐 WABA webhook verification:", { mode, token });

      // Get verify token from channel_configs - check multiple configs
      const { data: configs } = await supabaseAdmin
        .from("channel_configs")
        .select("config")
        .eq("config_type", "waba")
        .eq("is_active", true);

      if (!configs || configs.length === 0) {
        console.error("❌ No active WABA config found");
        return new Response("No active WABA config", { status: 403 });
      }

      // Check all configs for matching verify token
      const matchingConfig = configs.find(c => c.config?.verify_token === token);

      if (mode === "subscribe" && matchingConfig) {
        console.log("✅ WABA webhook verified successfully");
        return new Response(challenge, { status: 200 });
      }

      return new Response("Forbidden", { status: 403 });
    }

    // POST request - Process incoming webhook
    // IMPORTANT: Always return 200 OK to Meta to prevent retry loops
    let body;
    try {
      body = await req.json();
    } catch (parseError) {
      console.error("❌ Failed to parse webhook body:", parseError);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }
    
    console.log("📨 WABA webhook received:", JSON.stringify(body));

    // Process WhatsApp message
    if (body.entry && body.entry[0]?.changes) {
      for (const change of body.entry[0].changes) {
        const phoneNumberId = change.value?.metadata?.phone_number_id;
        const displayPhoneNumber = change.value?.metadata?.display_phone_number;

        // Process incoming messages
        if (change.value?.messages) {
          for (const message of change.value.messages) {
            const phoneNumber = message.from;
            const messageText = message.text?.body || message.caption || "";
            const messageType = message.type;
            const wabaMessageId = message.id;

            console.log(`📱 Processing message from ${phoneNumber}, type: ${messageType}, waba_id: ${wabaMessageId}`);

            // Find the correct channel by phone_number_id
            let channel = null;
            const { data: channels } = await supabaseAdmin
              .from("channels")
              .select("*, config")
              .in("type", ["whatsapp", "waba"])
              .eq("status", "active");

            if (channels && channels.length > 0) {
              // Try to find channel by phone_number_id in config
              channel = channels.find(c => {
                const config = c.config as Record<string, any>;
                return config?.phone_number_id === phoneNumberId;
              });

              // Fallback to first active channel
              if (!channel) {
                channel = channels[0];
                console.log("⚠️ Channel matched by fallback (first active)");
              } else {
                console.log("✅ Channel matched by phone_number_id");
              }
            }

            if (!channel) {
              console.log("⚠️ No active WhatsApp channel found");
              continue;
            }

            const tenantId = channel.tenant_id;
            const webhookContactPayload = change.value.contacts?.[0] as Record<string, any> | undefined;
            const webhookAvatarUrl = extractContactAvatar(webhookContactPayload);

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
              // Update contact metadata with latest profile info
              const profileName = webhookContactPayload?.profile?.name;
              const shouldUpdateName = !!profileName && profileName !== contact.name;
              const shouldUpdateAvatar = !!webhookAvatarUrl && webhookAvatarUrl !== contact.avatar_url;

              if (shouldUpdateName || shouldUpdateAvatar) {
                await supabaseAdmin
                  .from("contacts")
                  .update({
                    name: shouldUpdateName ? profileName : contact.name,
                    avatar_url: shouldUpdateAvatar ? webhookAvatarUrl : contact.avatar_url,
                    metadata: {
                      ...contact.metadata,
                      waba_profile: webhookContactPayload?.profile,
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
                  name: webhookContactPayload?.profile?.name || phoneNumber,
                  phone: phoneNumber,
                  avatar_url: webhookAvatarUrl,
                  metadata: {
                    waba_profile: webhookContactPayload?.profile,
                    source: "whatsapp",
                    created_via: "waba_webhook",
                    phone_number_id: phoneNumberId,
                  },
                })
                .select()
                .single();

              if (contactError) {
                console.error("❌ Error creating contact:", contactError);
                continue;
              }
              contact = newContact;
              console.log(`✅ New contact created: ${contact.id}`);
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
                  last_message: messageText || `[${messageType}]`, 
                  updated_at: new Date().toISOString() 
                })
                .eq("id", ticket.id);
            } else {
              isNewTicket = true;
              const { data: newTicket, error: ticketError } = await supabaseAdmin
                .from("tickets")
                .insert({
                  tenant_id: tenantId,
                  contact_id: contact.id,
                  channel: "whatsapp",
                  status: "open",
                  priority: "medium",
                  last_message: messageText || `[${messageType}]`,
                })
                .select()
                .single();

              if (ticketError) {
                console.error("❌ Error creating ticket:", ticketError);
                continue;
              }
              ticket = newTicket;
              console.log(`✅ New ticket created: ${ticket.id}`);
            }

            // Process interactive responses (button replies, list replies)
            let interactiveData = null;
            if (message.type === "interactive") {
              if (message.interactive?.button_reply) {
                interactiveData = {
                  type: "button_reply",
                  id: message.interactive.button_reply.id,
                  title: message.interactive.button_reply.title,
                };
              } else if (message.interactive?.list_reply) {
                interactiveData = {
                  type: "list_reply",
                  id: message.interactive.list_reply.id,
                  title: message.interactive.list_reply.title,
                  description: message.interactive.list_reply.description,
                };
              }
            }

            // Create message
            const messageData: Record<string, any> = {
              ticket_id: ticket.id,
              contact_id: contact.id,
              content: interactiveData 
                ? `[${interactiveData.type}] ${interactiveData.title}` 
                : (messageText || `[${messageType}]`),
              is_from_contact: true,
              status: "received",
            };

            // Handle media - Download and upload to Supabase Storage
            let mediaId: string | null = null;
            let mediaTypeToProcess: string | null = null;

            if (message.type === "image" && message.image) {
              mediaId = message.image.id;
              mediaTypeToProcess = "image";
              messageData.media_type = "image";
            } else if (message.type === "video" && message.video) {
              mediaId = message.video.id;
              mediaTypeToProcess = "video";
              messageData.media_type = "video";
            } else if (message.type === "audio" && message.audio) {
              mediaId = message.audio.id;
              mediaTypeToProcess = "audio";
              messageData.media_type = "audio";
            } else if (message.type === "document" && message.document) {
              mediaId = message.document.id;
              mediaTypeToProcess = "document";
              messageData.media_type = "document";
              if (message.document.filename) {
                messageData.content = message.document.filename;
              }
            } else if (message.type === "sticker" && message.sticker) {
              mediaId = message.sticker.id;
              mediaTypeToProcess = "sticker";
              messageData.media_type = "image";
            }

            // Get access token from channel config for media downloads
            const channelConfig = channel.config as Record<string, any>;
            const accessToken = channelConfig?.access_token || channelConfig?.token || null;

            // Download and upload media if present
            if (mediaId && accessToken) {
              console.log(`🔄 Processing ${mediaTypeToProcess} media: ${mediaId}`);
              const mediaResult = await downloadWhatsAppMedia(mediaId, accessToken);

              if (mediaResult) {
                const extension = getExtensionFromMimeType(mediaResult.mimeType);
                const fileName = `${tenantId}/${ticket.id}/${Date.now()}.${extension}`;

                const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
                  .from("ticket-media")
                  .upload(fileName, mediaResult.buffer, {
                    contentType: mediaResult.mimeType,
                    cacheControl: "3600",
                  });

                if (uploadError) {
                  console.error("❌ Error uploading media to storage:", uploadError);
                  messageData.media_url = mediaId; // Fallback to media ID
                } else {
                  const { data: publicUrlData } = supabaseAdmin.storage
                    .from("ticket-media")
                    .getPublicUrl(fileName);

                  messageData.media_url = publicUrlData.publicUrl;
                  console.log(`✅ Media uploaded successfully: ${messageData.media_url}`);
                }
              } else {
                messageData.media_url = mediaId;
                console.log("⚠️ Could not download media, storing media ID");
              }
            }

            await supabaseAdmin.from("messages").insert(messageData);
            console.log(`✅ Message saved for ticket ${ticket.id}`);

            const { withinBusinessHours } = evaluateBusinessHours(channel);
            if (!withinBusinessHours) {
              await supabaseAdmin.functions.invoke("send-waba-message", {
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
                  details: { channel: "waba", offlineMessageSent: true },
                },
              });
              continue;
            }

            let menuHandled = false;
            try {
              menuHandled = await processMenuRouting({
                supabaseAdmin,
                channelId: channel.id,
                tenantId,
                ticketId: ticket.id,
                contactId: contact.id,
                messageContent: interactiveData?.title || messageText,
                isNewTicket,
                senderDisplayName: change.value.contacts?.[0]?.profile?.name,
                sendMessage: async (text: string) => {
                  await supabaseAdmin.functions.invoke("send-waba-message", {
                    body: {
                      channelId: channel.id,
                      to: phoneNumber,
                      message: text,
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
                  details: { channel: "waba" },
                },
              });
              continue;
            }

            // Send auto message if new ticket - try AI chatbot first
            if (isNewTicket) {
              console.log("🤖 New ticket detected, trying AI chatbot...");
              
              try {
                const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
                  body: {
                    message: messageText,
                    tenantId: tenantId,
                    contactId: contact.id,
                    ticketId: ticket.id,
                    channel: "whatsapp"
                  }
                });
                
                if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
                  console.log("🤖 AI Chatbot responded:", chatbotResponse.data.intent);
                  
                  await supabaseAdmin.functions.invoke("send-waba-message", {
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
                      details: { channel: "waba" },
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
                      details: { channel: "waba" },
                    },
                  });
                }
              } catch (chatbotError) {
                console.log("⚠️ AI Chatbot not available, using standard flow:", chatbotError);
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
                    stage: "chatbot",
                    outcome: "error",
                    details: { channel: "waba" },
                  },
                });
              }
            }
          }
        }

        // Handle message status updates (sent, delivered, read, failed)
        if (change.value?.statuses) {
          for (const status of change.value.statuses) {
            const wabaMessageId = status.id;
            const statusType = status.status; // sent, delivered, read, failed
            const recipientPhone = status.recipient_id;
            const timestamp = status.timestamp;
            const errorInfo = status.errors?.[0];

            console.log(`📊 Status update: ${wabaMessageId} -> ${statusType}`);

            // Update message status in messages table
            if (statusType === "sent" || statusType === "delivered" || statusType === "read" || statusType === "failed") {
              // Try to find message by looking at recent messages to the recipient
              // This is a best-effort approach since we may not have stored waba_message_id
              
              // Update broadcast_recipients if this is a broadcast message
              const updateData: Record<string, any> = {};
              
              if (statusType === "delivered") {
                updateData.delivered_at = new Date(parseInt(timestamp) * 1000).toISOString();
              } else if (statusType === "read") {
                updateData.read_at = new Date(parseInt(timestamp) * 1000).toISOString();
              } else if (statusType === "failed") {
                updateData.status = "failed";
                updateData.error_message = errorInfo?.message || "Unknown error";
              }

              if (Object.keys(updateData).length > 0) {
                await supabaseAdmin
                  .from("broadcast_recipients")
                  .update(updateData)
                  .eq("waba_message_id", wabaMessageId);
              }
            }
          }
        }
      }
    }

    // Always return 200 to Meta
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("❌ Error processing WABA webhook:", error);
    // Always return 200 to prevent Meta from retrying
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  }
});
