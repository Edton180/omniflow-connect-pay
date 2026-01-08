/**
 * Twilio WhatsApp Webhook Handler
 * OmniFlow v8.4.0
 * 
 * Receives incoming messages and status updates from Twilio
 * Documentation: https://www.twilio.com/docs/messaging/guides/webhook-request
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-twilio-signature",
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

    // Parse form data (Twilio sends application/x-www-form-urlencoded)
    let formData: Record<string, string> = {};
    
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      const params = new URLSearchParams(text);
      params.forEach((value, key) => {
        formData[key] = value;
      });
    } else if (contentType.includes("application/json")) {
      formData = await req.json();
    }

    console.log("📨 Twilio webhook received:", JSON.stringify(formData, null, 2));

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

      // Update message status
      await supabaseAdmin
        .from("messages")
        .update({ status })
        .eq("telegram_message_id", SmsSid);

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
      const config = c.config as { whatsapp_number?: string };
      const channelNumber = config?.whatsapp_number?.replace(/[\s\-\(\)\+whatsapp:]/g, "");
      return channelNumber === toNumber;
    });

    if (!channel) {
      console.log("⚠️ No matching Twilio channel found");
      return new Response("OK", { status: 200 });
    }

    const tenantId = channel.tenant_id;
    console.log("📡 Channel found:", channel.id, "Tenant:", tenantId);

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
      // Update contact metadata
      if (ProfileName && ProfileName !== contact.name) {
        await supabaseAdmin
          .from("contacts")
          .update({
            name: ProfileName,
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
      telegram_message_id: MessageSid, // Storing Twilio SID
      status: "received",
    });

    if (msgError) {
      console.error("❌ Error creating message:", msgError);
    } else {
      console.log("✅ Message saved for ticket:", ticket.id);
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
            channel: "twilio",
          },
        });

        if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
          console.log("🤖 AI Chatbot responded");
          await supabaseAdmin.functions.invoke("send-twilio-message", {
            body: {
              channelId: channel.id,
              to: fromNumber,
              message: chatbotResponse.data.response,
            },
          });
        }
      } catch (chatbotError) {
        console.log("⚠️ AI Chatbot not available:", chatbotError);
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
