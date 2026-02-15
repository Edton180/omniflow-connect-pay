-- Canonical external provider identifiers for messages
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS external_message_id TEXT,
  ADD COLUMN IF NOT EXISTS external_channel TEXT;

-- Backfill canonical id/channel from legacy telegram_message_id when possible
UPDATE public.messages
SET
  external_message_id = telegram_message_id::text,
  external_channel = COALESCE(external_channel, 'telegram')
WHERE telegram_message_id IS NOT NULL
  AND external_message_id IS NULL;

-- Indexes for status updates from provider webhooks
CREATE INDEX IF NOT EXISTS idx_messages_external_message_id
  ON public.messages(external_message_id)
  WHERE external_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_messages_external_channel_message_id
  ON public.messages(external_channel, external_message_id)
  WHERE external_message_id IS NOT NULL;
