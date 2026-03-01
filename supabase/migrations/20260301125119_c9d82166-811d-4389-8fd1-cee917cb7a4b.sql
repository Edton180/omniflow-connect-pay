
-- ========================================
-- FIX 1: Update has_tenant_access to include profiles.tenant_id fallback
-- ========================================
CREATE OR REPLACE FUNCTION public.has_tenant_access(_user_id uuid, _tenant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT 
    public.has_role(_user_id, 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = _user_id AND ur.tenant_id = _tenant_id
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = _user_id AND p.tenant_id = _tenant_id
    )
$$;

-- ========================================
-- FIX 2: QUEUES - Allow tenant_admin and agents with tenant access to manage
-- ========================================
DROP POLICY IF EXISTS "Tenant admin manage queues" ON public.queues;

CREATE POLICY "Tenant admin manage queues" ON public.queues
  FOR ALL TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id) AND (has_role(auth.uid(), 'tenant_admin') OR has_role(auth.uid(), 'agent')))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id) AND (has_role(auth.uid(), 'tenant_admin') OR has_role(auth.uid(), 'agent')));

-- ========================================
-- FIX 3: CHANNEL_MENUS - Allow tenant users (not just tenant_admin) to manage
-- ========================================
DROP POLICY IF EXISTS "Tenant admin manage channel_menus" ON public.channel_menus;

CREATE POLICY "Tenant users manage channel_menus" ON public.channel_menus
  FOR ALL TO authenticated
  USING (channel_id IN (
    SELECT id FROM channels WHERE has_tenant_access(auth.uid(), tenant_id)
  ) AND (has_role(auth.uid(), 'tenant_admin') OR has_role(auth.uid(), 'agent')))
  WITH CHECK (channel_id IN (
    SELECT id FROM channels WHERE has_tenant_access(auth.uid(), tenant_id)
  ) AND (has_role(auth.uid(), 'tenant_admin') OR has_role(auth.uid(), 'agent')));

-- ========================================
-- FIX 4: MENU_ITEMS - Allow tenant users to manage
-- ========================================
DROP POLICY IF EXISTS "Tenant admin manage menu_items" ON public.menu_items;

CREATE POLICY "Tenant users manage menu_items" ON public.menu_items
  FOR ALL TO authenticated
  USING (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ) AND (has_role(auth.uid(), 'tenant_admin') OR has_role(auth.uid(), 'agent')))
  WITH CHECK (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ) AND (has_role(auth.uid(), 'tenant_admin') OR has_role(auth.uid(), 'agent')));
