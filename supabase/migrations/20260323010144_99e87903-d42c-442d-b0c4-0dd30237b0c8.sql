-- Fix remaining critical: restrict super_admin self-setup policy
DROP POLICY IF EXISTS "Users can create own super_admin role during setup" ON public.user_roles;

-- Fix: payment_gateways credentials visible to all tenant users
DROP POLICY IF EXISTS "Users can view their tenant gateways" ON public.payment_gateways;

CREATE POLICY "Admins can view payment gateways"
ON public.payment_gateways FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
);

-- Fix: channel_configs SELECT restricted to admins
DROP POLICY IF EXISTS "Tenant users can view channel configs" ON public.channel_configs;

CREATE POLICY "Admins can view channel configs"
ON public.channel_configs FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin')
  OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
);