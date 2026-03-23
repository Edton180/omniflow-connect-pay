-- ============================
-- ERROR 1: Fix privilege escalation on user_roles
-- ============================
DROP POLICY IF EXISTS "Users can create own tenant roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can update own roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can delete own roles" ON public.user_roles;

-- ============================
-- ERROR 2: Secure payment_statistics and evaluation_rankings views
-- ============================
REVOKE ALL ON public.payment_statistics FROM anon, authenticated;
REVOKE ALL ON public.evaluation_rankings FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_payment_statistics(p_tenant_id uuid DEFAULT NULL)
RETURNS SETOF public.payment_statistics
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF has_role(auth.uid(), 'super_admin') THEN
    RETURN QUERY SELECT * FROM public.payment_statistics;
  ELSE
    RETURN QUERY SELECT * FROM public.payment_statistics
      WHERE tenant_id = COALESCE(p_tenant_id, get_user_tenant_id(auth.uid()));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_evaluation_rankings(p_tenant_id uuid DEFAULT NULL)
RETURNS SETOF public.evaluation_rankings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF has_role(auth.uid(), 'super_admin') THEN
    RETURN QUERY SELECT * FROM public.evaluation_rankings;
  ELSE
    RETURN QUERY SELECT * FROM public.evaluation_rankings
      WHERE tenant_id = COALESCE(p_tenant_id, get_user_tenant_id(auth.uid()));
  END IF;
END;
$$;

-- ============================
-- ERROR 3: Restrict channel_configs to admins for writes
-- ============================
DROP POLICY IF EXISTS "Super admins can manage all channel configs" ON public.channel_configs;
DROP POLICY IF EXISTS "Tenant admins can manage their channel configs" ON public.channel_configs;

CREATE POLICY "Tenant users can view channel configs"
ON public.channel_configs FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin')
  OR has_tenant_access(auth.uid(), tenant_id)
);

CREATE POLICY "Admins can insert channel configs"
ON public.channel_configs FOR INSERT
TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
);

CREATE POLICY "Admins can update channel configs"
ON public.channel_configs FOR UPDATE
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
)
WITH CHECK (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
);

CREATE POLICY "Admins can delete channel configs"
ON public.channel_configs FOR DELETE
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
);

-- ============================
-- WARNING 2 & 8: Fix search_path on ALL SECURITY DEFINER functions
-- ============================
ALTER FUNCTION public.auto_assign_agent_on_reply() SET search_path = public, pg_temp;
ALTER FUNCTION public.auto_assign_tenant(uuid, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.auto_create_crm_lead() SET search_path = public, pg_temp;
ALTER FUNCTION public.auto_generate_invoice_on_expiry() SET search_path = public, pg_temp;
ALTER FUNCTION public.check_and_generate_invoices() SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_first_user_is_super_admin() SET search_path = public, pg_temp;
ALTER FUNCTION public.get_agent_performance(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_user_tenant_id(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_users_with_emails() SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
ALTER FUNCTION public.mark_webhook_processed(text, text, boolean, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.route_ticket_transaction(uuid, uuid, uuid, jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION public.trigger_check_subscription_expiry() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_agent_ticket_count() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_channel_menu_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_contact_last_seen() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_crm_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_system_secrets_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_telegram_webhook_on_domain_change() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public, pg_temp;
ALTER FUNCTION public.validate_support_chat_mode() SET search_path = public, pg_temp;
ALTER FUNCTION public.process_invoice_payment(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.process_invoice_payment(uuid, uuid, text, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_webhook_idempotency(text, text, jsonb) SET search_path = public, pg_temp;

-- ============================
-- WARNING 9: Restrict materialized view access
-- ============================
REVOKE ALL ON public.agent_performance FROM anon;
GRANT SELECT ON public.agent_performance TO authenticated;