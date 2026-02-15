import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

interface EvolutionChannelConfig {
  server_url?: string;
  instance_name?: string;
  api_key?: string;
}

interface EnrichmentPayload {
  remoteJid: string;
  phoneNumber: string;
}

interface ContactUpsertParams {
  supabaseAdmin: SupabaseClient;
  tenantId: string;
  phoneNumber: string;
  fallbackName: string;
  channelConfig: EvolutionChannelConfig;
  enrichment: EnrichmentPayload;
}

interface EvolutionContactEnrichment {
  name?: string;
  avatarUrl?: string;
  metadata?: Record<string, unknown>;
}

const EVOLUTION_CONTACT_TIMEOUT_MS = 4000;

function normalizeBaseUrl(url?: string): string | null {
  if (!url) return null;
  return url.replace(/\/$/, "");
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = EVOLUTION_CONTACT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function extractStringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function parseEvolutionProfile(payload: unknown): EvolutionContactEnrichment {
  const candidates = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? [payload]
      : [];

  for (const item of candidates) {
    if (!item || typeof item !== "object") continue;
    const data = item as Record<string, unknown>;

    const name =
      extractStringValue(data.pushName) ||
      extractStringValue(data.name) ||
      extractStringValue(data.notify) ||
      extractStringValue(data.shortName) ||
      extractStringValue(data.verifiedName);

    const avatarUrl =
      extractStringValue(data.profilePictureUrl) ||
      extractStringValue(data.profilePicUrl) ||
      extractStringValue(data.imgUrl) ||
      extractStringValue(data.picture);

    if (name || avatarUrl) {
      return {
        name,
        avatarUrl,
        metadata: {
          evolution_profile_raw: data,
        },
      };
    }

    for (const nestedKey of ["profile", "contact", "result", "data"]) {
      const nested = data[nestedKey];
      if (!nested) continue;
      const nestedResult = parseEvolutionProfile(nested);
      if (nestedResult.name || nestedResult.avatarUrl) {
        return nestedResult;
      }
    }
  }

  return {};
}

export async function fetchEvolutionContactEnrichment(
  channelConfig: EvolutionChannelConfig,
  enrichment: EnrichmentPayload,
): Promise<EvolutionContactEnrichment> {
  const baseUrl = normalizeBaseUrl(channelConfig.server_url);
  const apiKey = channelConfig.api_key;
  const instanceName = channelConfig.instance_name;

  if (!baseUrl || !apiKey || !instanceName) {
    return {};
  }

  const endpoints = [
    {
      url: `${baseUrl}/chat/findContacts/${instanceName}`,
      body: {
        where: {
          id: enrichment.remoteJid,
        },
      },
    },
    {
      url: `${baseUrl}/chat/findContacts/${instanceName}`,
      body: {
        where: {
          remoteJid: enrichment.remoteJid,
        },
      },
    },
    {
      url: `${baseUrl}/chat/findContacts/${instanceName}`,
      body: {
        where: {
          number: enrichment.phoneNumber,
        },
      },
    },
  ];

  for (const endpoint of endpoints) {
    try {
      const response = await fetchWithTimeout(endpoint.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify(endpoint.body),
      });

      if (!response.ok) {
        console.log(`⚠️ Evolution contact enrichment unavailable (${response.status}) at ${endpoint.url}`);
        continue;
      }

      const responseBody = await response.json();
      const profile = parseEvolutionProfile(responseBody);

      if (profile.name || profile.avatarUrl) {
        return profile;
      }
    } catch (error) {
      console.log("⚠️ Evolution contact enrichment failed (best effort):", error);
    }
  }

  return {};
}

export async function upsertEvolutionContactWithEnrichment(params: ContactUpsertParams) {
  const { supabaseAdmin, tenantId, phoneNumber, fallbackName, channelConfig, enrichment } = params;

  const { data: existingContact, error: contactLookupError } = await supabaseAdmin
    .from("contacts")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("phone", phoneNumber)
    .maybeSingle();

  if (contactLookupError) {
    throw contactLookupError;
  }

  const profile = await fetchEvolutionContactEnrichment(channelConfig, enrichment);

  const timestamp = new Date().toISOString();
  const resolvedName = profile.name || fallbackName || existingContact?.name || phoneNumber;
  const resolvedAvatarUrl = profile.avatarUrl || existingContact?.avatar_url || null;
  const mergedMetadata = {
    ...(existingContact?.metadata || {}),
    evolution_jid: enrichment.remoteJid,
    instance: channelConfig.instance_name || null,
    evolution_instance: channelConfig.instance_name || null,
    last_seen: timestamp,
    source: "evolution",
    ...(profile.metadata || {}),
  };

  if (existingContact) {
    const { data: updatedContact, error: updateError } = await supabaseAdmin
      .from("contacts")
      .update({
        name: resolvedName,
        avatar_url: resolvedAvatarUrl,
        metadata: mergedMetadata,
      })
      .eq("id", existingContact.id)
      .select("*")
      .maybeSingle();

    if (updateError) {
      throw updateError;
    }

    return updatedContact || existingContact;
  }

  const { data: createdContact, error: createError } = await supabaseAdmin
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: resolvedName,
      phone: phoneNumber,
      avatar_url: resolvedAvatarUrl,
      metadata: {
        ...mergedMetadata,
        created_via: "evolution_webhook",
      },
    })
    .select("*")
    .single();

  if (createError) {
    throw createError;
  }

  return createdContact;
}
