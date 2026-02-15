/**
 * Twilio WhatsApp Webhook Handler
 * OmniFlow v8.8.0
 * 
 * Receives incoming messages and status updates from Twilio
 * Documentation: https://www.twilio.com/docs/messaging/guides/webhook-request
 * 
 * UPDATED: Deno 0.208.0 + Supabase-JS 2.74.0
 * ADDED: Signature validation for security
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { processMenuRouting } from "../_shared/menu-routing.ts";
import { updateMessageStatusByExternalId } from "../_shared/message-status.ts";
import { evaluateBusinessHours, getOfflineMessageByChannel, recordDecisionMetadata } from "../_shared/business-hours.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-twilio-signature",
};

// Twilio signature validation using Web Crypto API
async function validateTwilioSignature(
  signature: string | null,
  url: string,
  params: Record<string, string>,
  authToken: string
): Promise<boolean> {
  if (!signature) return false;
  
  try {
    // Sort params and concatenate
    const sortedParams = Object.keys(params)
      .sort()
      .map(key => key + params[key])
      .join('');
    
    const data = url + sortedParams;
    
    // Create HMAC-SHA1 using Web Crypto API
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(authToken),
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"]
    );
    
    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(data)
    );
    
    // Convert to base64 using btoa
    const signatureBytes = new Uint8Array(signatureBuffer);
    let binaryString = '';
    for (let i = 0; i < signatureBytes.length; i++) {
      binaryString += String.fromCharCode(signatureBytes[i]);
    }
    const expectedSignature = btoa(binaryString);
    
    return signature === expectedSignature;
  } catch (error) {
    console.error("❌ Error validating Twilio signature:", error);
    return false;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Get the raw body for signature validation
    const rawBody = await req.text();
    
    // Parse form data (Twilio sends application/x-www-form-urlencoded)
    let formData: Record<string, string> = {};
    
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const params = new URLSearchParams(rawBody);
      params.forEach((value, key) => {
        formData[key] = value;
      });
    } else if (contentType.includes("application/json")) {
      try {
        formData = JSON.parse(rawBody);
      } catch {
        formData = {};
      }
    }

    console.log("📨 Twilio webhook received:", JSON.stringify(formData, null, 2));
    
    // Get Twilio signature for validation
    const twilioSignature = req.headers.get("x-twilio-signature");
    const requestUrl = req.url;

    const {
      MessageSid,
      AccountSid,
      From,
      To,
      Body,
      NumMedia,
      MediaUrl0,
      MediaContentType0,
      MessageStatus,
      SmsStatus,
      SmsSid,
      ProfileName,
      WaId,
      ProfilePicUrl,
      AvatarUrl,
      // Button/List responses
      ButtonText,
      ButtonPayload,
      ListId,
      ListTitle,
    } = formData;

    // Status callback (no From/To, just status update)
    if (MessageStatus && SmsSid) {
      console.log(`📊 Status update: ${SmsSid} -> ${MessageStatus}`);

      // Map Twilio status to our status
      let status = MessageStatus.toLowerCase();
      if (status === "delivered") status = "delivered";
      else if (status === "read") status = "read";
      else if (status === "sent") status = "sent";
      else if (status === "failed" || status === "undelivered") status = "failed";

      // Update message status (canonical external ID + legacy fallback)
      await updateMessageStatusByExternalId(
        supabaseAdmin,
        SmsSid,
        status,
        "twilio",
      );

      // Also update broadcast_recipients if applicable
      await supabaseAdmin
        .from("broadcast_recipients")
        .update({
          status: status === "failed" ? "failed" : "sent",
          delivered_at: status === "delivered" ? new Date().toISOString() : null,
          read_at: status === "read" ? new Date().toISOString() : null,
        })
        .eq("waba_message_id", SmsSid);

      return new Response("OK", { status: 200 });
    }

    // Incoming message
    if (!From || !To) {
      console.log("⚠️ Missing From or To");
      return new Response("OK", { status: 200 });
    }

    // Extract phone numbers
    const fromNumber = From.replace("whatsapp:", "").replace("+", "");
    const toNumber = To.replace("whatsapp:", "").replace("+", "");

    console.log(`📱 Message from ${fromNumber} to ${toNumber}`);

    // Find Twilio channel by phone number
    const { data: channels } = await supabaseAdmin
      .from("channels")
      .select("*")
      .eq("type", "twilio")
      .eq("status", "active");

    const channel = channels?.find(c => {
      const config = c.config as { whatsapp_number?: string; auth_token?: string };
      const channelNumber = config?.whatsapp_number?.replace(/[\s\-\(\)\+whatsapp:]/g, "");
      return channelNumber === toNumber;
    });

    if (!channel) {
      console.log("⚠️ No matching Twilio channel found");
      return new Response("OK", { status: 200 });
    }

    const tenantId = channel.tenant_id;
    const channelConfig = channel.config as { auth_token?: string };
    console.log("📡 Channel found:", channel.id, "Tenant:", tenantId);
    
    // Validate Twilio signature if auth_token is configured
    if (channelConfig?.auth_token && twilioSignature) {
      const isValidSignature = await validateTwilioSignature(
        twilioSignature,
        requestUrl,
        formData,
        channelConfig.auth_token
      );
      
      if (!isValidSignature) {
        console.warn("⚠️ Invalid Twilio signature - proceeding with caution");
        // Note: We log but don't reject to avoid breaking webhooks during setup
        // In production, you may want to reject invalid signatures
      } else {
        console.log("✅ Twilio signature validated");
      }
    }

    // Determine message content
    let messageContent = Body || "";
    let mediaUrl: string | null = null;
    let mediaType: string | null = null;

    // Check for button/list responses
    if (ButtonText || ButtonPayload) {
      messageContent = `[Botão] ${ButtonText || ButtonPayload}`;
    } else if (ListId || ListTitle) {
      messageContent = `[Lista] ${ListTitle || ListId}`;
    }

    // Check for media
    const numMedia = parseInt(NumMedia || "0");
    if (numMedia > 0 && MediaUrl0) {
      mediaUrl = MediaUrl0;
      const contentType = MediaContentType0 || "";
      
      if (contentType.startsWith("image/")) {
        mediaType = "image";
        if (!messageContent) messageContent = "[Imagem]";
      } else if (contentType.startsWith("video/")) {
        mediaType = "video";
        if (!messageContent) messageContent = "[Vídeo]";
      } else if (contentType.startsWith("audio/")) {
        mediaType = "audio";
        if (!messageContent) messageContent = "[Áudio]";
      } else {
        mediaType = "document";
        if (!messageContent) messageContent = "[Documento]";
      }
    }


    const resolvedAvatarUrl = [ProfilePicUrl, AvatarUrl]
      .find((value) => typeof value === "string" && value.trim() && value.toLowerCase() !== "undefined" && value.toLowerCase() !== "null")
      ?.trim();

    // Find or create contact
    let contact;
    const { data: existingContact } = await supabaseAdmin
      .from("contacts")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("phone", fromNumber)
      .maybeSingle();

    if (existingContact) {
      contact = existingContact;
      // Update contact metadata/profile when changed
      const shouldUpdateName = !!ProfileName && ProfileName !== contact.name;
      const shouldUpdateAvatar = !!resolvedAvatarUrl && resolvedAvatarUrl !== contact.avatar_url;

      if (shouldUpdateName || shouldUpdateAvatar) {
        await supabaseAdmin
          .from("contacts")
          .update({
            name: shouldUpdateName ? ProfileName : contact.name,
            avatar_url: shouldUpdateAvatar ? resolvedAvatarUrl : contact.avatar_url,
            metadata: {
              ...contact.metadata,
              twilio_wa_id: WaId,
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
          name: ProfileName || fromNumber,
          phone: fromNumber,
          avatar_url: resolvedAvatarUrl || null,
          metadata: {
            twilio_wa_id: WaId,
            source: "twilio",
            created_via: "twilio_webhook",
          },
        })
        .select()
        .single();

      if (contactError) {
        console.error("❌ Error creating contact:", contactError);
        return new Response("OK", { status: 200 });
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
          channel: "twilio",
          status: "open",
          priority: "medium",
          last_message: messageContent,
        })
        .select()
        .single();

      if (ticketError) {
        console.error("❌ Error creating ticket:", ticketError);
        return new Response("OK", { status: 200 });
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
      external_message_id: MessageSid,
      external_channel: "twilio",
      status: "received",
    });

    if (msgError) {
      console.error("❌ Error creating message:", msgError);
    } else {
      console.log("✅ Message saved for ticket:", ticket.id);
    }

    const { withinBusinessHours } = evaluateBusinessHours(channel);
    if (!withinBusinessHours) {
      await supabaseAdmin.functions.invoke("send-twilio-message", {
        body: {
          channelId: channel.id,
          to: fromNumber,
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
          details: { channel: "twilio", offlineMessageSent: true },
        },
      });
    } else {
      // Menu routing flow (new tickets + option handling)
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
          senderDisplayName: ProfileName,
          sendMessage: async (message: string) => {
            await supabaseAdmin.functions.invoke("send-twilio-message", {
              body: {
                channelId: channel.id,
                to: fromNumber,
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
            details: { channel: "twilio" },
          },
        });
      } else if (isNewTicket) {
        try {
          const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
            body: {
              message: messageContent,
              tenantId,
              contactId: contact.id,
              ticketId: ticket.id,
              channel: "twilio",
            },
          });

          if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
            console.log("🤖 AI Chatbot responded");
            await supabaseAdmin.functions.invoke("send-twilio-message", {
              body: {
                channelId: channel.id,
                to: fromNumber,
                message: `🤖 ${chatbotResponse.data.response}`,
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
                details: { channel: "twilio" },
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
                details: { channel: "twilio" },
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
              details: { channel: "twilio" },
            },
          });
        }
      }
    }

    // Return TwiML empty response
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
      {
        status: 200,
        headers: { "Content-Type": "text/xml" },
      }
    );
  } catch (error) {
    console.error("❌ Error processing Twilio webhook:", error);
    return new Response("OK", { status: 200 });
  }
});
