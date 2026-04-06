
-- ============================================================
-- 1. FIX: ticket-media - require authentication for SELECT
-- ============================================================
DROP POLICY IF EXISTS "ticket_media_select_authenticated" ON storage.objects;

CREATE POLICY "ticket_media_select_authenticated"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'ticket-media');

-- ============================================================
-- 2. FIX: ticket-media - restrict DELETE to owner/admin
-- ============================================================
DROP POLICY IF EXISTS "ticket_media_delete_own_tenant" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their ticket media" ON storage.objects;

CREATE POLICY "ticket_media_delete_owner"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'ticket-media'
    AND (
      owner = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'tenant_admin')
    )
  );

-- ============================================================
-- 3. FIX: user_permissions - restrict to admins only
-- ============================================================
DROP POLICY IF EXISTS "Tenant admins manage tenant permissions" ON public.user_permissions;
DROP POLICY IF EXISTS "Users can view own permissions" ON public.user_permissions;
DROP POLICY IF EXISTS "Tenant admins can manage permissions" ON public.user_permissions;

-- Only admins can manage permissions
CREATE POLICY "Admins manage user permissions"
  ON public.user_permissions FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  );

-- Users can read their own permissions
CREATE POLICY "Users view own permissions"
  ON public.user_permissions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- ============================================================
-- 4. FIX: ticket-media INSERT - restrict to authenticated with owner tracking
-- ============================================================
DROP POLICY IF EXISTS "ticket_media_insert_authenticated" ON storage.objects;

CREATE POLICY "ticket_media_insert_authenticated"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'ticket-media'
    AND auth.uid() IS NOT NULL
  );
