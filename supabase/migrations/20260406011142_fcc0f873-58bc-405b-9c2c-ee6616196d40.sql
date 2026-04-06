
-- ============================================================
-- 1. FIX: user_roles - add WITH CHECK to super_admin policy
-- and block regular users from inserting
-- ============================================================
DROP POLICY IF EXISTS "Super admins can manage all roles" ON public.user_roles;

CREATE POLICY "Super admins can manage all roles"
  ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- ============================================================
-- 2. FIX: avatars storage - enforce path ownership
-- ============================================================
DROP POLICY IF EXISTS "avatars_update_own" ON storage.objects;
DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;

CREATE POLICY "avatars_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

CREATE POLICY "avatars_update_own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      owner = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'tenant_admin')
    )
  );

CREATE POLICY "avatars_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      owner = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'tenant_admin')
    )
  );

-- ============================================================
-- 3. FIX: n8n_configs - restrict to admins only
-- ============================================================
DROP POLICY IF EXISTS "Users can view n8n configs" ON public.n8n_configs;
DROP POLICY IF EXISTS "Tenant users can view n8n configs" ON public.n8n_configs;
DROP POLICY IF EXISTS "Tenant users can manage n8n configs" ON public.n8n_configs;

CREATE POLICY "Only admins can access n8n configs"
  ON public.n8n_configs FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  );

-- ============================================================
-- 4. FIX: webhook_configs - restrict to admins only
-- ============================================================
DROP POLICY IF EXISTS "Users can view webhook configs" ON public.webhook_configs;
DROP POLICY IF EXISTS "Tenant users can view webhook configs" ON public.webhook_configs;
DROP POLICY IF EXISTS "Tenant users can manage webhook configs" ON public.webhook_configs;

CREATE POLICY "Only admins can access webhook configs"
  ON public.webhook_configs FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  );

-- ============================================================
-- 5. FIX: channels - separate read policy for agents, full access for admins
-- ============================================================
DROP POLICY IF EXISTS "Tenant users can manage their channels" ON public.channels;

-- Admins get full access
CREATE POLICY "Admins can manage channels"
  ON public.channels FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  );

-- Agents can only read channels (needed for ticket routing)
CREATE POLICY "Agents can view channels"
  ON public.channels FOR SELECT TO authenticated
  USING (
    public.has_tenant_access(auth.uid(), tenant_id)
  );
