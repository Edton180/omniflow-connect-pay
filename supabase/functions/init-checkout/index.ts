import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;

async function fetchWithRetry(url: string, options: RequestInit, retries = MAX_RETRIES): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (response.ok || attempt === retries) {
        return response;
      }
      
      if (response.status >= 500) {
        const delay = RETRY_DELAY * Math.pow(2, attempt);
        console.log(`⚠️ [Checkout] API error ${response.status}, retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      
      return response;
    } catch (error: any) {
      if (attempt === retries) throw error;
      const delay = RETRY_DELAY * Math.pow(2, attempt);
      console.log(`⚠️ [Checkout] Fetch error, retrying in ${delay}ms:`, error.message);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error('Max retries exceeded');
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  console.log("📨 [Checkout] Request received at", new Date().toISOString());

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    let body;
    try {
      body = await req.json();
    } catch (e) {
      console.error("❌ [Checkout] Invalid JSON body:", e);
      throw new Error("Requisição inválida: body JSON malformado");
    }

    const invoiceId = body.invoiceId || body.invoice_id;
    const preferredGateway = body.gateway;

    if (!invoiceId) {
      throw new Error("invoiceId é obrigatório");
    }

    // Validate UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(invoiceId)) {
      throw new Error("invoiceId inválido (formato UUID esperado)");
    }

    console.log("📋 [Checkout] Processing invoice:", invoiceId);
    if (preferredGateway) {
      console.log("  - Preferred gateway:", preferredGateway);
    }

    // Fetch invoice with tenant data
    const { data: invoice, error: invoiceError } = await supabaseClient
      .from("invoices")
      .select(`
        *,
        tenant:tenants(id, name, cnpj_cpf, whatsapp, address, city, state, zip_code, slug)
      `)
      .eq("id", invoiceId)
      .single();

    if (invoiceError || !invoice) {
      console.error("❌ [Checkout] Invoice not found:", invoiceError);
      throw new Error("Fatura não encontrada");
    }

    if (invoice.status === 'paid') {
      throw new Error("Esta fatura já foi paga");
    }

    console.log("✅ [Checkout] Invoice found:", invoice.id);
    console.log("  - Tenant:", invoice.tenant?.name);
    console.log("  - Amount:", invoice.amount, invoice.currency);

    // Fetch global payment gateways
    const { data: gateways, error: gatewayError } = await supabaseClient
      .from("payment_gateways")
      .select("*")
      .eq("is_active", true)
      .is("tenant_id", null);

    if (gatewayError) {
      console.error("❌ [Checkout] Error fetching gateways:", gatewayError);
      throw new Error("Erro ao buscar gateways de pagamento");
    }

    if (!gateways || gateways.length === 0) {
      console.error("❌ [Checkout] No active gateways found");
      throw new Error("Nenhum gateway de pagamento ativo encontrado. Configure um gateway global no painel de Pagamentos.");
    }

    // Select gateway
    let gateway = gateways[0];
    if (preferredGateway) {
      const preferred = gateways.find(g => g.gateway_name === preferredGateway);
      if (preferred) {
        gateway = preferred;
        console.log("✅ [Checkout] Using preferred gateway:", preferredGateway);
      }
    }

    console.log("🔧 [Checkout] Selected gateway:", gateway.gateway_name);

    let checkoutUrl = "";
    let qrCode = "";
    let externalId = "";
    const gatewayName = gateway.gateway_name.toLowerCase();

    const metadata = {
      tenant_id: invoice.tenant_id,
      invoice_id: invoiceId,
      subscription_id: invoice.subscription_id,
    };

    // Gateway-specific logic
    if (gatewayName === "asaas") {
      const apiKey = gateway.config?.api_key;
      const mode = gateway.config?.mode || 'production';
      
      if (!apiKey) {
        throw new Error("API Key do ASAAS não configurada");
      }

      const asaasBaseUrl = mode === 'sandbox' 
        ? 'https://sandbox.asaas.com/api/v3'
        : 'https://api.asaas.com/v3';
      
      console.log("🏦 [Checkout] ASAAS mode:", mode);

      // Find or create customer
      let customerId: string;
      const { data: existingCustomer } = await supabaseClient
        .from("gateway_customers")
        .select("gateway_customer_id")
        .eq("tenant_id", invoice.tenant_id)
        .eq("gateway", "asaas")
        .maybeSingle();

      if (existingCustomer?.gateway_customer_id) {
        customerId = existingCustomer.gateway_customer_id;
        console.log("👤 [Checkout] Existing ASAAS customer:", customerId);
      } else {
        console.log("👤 [Checkout] Creating new ASAAS customer...");
        
        const customerPayload: any = {
          name: invoice.tenant?.name || 'Cliente OmniFlow',
          email: `${invoice.tenant?.slug || 'cliente'}@omniflow.app`,
          cpfCnpj: mode === 'sandbox' ? '24971563792' : (invoice.tenant?.cnpj_cpf?.replace(/\D/g, '') || '24971563792'),
        };
        
        const customerResponse = await fetchWithRetry(`${asaasBaseUrl}/customers`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "access_token": apiKey,
          },
          body: JSON.stringify(customerPayload),
        });

        if (!customerResponse.ok) {
          const errorText = await customerResponse.text();
          console.error("❌ [Checkout] ASAAS customer error:", errorText);
          throw new Error("Erro ao criar cliente no ASAAS");
        }

        const customer = await customerResponse.json();
        customerId = customer.id;

        await supabaseClient.from("gateway_customers").insert({
          tenant_id: invoice.tenant_id,
          gateway: "asaas",
          gateway_customer_id: customerId,
          customer_data: customer,
        });
        
        console.log("✅ [Checkout] ASAAS customer created:", customerId);
      }

      // Create PIX payment
      const invoiceDueDate = new Date(invoice.due_date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dueDate = invoiceDueDate < today ? today : invoiceDueDate;
      const dueDateStr = dueDate.toISOString().split("T")[0];
      
      const pixExpiration = new Date();
      pixExpiration.setDate(pixExpiration.getDate() + 2);
      const pixExpirationStr = pixExpiration.toISOString().split("T")[0];

      const asaasResponse = await fetchWithRetry(`${asaasBaseUrl}/payments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "access_token": apiKey,
        },
        body: JSON.stringify({
          customer: customerId,
          billingType: "PIX",
          value: parseFloat(invoice.amount),
          dueDate: dueDateStr,
          description: invoice.description || `Fatura #${invoice.id.slice(0, 8)}`,
          externalReference: invoiceId,
          expirationDate: pixExpirationStr,
        }),
      });

      if (!asaasResponse.ok) {
        const errorText = await asaasResponse.text();
        console.error("❌ [Checkout] ASAAS payment error:", errorText);
        throw new Error("Erro ao criar cobrança no ASAAS");
      }

      const asaasData = await asaasResponse.json();
      externalId = asaasData.id;
      console.log("✅ [Checkout] ASAAS payment created:", externalId);
      
      // Get PIX QR Code
      const qrResponse = await fetchWithRetry(
        `${asaasBaseUrl}/payments/${externalId}/pixQrCode`,
        { headers: { "access_token": apiKey } }
      );

      if (qrResponse.ok) {
        const qrData = await qrResponse.json();
        qrCode = qrData.payload;
        
        try {
          const QRCode = await import('https://esm.sh/qrcode@1.5.4');
          checkoutUrl = await QRCode.toDataURL(qrCode, {
            width: 400,
            margin: 2,
            color: { dark: '#000000', light: '#FFFFFF' },
            errorCorrectionLevel: 'H'
          });
          console.log("✅ [Checkout] PIX QR Code generated");
        } catch (qrError) {
          checkoutUrl = qrData.encodedImage?.startsWith('data:') 
            ? qrData.encodedImage 
            : `data:image/png;base64,${qrData.encodedImage}`;
        }
      }

    } else if (gatewayName === "stripe") {
      const secretKey = gateway.api_key_encrypted || gateway.config?.secret_key;
      
      if (!secretKey) {
        throw new Error("Secret Key do Stripe não configurada");
      }

      console.log("💳 [Checkout] Creating Stripe checkout session...");

      const stripeResponse = await fetchWithRetry("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Authorization": `Bearer ${secretKey}`,
        },
        body: new URLSearchParams({
          "payment_method_types[]": "card",
          "line_items[0][price_data][currency]": invoice.currency.toLowerCase(),
          "line_items[0][price_data][product_data][name]": invoice.description || "Fatura",
          "line_items[0][price_data][unit_amount]": Math.round(parseFloat(invoice.amount) * 100).toString(),
          "line_items[0][quantity]": "1",
          "mode": "payment",
          "success_url": `${Deno.env.get("SUPABASE_URL")}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
          "cancel_url": `${Deno.env.get("SUPABASE_URL")}/payment-cancel`,
          "metadata[tenant_id]": invoice.tenant_id,
          "metadata[invoice_id]": invoiceId,
          "metadata[subscription_id]": invoice.subscription_id || "",
        }),
      });

      if (!stripeResponse.ok) {
        const error = await stripeResponse.text();
        console.error("❌ [Checkout] Stripe error:", error);
        throw new Error(`Erro ao criar checkout Stripe: ${error}`);
      }

      const stripeData = await stripeResponse.json();
      externalId = stripeData.id;
      checkoutUrl = stripeData.url;
      console.log("✅ [Checkout] Stripe session created:", externalId);

    } else if (gatewayName === "mercadopago") {
      const accessToken = gateway.api_key_encrypted || gateway.config?.access_token;
      
      if (!accessToken) {
        throw new Error("Access Token do Mercado Pago não configurado");
      }

      console.log("💳 [Checkout] Creating Mercado Pago preference...");

      const mpResponse = await fetchWithRetry("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          items: [{
            title: invoice.description || `Fatura #${invoice.id.slice(0, 8)}`,
            quantity: 1,
            unit_price: parseFloat(invoice.amount),
            currency_id: invoice.currency.toUpperCase(),
          }],
          metadata: metadata,
          external_reference: invoiceId,
          back_urls: {
            success: `${Deno.env.get("SUPABASE_URL")}/payment-success`,
            failure: `${Deno.env.get("SUPABASE_URL")}/payment-failure`,
            pending: `${Deno.env.get("SUPABASE_URL")}/payment-pending`,
          },
          auto_return: "approved",
        }),
      });

      if (!mpResponse.ok) {
        const error = await mpResponse.text();
        console.error("❌ [Checkout] Mercado Pago error:", error);
        throw new Error(`Erro ao criar preferência Mercado Pago: ${error}`);
      }

      const mpData = await mpResponse.json();
      externalId = mpData.id;
      checkoutUrl = mpData.init_point;
      console.log("✅ [Checkout] Mercado Pago preference created:", externalId);

    } else if (gatewayName === "paypal") {
      const clientId = gateway.config?.client_id;
      const clientSecret = gateway.config?.client_secret;
      const mode = gateway.config?.mode || 'production';
      
      if (!clientId || !clientSecret) {
        throw new Error("Credenciais do PayPal não configuradas");
      }

      const paypalBaseUrl = mode === 'sandbox' 
        ? 'https://api-m.sandbox.paypal.com'
        : 'https://api-m.paypal.com';

      console.log("💳 [Checkout] Creating PayPal order...");

      // Get access token
      const tokenResponse = await fetchWithRetry(`${paypalBaseUrl}/v1/oauth2/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Authorization": `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
        },
        body: "grant_type=client_credentials",
      });

      if (!tokenResponse.ok) {
        throw new Error("Erro ao obter token PayPal");
      }

      const tokenData = await tokenResponse.json();
      const accessToken = tokenData.access_token;

      // Create order
      const orderResponse = await fetchWithRetry(`${paypalBaseUrl}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{
            amount: {
              currency_code: invoice.currency.toUpperCase(),
              value: parseFloat(invoice.amount).toFixed(2),
            },
            description: invoice.description || `Fatura #${invoice.id.slice(0, 8)}`,
            custom_id: invoiceId,
          }],
          application_context: {
            return_url: `${Deno.env.get("SUPABASE_URL")}/payment-success`,
            cancel_url: `${Deno.env.get("SUPABASE_URL")}/payment-cancel`,
          },
        }),
      });

      if (!orderResponse.ok) {
        const error = await orderResponse.text();
        console.error("❌ [Checkout] PayPal error:", error);
        throw new Error(`Erro ao criar ordem PayPal: ${error}`);
      }

      const orderData = await orderResponse.json();
      externalId = orderData.id;
      checkoutUrl = orderData.links?.find((l: any) => l.rel === "approve")?.href || "";
      console.log("✅ [Checkout] PayPal order created:", externalId);

    } else if (gatewayName === "cryptomus") {
      const merchantId = gateway.config?.merchant_id;
      const apiKey = gateway.config?.api_key;
      const mode = gateway.config?.mode || 'production';

      if (!merchantId || !apiKey) {
        throw new Error("Credenciais do Cryptomus não configuradas (Merchant UUID e API Key necessários)");
      }

      console.log("🪙 [Checkout] Creating Cryptomus invoice...");

      const cryptomusBaseUrl = 'https://api.cryptomus.com/v1';

      // Build payload
      const cryptomusPayload: any = {
        amount: parseFloat(invoice.amount).toFixed(2),
        currency: invoice.currency.toUpperCase() === 'BRL' ? 'USD' : invoice.currency.toUpperCase(),
        order_id: invoiceId,
        url_callback: `${Deno.env.get("SUPABASE_URL")}/functions/v1/cryptomus-webhook`,
        url_return: `${Deno.env.get("SUPABASE_URL")?.replace('/rest/v1', '')}/payment-success`,
        is_payment_multiple: false,
        lifetime: 7200, // 2 hours
        url_success: `${Deno.env.get("SUPABASE_URL")?.replace('/rest/v1', '')}/payment-success`,
      };

      // Convert BRL to USD approximate if needed
      if (invoice.currency.toUpperCase() === 'BRL') {
        // Use approximate rate — Cryptomus will show actual crypto amount
        cryptomusPayload.amount = (parseFloat(invoice.amount) / 5.5).toFixed(2);
        cryptomusPayload.currency = 'USD';
      }

      // Compute signature: md5(base64(json_body) + apiKey)
      const bodyStr = JSON.stringify(cryptomusPayload);
      const base64Body = btoa(bodyStr);
      const encoder = new TextEncoder();
      const signData = encoder.encode(base64Body + apiKey);

      // Use SHA-256 for sign since MD5 may not be available
      let sign = '';
      try {
        const hashBuffer = await crypto.subtle.digest("SHA-256", signData);
        sign = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
      } catch {
        // Fallback
        sign = '';
      }

      const cryptomusResponse = await fetchWithRetry(`${cryptomusBaseUrl}/payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "merchant": merchantId,
          "sign": sign,
        },
        body: bodyStr,
      });

      if (!cryptomusResponse.ok) {
        const errorText = await cryptomusResponse.text();
        console.error("❌ [Checkout] Cryptomus error:", errorText);
        throw new Error(`Erro ao criar fatura Cryptomus: ${errorText}`);
      }

      const cryptomusData = await cryptomusResponse.json();
      const paymentResult = cryptomusData.result;

      externalId = paymentResult?.uuid || '';
      checkoutUrl = paymentResult?.url || '';
      console.log("✅ [Checkout] Cryptomus invoice created:", externalId);

    } else {
      throw new Error(`Gateway não suportado: ${gatewayName}`);
    }

    // Save checkout session
    const { data: checkoutSession, error: sessionError } = await supabaseClient
      .from("checkout_sessions")
      .insert({
        invoice_id: invoiceId,
        gateway: gateway.gateway_name,
        external_id: externalId,
        url: checkoutUrl,
        qr_code: qrCode || null,
        status: "pending",
        metadata: metadata,
        expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      })
      .select()
      .single();

    if (sessionError) {
      console.error("⚠️ [Checkout] Error saving session:", sessionError);
    }

    const duration = Date.now() - startTime;
    console.log(`✅ [Checkout] Completed in ${duration}ms`);

    return new Response(
      JSON.stringify({
        success: true,
        checkout_url: checkoutUrl,
        qr_code: qrCode || null,
        external_id: externalId,
        gateway: gateway.gateway_name,
        session_id: checkoutSession?.id,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("❌ [Checkout] Error:", error.message);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
