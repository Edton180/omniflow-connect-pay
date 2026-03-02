
-- Products/Services catalog table
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  sku text,
  category text,
  unit_price numeric DEFAULT 0,
  cost_price numeric DEFAULT 0,
  stock_quantity integer DEFAULT 0,
  image_url text,
  is_active boolean DEFAULT true,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins manage all products" ON public.products FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text));

CREATE POLICY "Tenant users manage their products" ON public.products FOR ALL
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- Fiscal configuration per tenant
CREATE TABLE public.fiscal_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE UNIQUE,
  cnpj text,
  inscricao_estadual text,
  razao_social text,
  nome_fantasia text,
  endereco jsonb DEFAULT '{}',
  csc_token text,
  csc_id text,
  nfe_provider text DEFAULT 'none',
  nfe_api_key text,
  ambiente text DEFAULT 'homologacao',
  serie_nfce integer DEFAULT 1,
  numero_nfce integer DEFAULT 1,
  certificado_digital_url text,
  is_active boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.fiscal_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage fiscal config" ON public.fiscal_config FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::text) OR (has_role(auth.uid(), 'tenant_admin'::text) AND has_tenant_access(auth.uid(), tenant_id)))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::text) OR (has_role(auth.uid(), 'tenant_admin'::text) AND has_tenant_access(auth.uid(), tenant_id)));

-- Add columns to service_order_items
ALTER TABLE public.service_order_items ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id);
ALTER TABLE public.service_order_items ADD COLUMN IF NOT EXISTS image_url text;

-- Add columns to service_orders
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS order_number serial;
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS receipt_type text DEFAULT 'none';
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS fiscal_data jsonb DEFAULT '{}';
