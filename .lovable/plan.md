

# OmniFlow v9.8 — Support Chat Configuration, Webchat Widget, Landing Page & System Fixes

## Issues Found

### 1. Support Chat Opens Internal Chat Instead of Direct Admin Support
The `InternalChat.tsx` **does** read `?context=support` and filters for super_admin users (lines 47, 101-155). However, the support buttons navigate to `/internal-chat?context=support` which requires the user to be **authenticated** and loads the full internal chat UI. This is wrong for two reasons:
- Public users on the landing page cannot access `/internal-chat` (requires auth)
- Even authenticated users see the full internal chat app, not a focused support experience

### 2. Landing Page Webchat Widget Is Just a Link
The floating support chat (lines 302-310 in `LandingPage.tsx`) is a simple `<a>` tag linking to `/internal-chat?context=support`. It should be either:
- A configurable webchat widget (custom code injection)
- An embedded webchat bubble that works without authentication

### 3. No Custom Webchat Code Injection
There is no `custom_webchat_script` field in the DB or editor. The user wants to paste their own webchat embed code (e.g., from their own webchat setup or third-party).

### 4. Support Mode Not Configurable
The user wants Super Admin to choose between:
- **Direct chat**: Route to super_admin users in internal chat
- **Custom webchat**: Use injected webchat code
- **Both**: Show both options

## Implementation Plan

### Phase 1: DB Migration
Add new columns to `landing_page_settings`:
```sql
ALTER TABLE landing_page_settings
  ADD COLUMN IF NOT EXISTS custom_webchat_script text DEFAULT '',
  ADD COLUMN IF NOT EXISTS support_chat_mode text DEFAULT 'direct' 
    CHECK (support_chat_mode IN ('direct', 'webchat', 'both', 'disabled'));
```
- `custom_webchat_script`: Stores raw HTML/JS code for webchat embed
- `support_chat_mode`: Controls which support method is used system-wide

### Phase 2: Landing Page Editor — Support Configuration Tab
In `LandingPageEditor.tsx`, add a new **"Suporte"** tab (or extend the banners tab) with:
- Radio/select for `support_chat_mode` (Direct/Webchat/Both/Disabled)
- Textarea for `custom_webchat_script` (raw HTML/JS code to inject)
- Toggle for `show_support_chat` (existing)
- Add `custom_webchat_script` and `support_chat_mode` to `KNOWN_DB_COLUMNS` array

### Phase 3: Landing Page — Functional Webchat Widget
In `LandingPage.tsx`:
- When `support_chat_mode === 'webchat'` or `'both'`: Inject `custom_webchat_script` into DOM using `useEffect` + `dangerouslySetInnerHTML` in a portal/div
- When `support_chat_mode === 'direct'` or `'both'`: Show the floating chat button but make it bigger (currently `p-4` with `h-6 w-6` icon — change to `p-5` with `h-8 w-8` icon, plus pulse animation)
- When `support_chat_mode === 'disabled'`: Hide everything

### Phase 4: SupportHub — Configurable Behavior
In `SupportHub.tsx`:
- Load `landing_page_settings` to check `support_chat_mode`
- If `'direct'`: Navigate to `/internal-chat?context=support` (current behavior)
- If `'webchat'`: Open the webchat widget or external URL
- If `'both'`: Show both options as buttons

### Phase 5: Fix Webchat Icon Size
The current floating button uses `p-4` with `h-6 w-6` icon. Change to:
- `w-16 h-16` fixed size button
- `h-8 w-8` icon
- Add shadow, pulse animation, and hover effects

## Files to Modify

1. **DB Migration** — Add `custom_webchat_script` and `support_chat_mode` columns
2. `src/pages/LandingPageEditor.tsx` — Add support config tab, update KNOWN_DB_COLUMNS, save/load new fields
3. `src/pages/LandingPage.tsx` — Inject custom webchat script, enlarge floating button, respect support_chat_mode
4. `src/pages/SupportHub.tsx` — Load support config, adapt button behavior based on mode
5. `src/pages/Branding.tsx` — No changes needed (accent_color already fixed in v9.7)

## Execution Order
1. DB migration (new columns)
2. LandingPageEditor support configuration
3. LandingPage webchat injection + icon fix
4. SupportHub configurable routing

