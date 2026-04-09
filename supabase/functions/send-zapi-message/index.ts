import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { action, channel_id, to, message, media_url, media_type } = body;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get channel config
    const { data: channel, error: channelError } = await supabase
      .from("channels")
      .select("config")
      .eq("id", channel_id)
      .eq("type", "zapi")
      .single();

    if (channelError || !channel) {
      return new Response(JSON.stringify({ error: "Channel not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const config = channel.config as any;
    const instanceId = config?.instance_id;
    const token = config?.token;
    const clientToken = config?.client_token;

    if (!instanceId || !token) {
      return new Response(JSON.stringify({ error: "Z-API credentials not configured" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const baseUrl = `https://api.z-api.io/instances/${instanceId}/token/${token}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (clientToken) {
      headers["Client-Token"] = clientToken;
    }

    let endpoint = "";
    let payload: any = {};

    if (action === "send-text" || !media_url) {
      endpoint = "/send-text";
      payload = { phone: to, message };
    } else if (media_url) {
      endpoint = "/send-image";
      if (media_type === "document") endpoint = "/send-document";
      if (media_type === "audio") endpoint = "/send-audio";
      payload = { phone: to, image: media_url, caption: message };
      if (media_type === "document") payload = { phone: to, document: media_url, fileName: "document" };
      if (media_type === "audio") payload = { phone: to, audio: media_url };
    }

    const response = await fetch(`${baseUrl}${endpoint}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const result = await response.json();

    if (!response.ok) {
      console.error("Z-API send error:", result);
      return new Response(JSON.stringify({ error: "Failed to send message", details: result }), {
        status: response.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log("✅ Z-API message sent:", result);

    return new Response(JSON.stringify({ success: true, data: result }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("❌ Z-API send error:", error);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
