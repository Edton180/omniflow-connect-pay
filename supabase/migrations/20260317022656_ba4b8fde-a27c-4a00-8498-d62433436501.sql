ALTER TABLE landing_page_settings 
  ADD COLUMN IF NOT EXISTS custom_webchat_script text DEFAULT '',
  ADD COLUMN IF NOT EXISTS support_chat_mode text DEFAULT 'direct';

-- Add validation trigger instead of CHECK constraint
CREATE OR REPLACE FUNCTION public.validate_support_chat_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.support_chat_mode IS NOT NULL AND NEW.support_chat_mode NOT IN ('direct', 'webchat', 'both', 'disabled') THEN
    RAISE EXCEPTION 'Invalid support_chat_mode value: %', NEW.support_chat_mode;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_support_chat_mode_trigger ON landing_page_settings;
CREATE TRIGGER validate_support_chat_mode_trigger
  BEFORE INSERT OR UPDATE ON landing_page_settings
  FOR EACH ROW EXECUTE FUNCTION validate_support_chat_mode();

-- Re-create audit triggers
DROP TRIGGER IF EXISTS audit_tenants ON tenants;
CREATE TRIGGER audit_tenants AFTER INSERT OR UPDATE OR DELETE ON tenants FOR EACH ROW EXECUTE FUNCTION log_audit();

DROP TRIGGER IF EXISTS audit_user_roles ON user_roles;
CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON user_roles FOR EACH ROW EXECUTE FUNCTION log_audit();

DROP TRIGGER IF EXISTS audit_invoices ON invoices;
CREATE TRIGGER audit_invoices AFTER INSERT OR UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION log_audit();

DROP TRIGGER IF EXISTS audit_channels ON channels;
CREATE TRIGGER audit_channels AFTER INSERT OR UPDATE OR DELETE ON channels FOR EACH ROW EXECUTE FUNCTION log_audit();

DROP TRIGGER IF EXISTS audit_tickets ON tickets;
CREATE TRIGGER audit_tickets AFTER INSERT OR UPDATE OR DELETE ON tickets FOR EACH ROW EXECUTE FUNCTION log_audit();

DROP TRIGGER IF EXISTS audit_contacts ON contacts;
CREATE TRIGGER audit_contacts AFTER INSERT OR UPDATE OR DELETE ON contacts FOR EACH ROW EXECUTE FUNCTION log_audit();