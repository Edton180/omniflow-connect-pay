import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { IMAPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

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
    const { channelId, maxMessages } = body;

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
    const imapHost = config.imap_host;
    const imapPort = parseInt(config.imap_port || "993", 10);
    const email = config.email;
    const password = config.password;
    const tenantId = channel.tenant_id;

    if (!imapHost || !email || !password) {
      return new Response(
        JSON.stringify({ error: "IMAP configuration incomplete. Configure imap_host, email, and password." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`📧 Fetching emails for channel ${channelId} from ${imapHost}:${imapPort}`);

    // Since denomailer's IMAP support is limited in Deno edge functions,
    // we use a simplified approach: connect via raw TLS and fetch headers
    // For production, consider using a mail forwarding service with webhooks
    
    let fetchedCount = 0;
    const limit = maxMessages || 20;
    const processedEmails: any[] = [];

    try {
      // Connect to IMAP server
      const conn = await Deno.connectTls({
        hostname: imapHost,
        port: imapPort,
      });

      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      const buf = new Uint8Array(8192);

      // Helper to send command and read response
      async function sendCommand(cmd: string): Promise<string> {
        await conn.write(encoder.encode(cmd + "\r\n"));
        const n = await conn.read(buf);
        return n ? decoder.decode(buf.subarray(0, n)) : "";
      }

      // Read server greeting
      await conn.read(buf);

      // Login
      const loginResp = await sendCommand(`a1 LOGIN "${email}" "${password}"`);
      if (!loginResp.includes("OK")) {
        conn.close();
        return new Response(
          JSON.stringify({ error: "IMAP login failed. Check credentials.", details: loginResp }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Select INBOX
      const selectResp = await sendCommand("a2 SELECT INBOX");
      
      // Search for unseen messages
      const searchResp = await sendCommand("a3 SEARCH UNSEEN");
      const searchMatch = searchResp.match(/\* SEARCH ([\d\s]+)/);
      
      if (searchMatch) {
        const messageIds = searchMatch[1].trim().split(/\s+/).slice(0, limit);
        
        for (const msgId of messageIds) {
          try {
            // Fetch envelope and body
            const fetchResp = await sendCommand(
              `a4 FETCH ${msgId} (ENVELOPE BODY[TEXT] FLAGS)`
            );

            // Parse basic info from ENVELOPE
            const fromMatch = fetchResp.match(/FROM \(\("?([^"]*)"?\s/);
            const subjectMatch = fetchResp.match(/SUBJECT "([^"]*)"/i);
            const senderEmail = extractEmailFromEnvelope(fetchResp);
            const subject = subjectMatch ? subjectMatch[1] : "(Sem assunto)";
            const fromName = fromMatch ? fromMatch[1] : senderEmail || "Unknown";

            // Extract body text
            const bodyMatch = fetchResp.match(/BODY\[TEXT\]\s*\{(\d+)\}/);
            let bodyText = "";
            if (bodyMatch) {
              const bodyStart = fetchResp.indexOf(bodyMatch[0]) + bodyMatch[0].length;
              bodyText = fetchResp.substring(bodyStart, bodyStart + parseInt(bodyMatch[1])).trim();
            }

            if (!senderEmail) continue;

            // Find or create contact
            let contact;
            const { data: existingContact } = await supabaseAdmin
              .from("contacts")
              .select("id")
              .eq("tenant_id", tenantId)
              .eq("email", senderEmail)
              .maybeSingle();

            if (existingContact) {
              contact = existingContact;
            } else {
              const { data: newContact } = await supabaseAdmin
                .from("contacts")
                .insert({
                  tenant_id: tenantId,
                  name: fromName,
                  email: senderEmail,
                })
                .select("id")
                .single();
              contact = newContact;
            }

            if (!contact) continue;

            // Find open ticket for this contact+channel or create new one
            const { data: existingTicket } = await supabaseAdmin
              .from("tickets")
              .select("id")
              .eq("tenant_id", tenantId)
              .eq("contact_id", contact.id)
              .eq("channel", "email")
              .in("status", ["open", "in_progress", "pending"])
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();

            let ticketId;
            if (existingTicket) {
              ticketId = existingTicket.id;
            } else {
              const { data: newTicket } = await supabaseAdmin
                .from("tickets")
                .insert({
                  tenant_id: tenantId,
                  contact_id: contact.id,
                  channel: "email",
                  channel_id: channelId,
                  subject: subject,
                  status: "open",
                  priority: "medium",
                })
                .select("id")
                .single();
              ticketId = newTicket?.id;
            }

            if (!ticketId) continue;

            // Insert message
            await supabaseAdmin.from("messages").insert({
              ticket_id: ticketId,
              contact_id: contact.id,
              content: bodyText || subject,
              is_from_contact: true,
              channel: "email",
              status: "received",
              metadata: { subject, from: senderEmail, imap_msg_id: msgId },
            });

            // Mark as seen
            await sendCommand(`a5 STORE ${msgId} +FLAGS (\\Seen)`);

            fetchedCount++;
            processedEmails.push({
              from: senderEmail,
              subject,
              ticketId,
            });
          } catch (msgErr: any) {
            console.error(`Error processing message ${msgId}:`, msgErr.message);
          }
        }
      }

      // Logout
      await sendCommand("a6 LOGOUT");
      conn.close();
    } catch (imapErr: any) {
      console.error("IMAP connection error:", imapErr);
      return new Response(
        JSON.stringify({ 
          error: `IMAP connection failed: ${imapErr.message}`,
          hint: "Verify IMAP host, port, and credentials. For Gmail, use App Passwords."
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`✅ Fetched ${fetchedCount} emails for channel ${channelId}`);

    return new Response(
      JSON.stringify({
        success: true,
        fetched: fetchedCount,
        emails: processedEmails,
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

function extractEmailFromEnvelope(envelope: string): string | null {
  // Try to find email pattern in the ENVELOPE response
  const emailMatch = envelope.match(/[\w.+-]+@[\w.-]+\.\w{2,}/);
  return emailMatch ? emailMatch[0] : null;
}
