/**
 * Evolution API Message Sender
 * OmniFlow v8.4.0
 * 
 * Documentation: https://doc.evolution-api.com
 * Supports all message types: text, media, buttons, lists, templates
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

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
    } = await req.json();

    console.log("📤 Evolution API request:", { to, type, channelId });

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
      await supabaseAdmin.from("messages").update({ status: "sending" }).eq("id", messageId);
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

    // Normalize phone number
    let normalizedTo = to.replace(/[\s\-\(\)]/g, "");
    if (!normalizedTo.includes("@")) {
      normalizedTo = normalizedTo.replace(/^\+/, "") + "@s.whatsapp.net";
    }

    // Build request based on message type
    let endpoint = "";
    let payload: any = {};

    const basePayload = {
      number: normalizedTo,
      options: {
        delay: delay || 1200,
        presence: "composing",
      },
    };

    if (replyToMessageId) {
      basePayload.options = {
        ...basePayload.options,
        quoted: { key: { id: replyToMessageId } },
      } as any;
    }

    if (mentionedJid) {
      basePayload.options = {
        ...basePayload.options,
        mentions: { everyOne: false, mentioned: [mentionedJid] },
      } as any;
    }

    switch (type) {
      case "text":
        endpoint = `/message/sendText/${instance}`;
        payload = {
          ...basePayload,
          textMessage: { text: message || "" },
        };
        console.log("💬 Sending text message");
        break;

      case "image":
        endpoint = `/message/sendMedia/${instance}`;
        payload = {
          ...basePayload,
          mediaMessage: {
            mediatype: "image",
            media: mediaUrl,
            caption: mediaCaption || message || "",
          },
        };
        console.log("🖼️ Sending image");
        break;

      case "video":
        endpoint = `/message/sendMedia/${instance}`;
        payload = {
          ...basePayload,
          mediaMessage: {
            mediatype: "video",
            media: mediaUrl,
            caption: mediaCaption || message || "",
          },
        };
        console.log("🎥 Sending video");
        break;

      case "audio":
        endpoint = `/message/sendWhatsAppAudio/${instance}`;
        payload = {
          ...basePayload,
          audioMessage: {
            audio: mediaUrl,
          },
        };
        console.log("🎵 Sending audio");
        break;

      case "document":
        endpoint = `/message/sendMedia/${instance}`;
        payload = {
          ...basePayload,
          mediaMessage: {
            mediatype: "document",
            media: mediaUrl,
            caption: mediaCaption || "",
            fileName: fileName || "document",
          },
        };
        console.log("📄 Sending document");
        break;

      case "sticker":
        endpoint = `/message/sendSticker/${instance}`;
        payload = {
          ...basePayload,
          stickerMessage: {
            image: mediaUrl,
          },
        };
        console.log("😊 Sending sticker");
        break;

      case "location":
        endpoint = `/message/sendLocation/${instance}`;
        payload = {
          ...basePayload,
          locationMessage: {
            degreesLatitude: latitude,
            degreesLongitude: longitude,
            name: locationName || "",
            address: locationAddress || "",
          },
        };
        console.log("📍 Sending location");
        break;

      case "contact":
        endpoint = `/message/sendContact/${instance}`;
        payload = {
          ...basePayload,
          contactMessage: [
            {
              fullName: contactName,
              wuid: contactPhone?.replace(/\D/g, "") + "@s.whatsapp.net",
              phoneNumber: contactPhone,
            },
          ],
        };
        console.log("👤 Sending contact");
        break;

      case "buttons":
        endpoint = `/message/sendButtons/${instance}`;
        payload = {
          ...basePayload,
          buttonMessage: {
            title: message?.substring(0, 60) || "Selecione uma opção",
            description: mediaCaption || "",
            footerText: "",
            buttons: (buttons || []).slice(0, 3).map((btn: any, i: number) => ({
              buttonId: btn.id || `btn_${i}`,
              buttonText: { displayText: btn.text || btn.title },
              type: 1,
            })),
          },
        };
        console.log("🔘 Sending buttons");
        break;

      case "list":
        endpoint = `/message/sendList/${instance}`;
        payload = {
          ...basePayload,
          listMessage: {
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
          },
        };
        console.log("📝 Sending list");
        break;

      case "template":
        // For WABA templates via Evolution API
        endpoint = `/message/sendTemplate/${instance}`;
        payload = {
          ...basePayload,
          templateMessage: {
            name: templateName,
            language: templateLanguage || "pt_BR",
            components: templateComponents || [],
          },
        };
        console.log("📋 Sending template");
        break;

      default:
        // Fallback to text
        endpoint = `/message/sendText/${instance}`;
        payload = {
          ...basePayload,
          textMessage: { text: message || "Empty message" },
        };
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
        await supabaseAdmin.from("messages").update({ status: "failed" }).eq("id", messageId);
      }
      return new Response(
        JSON.stringify({ error: data.message || "Failed to send message", details: data }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("✅ Evolution message sent:", data);

    // Update message status
    if (messageId) {
      await supabaseAdmin
        .from("messages")
        .update({
          status: "sent",
          telegram_message_id: data.key?.id || null, // Reusing field for external message ID
        })
        .eq("id", messageId);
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
