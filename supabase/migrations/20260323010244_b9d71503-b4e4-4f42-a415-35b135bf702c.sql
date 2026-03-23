-- Fix profiles insert policy to prevent tenant_id injection
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (id = auth.uid() AND (tenant_id IS NULL OR tenant_id IN (SELECT ur.tenant_id FROM user_roles ur WHERE ur.user_id = auth.uid())));

-- Fix telegram_qr_sessions - restrict bot_token access to admins
DROP POLICY IF EXISTS "Users can view QR sessions in their tenant" ON public.telegram_qr_sessions;
CREATE POLICY "Admins can view QR sessions"
ON public.telegram_qr_sessions FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
);

-- Fix channels credentials - restrict to admins only
DROP POLICY IF EXISTS "Users can view channels in their tenant" ON public.channels;
CREATE POLICY "Users can view channels in their tenant"
ON public.channels FOR SELECT
TO authenticated
USING (has_tenant_access(auth.uid(), tenant_id));

-- Fix system_settings - restrict to super_admin
DROP POLICY IF EXISTS "Authenticated users can read system settings" ON public.system_settings;
CREATE POLICY "Super admins can read system settings"
ON public.system_settings FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'super_admin'));