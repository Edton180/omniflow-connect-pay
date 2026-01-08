/**
 * Validation Utils - Shared validation for Edge Functions
 * OmniFlow v8.4.0
 */

// Validate required fields
export function validateRequired(body: any, fields: string[]): string | null {
  if (!body) return "Request body is required";
  
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || body[field] === "") {
      return `Missing required field: ${field}`;
    }
  }
  return null;
}

// Validate phone number (international format)
export function validatePhone(phone: string): boolean {
  if (!phone) return false;
  // Remove spaces, dashes, and parentheses
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  // Check for valid international phone number format
  return /^\+?[1-9]\d{7,14}$/.test(cleaned);
}

// Normalize phone number to international format
export function normalizePhone(phone: string, defaultCountryCode = "55"): string {
  let cleaned = phone.replace(/[\s\-\(\)]/g, "");
  
  // Remove leading zeros
  cleaned = cleaned.replace(/^0+/, "");
  
  // Add + if not present
  if (!cleaned.startsWith("+")) {
    // If doesn't start with country code, add default
    if (!cleaned.startsWith(defaultCountryCode)) {
      cleaned = defaultCountryCode + cleaned;
    }
    cleaned = "+" + cleaned;
  }
  
  return cleaned;
}

// Validate URL
export function validateUrl(url: string): boolean {
  if (!url) return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

// Validate email
export function validateEmail(email: string): boolean {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Validate UUID
export function validateUuid(uuid: string): boolean {
  if (!uuid) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid);
}

// Sanitize string for safe output
export function sanitizeString(str: string, maxLength = 4096): string {
  if (!str) return "";
  return str
    .trim()
    .substring(0, maxLength)
    .replace(/[<>]/g, ""); // Basic XSS prevention
}

// Rate limit key generator
export function getRateLimitKey(identifier: string, windowMs = 60000): string {
  const window = Math.floor(Date.now() / windowMs);
  return `ratelimit:${identifier}:${window}`;
}

// Parse JSON safely
export function safeJsonParse<T = any>(str: string, defaultValue: T | null = null): T | null {
  try {
    return JSON.parse(str);
  } catch {
    return defaultValue;
  }
}

// Validate webhook signature (for Meta webhooks)
export async function validateMetaSignature(
  body: string,
  signature: string | null,
  appSecret: string
): Promise<boolean> {
  if (!signature || !appSecret) return false;
  
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(appSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    
    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(body)
    );
    
    const expectedSignature = "sha256=" + Array.from(new Uint8Array(signatureBuffer))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");
    
    return signature === expectedSignature;
  } catch {
    return false;
  }
}

// Validate Twilio webhook signature
export async function validateTwilioSignature(
  url: string,
  params: Record<string, string>,
  signature: string | null,
  authToken: string
): Promise<boolean> {
  if (!signature || !authToken) return false;
  
  try {
    // Sort params and concatenate
    const sortedParams = Object.keys(params)
      .sort()
      .map(key => key + params[key])
      .join("");
    
    const data = url + sortedParams;
    
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(authToken),
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"]
    );
    
    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(data)
    );
    
    // Convert to base64
    const expectedSignature = btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));
    
    return signature === expectedSignature;
  } catch {
    return false;
  }
}

// Channel type validation
export const VALID_CHANNEL_TYPES = [
  "whatsapp",
  "waba", 
  "telegram",
  "facebook",
  "instagram",
  "email",
  "webchat",
  "evolution",
  "twilio"
] as const;

export type ChannelType = typeof VALID_CHANNEL_TYPES[number];

export function isValidChannelType(type: string): type is ChannelType {
  return VALID_CHANNEL_TYPES.includes(type as ChannelType);
}

// Message type validation
export const VALID_MESSAGE_TYPES = [
  "text",
  "image",
  "video",
  "audio",
  "document",
  "sticker",
  "location",
  "contact",
  "template",
  "interactive",
  "reaction"
] as const;

export type MessageType = typeof VALID_MESSAGE_TYPES[number];

export function isValidMessageType(type: string): type is MessageType {
  return VALID_MESSAGE_TYPES.includes(type as MessageType);
}
