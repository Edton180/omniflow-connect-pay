import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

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
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const body = await req.json();
    const { channelId, to, subject, message, html, ticketId, testConnection } = body;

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

    const config = channel.config || {};
    const smtpHost = config.smtp_host;
    const smtpPort = parseInt(config.smtp_port || "587", 10);
    const email = config.email;
    const password = config.password;

    if (!smtpHost || !email || !password) {
      return new Response(
        JSON.stringify({ error: "SMTP configuration incomplete. Configure smtp_host, email, and password." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Test connection mode
    if (testConnection) {
      try {
        const client = new SMTPClient({
          connection: {
            hostname: smtpHost,
            port: smtpPort,
            tls: smtpPort === 465,
            auth: { username: email, password },
          },
        });
        await client.close();
        return new Response(
          JSON.stringify({ success: true, message: "SMTP connection successful" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } catch (err: any) {
        return new Response(
          JSON.stringify({ error: `SMTP connection failed: ${err.message}` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Validate send fields
    if (!to || !message) {
      return new Response(
        JSON.stringify({ error: "Fields 'to' and 'message' are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Send email via SMTP
    const client = new SMTPClient({
      connection: {
        hostname: smtpHost,
        port: smtpPort,
        tls: smtpPort === 465,
        auth: { username: email, password },
      },
    });

    await client.send({
      from: email,
      to,
      subject: subject || "(Sem assunto)",
      content: html || undefined,
      html: html ? undefined : undefined,
    });

    // denomailer uses 'content' for plain text
    // If no HTML, send as plain text
    if (!html) {
      await client.close();
      // Re-send with text content
      const client2 = new SMTPClient({
        connection: {
          hostname: smtpHost,
          port: smtpPort,
          tls: smtpPort === 465,
          auth: { username: email, password },
        },
      });
      await client2.send({
        from: email,
        to,
        subject: subject || "(Sem assunto)",
        content: message,
      });
      await client2.close();
    } else {
      await client.close();
    }

    // Save message to database if ticketId provided
    if (ticketId) {
      // Get auth user from JWT
      const authHeader = req.headers.get("Authorization");
      let senderId = null;
      if (authHeader) {
        const token = authHeader.replace("Bearer ", "");
        const { data: { user } } = await supabaseAdmin.auth.getUser(token);
        senderId = user?.id || null;
      }

      await supabaseAdmin.from("messages").insert({
        ticket_id: ticketId,
        content: message,
        is_from_contact: false,
        sender_id: senderId,
        channel: "email",
        status: "sent",
        metadata: { subject, to, html: !!html },
      });
    }

    console.log(`✅ Email sent to ${to} via channel ${channelId}`);

    return new Response(
      JSON.stringify({ success: true, message: "Email sent successfully" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("❌ Error sending email:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Failed to send email" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
