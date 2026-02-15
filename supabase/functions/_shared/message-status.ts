export interface MessageStatusPayload {
  status: string;
  externalMessageId?: string | null;
  externalChannel?: string | null;
}

function normalizeExternalMessageId(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function toLegacyTelegramMessageId(externalMessageId: string | null): number | null {
  if (!externalMessageId || !/^\d+$/.test(externalMessageId)) {
    return null;
  }

  const parsed = Number(externalMessageId);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function updateMessageStatusByInternalId(
  supabaseAdmin: any,
  messageId: string,
  payload: MessageStatusPayload,
): Promise<void> {
  const externalMessageId = normalizeExternalMessageId(payload.externalMessageId);
  const updatePayload: Record<string, unknown> = {
    status: payload.status,
  };

  if (externalMessageId) {
    updatePayload.external_message_id = externalMessageId;
    updatePayload.telegram_message_id = toLegacyTelegramMessageId(externalMessageId);
  }

  if (payload.externalChannel) {
    updatePayload.external_channel = payload.externalChannel;
  }

  const { error } = await supabaseAdmin
    .from("messages")
    .update(updatePayload)
    .eq("id", messageId);

  if (error) {
    throw error;
  }
}

export async function updateMessageStatusByExternalId(
  supabaseAdmin: any,
  externalMessageId: string,
  status: string,
  externalChannel?: string,
): Promise<void> {
  const normalizedExternalMessageId = normalizeExternalMessageId(externalMessageId);
  if (!normalizedExternalMessageId) {
    return;
  }

  const updatePayload: Record<string, unknown> = { status };
  let query = supabaseAdmin
    .from("messages")
    .update(updatePayload)
    .eq("external_message_id", normalizedExternalMessageId);

  if (externalChannel) {
    query = query.eq("external_channel", externalChannel);
  }

  const { data: updatedRows, error: updateError } = await query.select("id").limit(1);

  if (updateError) {
    throw updateError;
  }

  if (updatedRows && updatedRows.length > 0) {
    return;
  }

  const legacyTelegramMessageId = toLegacyTelegramMessageId(normalizedExternalMessageId);
  if (legacyTelegramMessageId === null) {
    return;
  }

  const { error: legacyError } = await supabaseAdmin
    .from("messages")
    .update(updatePayload)
    .eq("telegram_message_id", legacyTelegramMessageId);

  if (legacyError) {
    throw legacyError;
  }
}
