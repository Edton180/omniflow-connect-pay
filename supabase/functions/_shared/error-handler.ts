/**
 * Standardized error handling utilities for Edge Functions
 * OmniFlow v8.3.1 - Production Ready
 */

export interface ErrorResponse {
  error: string;
  code?: string;
  details?: any;
  timestamp: string;
}

export interface WebhookResult {
  success: boolean;
  message?: string;
  error?: string;
  data?: any;
}

/**
 * Standard CORS headers for all responses
 */
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature, x-signature, x-request-id',
};

/**
 * Create a standardized error response
 */
export function createErrorResponse(
  message: string,
  statusCode: number = 500,
  code?: string,
  details?: any
): Response {
  const errorBody: ErrorResponse = {
    error: message,
    timestamp: new Date().toISOString(),
  };

  if (code) errorBody.code = code;
  if (details) errorBody.details = details;

  console.error(`❌ [${statusCode}] ${message}`, details || '');

  return new Response(JSON.stringify(errorBody), {
    status: statusCode,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Create a success response
 */
export function createSuccessResponse(data: any = { success: true }, statusCode: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status: statusCode,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Create a webhook acknowledgment response
 * Webhooks should always return 200 to prevent retry loops
 */
export function createWebhookAckResponse(result: WebhookResult): Response {
  if (!result.success) {
    console.error(`⚠️ Webhook processing failed: ${result.error}`);
  }
  
  // Always return 200 for webhooks to prevent provider retry loops
  return new Response(JSON.stringify({
    received: true,
    ...result,
  }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Handle OPTIONS preflight requests
 */
export function handleCorsOptions(): Response {
  return new Response(null, { headers: corsHeaders });
}

/**
 * Safely parse JSON from request body
 */
export async function safeParseJson<T>(req: Request): Promise<{ data: T | null; error: string | null; rawBody: string }> {
  try {
    const rawBody = await req.text();
    
    if (!rawBody || rawBody.trim() === '') {
      return { data: null, error: 'Empty request body', rawBody: '' };
    }

    const data = JSON.parse(rawBody) as T;
    return { data, error: null, rawBody };
  } catch (error: any) {
    return { data: null, error: `Invalid JSON: ${error.message}`, rawBody: '' };
  }
}

/**
 * Validate required fields in an object
 */
export function validateRequiredFields<T extends object>(
  data: T,
  requiredFields: (keyof T)[]
): { valid: boolean; missingFields: string[] } {
  const missingFields = requiredFields.filter(field => {
    const value = data[field];
    return value === undefined || value === null || value === '';
  }) as string[];

  return {
    valid: missingFields.length === 0,
    missingFields,
  };
}

/**
 * Log webhook event with structured format
 */
export function logWebhookEvent(
  provider: string,
  eventType: string,
  eventId?: string,
  additionalData?: Record<string, any>
): void {
  console.log(`📨 [${provider}] Event: ${eventType}`, {
    eventId,
    timestamp: new Date().toISOString(),
    ...additionalData,
  });
}

/**
 * Wrap an async handler with error boundary
 */
export function withErrorBoundary(
  handler: (req: Request) => Promise<Response>
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    try {
      // Handle CORS preflight
      if (req.method === 'OPTIONS') {
        return handleCorsOptions();
      }

      return await handler(req);
    } catch (error: any) {
      console.error('❌ Unhandled error in edge function:', error);
      
      // For webhooks, still return 200 to prevent retry loops
      const isWebhook = req.url.includes('webhook');
      if (isWebhook) {
        return createWebhookAckResponse({
          success: false,
          error: error.message || 'Internal error',
        });
      }

      return createErrorResponse(
        error.message || 'Internal server error',
        500,
        'INTERNAL_ERROR'
      );
    }
  };
}

/**
 * Rate limit check helper (simple in-memory for single instance)
 * For production, use Redis or database-based rate limiting
 */
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  key: string,
  maxRequests: number = 100,
  windowMs: number = 60000
): { allowed: boolean; remaining: number; resetIn: number } {
  const now = Date.now();
  const record = rateLimitMap.get(key);

  if (!record || record.resetAt < now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, resetIn: windowMs };
  }

  if (record.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetIn: record.resetAt - now };
  }

  record.count++;
  return { allowed: true, remaining: maxRequests - record.count, resetIn: record.resetAt - now };
}
