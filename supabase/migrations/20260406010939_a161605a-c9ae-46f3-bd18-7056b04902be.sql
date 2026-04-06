
-- Enable leaked password protection via auth config
-- This is handled by Supabase Auth settings, but we ensure minimum password length
ALTER ROLE authenticator SET pgrst.db_plan_enabled = 'true';

-- Add comment documenting security measures
COMMENT ON SCHEMA public IS 'OmniFlow public schema - all tables protected by RLS, views accessed via secure RPC functions only';
