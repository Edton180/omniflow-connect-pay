/**
 * Twilio WhatsApp Message Sender
 * OmniFlow v8.8.0
 * 
 * Documentation: https://www.twilio.com/docs/whatsapp
 * Supports: Text, Media, Templates (Content API)
 * 
 * UPDATED: Deno 0.208.0 + Supabase-JS 2.74.0
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { updateMessageStatusByInternalId } from "../_shared/message-status.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const {
      // Required
      to,
      channelId,
      // Message content
      message,
      // Media
      mediaUrl,
      // Template (Content API)
      contentSid, // Twilio Content SID
      contentVariables, // Template variables as object
      // Options
      messageId,
      statusCallback,
    } = await req.json();

    console.log("📤 Twilio WhatsApp request:", { to, channelId, contentSid });

    if (!to || !channelId) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: to, channelId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Update message status
    if (messageId) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "sending" });
    }

    // Get Twilio configuration from channel
    const { data: channel, error: channelError } = await supabaseAdmin
      .from("channels")
      .select("config")
      .eq("id", channelId)
      .single();

    if (channelError || !channel) {
      console.error("❌ Channel not found:", channelError);
      return new Response(
        JSON.stringify({ error: "Channel not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const config = channel.config as {
      account_sid?: string;
      auth_token?: string;
      whatsapp_number?: string;
      messaging_service_sid?: string;
    };

    if (!config.account_sid || !config.auth_token || !config.whatsapp_number) {
      return new Response(
        JSON.stringify({ error: "Twilio not configured properly" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Normalize phone number
    let normalizedTo = to.replace(/[\s\-\(\)]/g, "");
    if (!normalizedTo.startsWith("+")) {
      normalizedTo = "+" + normalizedTo;
    }
    if (!normalizedTo.startsWith("whatsapp:")) {
      normalizedTo = "whatsapp:" + normalizedTo;
    }

    // Format sender number
    let fromNumber = config.whatsapp_number;
    if (!fromNumber.startsWith("whatsapp:")) {
      fromNumber = "whatsapp:" + fromNumber;
    }

    // Build request body
    const formData = new URLSearchParams();
    formData.append("To", normalizedTo);
    formData.append("From", fromNumber);

    // Use Content API for templates
    if (contentSid) {
      formData.append("ContentSid", contentSid);
      if (contentVariables) {
        formData.append("ContentVariables", JSON.stringify(contentVariables));
      }
      console.log("📋 Sending template message:", contentSid);
    } else if (mediaUrl) {
      // Media message
      formData.append("MediaUrl", mediaUrl);
      if (message) {
        formData.append("Body", message);
      }
      console.log("🖼️ Sending media message");
    } else {
      // Text message
      formData.append("Body", message || "Empty message");
      console.log("💬 Sending text message");
    }

    // Status callback
    if (statusCallback) {
      formData.append("StatusCallback", statusCallback);
    }

    // Use Messaging Service if configured
    if (config.messaging_service_sid) {
      formData.delete("From");
      formData.append("MessagingServiceSid", config.messaging_service_sid);
    }

    // Build auth header
    const auth = btoa(`${config.account_sid}:${config.auth_token}`);

    console.log("🚀 Sending to Twilio API");

    // Send request with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    let response;
    try {
      response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${config.account_sid}/Messages.json`,
        {
          method: "POST",
          headers: {
            "Authorization": `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: formData.toString(),
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await response.json();

    if (!response.ok) {
      console.error("❌ Twilio API error:", data);
      if (messageId) {
        await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
      }
      return new Response(
        JSON.stringify({
          error: data.message || "Failed to send message",
          code: data.code,
          more_info: data.more_info,
        }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("✅ Twilio message sent:", data.sid);

    // Update message status
    if (messageId) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
        status: "sent",
        externalMessageId: data.sid,
        externalChannel: "twilio",
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        sid: data.sid,
        status: data.status,
        date_sent: data.date_sent,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("❌ Error in Twilio API:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
