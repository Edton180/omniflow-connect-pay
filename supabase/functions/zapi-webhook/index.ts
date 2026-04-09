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
    console.log("📨 Z-API webhook received:", JSON.stringify(body).substring(0, 500));

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Z-API sends different event types
    const eventType = body.event || body.type;
    const phone = body.phone || body.from || body.chatId?.replace("@c.us", "");
    const instanceId = body.instanceId;

    if (!instanceId) {
      return new Response(JSON.stringify({ error: "Missing instanceId" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Find channel by instance ID
    const { data: channel } = await supabase
      .from("channels")
      .select("id, tenant_id, config")
      .eq("type", "zapi")
      .eq("status", "active")
      .filter("config->>instance_id", "eq", instanceId)
      .maybeSingle();

    if (!channel) {
      console.log("⚠️ No channel found for Z-API instance:", instanceId);
      return new Response(JSON.stringify({ error: "Channel not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Handle message received
    if (eventType === "ReceivedCallback" || eventType === "message" || body.text) {
      const messageText = body.text?.message || body.body || body.text || "";
      const senderName = body.senderName || body.pushName || phone || "Unknown";
      const isGroup = body.isGroup || false;

      if (isGroup) {
        return new Response(JSON.stringify({ message: "Group messages ignored" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Find or create contact
      let contact;
      const { data: existingContact } = await supabase
        .from("contacts")
        .select("id")
        .eq("tenant_id", channel.tenant_id)
        .eq("phone", phone)
        .maybeSingle();

      if (existingContact) {
        contact = existingContact;
      } else {
        const { data: newContact, error: contactError } = await supabase
          .from("contacts")
          .insert({
            tenant_id: channel.tenant_id,
            name: senderName,
            phone: phone,
          })
          .select("id")
          .single();

        if (contactError) {
          console.error("Error creating contact:", contactError);
          return new Response(JSON.stringify({ error: "Failed to create contact" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        contact = newContact;
      }

      // Find or create ticket
      const { data: existingTicket } = await supabase
        .from("tickets")
        .select("id")
        .eq("tenant_id", channel.tenant_id)
        .eq("contact_id", contact.id)
        .eq("channel_id", channel.id)
        .in("status", ["open", "in_progress", "pending"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      let ticketId;
      if (existingTicket) {
        ticketId = existingTicket.id;
      } else {
        const { data: newTicket, error: ticketError } = await supabase
          .from("tickets")
          .insert({
            tenant_id: channel.tenant_id,
            contact_id: contact.id,
            channel_id: channel.id,
            subject: `Z-API: ${senderName}`,
            status: "open",
            priority: "medium",
            channel: "zapi",
          })
          .select("id")
          .single();

        if (ticketError) {
          console.error("Error creating ticket:", ticketError);
          return new Response(JSON.stringify({ error: "Failed to create ticket" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        ticketId = newTicket.id;
      }

      // Save message
      await supabase.from("ticket_messages").insert({
        ticket_id: ticketId,
        content: messageText,
        is_from_contact: true,
        contact_id: contact.id,
        channel: "zapi",
        metadata: { zapi_message_id: body.messageId, phone },
      });

      console.log("✅ Z-API message processed for ticket:", ticketId);
    }

    // Handle message status updates
    if (eventType === "MessageStatusCallback" || eventType === "status") {
      console.log("📊 Z-API status update:", body.status);
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("❌ Z-API webhook error:", error);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
