
ALTER TABLE public.tenants 
  ADD COLUMN IF NOT EXISTS accent_color text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS login_bg_color text DEFAULT '#f8f9fa',
  ADD COLUMN IF NOT EXISTS login_welcome_text text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS font_family text DEFAULT NULL;
