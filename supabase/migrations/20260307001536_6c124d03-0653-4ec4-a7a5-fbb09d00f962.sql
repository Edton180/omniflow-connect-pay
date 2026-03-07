-- Enable RLS on system_secrets table
ALTER TABLE IF EXISTS public.system_secrets ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Only super_admin can access system_secrets" ON public.system_secrets;

-- Create strict RLS policy - only super_admin can access
CREATE POLICY "Only super_admin can access system_secrets"
  ON public.system_secrets
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid()
      AND role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid()
      AND role = 'super_admin'
    )
  );