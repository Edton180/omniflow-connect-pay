import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Server configuration error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json();
    const { channelId, from, subject, text, html, messageId } = body;

    if (!channelId) {
      return new Response(
        JSON.stringify({ error: "channelId is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch channel config
    const { data: channel, error: channelError } = await supabaseAdmin
      .from("channels")
      .select("*")
      .eq("id", channelId)
      .single();

    if (channelError || !channel) {
      return new Response(
        JSON.stringify({ error: "Channel not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const tenantId = channel.tenant_id;
    const senderEmail = from;
    const emailSubject = subject || "(Sem assunto)";
    const emailBody = text || html || "";

    if (!senderEmail) {
      return new Response(
        JSON.stringify({ error: "Sender email (from) is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`📧 Processing inbound email from ${senderEmail} for channel ${channelId}`);

    // Find or create contact
    let contactId: string;
    const { data: existingContact } = await supabaseAdmin
      .from("contacts")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("email", senderEmail)
      .maybeSingle();

    if (existingContact) {
      contactId = existingContact.id;
    } else {
      const fromName = senderEmail.split("@")[0];
      const { data: newContact, error: contactErr } = await supabaseAdmin
        .from("contacts")
        .insert({
          tenant_id: tenantId,
          name: fromName,
          email: senderEmail,
        })
        .select("id")
        .single();

      if (contactErr || !newContact) {
        console.error("Error creating contact:", contactErr);
        return new Response(
          JSON.stringify({ error: "Failed to create contact" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      contactId = newContact.id;
    }

    // Find open ticket or create new one
    const { data: existingTicket } = await supabaseAdmin
      .from("tickets")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .eq("channel", "email")
      .in("status", ["open", "in_progress", "pending"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let ticketId: string;
    if (existingTicket) {
      ticketId = existingTicket.id;
    } else {
      const { data: newTicket, error: ticketErr } = await supabaseAdmin
        .from("tickets")
        .insert({
          tenant_id: tenantId,
          contact_id: contactId,
          channel: "email",
          channel_id: channelId,
          subject: emailSubject,
          status: "open",
          priority: "medium",
        })
        .select("id")
        .single();

      if (ticketErr || !newTicket) {
        console.error("Error creating ticket:", ticketErr);
        return new Response(
          JSON.stringify({ error: "Failed to create ticket" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      ticketId = newTicket.id;
    }

    // Insert message
    const { error: msgErr } = await supabaseAdmin.from("messages").insert({
      ticket_id: ticketId,
      contact_id: contactId,
      content: emailBody,
      is_from_contact: true,
      channel: "email",
      status: "received",
      metadata: {
        subject: emailSubject,
        from: senderEmail,
        message_id: messageId || null,
        has_html: !!html,
      },
    });

    if (msgErr) {
      console.error("Error inserting message:", msgErr);
    }

    console.log(`✅ Email processed: ticket ${ticketId}, contact ${contactId}`);

    return new Response(
      JSON.stringify({
        success: true,
        ticketId,
        contactId,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("❌ Error in email-webhook:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
