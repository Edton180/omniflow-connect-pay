import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { updateMessageStatusByExternalId } from "../_shared/message-status.ts";
import { processIncomingMessage } from "../../../src/core/messageProcessor.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-twilio-signature",
};

async function validateTwilioSignature(signature: string | null, url: string, params: Record<string, string>, authToken: string): Promise<boolean> {
  if (!signature) return false;
  try {
    const sortedParams = Object.keys(params).sort().map((key) => key + params[key]).join("");
    const data = url + sortedParams;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encoder.encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const signatureBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
    const signatureBytes = new Uint8Array(signatureBuffer);
    let binaryString = "";
    for (let i = 0; i < signatureBytes.length; i++) binaryString += String.fromCharCode(signatureBytes[i]);
    return signature === btoa(binaryString);
  } catch {
    return false;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const rawBody = await req.text();

    const contentType = req.headers.get("content-type") || "";
    let formData: Record<string, string> = {};
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const params = new URLSearchParams(rawBody);
      params.forEach((value, key) => {
        formData[key] = value;
      });
    }

    const { MessageStatus, SmsSid, From, To, Body, MessageSid, ProfileName, ProfilePicUrl, AvatarUrl, ButtonText, ButtonPayload, ListId, ListTitle } = formData;

    if (MessageStatus && SmsSid) {
      let status = MessageStatus.toLowerCase();
      if (!["sent", "delivered", "read", "failed"].includes(status)) status = status === "undelivered" ? "failed" : "sent";
      await updateMessageStatusByExternalId(supabaseAdmin, SmsSid, status, "twilio");
      return new Response("OK", { status: 200 });
    }

    if (!From || !To) return new Response("OK", { status: 200 });

    const fromNumber = From.replace("whatsapp:", "").replace("+", "");
    const toNumber = To.replace("whatsapp:", "").replace("+", "");

    const { data: channels } = await supabaseAdmin.from("channels").select("*").eq("type", "twilio").eq("status", "active");
    const channel = channels?.find((c) => {
      const config = c.config as { whatsapp_number?: string; auth_token?: string };
      return config?.whatsapp_number?.replace(/[\s\-\(\)\+whatsapp:]/g, "") === toNumber;
    });
    if (!channel) return new Response("OK", { status: 200 });

    const twilioSignature = req.headers.get("x-twilio-signature");
    const channelConfig = channel.config as { auth_token?: string };
    if (channelConfig?.auth_token && twilioSignature) {
      await validateTwilioSignature(twilioSignature, req.url, formData, channelConfig.auth_token);
    }

    let messageContent = Body || "";
    if (ButtonText || ButtonPayload) messageContent = ButtonText || ButtonPayload;
    if (ListId || ListTitle) messageContent = ListTitle || ListId;

    await processIncomingMessage(
      {
        channel: "twilio",
        tenant_id: channel.tenant_id,
        channel_id: channel.id,
        from: fromNumber,
        body: messageContent,
        message_sid: MessageSid || crypto.randomUUID(),
        profile_picture: ProfilePicUrl || AvatarUrl || null,
        timestamp: new Date().toISOString(),
        contact: {
          external_user_id: fromNumber,
          profile_picture: ProfilePicUrl || AvatarUrl || null,
        },
        message: {
          message_id: MessageSid || crypto.randomUUID(),
          type: "text",
          content: messageContent,
        },
        raw_payload: formData,
      },
      {
        supabaseAdmin,
        sendMessage: async (message: string) => {
          await supabaseAdmin.functions.invoke("send-twilio-message", {
            body: { channelId: channel.id, to: fromNumber, message },
          });
        },
      },
    );

    return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { status: 200, headers: { "Content-Type": "text/xml" } });
  } catch (error) {
    console.error("❌ Error processing Twilio webhook:", error);
    return new Response("OK", { status: 200 });
  }
});
