/**
 * Facebook Messenger & Instagram Message Sender
 * OmniFlow v8.9.2
 * 
 * Standardized to Deno 0.208.0 + Supabase-JS 2.74.0
 * Facebook Graph API v24.0
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { updateMessageStatusByInternalId } from "../_shared/message-status.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GRAPH_API_VERSION = "v24.0";

// Timeout helper for fetch requests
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

interface QuickReply {
  content_type: "text" | "user_phone_number" | "user_email";
  title?: string;
  payload?: string;
  image_url?: string;
}

interface TemplateButton {
  type: "web_url" | "postback" | "phone_number";
  title: string;
  url?: string;
  payload?: string;
}

interface GenericElement {
  title: string;
  subtitle?: string;
  image_url?: string;
  default_action?: {
    type: string;
    url: string;
    webview_height_ratio?: string;
  };
  buttons?: TemplateButton[];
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
      platform = "facebook",
      pageAccessToken,
      messageId,
      type = "text",
      quickReplies,
      templateType,
      buttons,
      elements,
      mediaUrl,
      mediaType,
      action,
      tag,
      notificationType = "REGULAR",
    } = await req.json();

    console.log("📤 Facebook/Instagram message request:", { recipientId, platform, type, message });

    if (!channelId) {
      return new Response(
        JSON.stringify({ error: "Missing required field: channelId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!recipientId) {
      return new Response(
        JSON.stringify({ error: "Missing required field: recipientId" }),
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
      if (messageId) {
        await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
      }
      return new Response(
        JSON.stringify({ error: "Channel not found or tenant mismatch" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const channelConfig = (channels[0].config || {}) as Record<string, any>;

    // Get credentials from channel config, fallback to channel_configs
    let accessToken = pageAccessToken || channelConfig.page_access_token || channelConfig.access_token;

    if (!accessToken) {
      const configType = platform === "instagram" ? "instagram" : "facebook";
      const { data: configs } = await supabaseAdmin
        .from("channel_configs")
        .select("api_key_encrypted, config")
        .eq("config_type", configType)
        .eq("is_active", true)
        .eq("tenant_id", channels[0].tenant_id)
        .eq("channel_id", channelId)
        .limit(1);

      if (!configs || configs.length === 0) {
        if (messageId) {
          await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
        }
        return new Response(
          JSON.stringify({ error: `${platform} not configured` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      accessToken = configs[0].api_key_encrypted || configs[0].config?.access_token;
    }

    // Build message payload
    let messagePayload: any = {
      recipient: { id: recipientId },
      notification_type: notificationType,
    };

    // Add message tag if provided
    if (tag) {
      messagePayload.messaging_type = "MESSAGE_TAG";
      messagePayload.tag = tag;
    } else {
      messagePayload.messaging_type = "RESPONSE";
    }

    // Handle different message types
    switch (type) {
      case "action":
        messagePayload = {
          recipient: { id: recipientId },
          sender_action: action || "typing_on",
        };
        console.log("⌨️ Sending sender action:", action);
        break;

      case "template":
        if (templateType === "button") {
          messagePayload.message = {
            attachment: {
              type: "template",
              payload: {
                template_type: "button",
                text: message,
                buttons: (buttons || []).slice(0, 3).map((btn: TemplateButton) => ({
                  type: btn.type || "postback",
                  title: btn.title,
                  url: btn.url,
                  payload: btn.payload || btn.title,
                })),
              },
            },
          };
          console.log("🔘 Sending button template");
        } else if (templateType === "generic") {
          messagePayload.message = {
            attachment: {
              type: "template",
              payload: {
                template_type: "generic",
                elements: (elements || []).slice(0, 10).map((el: GenericElement) => ({
                  title: el.title,
                  subtitle: el.subtitle,
                  image_url: el.image_url,
                  default_action: el.default_action,
                  buttons: el.buttons?.slice(0, 3),
                })),
              },
            },
          };
          console.log("🎠 Sending generic template (carousel)");
        }
        break;

      case "media":
        let attachmentType = mediaType === "file" ? "file" : mediaType;
        if (!["image", "video", "audio", "file"].includes(attachmentType)) {
          attachmentType = "file";
        }
        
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
        messagePayload.message = {
          text: message,
        };

        if (quickReplies && quickReplies.length > 0) {
          messagePayload.message.quick_replies = quickReplies.slice(0, 13).map((qr: QuickReply) => ({
            content_type: qr.content_type || "text",
            title: qr.title?.substring(0, 20),
            payload: qr.payload || qr.title,
            image_url: qr.image_url,
          }));
          console.log("💬 Sending text with quick replies");
        } else {
          console.log("💬 Sending text message");
        }
    }

    const endpoint = `https://graph.facebook.com/${GRAPH_API_VERSION}/me/messages`;

    console.log("🚀 Sending to Facebook/Instagram:", JSON.stringify(messagePayload, null, 2).substring(0, 500));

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
      console.error(`❌ ${platform} API error:`, data);
      if (messageId) {
        await updateMessageStatusByInternalId(supabaseAdmin, messageId, { status: "failed" });
      }
      return new Response(
        JSON.stringify({ error: data.error?.message || "Failed to send message", details: data }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`✅ ${platform} message sent successfully:`, data);

    // Update message status to sent
    if (messageId && data.message_id) {
      await updateMessageStatusByInternalId(supabaseAdmin, messageId, {
        status: "sent",
        externalMessageId: data.message_id,
        externalChannel: "facebook",
      });
    }

    return new Response(JSON.stringify({ success: true, data }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("❌ Error sending message:", error);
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
