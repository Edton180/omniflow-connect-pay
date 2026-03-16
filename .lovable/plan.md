

# OmniFlow v9.7 — Support Chat, Google Auth, Landing Page, Banners & System Fixes

## Issues Identified

### 1. Support Chat Not Routing to Super Admin
`SupportHub.tsx` navigates to `/internal-chat?context=support` but `InternalChat.tsx` never reads this query parameter. Users just see the regular internal chat instead of being routed to a support conversation with super admin users.

**Fix**: In `InternalChat.tsx`, read `?context=support` from URL params. When present, auto-filter the user list to show only super_admin users and auto-select the first available one to start a support conversation.

### 2. Google Sign-In Missing from Signup Page
`Auth.tsx` has Google OAuth via `lovable.auth.signInWithOAuth("google")` on the login tab, but the `/signup` page (`Signup.tsx`) has no Google option at all.

**Fix**: Add Google OAuth button to `Signup.tsx` using the same `lovable.auth.signInWithOAuth("google")` pattern.

### 3. Landing Page Editor — Banners Limited to 3, URL-only
Currently only 3 banner slots exist in DB and editor. User wants up to 30 banners with file upload (not just URL) and configurable auto-rotation speed.

**Fix**: 
- DB migration: Add a `banners` JSONB column to `landing_page_settings` to store an array of banner objects `{image_url, title, link}` (up to 30).
- Add `banner_rotation_speed` integer column (seconds).
- Update `LandingPageEditor.tsx` banners tab to use a dynamic list with add/remove, file upload to `tenant-logos` bucket, and rotation speed slider.
- Update `LandingPage.tsx` `BannerCarousel` to read from `banners` JSONB array and use `banner_rotation_speed`.

### 4. Landing Page Changes Not Persisting
The `LandingPageEditor.tsx` `handleSave` spreads `formData` directly into DB update/insert. This includes fields like `banner_1_image` etc. that now exist in DB but also includes any extra keys from formData that don't match columns.

**Fix**: Filter formData to only include known DB columns before saving. Add proper error toast with the actual error message on failure.

### 5. Audit Logs Empty — No Triggers Attached
The `<db-triggers>` section shows "There are no triggers in the database." The migration from v9.6 created triggers but they may not have been applied, or the display is cached.

**Fix**: Create a new migration that uses `CREATE TRIGGER IF NOT EXISTS` (or `DROP TRIGGER IF EXISTS` + `CREATE TRIGGER`) to ensure `log_audit()` triggers are attached to `tenants`, `user_roles`, `invoices`, `channels`, `tickets`, `contacts`.

### 6. Theme Preview Not Working
`ThemeManagement.tsx` sets `previewTheme` state but the `ThemeEffects` component only renders when `previewTheme` matches a theme slug. Need to verify the contained rendering actually produces visible output in the small preview card.

**Fix**: Ensure `ThemeEffects` with `contained` prop renders particles at a visible scale within the preview container. Add inline color swatches as fallback visual preview.

### 7. Branding/Whitelabel Save — Missing accent_color in Payload
`Branding.tsx` has `accent_color` in formData but the `handleSave` for super_admin mode only sends `hero_title`, `primary_color`, `secondary_color`, `logo_url`, `favicon_url`. The `accent_color` is never saved.

**Fix**: Include `accent_color` in the super_admin save payload.

### 8. InternalChat as Landing Page Widget
User wants option to embed internal chat on the landing page for super admin support.

**Fix**: Add a `show_support_chat` boolean field to `landing_page_settings`. In `LandingPage.tsx`, when enabled, render a floating chat button that opens a simple webchat-style widget connecting to internal chat.

## Implementation Plan

### Phase 1: DB Migration
```sql
ALTER TABLE landing_page_settings 
  ADD COLUMN IF NOT EXISTS banners jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS banner_rotation_speed integer DEFAULT 5,
  ADD COLUMN IF NOT EXISTS show_support_chat boolean DEFAULT false;

-- Re-create audit triggers (ensure they exist)
DROP TRIGGER IF EXISTS audit_tenants ON tenants;
CREATE TRIGGER audit_tenants AFTER INSERT OR UPDATE OR DELETE ON tenants FOR EACH ROW EXECUTE FUNCTION log_audit();
DROP TRIGGER IF EXISTS audit_user_roles ON user_roles;
CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON user_roles FOR EACH ROW EXECUTE FUNCTION log_audit();
DROP TRIGGER IF EXISTS audit_invoices ON invoices;
CREATE TRIGGER audit_invoices AFTER INSERT OR UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION log_audit();
DROP TRIGGER IF EXISTS audit_channels ON channels;
CREATE TRIGGER audit_channels AFTER INSERT OR UPDATE OR DELETE ON channels FOR EACH ROW EXECUTE FUNCTION log_audit();
DROP TRIGGER IF EXISTS audit_tickets ON tickets;
CREATE TRIGGER audit_tickets AFTER INSERT OR UPDATE OR DELETE ON tickets FOR EACH ROW EXECUTE FUNCTION log_audit();
DROP TRIGGER IF EXISTS audit_contacts ON contacts;
CREATE TRIGGER audit_contacts AFTER INSERT OR UPDATE OR DELETE ON contacts FOR EACH ROW EXECUTE FUNCTION log_audit();
```

### Phase 2: Support Chat Routing
- `InternalChat.tsx`: Read `context` from `useSearchParams()`. When `context === "support"`, filter users to only show those with `super_admin` role, auto-select first one.

### Phase 3: Google Auth on Signup
- `Signup.tsx`: Add Google OAuth button identical to the one in `Auth.tsx`.

### Phase 4: Banner System Overhaul
- `LandingPageEditor.tsx`: Replace static 3-banner fields with dynamic JSONB array editor (add/remove up to 30 banners, file upload via storage bucket, rotation speed slider).
- `LandingPage.tsx`: Update `BannerCarousel` to read from `settings.banners` JSONB array and use `settings.banner_rotation_speed`.
- `handleSave`: Filter formData to exclude deprecated `banner_1_*` fields, use new `banners` array.

### Phase 5: Branding Fix
- `Branding.tsx`: Add `accent_color` to super_admin save payload.

### Phase 6: Audit Logs & Theme Preview
- Triggers ensured via migration.
- `ThemeManagement.tsx`: Add color swatch preview alongside particle effects.

### Phase 7: Landing Page Support Chat Widget
- `LandingPageEditor.tsx`: Add toggle for `show_support_chat`.
- `LandingPage.tsx`: When `show_support_chat` is true, render a floating support chat button.

## Files to Modify
1. **DB Migration** — banners JSONB, rotation speed, support chat toggle, audit triggers
2. `src/pages/InternalChat.tsx` — Support context routing
3. `src/pages/Signup.tsx` — Google OAuth button
4. `src/pages/LandingPageEditor.tsx` — Dynamic banners, file upload, rotation speed, support chat toggle
5. `src/pages/LandingPage.tsx` — JSONB banners, rotation speed, support chat widget
6. `src/pages/Branding.tsx` — Fix accent_color save
7. `src/pages/ThemeManagement.tsx` — Better preview fallback
8. `src/pages/AuditLogs.tsx` — Handle null tenant display

