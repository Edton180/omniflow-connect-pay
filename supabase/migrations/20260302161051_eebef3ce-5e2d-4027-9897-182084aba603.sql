-- Add professional product fields
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS gtin text,
  ADD COLUMN IF NOT EXISTS internal_code text,
  ADD COLUMN IF NOT EXISTS product_type text DEFAULT 'product',
  ADD COLUMN IF NOT EXISTS is_favorite boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS stock_min integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stock_location text,
  ADD COLUMN IF NOT EXISTS batch text,
  ADD COLUMN IF NOT EXISTS expiry_date date,
  ADD COLUMN IF NOT EXISTS ncm text,
  ADD COLUMN IF NOT EXISTS cfop text,
  ADD COLUMN IF NOT EXISTS cst text,
  ADD COLUMN IF NOT EXISTS cest text,
  ADD COLUMN IF NOT EXISTS origin text DEFAULT 'national',
  ADD COLUMN IF NOT EXISTS margin numeric DEFAULT 0;

-- Indexes for fast product lookup
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_gtin ON public.products(gtin) WHERE gtin IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku) WHERE sku IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_tenant_active ON public.products(tenant_id, is_active);

-- Sync existing user_queues data into queue_members (idempotent)
INSERT INTO public.queue_members (queue_id, user_id, tenant_id, is_active)
SELECT uq.queue_id, uq.user_id,
  (SELECT q.tenant_id FROM public.queues q WHERE q.id = uq.queue_id LIMIT 1),
  true
FROM public.user_queues uq
WHERE NOT EXISTS (
  SELECT 1 FROM public.queue_members qm 
  WHERE qm.queue_id = uq.queue_id AND qm.user_id = uq.user_id
)
AND EXISTS (SELECT 1 FROM public.queues q WHERE q.id = uq.queue_id);