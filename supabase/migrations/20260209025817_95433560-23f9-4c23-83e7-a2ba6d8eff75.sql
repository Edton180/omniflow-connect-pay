-- ========================================
-- OMNIFLOW v8.9.5 - CORREÇÃO CRÍTICA DE RLS
-- Corrige políticas de queues, channel_menus, menu_items, crm_columns, crm_leads
-- ========================================

-- ========================================
-- 1. QUEUES - Corrigir RLS para Super Admin
-- ========================================
DROP POLICY IF EXISTS "Tenant admins can manage queues" ON public.queues;
DROP POLICY IF EXISTS "Users can view queues in their tenant" ON public.queues;
DROP POLICY IF EXISTS "Super admin can manage all queues" ON public.queues;
DROP POLICY IF EXISTS "Super admin full access queues" ON public.queues;
DROP POLICY IF EXISTS "Users view queues in tenant" ON public.queues;
DROP POLICY IF EXISTS "Tenant admin manage queues" ON public.queues;

-- Super Admin - acesso total com WITH CHECK explícito
CREATE POLICY "Super admin full access queues" ON public.queues
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Visualização para usuários do tenant
CREATE POLICY "Users view queues in tenant" ON public.queues
  FOR SELECT TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id));

-- Tenant admin pode gerenciar (INSERT, UPDATE, DELETE) - COM WITH CHECK
CREATE POLICY "Tenant admin manage queues" ON public.queues
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id));

-- ========================================
-- 2. CHANNEL_MENUS - Corrigir RLS
-- ========================================
DROP POLICY IF EXISTS "Admins can manage menus in their tenant" ON public.channel_menus;
DROP POLICY IF EXISTS "Users can view menus in their tenant" ON public.channel_menus;
DROP POLICY IF EXISTS "Super admin full access channel_menus" ON public.channel_menus;
DROP POLICY IF EXISTS "Users view channel_menus" ON public.channel_menus;
DROP POLICY IF EXISTS "Tenant admin manage channel_menus" ON public.channel_menus;

-- Super Admin - acesso total
CREATE POLICY "Super admin full access channel_menus" ON public.channel_menus
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Visualização para usuários
CREATE POLICY "Users view channel_menus" ON public.channel_menus
  FOR SELECT TO authenticated
  USING (channel_id IN (
    SELECT id FROM channels WHERE has_tenant_access(auth.uid(), tenant_id)
  ));

-- Tenant admin pode gerenciar
CREATE POLICY "Tenant admin manage channel_menus" ON public.channel_menus
  FOR ALL TO authenticated
  USING (channel_id IN (
    SELECT id FROM channels 
    WHERE has_tenant_access(auth.uid(), tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'))
  WITH CHECK (channel_id IN (
    SELECT id FROM channels 
    WHERE has_tenant_access(auth.uid(), tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'));

-- ========================================
-- 3. MENU_ITEMS - Corrigir RLS  
-- ========================================
DROP POLICY IF EXISTS "Admins can manage menu items in their tenant" ON public.menu_items;
DROP POLICY IF EXISTS "Users can view menu items in their tenant" ON public.menu_items;
DROP POLICY IF EXISTS "Super admin full access menu_items" ON public.menu_items;
DROP POLICY IF EXISTS "Users view menu_items" ON public.menu_items;
DROP POLICY IF EXISTS "Tenant admin manage menu_items" ON public.menu_items;

-- Super Admin - acesso total
CREATE POLICY "Super admin full access menu_items" ON public.menu_items
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Visualização
CREATE POLICY "Users view menu_items" ON public.menu_items
  FOR SELECT TO authenticated
  USING (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ));

-- Tenant admin gerencia
CREATE POLICY "Tenant admin manage menu_items" ON public.menu_items
  FOR ALL TO authenticated
  USING (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'))
  WITH CHECK (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'));

-- ========================================
-- 4. CRM_COLUMNS - Garantir WITH CHECK
-- ========================================
DROP POLICY IF EXISTS "Super admin can manage all CRM columns" ON public.crm_columns;
DROP POLICY IF EXISTS "Users can manage columns in their tenant" ON public.crm_columns;
DROP POLICY IF EXISTS "Super admin full access crm_columns" ON public.crm_columns;
DROP POLICY IF EXISTS "Tenant users manage crm_columns" ON public.crm_columns;

CREATE POLICY "Super admin full access crm_columns" ON public.crm_columns
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Tenant users manage crm_columns" ON public.crm_columns
  FOR ALL TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- ========================================
-- 5. CRM_LEADS - Garantir WITH CHECK
-- ========================================
DROP POLICY IF EXISTS "Super admin can manage all CRM leads" ON public.crm_leads;
DROP POLICY IF EXISTS "Users can manage leads in their tenant" ON public.crm_leads;
DROP POLICY IF EXISTS "Super admin full access crm_leads" ON public.crm_leads;
DROP POLICY IF EXISTS "Tenant users manage crm_leads" ON public.crm_leads;

CREATE POLICY "Super admin full access crm_leads" ON public.crm_leads
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Tenant users manage crm_leads" ON public.crm_leads
  FOR ALL TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));