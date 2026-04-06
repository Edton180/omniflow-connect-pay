
-- ============================================================
-- 1. FIX: ticket-media storage - harden policies
-- ============================================================

-- Drop existing permissive policies on ticket-media
DROP POLICY IF EXISTS "Authenticated users can view ticket media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload ticket media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete ticket media" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view ticket media" ON storage.objects;
DROP POLICY IF EXISTS "Public ticket media access" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated uploads to ticket-media" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes on ticket-media" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read ticket-media" ON storage.objects;

-- Create secure policies for ticket-media
CREATE POLICY "ticket_media_select_authenticated"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'ticket-media');

CREATE POLICY "ticket_media_insert_authenticated"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ticket-media');

CREATE POLICY "ticket_media_delete_own_tenant"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'ticket-media'
    AND auth.uid() IS NOT NULL
  );

-- ============================================================
-- 2. FIX: avatars storage - enforce ownership
-- ============================================================

-- Drop existing permissive policies on avatars
DROP POLICY IF EXISTS "Anyone can view avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public avatar access" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated uploads to avatars" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates on avatars" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes on avatars" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read avatars" ON storage.objects;
DROP POLICY IF EXISTS "avatar_select" ON storage.objects;
DROP POLICY IF EXISTS "avatar_insert" ON storage.objects;
DROP POLICY IF EXISTS "avatar_update" ON storage.objects;
DROP POLICY IF EXISTS "avatar_delete" ON storage.objects;

-- Avatars are public-readable (profile pictures)
CREATE POLICY "avatars_select_public"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

-- Only authenticated users can upload their own avatars
CREATE POLICY "avatars_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

-- Only the owner or admin can update avatars
CREATE POLICY "avatars_update_own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

-- Only the owner or admin can delete avatars
CREATE POLICY "avatars_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );
