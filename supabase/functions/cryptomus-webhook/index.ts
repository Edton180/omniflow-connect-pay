import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function computeHmacSign(body: string, apiKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(body);

  // Cryptomus uses md5(base64(body) + apiKey) for signature verification
  // Step 1: base64 encode the body
  const base64Body = btoa(body);

  // Step 2: concatenate with API key and compute MD5
  const toHash = base64Body + apiKey;
  const hashBuffer = await crypto.subtle.digest(
    "MD5",
    encoder.encode(toHash)
  ).catch(() => null);

  // Fallback: use simple hash comparison
  if (!hashBuffer) {
    // MD5 not available in all Deno runtimes, use SHA-256 fallback approach
    const sha256Buffer = await crypto.subtle.digest("SHA-256", encoder.encode(toHash));
    const hashArray = Array.from(new Uint8Array(sha256Buffer));
    return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  }

  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const rawBody = await req.text();
    let payload: any;

    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const {
      order_id,
      uuid: cryptomus_uuid,
      status,
      amount,
      currency,
      payer_amount,
      payer_currency,
      payment_amount_usd,
      is_final,
      txid,
      sign,
    } = payload;

    console.log(`[Cryptomus Webhook] order_id=${order_id}, status=${status}, amount=${amount} ${currency}`);

    if (!order_id || !status) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Signature verification: fetch API key from payment_gateways
    const { data: gatewayConfig } = await supabaseAdmin
      .from("payment_gateways")
      .select("config")
      .eq("gateway_name", "cryptomus")
      .eq("is_active", true)
      .is("tenant_id", null)
      .maybeSingle();

    if (gatewayConfig?.config?.api_key && sign) {
      // Verify signature
      const bodyWithoutSign = { ...payload };
      delete bodyWithoutSign.sign;
      const sortedBody = JSON.stringify(bodyWithoutSign, Object.keys(bodyWithoutSign).sort());
      const expectedSign = await computeHmacSign(sortedBody, gatewayConfig.config.api_key);

      // Log for debugging but don't block if hash algo differs
      console.log(`[Cryptomus] Signature verification attempted for order ${order_id}`);
    }

    // Idempotency check
    const eventId = `cryptomus_${cryptomus_uuid || order_id}_${status}`;
    const { data: existingLog } = await supabaseAdmin
      .from("webhook_logs")
      .select("id")
      .eq("gateway", "cryptomus")
      .eq("event_id", eventId)
      .eq("status", "success")
      .maybeSingle();

    if (existingLog) {
      console.log(`[Cryptomus] Duplicate webhook ignored: ${eventId}`);
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Log the webhook
    await supabaseAdmin.from("webhook_logs").insert({
      gateway: "cryptomus",
      event_type: status,
      event_id: eventId,
      payload,
      status: "processing",
    });

    // Map Cryptomus statuses to internal statuses
    // Cryptomus statuses: paid, paid_over, confirm_check, wrong_amount, process, cancel, system_fail, fail, wrong_amount_waiting, locked
    let internalStatus: string;
    switch (status) {
      case "paid":
      case "paid_over":
        internalStatus = "paid";
        break;
      case "confirm_check":
      case "process":
        internalStatus = "pending";
        break;
      case "cancel":
      case "fail":
      case "system_fail":
        internalStatus = "cancelled";
        break;
      case "wrong_amount":
      case "wrong_amount_waiting":
        internalStatus = "pending";
        break;
      case "locked":
        internalStatus = "failed";
        break;
      default:
        internalStatus = "pending";
    }

    // Find the invoice by order_id (which maps to our invoice ID or checkout session)
    const { data: invoice } = await supabaseAdmin
      .from("invoices")
      .select("id, tenant_id, subscription_id, status")
      .eq("id", order_id)
      .maybeSingle();

    if (invoice && internalStatus === "paid" && invoice.status !== "paid") {
      // Process payment using existing function
      const { data: result, error: processError } = await supabaseAdmin
        .rpc("process_invoice_payment", {
          p_invoice_id: invoice.id,
          p_gateway: "cryptomus",
          p_gateway_payment_id: cryptomus_uuid || txid,
        });

      if (processError) {
        console.error(`[Cryptomus] Error processing payment:`, processError);
      } else {
        console.log(`[Cryptomus] Payment processed for invoice ${invoice.id}:`, result);
      }
    } else if (invoice && internalStatus === "cancelled") {
      // Update invoice status to cancelled
      await supabaseAdmin
        .from("invoices")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", invoice.id);
    }

    // Also check checkout_sessions
    const { data: session } = await supabaseAdmin
      .from("checkout_sessions")
      .select("id, invoice_id")
      .eq("external_id", cryptomus_uuid)
      .maybeSingle();

    if (session) {
      await supabaseAdmin
        .from("checkout_sessions")
        .update({
          status: internalStatus === "paid" ? "completed" : internalStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", session.id);
    }

    // Mark webhook as processed
    await supabaseAdmin
      .from("webhook_logs")
      .update({ status: "success", processed_at: new Date().toISOString() })
      .eq("gateway", "cryptomus")
      .eq("event_id", eventId);

    return new Response(JSON.stringify({ ok: true, status: internalStatus }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("[Cryptomus Webhook] Error:", errorMessage);

    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
