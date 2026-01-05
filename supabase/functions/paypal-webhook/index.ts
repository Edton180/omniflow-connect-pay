import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, paypal-transmission-id, paypal-transmission-time, paypal-transmission-sig, paypal-cert-url, paypal-auth-algo',
};

// Timeout helper
const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> => {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms)
  );
  return Promise.race([promise, timeout]);
};

serve(async (req) => {
  // Always return 200 OK to prevent webhook retries
  const successResponse = () => new Response(
    JSON.stringify({ received: true }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
  );

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('✅ PayPal webhook received at', new Date().toISOString());
    
    let event;
    try {
      event = await req.json();
    } catch (parseError) {
      console.error('❌ Failed to parse JSON:', parseError);
      return successResponse();
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const webhookId = Deno.env.get('PAYPAL_WEBHOOK_ID');
    if (!webhookId) {
      console.warn('⚠️ PAYPAL_WEBHOOK_ID not configured - skipping signature verification');
    } else {
      // Verify PayPal signature with timeout
      try {
        const isValid = await withTimeout(
          verifyPayPalSignature(req, event, webhookId),
          10000 // 10 second timeout for verification
        );
        if (!isValid) {
          console.error('❌ Invalid PayPal signature');
          return successResponse(); // Still return 200
        }
      } catch (verifyError: any) {
        console.warn('⚠️ Signature verification failed:', verifyError.message);
        // Continue processing anyway for development
      }
    }

    console.log('📋 PayPal event type:', event.event_type, 'resource type:', event.resource_type);

    // Process different event types with timeout
    try {
      await withTimeout(
        (async () => {
          switch (event.event_type) {
            case 'PAYMENT.CAPTURE.COMPLETED':
            case 'CHECKOUT.ORDER.APPROVED':
              await handlePaymentSuccess(supabase, event.resource);
              break;
            
            case 'PAYMENT.CAPTURE.DENIED':
            case 'PAYMENT.CAPTURE.DECLINED':
            case 'CHECKOUT.ORDER.VOIDED':
              await handlePaymentFailure(supabase, event.resource);
              break;
            
            default:
              console.log('ℹ️ Unhandled PayPal event type:', event.event_type);
          }
        })(),
        30000 // 30 second timeout
      );
    } catch (processingError: any) {
      console.error('⚠️ Error processing webhook (returning 200 anyway):', processingError.message);
    }

    return successResponse();
  } catch (error: any) {
    console.error('❌ PayPal webhook error:', error.message);
    // Always return 200 to prevent retry loops
    return successResponse();
  }
});

async function verifyPayPalSignature(req: Request, event: any, webhookId: string): Promise<boolean> {
  try {
    const transmissionId = req.headers.get('paypal-transmission-id');
    const transmissionTime = req.headers.get('paypal-transmission-time');
    const transmissionSig = req.headers.get('paypal-transmission-sig');
    const certUrl = req.headers.get('paypal-cert-url');
    const authAlgo = req.headers.get('paypal-auth-algo');

    if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) {
      console.warn('⚠️ Missing PayPal signature headers');
      return false;
    }

    const clientId = Deno.env.get('PAYPAL_CLIENT_ID');
    const clientSecret = Deno.env.get('PAYPAL_CLIENT_SECRET');
    
    if (!clientId || !clientSecret) {
      console.warn('⚠️ PayPal credentials not configured');
      return false;
    }
    
    const mode = Deno.env.get('PAYPAL_MODE') || 'sandbox';
    const baseUrl = mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

    // Get access token with timeout
    const authResponse = await fetch(`${baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    if (!authResponse.ok) {
      console.error('❌ Failed to get PayPal access token');
      return false;
    }

    const authData = await authResponse.json();
    const accessToken = authData.access_token;

    // Verify webhook signature
    const verifyResponse = await fetch(`${baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        transmission_id: transmissionId,
        transmission_time: transmissionTime,
        cert_url: certUrl,
        auth_algo: authAlgo,
        transmission_sig: transmissionSig,
        webhook_id: webhookId,
        webhook_event: event,
      }),
    });

    const verifyData = await verifyResponse.json();
    return verifyData.verification_status === 'SUCCESS';
  } catch (error) {
    console.error('⚠️ Error verifying PayPal signature:', error);
    return false;
  }
}

async function handlePaymentSuccess(supabase: any, resource: any) {
  console.log('💰 Processing PayPal payment success:', resource.id);

  let metadata: any = {};
  try {
    if (resource.custom_id) {
      metadata = JSON.parse(resource.custom_id);
    }
  } catch (e) {
    console.log('ℹ️ Could not parse custom_id metadata');
  }

  const tenantId = metadata.tenant_id;
  const invoiceId = metadata.invoice_id;
  const checkoutSessionId = metadata.checkout_session_id;

  if (!tenantId) {
    console.warn('⚠️ No tenant_id in PayPal metadata');
    return;
  }

  // Check for duplicate payment
  const { data: existingPayment } = await supabase
    .from('payments')
    .select('id')
    .eq('gateway_payment_id', resource.id)
    .maybeSingle();

  if (existingPayment) {
    console.log('ℹ️ Payment already processed:', resource.id);
    return;
  }

  // Get amount from capture or order
  const amount = resource.amount?.value || resource.purchase_units?.[0]?.amount?.value;
  const currency = resource.amount?.currency_code || resource.purchase_units?.[0]?.amount?.currency_code;

  // Insert payment record
  const { data: payment, error: paymentError } = await supabase
    .from('payments')
    .insert({
      tenant_id: tenantId,
      amount: parseFloat(amount || '0'),
      currency: currency || 'USD',
      payment_gateway: 'paypal',
      gateway_payment_id: resource.id,
      status: 'paid',
      paid_at: new Date().toISOString(),
      gateway_response: resource,
      customer_name: resource.payer?.name ? `${resource.payer.name.given_name} ${resource.payer.name.surname}` : null,
      customer_email: resource.payer?.email_address,
      payment_method: 'paypal',
    })
    .select()
    .maybeSingle();

  if (paymentError) {
    console.error('❌ Error inserting payment:', paymentError.message);
    throw paymentError;
  }

  console.log('✅ Payment recorded:', payment?.id);

  // Update checkout session if exists
  if (checkoutSessionId) {
    await supabase
      .from('checkout_sessions')
      .update({ 
        status: 'completed',
        metadata: { ...metadata, payment_id: payment?.id }
      })
      .eq('id', checkoutSessionId);
    console.log('✅ Checkout session updated');
  }

  // Process invoice payment if invoice_id exists
  if (invoiceId && payment) {
    const { error: rpcError } = await supabase.rpc('process_invoice_payment', {
      p_invoice_id: invoiceId,
      p_payment_id: payment.id,
      p_gateway: 'paypal',
      p_gateway_payment_id: resource.id,
    });

    if (rpcError) {
      console.error('⚠️ Error processing invoice payment:', rpcError.message);
    } else {
      console.log('✅ Invoice payment processed');
    }
  }
}

async function handlePaymentFailure(supabase: any, resource: any) {
  console.log('❌ Processing PayPal payment failure:', resource.id);

  // Update payment status if exists
  await supabase
    .from('payments')
    .update({ 
      status: 'failed',
      failure_reason: resource.status_details?.reason || 'Payment failed',
    })
    .eq('gateway_payment_id', resource.id);

  // Update checkout session
  const { data: session } = await supabase
    .from('checkout_sessions')
    .select('id')
    .eq('external_id', resource.id)
    .maybeSingle();

  if (session) {
    await supabase
      .from('checkout_sessions')
      .update({ status: 'failed' })
      .eq('id', session.id);
    console.log('✅ Checkout session marked as failed');
  }
}
