import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { action, code, redirect_uri, tenant_id } = body;

    // Get user's calendar integration
    const { data: integration } = await supabase
      .from("calendar_integrations")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!integration) {
      return new Response(
        JSON.stringify({ error: "No calendar integration configured. Please save your Google credentials first." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // calendar_id stores the Google OAuth Client ID
    const clientId = integration.calendar_id;
    // sync_token (JSON string) stores the client_secret separately
    let clientSecret = "";
    try {
      const syncData = typeof integration.sync_token === "string"
        ? JSON.parse(integration.sync_token)
        : integration.sync_token;
      clientSecret = syncData?.client_secret || "";
    } catch {
      clientSecret = "";
    }

    if (!clientId || !clientSecret) {
      return new Response(
        JSON.stringify({ error: "Missing Google OAuth credentials. Please reconfigure." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "get_auth_url") {
      const scope = "https://www.googleapis.com/auth/calendar";
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirect_uri)}&response_type=code&scope=${encodeURIComponent(scope)}&access_type=offline&prompt=consent`;
      return new Response(JSON.stringify({ auth_url: authUrl }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "exchange_code") {
      const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri,
          grant_type: "authorization_code",
        }),
      });

      const tokens = await tokenResp.json();
      if (tokens.error) {
        return new Response(
          JSON.stringify({ error: tokens.error_description || tokens.error }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Save ONLY the refresh_token — keep client_secret in sync_token untouched
      await supabase.from("calendar_integrations").update({
        google_refresh_token_encrypted: tokens.refresh_token,
        sync_enabled: true,
      }).eq("id", integration.id);

      return new Response(
        JSON.stringify({ success: true, message: "Google Calendar connected successfully!" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "sync_events") {
      const refreshToken = integration.google_refresh_token_encrypted;
      if (!refreshToken) {
        return new Response(
          JSON.stringify({ error: "No refresh token found. Please reconnect Google Calendar." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Get fresh access token
      const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          refresh_token: refreshToken,
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "refresh_token",
        }),
      });

      const tokens = await tokenResp.json();
      if (tokens.error) {
        return new Response(
          JSON.stringify({ error: "Failed to refresh token. Please reconnect Google Calendar." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Fetch events
      const now = new Date();
      const timeMin = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const timeMax = new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString();

      const eventsResp = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${timeMin}&timeMax=${timeMax}&maxResults=100&singleEvents=true&orderBy=startTime`,
        { headers: { Authorization: `Bearer ${tokens.access_token}` } }
      );

      const eventsData = await eventsResp.json();
      if (eventsData.error) {
        return new Response(
          JSON.stringify({ error: eventsData.error.message || "Failed to fetch Google events" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const googleEvents = eventsData.items || [];
      let synced = 0;

      for (const event of googleEvents) {
        if (!event.start?.dateTime && !event.start?.date) continue;

        const startTime = event.start.dateTime || `${event.start.date}T00:00:00`;
        const endTime = event.end?.dateTime || event.end?.date || startTime;

        const { error } = await supabase.from("appointments").upsert({
          tenant_id: tenant_id || integration.tenant_id,
          user_id: user.id,
          title: event.summary || "Sem título",
          description: event.description || null,
          start_time: startTime,
          end_time: endTime,
          location: event.location || null,
          google_event_id: event.id,
          status: event.status === "cancelled" ? "cancelled" : "scheduled",
        }, { onConflict: "google_event_id" }).select();

        if (!error) synced++;
      }

      return new Response(
        JSON.stringify({ success: true, synced, total: googleEvents.length }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "disconnect") {
      await supabase.from("calendar_integrations").update({
        google_refresh_token_encrypted: null,
        sync_enabled: false,
      }).eq("id", integration.id);

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
