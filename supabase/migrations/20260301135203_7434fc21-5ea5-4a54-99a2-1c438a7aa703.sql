
-- =============================================
-- OmniFlow v8.10.0 - New tables and feature gating
-- =============================================

-- 1. Tenant Feature Overrides (per-company custom feature toggles)
CREATE TABLE public.tenant_feature_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(tenant_id, feature_key)
);

ALTER TABLE public.tenant_feature_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins full access tenant_feature_overrides"
  ON public.tenant_feature_overrides FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text));

CREATE POLICY "Tenant users can view their feature overrides"
  ON public.tenant_feature_overrides FOR SELECT
  USING (has_tenant_access(auth.uid(), tenant_id));

-- 2. Service Orders
CREATE TABLE public.service_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id),
  ticket_id uuid REFERENCES public.tickets(id),
  assigned_to uuid REFERENCES auth.users(id),
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'open',
  priority text NOT NULL DEFAULT 'medium',
  due_date timestamptz,
  completed_at timestamptz,
  total_value numeric DEFAULT 0,
  notes text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins manage all service_orders"
  ON public.service_orders FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text));

CREATE POLICY "Tenant users manage their service_orders"
  ON public.service_orders FOR ALL
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- 3. Service Order Items
CREATE TABLE public.service_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit_price numeric NOT NULL DEFAULT 0,
  total numeric GENERATED ALWAYS AS (quantity * unit_price) STORED,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.service_order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Access service_order_items via parent"
  ON public.service_order_items FOR ALL
  USING (service_order_id IN (
    SELECT id FROM public.service_orders WHERE has_role(auth.uid(), 'super_admin'::text) OR has_tenant_access(auth.uid(), tenant_id)
  ))
  WITH CHECK (service_order_id IN (
    SELECT id FROM public.service_orders WHERE has_role(auth.uid(), 'super_admin'::text) OR has_tenant_access(auth.uid(), tenant_id)
  ));

-- 4. Sales Funnel Stages
CREATE TABLE public.sales_funnel_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  color text NOT NULL DEFAULT '#8B5CF6',
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.sales_funnel_stages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins manage all sales_funnel_stages"
  ON public.sales_funnel_stages FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text));

CREATE POLICY "Tenant users manage their sales_funnel_stages"
  ON public.sales_funnel_stages FOR ALL
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- 5. Sales Opportunities
CREATE TABLE public.sales_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  stage_id uuid NOT NULL REFERENCES public.sales_funnel_stages(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id),
  assigned_to uuid REFERENCES auth.users(id),
  title text NOT NULL,
  value numeric DEFAULT 0,
  probability integer DEFAULT 50,
  expected_close_date timestamptz,
  status text NOT NULL DEFAULT 'open',
  notes text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.sales_opportunities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins manage all sales_opportunities"
  ON public.sales_opportunities FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text));

CREATE POLICY "Tenant users manage their sales_opportunities"
  ON public.sales_opportunities FOR ALL
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- 6. Appointments / Calendar
CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id),
  user_id uuid REFERENCES auth.users(id),
  title text NOT NULL,
  description text,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  location text,
  google_event_id text,
  status text NOT NULL DEFAULT 'scheduled',
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins manage all appointments"
  ON public.appointments FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text));

CREATE POLICY "Tenant users manage their appointments"
  ON public.appointments FOR ALL
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- 7. Calendar Integrations (Google OAuth tokens per user)
CREATE TABLE public.calendar_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  google_refresh_token_encrypted text,
  calendar_id text DEFAULT 'primary',
  sync_enabled boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(user_id, tenant_id)
);

ALTER TABLE public.calendar_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own calendar_integrations"
  ON public.calendar_integrations FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Super admins view all calendar_integrations"
  ON public.calendar_integrations FOR SELECT
  USING (has_role(auth.uid(), 'super_admin'::text));

-- Enable realtime for key tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.service_orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sales_opportunities;
ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments;
