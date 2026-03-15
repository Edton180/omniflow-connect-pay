
-- Add banner columns to landing_page_settings
ALTER TABLE public.landing_page_settings 
  ADD COLUMN IF NOT EXISTS banner_1_image text,
  ADD COLUMN IF NOT EXISTS banner_1_title text,
  ADD COLUMN IF NOT EXISTS banner_1_link text,
  ADD COLUMN IF NOT EXISTS banner_2_image text,
  ADD COLUMN IF NOT EXISTS banner_2_title text,
  ADD COLUMN IF NOT EXISTS banner_2_link text,
  ADD COLUMN IF NOT EXISTS banner_3_image text,
  ADD COLUMN IF NOT EXISTS banner_3_title text,
  ADD COLUMN IF NOT EXISTS banner_3_link text;

-- Create audit triggers on key tables
CREATE TRIGGER audit_tenants AFTER INSERT OR UPDATE OR DELETE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_invoices AFTER INSERT OR UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_channels AFTER INSERT OR UPDATE OR DELETE ON public.channels
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_tickets AFTER INSERT OR UPDATE OR DELETE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_contacts AFTER INSERT OR UPDATE OR DELETE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();
