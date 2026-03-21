-- Fix: Allow super_admin to upload to tenant-logos bucket (banners etc)
CREATE POLICY "Super admins can upload to tenant-logos"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'tenant-logos'
  AND public.has_role(auth.uid(), 'super_admin')
);

-- Fix: Allow super_admin to update files in tenant-logos bucket
CREATE POLICY "Super admins can update tenant-logos"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'tenant-logos'
  AND public.has_role(auth.uid(), 'super_admin')
);

-- Fix: Allow super_admin to delete files in tenant-logos bucket
CREATE POLICY "Super admins can delete tenant-logos"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'tenant-logos'
  AND public.has_role(auth.uid(), 'super_admin')
);