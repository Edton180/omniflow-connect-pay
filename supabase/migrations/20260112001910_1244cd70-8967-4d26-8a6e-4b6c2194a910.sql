-- OmniFlow v8.6.1 Corrections Migration

-- 1. Create twilio_templates table
CREATE TABLE IF NOT EXISTS public.twilio_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  template_sid TEXT NOT NULL,
  friendly_name TEXT NOT NULL,
  language TEXT DEFAULT 'en',
  types JSONB,
  variables JSONB,
  date_created TIMESTAMPTZ,
  date_updated TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(channel_id, template_sid)
);

-- Enable RLS on twilio_templates
ALTER TABLE public.twilio_templates ENABLE ROW LEVEL SECURITY;

-- RLS Policy for twilio_templates based on tenant access through channel
CREATE POLICY "twilio_templates_tenant_access" ON public.twilio_templates
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM channels c
      WHERE c.id = twilio_templates.channel_id
      AND (
        has_role(auth.uid(), 'super_admin') 
        OR has_tenant_access(auth.uid(), c.tenant_id)
      )
    )
  );

-- 2. Drop overly permissive policies and recreate with proper restrictions

-- Fix channels policies
DROP POLICY IF EXISTS "Service role can manage all channels" ON public.channels;
CREATE POLICY "Super admins can manage all channels" ON public.channels
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can manage their channels" ON public.channels
  FOR ALL USING (has_tenant_access(auth.uid(), tenant_id));

-- Fix contacts policies  
DROP POLICY IF EXISTS "Service role can manage all contacts" ON public.contacts;
CREATE POLICY "Super admins can manage all contacts" ON public.contacts
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can manage their contacts" ON public.contacts
  FOR ALL USING (has_tenant_access(auth.uid(), tenant_id));

-- Fix tickets policies
DROP POLICY IF EXISTS "Service role can manage all tickets" ON public.tickets;
CREATE POLICY "Super admins can manage all tickets" ON public.tickets
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can manage their tickets" ON public.tickets
  FOR ALL USING (has_tenant_access(auth.uid(), tenant_id));

-- Fix messages policies
DROP POLICY IF EXISTS "Service role can manage all messages" ON public.messages;
CREATE POLICY "Super admins can manage all messages" ON public.messages
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can view their ticket messages" ON public.messages
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM tickets t
      WHERE t.id = messages.ticket_id
      AND has_tenant_access(auth.uid(), t.tenant_id)
    )
  );

-- Fix channel_sync_status policies
DROP POLICY IF EXISTS "System can manage sync status" ON public.channel_sync_status;
CREATE POLICY "Super admins can manage sync status" ON public.channel_sync_status
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can manage their sync status" ON public.channel_sync_status
  FOR ALL USING (has_tenant_access(auth.uid(), tenant_id));

-- 3. Create index for performance on twilio_templates
CREATE INDEX IF NOT EXISTS idx_twilio_templates_channel_id ON public.twilio_templates(channel_id);

-- 4. Add comment for documentation
COMMENT ON TABLE public.twilio_templates IS 'Stores synchronized Twilio Content API templates for each channel';