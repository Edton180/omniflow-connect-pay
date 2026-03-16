
-- Add JSONB banners, rotation speed, and support chat toggle to landing_page_settings
ALTER TABLE public.landing_page_settings 
  ADD COLUMN IF NOT EXISTS banners jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS banner_rotation_speed integer DEFAULT 5,
  ADD COLUMN IF NOT EXISTS show_support_chat boolean DEFAULT false;

-- Re-create audit triggers to ensure they exist
DROP TRIGGER IF EXISTS audit_tenants ON public.tenants;
CREATE TRIGGER audit_tenants AFTER INSERT OR UPDATE OR DELETE ON public.tenants FOR EACH ROW EXECUTE FUNCTION public.log_audit();

DROP TRIGGER IF EXISTS audit_user_roles ON public.user_roles;
CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.log_audit();

DROP TRIGGER IF EXISTS audit_invoices ON public.invoices;
CREATE TRIGGER audit_invoices AFTER INSERT OR UPDATE OR DELETE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.log_audit();

DROP TRIGGER IF EXISTS audit_channels ON public.channels;
CREATE TRIGGER audit_channels AFTER INSERT OR UPDATE OR DELETE ON public.channels FOR EACH ROW EXECUTE FUNCTION public.log_audit();

DROP TRIGGER IF EXISTS audit_tickets ON public.tickets;
CREATE TRIGGER audit_tickets AFTER INSERT OR UPDATE OR DELETE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.log_audit();

DROP TRIGGER IF EXISTS audit_contacts ON public.contacts;
CREATE TRIGGER audit_contacts AFTER INSERT OR UPDATE OR DELETE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.log_audit();
