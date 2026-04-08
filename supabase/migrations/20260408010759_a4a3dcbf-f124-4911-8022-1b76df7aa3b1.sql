-- Update RLS policy to allow supervisor role
DROP POLICY IF EXISTS "Only admins can insert roles" ON public.user_roles;
CREATE POLICY "Only admins can insert roles" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (
      public.has_role(auth.uid(), 'tenant_admin') 
      AND role IN ('agent', 'supervisor', 'tenant_admin')
    )
  );

-- Update tenant admin manage policy to include supervisor
DROP POLICY IF EXISTS "Tenant admins can manage tenant roles" ON public.user_roles;
CREATE POLICY "Tenant admins can manage tenant roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'tenant_admin') 
    AND public.has_tenant_access(auth.uid(), tenant_id)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'tenant_admin') 
    AND public.has_tenant_access(auth.uid(), tenant_id) 
    AND role IN ('agent', 'supervisor', 'tenant_admin')
  );

-- Create departments table
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  supervisor_id uuid REFERENCES public.profiles(id),
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can view departments" ON public.departments
  FOR SELECT TO authenticated
  USING (public.has_tenant_access(auth.uid(), tenant_id));

CREATE POLICY "Admins can manage departments" ON public.departments
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), tenant_id))
  );

-- Add department_id to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS department_id uuid REFERENCES public.departments(id);

-- Department members junction table
CREATE TABLE IF NOT EXISTS public.department_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(department_id, user_id)
);

ALTER TABLE public.department_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can view department members" ON public.department_members
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.departments d
      WHERE d.id = department_id AND public.has_tenant_access(auth.uid(), d.tenant_id)
    )
  );

CREATE POLICY "Admins can manage department members" ON public.department_members
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.departments d
      WHERE d.id = department_id 
      AND (public.has_role(auth.uid(), 'super_admin') OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), d.tenant_id)))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.departments d
      WHERE d.id = department_id 
      AND (public.has_role(auth.uid(), 'super_admin') OR (public.has_role(auth.uid(), 'tenant_admin') AND public.has_tenant_access(auth.uid(), d.tenant_id)))
    )
  );