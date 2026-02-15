export interface NormalizedIncomingMessage {
  tenant_id: string;
  channel_id: string;
  contact_id?: string;
  external_user_id: string;
  profile_picture: string | null;
  message_id: string;
  type: string;
  content: string;
  timestamp: string;
  raw_payload: Record<string, unknown>;
}

function normalizeText(value: unknown, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim();
  if (!v || v.toLowerCase() === "undefined" || v.toLowerCase() === "null") return fallback;
  return v;
}

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object") ? value as Record<string, unknown> : {};
}

export function normalizeIncoming(payload: Record<string, unknown>): NormalizedIncomingMessage {
  const channel = normalizeText(payload.channel as string).toLowerCase();
  const tenantId = normalizeText(payload.tenant_id as string);
  const channelId = normalizeText(payload.channel_id as string);

  const message = asRecord(payload.message);
  const contact = asRecord(payload.contact);

  const fallbackMessageId = crypto.randomUUID();
  let externalUserId = "";
  let messageId = "";
  let messageType = normalizeText(message.type as string, "text");
  let content = normalizeText(message.content as string);
  let profilePicture: string | null = normalizeText(contact.profile_picture as string) || null;

  if (channel === "waba" || channel === "whatsapp") {
    const raw = asRecord(payload.raw_payload);
    const firstMessage = asRecord((raw.messages as unknown[] | undefined)?.[0]);
    externalUserId = normalizeText(firstMessage.from as string, normalizeText(contact.external_user_id as string));
    messageId = normalizeText(firstMessage.id as string, normalizeText(message.message_id as string, fallbackMessageId));
    messageType = normalizeText(firstMessage.type as string, messageType);
    content = normalizeText(asRecord(firstMessage.text).body as string, content);
  } else if (channel === "evolution") {
    const raw = asRecord(payload.raw_payload);
    const data = asRecord(raw.data);
    const msg = asRecord(data.message);
    const key = asRecord(msg.key);
    externalUserId = normalizeText((key.remoteJid as string)?.replace("@s.whatsapp.net", "").replace("@c.us", ""));
    messageId = normalizeText(key.id as string, normalizeText(message.message_id as string, fallbackMessageId));
    content = normalizeText(asRecord(msg.message).conversation as string, content || "[Mensagem recebida]");
  } else if (channel === "twilio") {
    externalUserId = normalizeText(payload.from as string, normalizeText(contact.external_user_id as string));
    messageId = normalizeText(payload.message_sid as string, normalizeText(message.message_id as string, fallbackMessageId));
    content = normalizeText(payload.body as string, content || "[Mensagem recebida]");
    profilePicture = normalizeText(payload.profile_picture as string) || profilePicture;
  } else if (["telegram", "instagram", "facebook", "webchat"].includes(channel)) {
    externalUserId = normalizeText(contact.external_user_id as string, normalizeText(payload.external_user_id as string));
    messageId = normalizeText(message.message_id as string, fallbackMessageId);
    content = normalizeText(message.content as string, content || "[Mensagem recebida]");
  }

  return {
    tenant_id: tenantId,
    channel_id: channelId,
    contact_id: normalizeText(contact.contact_id as string) || undefined,
    external_user_id: externalUserId,
    profile_picture: profilePicture,
    message_id: messageId || fallbackMessageId,
    type: messageType || "text",
    content: content || "[Mensagem recebida]",
    timestamp: normalizeText(payload.timestamp as string, new Date().toISOString()),
    raw_payload: payload,
  };
}
