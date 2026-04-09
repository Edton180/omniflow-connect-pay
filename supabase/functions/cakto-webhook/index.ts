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
    console.log("📨 Cakto webhook received:", JSON.stringify(body).substring(0, 500));

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const eventId = body.id || body.transaction_id || `cakto_${Date.now()}`;
    const status = body.status?.toLowerCase();

    // Check idempotency
    const { data: existingLog } = await supabase
      .from("webhook_logs")
      .select("id")
      .eq("gateway", "cakto")
      .eq("event_id", eventId)
      .eq("status", "processed")
      .maybeSingle();

    if (existingLog) {
      return new Response(JSON.stringify({ message: "Already processed" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Log the webhook
    await supabase.from("webhook_logs").insert({
      gateway: "cakto",
      event_type: status || "unknown",
      event_id: eventId,
      payload: body,
      status: "processing",
    });

    // Process payment if approved/paid
    if (status === "approved" || status === "paid" || status === "completed") {
      const invoiceId = body.metadata?.invoice_id || body.external_reference;

      if (invoiceId) {
        const { data: result, error } = await supabase.rpc("process_invoice_payment", {
          p_invoice_id: invoiceId,
          p_gateway: "cakto",
          p_gateway_payment_id: eventId,
        });

        if (error) {
          console.error("Error processing payment:", error);
          await supabase
            .from("webhook_logs")
            .update({ status: "failed", error_message: error.message })
            .eq("gateway", "cakto")
            .eq("event_id", eventId);
        } else {
          console.log("✅ Payment processed:", result);
          await supabase
            .from("webhook_logs")
            .update({ status: "processed" })
            .eq("gateway", "cakto")
            .eq("event_id", eventId);
        }
      }
    } else {
      // Mark as processed for non-payment events
      await supabase
        .from("webhook_logs")
        .update({ status: "processed" })
        .eq("gateway", "cakto")
        .eq("event_id", eventId);
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("❌ Cakto webhook error:", error);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
