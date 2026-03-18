

# OmniFlow v9.9 — Support Chat Fix, Landing Page Webchat, Preview Update & System Improvements

## Issues Identified

### 1. Support Chat "No administrators available" — False Negative
In `InternalChat.tsx` line 113, the query filters out the current user (`filter(id => id !== user.id)`). If the logged-in user IS the only super_admin, `adminIds` becomes empty and shows the error. Also, if the user accessing support IS a super_admin themselves, this always fails. **Fix**: Don't filter out the current user when they're not a super_admin. When the current user IS a super_admin, include themselves or show a different message ("You are the admin"). Additionally, the query excludes admins correctly but fails silently when the user doesn't have a tenant_id set (line 144-149) — messages won't send without `tenantId`. Fix by providing a fallback tenant or allowing null-tenant messaging for support context.

### 2. Landing Page Webchat Widget Too Small & Unstable
The floating button (`w-16 h-16`) is decent but the `WebchatScriptInjector` component (line 16-60 in LandingPage.tsx) only injects scripts into a hidden div — it doesn't provide visual stability. The injected scripts may create widgets that overlay incorrectly. **Fix**: Make the webchat injector container full-viewport-aware with proper z-index, ensure the floating button is larger on mobile (`w-20 h-20` on mobile, `w-16 h-16` on desktop), remove the `animate-pulse` which makes it feel unstable, add a proper shadow and hover scale instead.

### 3. Landing Page Preview (`LandingPreview.tsx`) is Outdated  
The preview component only shows: Hero, Stats, Features, CTA, Footer. It's missing: Banners/Carousel, Benefits, Testimonials, Support widget. It doesn't reflect the actual LandingPage structure. **Fix**: Rewrite `LandingPreview.tsx` to mirror all sections of the actual `LandingPage.tsx` including banners, benefits, testimonials, and support chat indicator.

### 4. Branding — Tenant Mode Missing accent_color, font_family, custom_css Save
`Branding.tsx` line 168-172: tenant save doesn't include `accent_color`, `font_family`, `custom_css`, `login_bg_color`, `login_welcome_text`. **Fix**: Include all branding fields in tenant save payload.

### 5. Backup — Static Mock Data
`SuperAdminBackup.tsx` uses hardcoded `backupHistory` (lines 27-43) instead of loading real data. The restore section is disabled. **Fix**: Make backup history persist to localStorage after exports, add CSV export option alongside JSON, enable restore with file validation.

### 6. N8N — Missing new triggers from plan
The N8N config only has 6 triggers (lines 24-31). Plan v9.6 mentioned adding new_contact, invoice_paid, queue_transfer triggers. **Fix**: Add missing trigger types.

## Implementation Plan

### Phase 1: Fix Support Chat Admin Detection
**File**: `src/pages/InternalChat.tsx`
- Line 113: Only filter out current user if they are NOT a super_admin themselves, or if they're a regular user looking for support
- Add fallback: if no admins found AND current user is super_admin, show "Você é o administrador do sistema"
- For non-super-admin users without a tenant_id, allow support messaging by setting a virtual context

### Phase 2: Fix Landing Page Webchat Widget
**File**: `src/pages/LandingPage.tsx`
- Enlarge floating button: `w-16 h-16 sm:w-20 sm:h-20` with `h-8 w-8 sm:h-10 sm:w-10` icon
- Remove `animate-pulse`, add `shadow-2xl hover:shadow-3xl hover:scale-110 transition-all`
- Add a pulse ring animation via CSS (a ring that expands outward) instead of whole-element pulse
- Ensure `WebchatScriptInjector` container has `fixed bottom-0 right-0 z-[9999]` positioning
- Add stable container sizing for injected scripts

### Phase 3: Update Landing Page Preview
**File**: `src/components/landing/LandingPreview.tsx`
- Add all missing sections: Banners preview (with carousel indicator), Benefits grid, Testimonials cards
- Accept `banners` array prop from editor
- Show support chat indicator when enabled
- Match actual LandingPage layout and sections

### Phase 4: Fix Branding Save
**File**: `src/pages/Branding.tsx`
- Include `accent_color`, `login_bg_color`, `login_welcome_text`, `font_family`, `custom_css` in tenant update payload (line 168)
- Ensure tenant table has these columns or save to a separate branding config

### Phase 5: Improve Backup System
**File**: `src/pages/SuperAdminBackup.tsx`
- Replace static mock backupHistory with localStorage-persisted real history
- After each export, save entry to localStorage with timestamp, type, size
- Add CSV export option for contacts and tickets
- Enable restore: parse uploaded JSON, validate structure, show preview of data counts before importing

### Phase 6: Improve N8N Triggers
**File**: `src/pages/N8NIntegration.tsx`
- Add `new_contact`, `invoice_paid`, `queue_transfer` trigger toggles to the config interface and defaultTriggers

### Phase 7: SupportHub Webchat Fix
**File**: `src/pages/SupportHub.tsx`
- Ensure the webchat injector container has proper positioning and visibility
- Fix the webchat toggle button to actually show/hide the widget properly

## Files to Modify
1. `src/pages/InternalChat.tsx` — Fix admin detection logic
2. `src/pages/LandingPage.tsx` — Webchat widget sizing and stability
3. `src/components/landing/LandingPreview.tsx` — Full rewrite to match actual landing page
4. `src/pages/Branding.tsx` — Fix tenant save payload
5. `src/pages/SuperAdminBackup.tsx` — Real backup history, CSV export, restore
6. `src/pages/N8NIntegration.tsx` — Add missing triggers
7. `src/pages/SupportHub.tsx` — Fix webchat container positioning
8. `src/pages/LandingPageEditor.tsx` — Pass banners to preview component

