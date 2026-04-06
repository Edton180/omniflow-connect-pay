
-- Revoke direct access to pg_net functions from API roles
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

-- Re-grant necessary function access to authenticated users
GRANT EXECUTE ON FUNCTION public.has_role(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_tenant_access(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_tenant_id(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_payment_statistics(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_evaluation_rankings(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_agent_performance(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_users_with_emails() TO authenticated;
GRANT EXECUTE ON FUNCTION public.sanitize_text_input(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auto_assign_tenant(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_invoice_payment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_invoice_payment(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.route_ticket_transaction(uuid, uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_audit(text, text, uuid, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_webhook_processed(text, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_webhook_idempotency(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_webhook_idempotency(text, text, text, jsonb) TO authenticated;
