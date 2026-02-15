/**
 * Evolution API Message Sender
 * OmniFlow v8.8.0
 * 
 * Documentation: https://doc.evolution-api.com (v2)
 * Supports all message types: text, media, buttons, lists, templates
 * 
 * UPDATED: Deno 0.208.0 + Supabase-JS 2.74.0
 * FIXED: Added missing break statement in text case
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { updateMessageStatusByInternalId } from "../_shared/message-status.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface EvolutionButton {
  buttonId: string;
  buttonText: { displayText: string };
  type?: number;
}

interface EvolutionListRow {
  title: string;
  description?: string;
  rowId: string;
}

interface EvolutionListSection {
  title: string;
  rows: EvolutionListRow[];
}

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
      mediaType,
      mediaCaption,
      fileName,
      // Message type
      type = "text", // text, image, video, audio, document, sticker, location, contact, buttons, list, template
      // Interactive
      buttons, // Array of {buttonId, buttonText}
      listTitle,
      listDescription,
      listButtonText,
      listSections, // Array of {title, rows: [{title, description, rowId}]}
      // Location
      latitude,
      longitude,
      locationName,
      locationAddress,
      // Contact
      contactName,
      contactPhone,
      // Template (for WABA via Evolution)
      templateName,
      templateLanguage,
      templateComponents,
      // Options
      messageId, // Internal message ID for status tracking
      replyToMessageId,
      mentionedJid,
      delay,
      // v8.5.0 additions
      linkPreview = true,
    } = await req.json();

    console.log("📤 Evolution API v2 request:", { to, type, channelId });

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
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
        status: "sending",
        externalChannel: "evolution",
      });
    }

    // Get Evolution API configuration from channel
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
      server_url?: string;
      instance_name?: string;
      api_key?: string;
    };

    if (!config.server_url || !config.instance_name || !config.api_key) {
      return new Response(
        JSON.stringify({ error: "Evolution API not configured properly" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const baseUrl = config.server_url.replace(/\/$/, "");
    const instance = config.instance_name;
    const apiKey = config.api_key;

    // Normalize phone number - Evolution API v2 expects just the number without @s.whatsapp.net
    let normalizedNumber = to.replace(/[\s\-\(\)\+]/g, "");
    if (normalizedNumber.includes("@")) {
      normalizedNumber = normalizedNumber.split("@")[0];
    }

    // Build request based on message type
    let endpoint = "";
    let payload: any = {};

    // Evolution API v2 uses simpler payload structure
    const messageDelay = delay || 1200;

    // Handle quoted message (reply)
    const quotedOptions = replyToMessageId ? {
      quoted: {
        key: {
          id: replyToMessageId,
        },
      },
    } : {};

    // Handle mentions
    const mentionOptions = mentionedJid ? {
      mentionsEveryOne: false,
      mentioned: [mentionedJid],
    } : {};

    switch (type) {
      case "text":
        // CORRECTED: Evolution API v2 sendText endpoint
        endpoint = `/message/sendText/${instance}`;
        payload = {
          number: normalizedNumber,
          text: message || "",
          delay: messageDelay,
          linkPreview: linkPreview,
          ...quotedOptions,
          ...mentionOptions,
        };
        console.log("💬 Sending text message (v2 format)");
        break; // FIXED: Added missing break statement

      case "image":
        // CORRECTED: Evolution API v2 sendMedia endpoint for images
        endpoint = `/message/sendMedia/${instance}`;
        payload = {
          number: normalizedNumber,
          mediatype: "image",
          media: mediaUrl,
          caption: mediaCaption || message || "",
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("🖼️ Sending image (v2 format)");
        break;

      case "video":
        endpoint = `/message/sendMedia/${instance}`;
        payload = {
          number: normalizedNumber,
          mediatype: "video",
          media: mediaUrl,
          caption: mediaCaption || message || "",
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("🎥 Sending video (v2 format)");
        break;

      case "audio":
        // CORRECTED: Evolution API v2 uses /message/sendAudio (not sendWhatsAppAudio)
        endpoint = `/message/sendAudio/${instance}`;
        payload = {
          number: normalizedNumber,
          audio: mediaUrl,
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("🎵 Sending audio (v2 format)");
        break;

      case "document":
        endpoint = `/message/sendMedia/${instance}`;
        payload = {
          number: normalizedNumber,
          mediatype: "document",
          media: mediaUrl,
          caption: mediaCaption || "",
          fileName: fileName || "document",
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("📄 Sending document (v2 format)");
        break;

      case "sticker":
        endpoint = `/message/sendSticker/${instance}`;
        payload = {
          number: normalizedNumber,
          sticker: mediaUrl,
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("😊 Sending sticker (v2 format)");
        break;

      case "location":
        endpoint = `/message/sendLocation/${instance}`;
        payload = {
          number: normalizedNumber,
          latitude: latitude,
          longitude: longitude,
          name: locationName || "",
          address: locationAddress || "",
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("📍 Sending location (v2 format)");
        break;

      case "contact":
        endpoint = `/message/sendContact/${instance}`;
        payload = {
          number: normalizedNumber,
          contact: [
            {
              fullName: contactName,
              wuid: contactPhone?.replace(/\D/g, ""),
              phoneNumber: contactPhone,
            },
          ],
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("👤 Sending contact (v2 format)");
        break;

      case "buttons":
        // Evolution API v2 button messages
        endpoint = `/message/sendButtons/${instance}`;
        payload = {
          number: normalizedNumber,
          title: message?.substring(0, 60) || "Selecione uma opção",
          description: mediaCaption || "",
          footer: "",
          buttons: (buttons || []).slice(0, 3).map((btn: any, i: number) => ({
            buttonId: btn.id || `btn_${i}`,
            buttonText: { displayText: btn.text || btn.title },
            type: 1,
          })),
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("🔘 Sending buttons (v2 format)");
        break;

      case "list":
        endpoint = `/message/sendList/${instance}`;
        payload = {
          number: normalizedNumber,
          title: listTitle || message || "Menu",
          description: listDescription || "",
          buttonText: listButtonText || "Ver opções",
          footerText: "",
          sections: (listSections || []).map((section: EvolutionListSection) => ({
            title: section.title,
            rows: section.rows.map((row: EvolutionListRow) => ({
              title: row.title,
              description: row.description || "",
              rowId: row.rowId,
            })),
          })),
          delay: messageDelay,
          ...quotedOptions,
        };
        console.log("📝 Sending list (v2 format)");
        break;

      case "template":
        // For WABA templates via Evolution API
        endpoint = `/message/sendTemplate/${instance}`;
        payload = {
          number: normalizedNumber,
          name: templateName,
          language: templateLanguage || "pt_BR",
          components: templateComponents || [],
          delay: messageDelay,
        };
        console.log("📋 Sending template (v2 format)");
        break;

      default:
        // Fallback to text
        endpoint = `/message/sendText/${instance}`;
        payload = {
          number: normalizedNumber,
          text: message || "Empty message",
          delay: messageDelay,
          linkPreview: linkPreview,
        };
        console.log("💬 Sending text (fallback)");
    }

    console.log(`🚀 Sending to Evolution API: ${baseUrl}${endpoint}`);
    console.log("📦 Payload:", JSON.stringify(payload, null, 2));

    // Send request with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    let response;
    try {
      response = await fetch(`${baseUrl}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await response.json();

    if (!response.ok) {
      console.error("❌ Evolution API error:", data);
      if (messageId) {
        await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
          status: "failed",
          externalChannel: "evolution",
        });
      }
      return new Response(
        JSON.stringify({ error: data.message || "Failed to send message", details: data }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("✅ Evolution message sent:", data);

    // Update message status
    if (messageId) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
        status: "sent",
        externalMessageId: data.key?.id,
        externalChannel: "evolution",
      });
    }

    return new Response(
      JSON.stringify({ success: true, data, message_id: data.key?.id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("❌ Error in Evolution API:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
