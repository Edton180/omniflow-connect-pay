

# OmniFlow v9.6 — Landing Page Fixes, Carousel, Whitelabel & System Corrections

## Root Cause Analysis

### 1. Landing Page Banners/Carousel NOT Working
The `LandingPageEditor.tsx` has banner fields (`banner_1_image`, `banner_1_title`, `banner_1_link`) but:
- **DB columns don't exist** — the `landing_page_settings` table has no `banner_*` columns. Saving these fields silently fails.
- **LandingPage.tsx never renders banners** — there is no carousel/banner section in the public landing page.

**Fix**: Add `banner_*` columns via migration + render a carousel section in `LandingPage.tsx` between Hero and Stats.

### 2. Landing Page Editor Changes Not Reflecting
The save function in `LandingPageEditor.tsx` spreads ALL `formData` including `banner_*` fields into the update/insert. Since those columns don't exist in DB, the entire save operation fails silently (Supabase rejects unknown columns).

**Fix**: After adding DB columns, saves will work. Also add error toast on save failure.

### 3. Branding (Whitelabel) Changes Not Persisting
The `Branding.tsx` page saves to `tenants` table (for tenant mode) and `landing_page_settings` (for super admin mode). Need to verify the save logic handles both modes correctly and that RLS allows super_admin writes.

### 4. Theme Preview Not Working
`ThemeManagement.tsx` passes `contained` prop to `ThemeEffects`, which was added in v9.5.1. The preview renders inside a small container — this should work. Need to verify `ThemeEffects` component actually renders particles with `contained` mode and the `slug` matching logic works.

### 5. Audit Logs Always Empty
The query joins `tenants` via `audit_logs_tenant_id_fkey`. If the `log_audit` trigger function sets `tenant_id = NULL` (e.g., for super_admin operations), rows exist but the join may filter them. Also, the `log_audit()` trigger function exists but **no triggers are actually attached** (the `<db-triggers>` section says "There are no triggers in the database"). This means no audit events are being generated automatically.

**Fix**: Create triggers to attach `log_audit()` to key tables (tenants, user_roles, invoices). Fix query to handle NULL tenant_id.

### 6. Sidebar Resetting on Navigation
The sidebar collapsed state persistence was added in v9.5.1. The remaining issue is that the `useFeatureAccess` hook or `useBranding` hook inside `AppSidebar` may cause re-renders. Need to verify these hooks are stable.

## Implementation Plan

### Phase 1: DB Migration — Banner Columns + Audit Triggers
```sql
-- Add banner columns to landing_page_settings
ALTER TABLE landing_page_settings 
  ADD COLUMN IF NOT EXISTS banner_1_image text,
  ADD COLUMN IF NOT EXISTS banner_1_title text,
  ADD COLUMN IF NOT EXISTS banner_1_link text,
  ADD COLUMN IF NOT EXISTS banner_2_image text,
  ADD COLUMN IF NOT EXISTS banner_2_title text,
  ADD COLUMN IF NOT EXISTS banner_2_link text,
  ADD COLUMN IF NOT EXISTS banner_3_image text,
  ADD COLUMN IF NOT EXISTS banner_3_title text,
  ADD COLUMN IF NOT EXISTS banner_3_link text;

-- Create audit triggers on key tables
CREATE TRIGGER audit_tenants AFTER INSERT OR UPDATE OR DELETE ON tenants
  FOR EACH ROW EXECUTE FUNCTION log_audit();
CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON user_roles
  FOR EACH ROW EXECUTE FUNCTION log_audit();
CREATE TRIGGER audit_invoices AFTER INSERT OR UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION log_audit();
CREATE TRIGGER audit_channels AFTER INSERT OR UPDATE OR DELETE ON channels
  FOR EACH ROW EXECUTE FUNCTION log_audit();
```

### Phase 2: Landing Page — Render Banners/Carousel
- Add a banner carousel section in `LandingPage.tsx` between the Hero and Stats sections
- Auto-rotate banners with dots navigation
- Only render if at least one banner has an image URL set

### Phase 3: Fix Audit Logs Query
- In `AuditLogs.tsx`, change the join to use `LEFT JOIN` pattern (already using `tenants!audit_logs_tenant_id_fkey` which should be left join by default in PostgREST)
- Add fallback display for logs with NULL tenant_id (show "Sistema" instead of empty)

### Phase 4: Whitelabel Improvements
- Verify `Branding.tsx` save logic for super_admin mode correctly writes to `landing_page_settings`
- Add visual feedback when save succeeds/fails
- Add JSON export/import for theme configuration

### Phase 5: Documentation Updates
- Update `README.md` with current v9.6 features, badges, architecture diagram
- Update `INSTALLATION.md` and `scripts/auto-install.sh` with improved error handling
- Update `DEPLOY.md` with current stack information

## Files to Modify

1. **DB Migration** — Add banner columns + audit triggers
2. `src/pages/LandingPage.tsx` — Add banner carousel section
3. `src/pages/AuditLogs.tsx` — Fix empty data (handle NULL tenant_id, improve query)
4. `src/pages/LandingPageEditor.tsx` — Better error handling on save
5. `src/pages/Branding.tsx` — Verify/fix super_admin save path
6. `src/pages/ThemeManagement.tsx` — Verify theme preview rendering
7. `README.md` — Update documentation
8. `scripts/auto-install.sh` — Improve installer

## Execution Order
1. DB migration (banner columns + audit triggers)
2. Landing page carousel rendering
3. Audit logs fix
4. Branding/whitelabel save verification
5. Documentation updates

