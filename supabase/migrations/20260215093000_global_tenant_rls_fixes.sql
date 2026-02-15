-- Global tenant access fixes for operational modules
-- Ensures queue/menu routing features work for all tenant users, not only tenant_admin.

-- QUEUES
DROP POLICY IF EXISTS "Tenant admin manage queues" ON public.queues;
DROP POLICY IF EXISTS "Tenant users manage queues" ON public.queues;

CREATE POLICY "Tenant users manage queues" ON public.queues
  FOR ALL TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- CHANNEL MENUS
DROP POLICY IF EXISTS "Tenant admin manage channel_menus" ON public.channel_menus;
DROP POLICY IF EXISTS "Tenant users manage channel_menus" ON public.channel_menus;

CREATE POLICY "Tenant users manage channel_menus" ON public.channel_menus
  FOR ALL TO authenticated
  USING (
    channel_id IN (
      SELECT id FROM public.channels
      WHERE has_tenant_access(auth.uid(), tenant_id)
    )
  )
  WITH CHECK (
    channel_id IN (
      SELECT id FROM public.channels
      WHERE has_tenant_access(auth.uid(), tenant_id)
    )
  );

-- MENU ITEMS
DROP POLICY IF EXISTS "Tenant admin manage menu_items" ON public.menu_items;
DROP POLICY IF EXISTS "Tenant users manage menu_items" ON public.menu_items;

CREATE POLICY "Tenant users manage menu_items" ON public.menu_items
  FOR ALL TO authenticated
  USING (
    menu_id IN (
      SELECT cm.id
      FROM public.channel_menus cm
      JOIN public.channels c ON c.id = cm.channel_id
      WHERE has_tenant_access(auth.uid(), c.tenant_id)
    )
  )
  WITH CHECK (
    menu_id IN (
      SELECT cm.id
      FROM public.channel_menus cm
      JOIN public.channels c ON c.id = cm.channel_id
      WHERE has_tenant_access(auth.uid(), c.tenant_id)
    )
  );
