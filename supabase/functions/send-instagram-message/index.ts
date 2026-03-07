/**
 * Instagram Direct Message Sender
 * OmniFlow v8.9.2
 * 
 * Standardized to Deno 0.208.0 + Supabase-JS 2.74.0
 * Instagram Graph API v24.0
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
// Inline message status update to avoid shared module bundling issues
async function updateMessageStatusByInternalId(
  supabaseAdmin: any,
  messageId: string,
  payload: { status: string; externalMessageId?: string | null; externalChannel?: string | null },
): Promise<void> {
  const updatePayload: Record<string, unknown> = { status: payload.status };
  if (payload.externalMessageId) {
    updatePayload.external_message_id = payload.externalMessageId;
  }
  if (payload.externalChannel) {
    updatePayload.external_channel = payload.externalChannel;
  }
  const { error } = await supabaseAdmin.from("messages").update(updatePayload).eq("id", messageId);
  if (error) throw error;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GRAPH_API_VERSION = "v24.0";
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

// Timeout helper
const fetchWithTimeout = async (url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);
    return response;
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error(`Request timeout after ${timeoutMs}ms`);
    }
    throw error;
  }
};

interface InstagramQuickReply {
  content_type: "text";
  title: string;
  payload: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const {
      recipientId,
      channelId,
      message,
      messageId,
      type = "text",
      mediaUrl,
      mediaType,
      quickReplies,
      elements,
      reactionType,
      reactionMessageId,
    } = await req.json();

    console.log("📸 Instagram DM request:", { recipientId, type, channelId });

    if (!recipientId || !channelId) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: recipientId, channelId" }),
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

    // Get Instagram configuration from channel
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
      page_id?: string;
      access_token?: string;
      instagram_account_id?: string;
    };

    if (!config.access_token || !config.instagram_account_id) {
      return new Response(
        JSON.stringify({ error: "Instagram not configured properly. Need access_token and instagram_account_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const igUserId = config.instagram_account_id;
    const accessToken = config.access_token;

    // Build message payload based on type
    let messagePayload: any = {
      recipient: { id: recipientId },
    };

    switch (type) {
      case "text":
        messagePayload.message = { text: message || "" };
        
        if (quickReplies && quickReplies.length > 0) {
          messagePayload.message.quick_replies = quickReplies.slice(0, 13).map((qr: InstagramQuickReply) => ({
            content_type: "text",
            title: qr.title.substring(0, 20),
            payload: qr.payload || qr.title,
          }));
          console.log("💬 Sending text with quick replies");
        } else {
          console.log("💬 Sending text message");
        }
        break;

      case "image":
        messagePayload.message = {
          attachment: {
            type: "image",
            payload: {
              url: mediaUrl,
              is_reusable: true,
            },
          },
        };
        console.log("🖼️ Sending image");
        break;

      case "video":
        messagePayload.message = {
          attachment: {
            type: "video",
            payload: {
              url: mediaUrl,
              is_reusable: true,
            },
          },
        };
        console.log("🎥 Sending video");
        break;

      case "sticker":
        messagePayload.message = {
          attachment: {
            type: "image",
            payload: {
              url: mediaUrl,
              is_reusable: false,
            },
          },
        };
        console.log("😊 Sending sticker");
        break;

      case "generic_template":
        messagePayload.message = {
          attachment: {
            type: "template",
            payload: {
              template_type: "generic",
              elements: (elements || []).slice(0, 10).map((el: any) => ({
                title: el.title,
                subtitle: el.subtitle,
                image_url: el.image_url,
                default_action: el.default_action ? {
                  type: "web_url",
                  url: el.default_action.url,
                } : undefined,
                buttons: el.buttons?.slice(0, 3).map((btn: any) => ({
                  type: btn.type || "web_url",
                  title: btn.title,
                  url: btn.url,
                  payload: btn.payload,
                })),
              })),
            },
          },
        };
        console.log("🎠 Sending generic template");
        break;

      case "reaction":
        if (!reactionMessageId) {
          return new Response(
            JSON.stringify({ error: "reactionMessageId required for reaction type" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        messagePayload = {
          recipient: { id: recipientId },
          sender_action: "react",
          payload: {
            message_id: reactionMessageId,
            reaction: reactionType || "love",
          },
        };
        console.log("❤️ Sending reaction:", reactionType);
        break;

      case "media":
        const attachmentType = mediaType === "video" ? "video" : "image";
        messagePayload.message = {
          attachment: {
            type: attachmentType,
            payload: {
              url: mediaUrl,
              is_reusable: true,
            },
          },
        };
        console.log(`📎 Sending ${attachmentType} media`);
        break;

      default:
        messagePayload.message = { text: message || "Empty message" };
        console.log("💬 Sending text (default)");
    }

    // Send to Instagram Graph API
    const endpoint = `${GRAPH_API_BASE}/${igUserId}/messages`;
    
    console.log(`🚀 Sending to Instagram API: ${endpoint}`);
    console.log("📦 Payload:", JSON.stringify(messagePayload, null, 2).substring(0, 500));

    const response = await fetchWithTimeout(
      `${endpoint}?access_token=${accessToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(messagePayload),
      },
      30000
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("❌ Instagram API error:", data);
      if (messageId) {
        await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
      }
      return new Response(
        JSON.stringify({ 
          error: data.error?.message || "Failed to send Instagram message", 
          details: data,
          error_code: data.error?.code,
          error_subcode: data.error?.error_subcode,
        }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("✅ Instagram message sent:", data);

    // Update message status
    if (messageId && data.message_id) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
        status: "sent",
        externalMessageId: data.message_id,
        externalChannel: "instagram",
      });
    }

    return new Response(
      JSON.stringify({ success: true, data, message_id: data.message_id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("❌ Error in Instagram API:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
