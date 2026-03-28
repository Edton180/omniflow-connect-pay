/**
 * Shared Utilities Index - OmniFlow v8.6.0
 * Consolidated exports for all edge functions
 */

// Re-export from api-utils (primary source for corsHeaders and fetch utilities)
export {
  fetchWithTimeout,
  fetchWithRetry,
  log,
  corsHeaders,
  successResponse,
  errorResponse,
  handleCors,
  parseBody,
} from "./api-utils.ts";

// Re-export from error-handler (avoid duplicates)
export {
  createErrorResponse,
  createSuccessResponse,
  createWebhookAckResponse,
  handleCorsOptions,
  safeParseJson,
  validateRequiredFields,
  logWebhookEvent,
  withErrorBoundary,
  checkRateLimit,
} from "./error-handler.ts";
export type { ErrorResponse, WebhookResult } from "./error-handler.ts";

// Re-export from fetch-with-retry (named differently to avoid conflicts)
export { 
  fetchWithRetry as fetchWithRetryAdvanced,
  fetchJsonWithRetry,
  postJsonWithRetry,
} from "./fetch-with-retry.ts";
export type { FetchWithRetryOptions } from "./fetch-with-retry.ts";

// Re-export all from validation (no conflicts)
export * from "./validation.ts";

// Re-export getSystemSecret
export { getSystemSecret } from "./get-secret.ts";

// Common Supabase client version - use this everywhere
export const SUPABASE_JS_VERSION = "2.74.0";
export const DENO_STD_VERSION = "0.208.0";

// Standard import URLs
export const SUPABASE_IMPORT_URL = `https://esm.sh/@supabase/supabase-js@${SUPABASE_JS_VERSION}`;
export const DENO_SERVE_URL = `https://deno.land/std@${DENO_STD_VERSION}/http/server.ts`;

// Rate limits by provider (messages per second)
export const RATE_LIMITS = {
  waba_enterprise: 80,
  waba_standard: 10,
  evolution: 30,
  twilio: 1,
  telegram: 30,
  instagram: 10,
  facebook: 10,
} as const;

// API versions
export const API_VERSIONS = {
  meta_graph: "v21.0",
  telegram: "7.2",
  evolution: "v2",
  twilio_content: "v1",
} as const;

// Supported AI models via Lovable AI
export const LOVABLE_AI_MODELS = [
  "google/gemini-3.1-pro-preview",
  "google/gemini-3-flash-preview",
  "google/gemini-2.5-pro",
  "google/gemini-2.5-flash",
  "google/gemini-2.5-flash-lite",
  "google/gemini-2.5-flash-image",
  "google/gemini-3-pro-image-preview",
  "google/gemini-3.1-flash-image-preview",
  "openai/gpt-5.2",
  "openai/gpt-5",
  "openai/gpt-5-mini",
  "openai/gpt-5-nano",
] as const;

// Default AI model for chatbot
export const DEFAULT_AI_MODEL = "google/gemini-3-flash-preview";

// Create Supabase admin client helper
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

export function createSupabaseAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

// Sleep utility for rate limiting
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Calculate rate limit delay based on provider
export function getRateLimitDelay(provider: keyof typeof RATE_LIMITS): number {
  const ratePerSecond = RATE_LIMITS[provider] || 1;
  return Math.ceil(1000 / ratePerSecond);
}
