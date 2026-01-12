-- Fix remaining permissive RLS policies that should be restricted

-- Fix checkout_sessions - should only be managed by edge functions (via service role)
DROP POLICY IF EXISTS "System can insert sessions" ON public.checkout_sessions;
DROP POLICY IF EXISTS "System can update sessions" ON public.checkout_sessions;
CREATE POLICY "Super admins can manage sessions" ON public.checkout_sessions
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can view their sessions" ON public.checkout_sessions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM invoices i
      WHERE i.id = checkout_sessions.invoice_id
      AND has_tenant_access(auth.uid(), i.tenant_id)
    )
  );

-- Fix ticket_metrics - should only be managed by edge functions (via service role)
DROP POLICY IF EXISTS "System can insert metrics" ON public.ticket_metrics;
DROP POLICY IF EXISTS "System can update metrics" ON public.ticket_metrics;
CREATE POLICY "Super admins can manage metrics" ON public.ticket_metrics
  FOR ALL USING (has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Tenant users can view their metrics" ON public.ticket_metrics
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM tickets t
      WHERE t.id = ticket_metrics.ticket_id
      AND has_tenant_access(auth.uid(), t.tenant_id)
    )
  );