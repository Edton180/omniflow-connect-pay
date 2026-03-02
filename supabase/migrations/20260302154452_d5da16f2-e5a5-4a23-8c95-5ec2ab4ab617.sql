
-- Phase 1: Fix queue routing - add missing conversation_state column
ALTER TABLE public.conversation_metadata 
  ADD COLUMN IF NOT EXISTS conversation_state text;

-- PDV Payment methods on service_orders
ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS payment_details jsonb DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS installments integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS discount_value numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS equipment text,
  ADD COLUMN IF NOT EXISTS defect_reported text,
  ADD COLUMN IF NOT EXISTS checklist jsonb DEFAULT '[]';

-- Queue members table for agent auto-assignment
CREATE TABLE IF NOT EXISTS public.queue_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id uuid NOT NULL REFERENCES public.queues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE(queue_id, user_id)
);
ALTER TABLE public.queue_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant members can view queue members"
  ON public.queue_members FOR SELECT
  TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id));

CREATE POLICY "Tenant admins can manage queue members"
  ON public.queue_members FOR ALL
  TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (public.has_tenant_access(auth.uid(), tenant_id));

-- PDV access permissions
CREATE TABLE IF NOT EXISTS public.pdv_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  can_create_sale boolean DEFAULT true,
  can_cancel_sale boolean DEFAULT false,
  can_give_discount boolean DEFAULT false,
  can_view_reports boolean DEFAULT false,
  can_change_payment boolean DEFAULT false,
  can_change_price boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(user_id, tenant_id)
);
ALTER TABLE public.pdv_permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access for pdv_permissions"
  ON public.pdv_permissions FOR SELECT
  TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id));

CREATE POLICY "Admins manage pdv_permissions"
  ON public.pdv_permissions FOR ALL
  TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (public.has_tenant_access(auth.uid(), tenant_id));

-- Tenant payment connections for PIX white-label
CREATE TABLE IF NOT EXISTS public.tenant_payment_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  gateway_name text NOT NULL,
  api_key_encrypted text,
  config jsonb DEFAULT '{}',
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(tenant_id, gateway_name)
);
ALTER TABLE public.tenant_payment_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access for payment connections"
  ON public.tenant_payment_connections FOR SELECT
  TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id));

CREATE POLICY "Admins manage payment connections"
  ON public.tenant_payment_connections FOR ALL
  TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (public.has_tenant_access(auth.uid(), tenant_id));

-- Update route_ticket_transaction to auto-assign agents from queue_members
CREATE OR REPLACE FUNCTION public.route_ticket_transaction(
  p_ticket_id uuid,
  p_queue_id uuid,
  p_conversation_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_agent_id uuid;
BEGIN
  -- Find available agent in queue (round-robin by least assigned open tickets)
  SELECT qm.user_id INTO v_agent_id
  FROM public.queue_members qm
  LEFT JOIN (
    SELECT assigned_to, COUNT(*) as cnt 
    FROM public.tickets 
    WHERE queue_id = p_queue_id AND status IN ('open','in_progress')
    GROUP BY assigned_to
  ) t ON t.assigned_to = qm.user_id
  WHERE qm.queue_id = p_queue_id AND qm.is_active = true
  ORDER BY COALESCE(t.cnt, 0) ASC
  LIMIT 1;

  UPDATE public.tickets
  SET queue_id = p_queue_id,
      assigned_to = COALESCE(v_agent_id, assigned_to),
      status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END,
      updated_at = now()
  WHERE id = p_ticket_id;
END;
$$;
