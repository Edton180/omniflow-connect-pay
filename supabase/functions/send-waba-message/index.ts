/**
 * WhatsApp Business API Message Sender
 * OmniFlow v8.8.0
 * 
 * Documentation: https://developers.facebook.com/docs/whatsapp/cloud-api
 * Updated to Graph API v24.0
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

interface WABAButton {
  type: "reply";
  reply: {
    id: string;
    title: string;
  };
}

interface WABASection {
  title: string;
  rows: Array<{
    id: string;
    title: string;
    description?: string;
  }>;
}

interface WABATemplate {
  name: string;
  language: { code: string };
  components?: Array<{
    type: string;
    parameters?: Array<{
      type: string;
      text?: string;
      image?: { link: string };
      document?: { link: string; filename?: string };
      video?: { link: string };
    }>;
  }>;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { 
      to, 
      channelId,
      message, 
      phoneNumberId, 
      accessToken, 
      mediaUrl, 
      mediaType, 
      messageId,
      // New advanced features
      type = "text", // text, template, interactive, location, reaction, contacts, sticker
      template, // Template object for HSM
      buttons, // Quick reply buttons (max 3)
      listSections, // List sections for interactive list
      listButtonText, // Button text for list
      headerText, // Header for interactive messages
      footerText, // Footer for interactive messages
      location, // { latitude, longitude, name, address }
      reaction, // { message_id, emoji }
      contacts, // Array of contact objects
      contextMessageId, // For replying to specific message
      previewUrl = false, // Enable link preview
    } = await req.json();

    console.log("📤 WABA send request:", { to, type, message, mediaUrl, mediaType, messageId });

    if (!channelId) {
      return new Response(
        JSON.stringify({ error: "Missing required field: channelId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!to) {
      return new Response(
        JSON.stringify({ error: "Missing required field: to" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Update message status to sending
    if (messageId) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "sending" });
    }

    // Resolve tenant and channel config
    let tenantId: string | null = null;
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const token = authHeader.replace("Bearer ", "");
        const { data: authUser } = await supabaseAdmin.auth.getUser(token);
        const authUserId = authUser?.user?.id;

        if (authUserId) {
          const { data: profile } = await supabaseAdmin
            .from("profiles")
            .select("tenant_id")
            .eq("id", authUserId)
            .maybeSingle();
          tenantId = profile?.tenant_id ?? null;
        }
      } catch (authError) {
        console.warn("⚠️ Could not resolve tenant from auth token:", authError);
      }
    }

    const channelQuery = supabaseAdmin
      .from("channels")
      .select("id, tenant_id, config")
      .eq("id", channelId)
      .limit(1);

    if (tenantId) {
      channelQuery.eq("tenant_id", tenantId);
    }

    const { data: channels, error: channelError } = await channelQuery;
    if (channelError || !channels?.length) {
      return new Response(
        JSON.stringify({ error: "Channel not found or tenant mismatch" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const channelConfig = (channels[0].config || {}) as Record<string, any>;

    // Get credentials from channel config, fallback to channel_configs only for backward compatibility
    let wabaPhoneId = phoneNumberId;
    let wabaAccessToken = accessToken;

    if (!wabaPhoneId || !wabaAccessToken) {
      wabaPhoneId = wabaPhoneId || channelConfig.phone_number_id;
      wabaAccessToken = wabaAccessToken || channelConfig.access_token;
    }

    if ((!wabaPhoneId || !wabaAccessToken) && channels[0].tenant_id) {
      const { data: configs } = await supabaseAdmin
        .from("channel_configs")
        .select("api_key_encrypted, config")
        .eq("config_type", "waba")
        .eq("is_active", true)
        .eq("tenant_id", channels[0].tenant_id)
        .eq("channel_id", channelId)
        .limit(1);

      if (!configs || configs.length === 0) {
        if (messageId) {
          await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
        }
        return new Response(
          JSON.stringify({ error: "WABA not configured" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      wabaAccessToken = wabaAccessToken || configs[0].api_key_encrypted || configs[0].config?.access_token;
      wabaPhoneId = wabaPhoneId || configs[0].config?.phone_number_id;
    }

    // Create signed URL if from Supabase Storage
    let finalMediaUrl = mediaUrl;
    if (mediaUrl && mediaUrl.includes('supabase.co/storage')) {
      try {
        const urlParts = mediaUrl.split('/');
        const bucketIndex = urlParts.findIndex((part: string) => part === 'object') + 2;
        const bucket = urlParts[bucketIndex];
        const path = urlParts.slice(bucketIndex + 1).join('/');
        
        const { data: signedData, error: signError } = await supabaseAdmin.storage
          .from(bucket)
          .createSignedUrl(path, 3600);
        
        if (!signError && signedData?.signedUrl) {
          finalMediaUrl = signedData.signedUrl;
          console.log("✅ Signed URL created for media");
        }
      } catch (signErr) {
        console.error("⚠️ Error creating signed URL, using original:", signErr);
      }
    }

    // Build payload
    let payload: any = {
      messaging_product: "whatsapp",
      to: to,
    };

    // Add context for reply
    if (contextMessageId) {
      payload.context = { message_id: contextMessageId };
    }

    // Handle different message types
    switch (type) {
      case "template":
        // Template message (HSM)
        payload.type = "template";
        payload.template = {
          name: template?.name,
          language: template?.language || { code: "pt_BR" },
          components: template?.components || [],
        };
        console.log("📋 Sending template message:", template?.name);
        break;

      case "interactive":
        // Interactive message with buttons or list
        if (buttons && buttons.length > 0) {
          // Button message (max 3 buttons)
          payload.type = "interactive";
          payload.interactive = {
            type: "button",
            body: { text: message },
            action: {
              buttons: buttons.slice(0, 3).map((btn: any, i: number) => ({
                type: "reply",
                reply: {
                  id: btn.id || `btn_${i}`,
                  title: btn.title.substring(0, 20), // Max 20 chars
                }
              }))
            }
          };
          if (headerText) {
            payload.interactive.header = { type: "text", text: headerText };
          }
          if (footerText) {
            payload.interactive.footer = { text: footerText };
          }
          console.log("🔘 Sending interactive button message");
        } else if (listSections && listSections.length > 0) {
          // List message
          payload.type = "interactive";
          payload.interactive = {
            type: "list",
            body: { text: message },
            action: {
              button: listButtonText || "Ver opções",
              sections: listSections.map((section: WABASection) => ({
                title: section.title,
                rows: section.rows.map(row => ({
                  id: row.id,
                  title: row.title.substring(0, 24),
                  description: row.description?.substring(0, 72),
                }))
              }))
            }
          };
          if (headerText) {
            payload.interactive.header = { type: "text", text: headerText };
          }
          if (footerText) {
            payload.interactive.footer = { text: footerText };
          }
          console.log("📝 Sending interactive list message");
        }
        break;

      case "location":
        // Location message
        payload.type = "location";
        payload.location = {
          latitude: location?.latitude,
          longitude: location?.longitude,
          name: location?.name || "",
          address: location?.address || "",
        };
        console.log("📍 Sending location");
        break;

      case "reaction":
        // Reaction to message
        payload.type = "reaction";
        payload.reaction = {
          message_id: reaction?.message_id,
          emoji: reaction?.emoji || "👍",
        };
        console.log("😀 Sending reaction:", reaction?.emoji);
        break;

      case "contacts":
        // Contact card(s)
        payload.type = "contacts";
        payload.contacts = contacts || [];
        console.log("👤 Sending contacts");
        break;

      case "sticker":
        // Sticker message
        payload.type = "sticker";
        payload.sticker = { link: finalMediaUrl };
        console.log("😊 Sending sticker");
        break;

      case "read":
        // Mark message as read
        payload = {
          messaging_product: "whatsapp",
          status: "read",
          message_id: contextMessageId,
        };
        console.log("✓ Marking message as read");
        break;

      default:
        // Regular text or media message
        if (finalMediaUrl && mediaType) {
          if (mediaType === "image" || mediaType === "img") {
            payload.type = "image";
            payload.image = { link: finalMediaUrl };
            if (message) payload.image.caption = message;
            console.log("🖼️ Sending image");
          } else if (mediaType === "audio" || mediaType === "voice") {
            payload.type = "audio";
            payload.audio = { link: finalMediaUrl };
            console.log("🎵 Sending audio");
          } else if (mediaType === "video") {
            payload.type = "video";
            payload.video = { link: finalMediaUrl };
            if (message) payload.video.caption = message;
            console.log("🎥 Sending video");
          } else {
            payload.type = "document";
            payload.document = { link: finalMediaUrl };
            if (message) payload.document.caption = message;
            console.log("📄 Sending document");
          }
        } else {
          // Text message
          payload.type = "text";
          payload.text = { 
            body: message || "Empty message",
            preview_url: previewUrl,
          };
          console.log("💬 Sending text message");
        }
    }

    console.log("🚀 Sending to WABA:", JSON.stringify(payload, null, 2));

    // Send message via WABA with timeout (Graph API v24.0)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout
    
    let response;
    try {
      response = await fetch(
        `https://graph.facebook.com/v24.0/${wabaPhoneId}/messages`,
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${wabaAccessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await response.json();

    if (!response.ok) {
      console.error("❌ WABA API error:", data);
      if (messageId) {
        await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
      }
      return new Response(
        JSON.stringify({ error: data.error?.message || "Failed to send message", details: data }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("✅ WABA message sent successfully:", data);

    // Update message status to sent
    if (messageId && data.messages?.[0]?.id) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
        status: "sent",
        externalMessageId: data.messages[0].id,
        externalChannel: "waba",
      });
    }

    return new Response(JSON.stringify({ success: true, data }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("❌ Error sending WABA message:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
