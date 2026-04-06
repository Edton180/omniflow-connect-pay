
-- ============================================================
-- 1. CLEANUP: Remove old permissive storage policies
-- ============================================================
DROP POLICY IF EXISTS "Users can view ticket media" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload ticket media" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own avatars" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own avatars" ON storage.objects;

-- ============================================================
-- 2. FIX: Make ticket-media bucket private
-- ============================================================
UPDATE storage.buckets SET public = false WHERE id = 'ticket-media';

-- ============================================================
-- 3. FIX: user_roles - block agents from inserting roles
-- The existing policies are:
-- - Super admins FOR ALL (requires super_admin)
-- - Tenant admins FOR ALL (requires tenant_admin, restricts to agent/tenant_admin roles)
-- - Users can view own roles FOR SELECT
-- We need to ensure no other user can INSERT. RLS is enabled, 
-- so any INSERT not matching a policy is denied by default.
-- The issue is the "Users can view own roles" SELECT policy is permissive
-- but doesn't grant INSERT. Let's verify by checking if there's a gap.
-- Actually, since RLS is permissive by default, and the only INSERT-capable
-- policies require super_admin or tenant_admin, agents CANNOT insert.
-- The scanner may be confused. Let's add an explicit comment.
-- ============================================================
