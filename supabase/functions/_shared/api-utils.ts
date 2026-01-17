/**
 * API Utils - Shared utilities for Edge Functions
 * OmniFlow v8.8.0
 * 
 * UPDATED: v8.8.0 - Standardized across all functions
 */

// Fetch with configurable timeout
export async function fetchWithTimeout(
  url: string, 
  options: RequestInit, 
  timeout = 30000
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(id);
    return response;
  } catch (error: any) {
    clearTimeout(id);
    if (error.name === 'AbortError') {
      throw new Error(`Request timeout after ${timeout}ms`);
    }
    throw error;
  }
}

// Fetch with retry and exponential backoff
export async function fetchWithRetry(
  url: string, 
  options: RequestInit, 
  maxRetries = 3,
  baseDelay = 1000,
  timeout = 30000
): Promise<Response> {
  let lastError: Error = new Error('Unknown error');
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetchWithTimeout(url, options, timeout);
      
      // Return immediately for success or client errors (4xx)
      if (response.ok || (response.status >= 400 && response.status < 500)) {
        return response;
      }
      
      // Server errors (5xx) should retry
      lastError = new Error(`HTTP ${response.status}: ${response.statusText}`);
    } catch (error: any) {
      lastError = error;
    }
    
    // Wait before retry (exponential backoff)
    if (attempt < maxRetries - 1) {
      const delay = baseDelay * Math.pow(2, attempt);
      console.log(`⏳ Retry ${attempt + 1}/${maxRetries} in ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  
  throw lastError;
}

// Structured logging utilities
export const log = {
  info: (msg: string, data?: any) => {
    console.log(`ℹ️ ${msg}`, data ? JSON.stringify(data) : '');
  },
  error: (msg: string, error?: any) => {
    console.error(`❌ ${msg}`, error?.message || error || '');
  },
  success: (msg: string, data?: any) => {
    console.log(`✅ ${msg}`, data ? JSON.stringify(data) : '');
  },
  warn: (msg: string, data?: any) => {
    console.warn(`⚠️ ${msg}`, data ? JSON.stringify(data) : '');
  },
  debug: (msg: string, data?: any) => {
    console.log(`🔍 ${msg}`, data ? JSON.stringify(data) : '');
  }
};

// CORS headers for all edge functions
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Create a success response
export function successResponse(data: any, status = 200) {
  return new Response(
    JSON.stringify(data),
    { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, 
      status 
    }
  );
}

// Create an error response
export function errorResponse(message: string, status = 400) {
  return new Response(
    JSON.stringify({ success: false, error: message }),
    { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, 
      status 
    }
  );
}

// Handle CORS preflight
export function handleCors(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  return null;
}

// Parse JSON body safely
export async function parseBody<T = any>(req: Request): Promise<T | null> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

// Rate limit configuration per provider
export const RATE_LIMITS = {
  waba_enterprise: 80,  // msgs/segundo
  waba_standard: 10,
  evolution: 30,
  twilio: 1,
  telegram: 30,
  instagram: 10,
  facebook: 10,
};

// Validate webhook signature (generic)
export async function validateHmacSignature(
  payload: string,
  signature: string,
  secret: string,
  algorithm: 'SHA-1' | 'SHA-256' = 'SHA-256'
): Promise<boolean> {
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: algorithm },
      false,
      ["sign"]
    );
    
    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(payload)
    );
    
    const signatureBytes = new Uint8Array(signatureBuffer);
    const expectedSignature = Array.from(signatureBytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    
    return signature === expectedSignature;
  } catch (error) {
    console.error("Error validating signature:", error);
    return false;
  }
}
