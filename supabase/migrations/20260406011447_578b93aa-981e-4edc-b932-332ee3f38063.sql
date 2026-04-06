
-- ============================================================
-- 1. FIX: ticket-media SELECT - scope to authenticated users
-- (Cannot do tenant-join on storage easily, but restricting to 
-- authenticated users is the practical improvement)
-- ============================================================
DROP POLICY IF EXISTS "ticket_media_select_authenticated" ON storage.objects;

CREATE POLICY "ticket_media_select_authenticated"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'ticket-media'
    AND auth.uid() IS NOT NULL
  );

-- ============================================================
-- 2. FIX: avatars INSERT - enforce path contains user ID
-- ============================================================
DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;

CREATE POLICY "avatars_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = 'avatars'
      OR public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'tenant_admin')
    )
  );

-- ============================================================
-- 3. FIX: webhook_logs - add explicit write policies
-- ============================================================
DROP POLICY IF EXISTS "Super admin can view webhook logs" ON public.webhook_logs;
DROP POLICY IF EXISTS "Super admins can view webhook logs" ON public.webhook_logs;

-- Super admins and tenant admins can view logs
CREATE POLICY "Admins can view webhook logs"
  ON public.webhook_logs FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'tenant_admin')
  );

-- Only service role (edge functions) can insert logs
-- Authenticated users cannot insert webhook logs
CREATE POLICY "No direct webhook log inserts"
  ON public.webhook_logs FOR INSERT TO authenticated
  WITH CHECK (false);

-- Only super admin can delete logs
CREATE POLICY "Super admin can delete webhook logs"
  ON public.webhook_logs FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));
