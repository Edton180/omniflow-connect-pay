-- Message engine v9 - structural refactor

ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS profile_picture_url TEXT;

ALTER TABLE public.queues
  ADD COLUMN IF NOT EXISTS last_assigned_agent_id UUID;

CREATE TABLE IF NOT EXISTS public.processed_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(channel_id, message_id)
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  ticket_id UUID REFERENCES public.tickets(id) ON DELETE SET NULL,
  external_user_id TEXT,
  state TEXT NOT NULL DEFAULT 'idle' CHECK (state IN (
    'idle',
    'in_menu',
    'waiting_option',
    'routed_to_queue',
    'assigned_to_agent',
    'bot_active',
    'closed'
  )),
  last_message_id TEXT,
  last_message_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(channel_id, contact_id)
);

CREATE INDEX IF NOT EXISTS idx_processed_messages_lookup ON public.processed_messages(channel_id, message_id);
CREATE INDEX IF NOT EXISTS idx_conversations_state ON public.conversations(tenant_id, channel_id, state);

ALTER TABLE public.processed_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view processed messages in their tenant" ON public.processed_messages;
CREATE POLICY "Users can view processed messages in their tenant"
  ON public.processed_messages FOR SELECT
  USING (public.has_tenant_access(auth.uid(), tenant_id));

DROP POLICY IF EXISTS "Service role can manage processed messages" ON public.processed_messages;
CREATE POLICY "Service role can manage processed messages"
  ON public.processed_messages FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users can view conversations in their tenant" ON public.conversations;
CREATE POLICY "Users can view conversations in their tenant"
  ON public.conversations FOR SELECT
  USING (public.has_tenant_access(auth.uid(), tenant_id));

DROP POLICY IF EXISTS "Service role can manage conversations" ON public.conversations;
CREATE POLICY "Service role can manage conversations"
  ON public.conversations FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.route_ticket_transaction(
  p_ticket_id UUID,
  p_queue_id UUID,
  p_conversation_id UUID,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.tickets
  SET queue_id = p_queue_id,
      updated_at = now()
  WHERE id = p_ticket_id;

  UPDATE public.conversations
  SET state = 'routed_to_queue',
      updated_at = now()
  WHERE id = p_conversation_id;

  INSERT INTO public.conversation_metadata (
    ticket_id,
    channel_id,
    contact_id,
    metadata,
    routed_to,
    routed_target_id,
    created_at
  )
  SELECT
    t.id,
    c.channel_id,
    c.contact_id,
    p_metadata,
    'queue',
    p_queue_id,
    now()
  FROM public.tickets t
  JOIN public.conversations c ON c.id = p_conversation_id
  WHERE t.id = p_ticket_id;
END;
$$;
