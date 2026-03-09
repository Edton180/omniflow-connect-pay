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
        JSON.stringify({
          error: "SMTP configuration incomplete. Configure smtp_host, email, and password in the channel config.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Test connection mode
    if (testConnection) {
      try {
        // Try connecting to SMTP server via TLS
        const conn = await Deno.connectTls({
          hostname: smtpHost,
          port: smtpPort === 465 ? 465 : 587,
        });
        conn.close();
        return new Response(
          JSON.stringify({ success: true, message: "SMTP connection test passed" }),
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

    console.log(`📧 Sending email to ${to} via ${smtpHost}:${smtpPort}`);

    // Build SMTP connection and send email using raw TLS
    const useTls = smtpPort === 465;
    let conn: Deno.TlsConn | Deno.TcpConn;

    if (useTls) {
      conn = await Deno.connectTls({ hostname: smtpHost, port: smtpPort });
    } else {
      conn = await Deno.connect({ hostname: smtpHost, port: smtpPort });
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const buf = new Uint8Array(4096);

    async function readResponse(): Promise<string> {
      const n = await conn.read(buf);
      return n ? decoder.decode(buf.subarray(0, n)) : "";
    }

    async function sendCmd(cmd: string): Promise<string> {
      await conn.write(encoder.encode(cmd + "\r\n"));
      return await readResponse();
    }

    // Read greeting
    await readResponse();

    // EHLO
    await sendCmd(`EHLO localhost`);

    // STARTTLS for port 587
    if (!useTls && smtpPort === 587) {
      const starttlsResp = await sendCmd("STARTTLS");
      if (starttlsResp.startsWith("220")) {
        conn = await Deno.startTls(conn as Deno.TcpConn, { hostname: smtpHost });
        await sendCmd(`EHLO localhost`);
      }
    }

    // AUTH LOGIN
    await sendCmd("AUTH LOGIN");
    await sendCmd(btoa(email));
    const authResp = await sendCmd(btoa(password));

    if (!authResp.includes("235") && !authResp.includes("Authentication successful")) {
      conn.close();
      return new Response(
        JSON.stringify({ error: "SMTP authentication failed. Check email and password." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // MAIL FROM
    await sendCmd(`MAIL FROM:<${email}>`);

    // RCPT TO
    await sendCmd(`RCPT TO:<${to}>`);

    // DATA
    await sendCmd("DATA");

    // Build email content
    const boundary = `boundary_${Date.now()}`;
    const emailContent = [
      `From: ${email}`,
      `To: ${to}`,
      `Subject: ${subject || "(Sem assunto)"}`,
      `MIME-Version: 1.0`,
      html
        ? `Content-Type: multipart/alternative; boundary="${boundary}"`
        : `Content-Type: text/plain; charset=UTF-8`,
      `Date: ${new Date().toUTCString()}`,
      "",
    ];

    if (html) {
      emailContent.push(
        `--${boundary}`,
        "Content-Type: text/plain; charset=UTF-8",
        "",
        message,
        "",
        `--${boundary}`,
        "Content-Type: text/html; charset=UTF-8",
        "",
        html,
        "",
        `--${boundary}--`
      );
    } else {
      emailContent.push(message);
    }

    emailContent.push("", ".");

    const sendResp = await sendCmd(emailContent.join("\r\n"));

    // QUIT
    await sendCmd("QUIT");
    conn.close();

    if (!sendResp.includes("250")) {
      return new Response(
        JSON.stringify({ error: "Email delivery failed", details: sendResp }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Save message to database if ticketId provided
    if (ticketId) {
      const authHeader = req.headers.get("Authorization");
      let senderId = null;
      if (authHeader) {
        const token = authHeader.replace("Bearer ", "");
        const {
          data: { user },
        } = await supabaseAdmin.auth.getUser(token);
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
