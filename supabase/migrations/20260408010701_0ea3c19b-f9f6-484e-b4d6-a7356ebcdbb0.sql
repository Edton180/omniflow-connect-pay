-- Restore super_admin role for admin user who lost it
INSERT INTO public.user_roles (user_id, tenant_id, role)
SELECT '020100a6-7dbb-4e65-aa8a-fb773565eac2', '3109f02e-d7fc-4272-9156-235b378d0c89', 'super_admin'
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_roles 
  WHERE user_id = '020100a6-7dbb-4e65-aa8a-fb773565eac2' AND role = 'super_admin'
);

-- Also add tenant_admin for the same tenant so they have full access
INSERT INTO public.user_roles (user_id, tenant_id, role)
SELECT '020100a6-7dbb-4e65-aa8a-fb773565eac2', '3109f02e-d7fc-4272-9156-235b378d0c89', 'tenant_admin'
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_roles 
  WHERE user_id = '020100a6-7dbb-4e65-aa8a-fb773565eac2' AND role = 'tenant_admin'
);