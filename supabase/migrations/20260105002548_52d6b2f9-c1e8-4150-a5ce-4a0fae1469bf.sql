-- =====================================================
-- FIX: Infinite recursion in RLS policies for profiles
-- =====================================================

-- 1. Create SECURITY DEFINER function to get user tenant_id safely
CREATE OR REPLACE FUNCTION public.get_user_tenant_id(_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM public.profiles WHERE id = _user_id LIMIT 1
$$;

-- 2. Drop problematic profiles policies
DROP POLICY IF EXISTS "Users can view profiles in their tenant" ON profiles;

-- 3. Recreate profiles policy without recursion
CREATE POLICY "Users can view profiles in their tenant" ON profiles
FOR SELECT TO authenticated
USING (
  auth.uid() IS NOT NULL 
  AND (
    id = auth.uid()  
    OR tenant_id = get_user_tenant_id(auth.uid())
    OR has_role(auth.uid(), 'super_admin')
  )
);

-- =====================================================
-- FIX: Contacts policies that also cause recursion
-- =====================================================

-- Drop problematic contacts policies
DROP POLICY IF EXISTS "Users can create contacts in their tenant" ON contacts;
DROP POLICY IF EXISTS "Users can delete contacts in their tenant" ON contacts;
DROP POLICY IF EXISTS "Users can update contacts in their tenant" ON contacts;
DROP POLICY IF EXISTS "Users can view contacts in their tenant" ON contacts;

-- Recreate using security definer functions
CREATE POLICY "Users can view contacts in their tenant" ON contacts
FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'super_admin') 
  OR has_tenant_access(auth.uid(), tenant_id)
);

CREATE POLICY "Users can create contacts in their tenant" ON contacts
FOR INSERT TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'super_admin') 
  OR has_tenant_access(auth.uid(), tenant_id)
);

CREATE POLICY "Users can update contacts in their tenant" ON contacts
FOR UPDATE TO authenticated
USING (
  has_role(auth.uid(), 'super_admin') 
  OR has_tenant_access(auth.uid(), tenant_id)
);

CREATE POLICY "Users can delete contacts in their tenant" ON contacts
FOR DELETE TO authenticated
USING (
  has_role(auth.uid(), 'super_admin') 
  OR has_tenant_access(auth.uid(), tenant_id)
);

-- =====================================================
-- Ensure first user becomes super_admin automatically
-- =====================================================

CREATE OR REPLACE FUNCTION public.ensure_first_user_is_super_admin()
RETURNS TRIGGER AS $$
BEGIN
  -- If no super_admin exists, make this user super_admin
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin') THEN
    INSERT INTO public.user_roles (user_id, role, tenant_id)
    VALUES (NEW.id, 'super_admin', NULL)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger if not exists
DROP TRIGGER IF EXISTS trigger_ensure_first_super_admin ON public.profiles;
CREATE TRIGGER trigger_ensure_first_super_admin
AFTER INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.ensure_first_user_is_super_admin();