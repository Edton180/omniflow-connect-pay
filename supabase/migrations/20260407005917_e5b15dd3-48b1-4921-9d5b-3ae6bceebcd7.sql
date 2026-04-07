-- Fix: Restrict user_roles INSERT to prevent privilege escalation
DROP POLICY IF EXISTS "Users can insert own roles" ON public.user_roles;
CREATE POLICY "Only admins can insert roles"
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (
      public.has_role(auth.uid(), 'tenant_admin')
      AND role IN ('agent', 'tenant_admin')
    )
  );

-- Fix: Restrict ticket-media SELECT to tenant members
DROP POLICY IF EXISTS "Authenticated users can read ticket media" ON storage.objects;
CREATE POLICY "Tenant users can read ticket media"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'ticket-media' AND auth.uid() IS NOT NULL
    AND (
      public.has_role(auth.uid(), 'super_admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id IS NOT NULL
      )
    )
  );

-- Fix: Restrict webhook_logs SELECT to super_admin only
DROP POLICY IF EXISTS "Admins can view webhook logs" ON public.webhook_logs;
DROP POLICY IF EXISTS "tenant_admin_select_webhook_logs" ON public.webhook_logs;
CREATE POLICY "Super admins can view webhook logs"
  ON public.webhook_logs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Fix: Add UPDATE/DELETE policies on conversation_metadata
CREATE POLICY "Admins can update conversation metadata"
  ON public.conversation_metadata FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'tenant_admin')
  );

CREATE POLICY "Admins can delete conversation metadata"
  ON public.conversation_metadata FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'tenant_admin')
  );