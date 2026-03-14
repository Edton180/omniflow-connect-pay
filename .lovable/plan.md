

# OmniFlow v9.5.1 — Build Fixes, i18n, PDV & System-Wide Corrections

## Build Errors (Critical)

Three files use `NodeJS.Timeout` which is not available in browser TypeScript:
- `src/hooks/useDebounce.ts` line 35: `NodeJS.Timeout` -> `ReturnType<typeof setTimeout>`
- `src/hooks/useTypingIndicator.tsx` line 18: same fix
- `src/pages/ServiceOrders.tsx` line 85: same fix

## PDV Error from Screenshot

The error "cannot insert a non-DEFAULT value into column 'total'" means the `saveMutation` is trying to insert a value into a generated/computed column. The fix is to remove `total` from the insert payload in the `saveMutation` within `ServiceOrders.tsx`, or compute it server-side.

## i18n — Sidebar Labels in English

The sidebar items `navigation.accountsReceivable` and `navigation.support` have no translation keys in `pt-BR.ts` (confirmed: search returned no matches). Need to add these keys to the navigation section of all translation files (at minimum pt-BR).

## Sidebar Re-rendering / Flickering

The `AppSidebar` likely re-mounts on every navigation because of state resets or missing memoization. The fix is to ensure the sidebar's collapsed state is persisted and the component doesn't re-initialize on route changes. Also, the `AuthGuard` loading flash needs the `hasInitialized` ref to be more robust.

## Files to Modify

1. **`src/hooks/useDebounce.ts`** — Replace `NodeJS.Timeout` with `ReturnType<typeof setTimeout>`
2. **`src/hooks/useTypingIndicator.tsx`** — Same fix
3. **`src/pages/ServiceOrders.tsx`** — Same fix + remove `total` from insert payload + improve PDV design (modern payment cards, better cash register history with charts)
4. **`src/i18n/translations/pt-BR.ts`** — Add `navigation.accountsReceivable` and `navigation.support` keys
5. **`src/pages/AccountsReceivable.tsx`** — Add `useLanguage` hook, replace all hardcoded Portuguese strings with `t()` calls
6. **`src/pages/SupportHub.tsx`** — Add `useLanguage` hook, replace hardcoded strings with `t()` calls; fix "Chat com Suporte" to navigate to `/internal-chat` with a query parameter for support conversation (not just open internal chat generically)
7. **`src/components/layout/AppSidebar.tsx`** — Fix sidebar flickering by persisting collapsed state in localStorage and preventing unnecessary re-renders with useCallback/useMemo
8. **`src/components/AuthGuard.tsx`** — Stabilize loading transitions, ensure `isReady` doesn't flicker on route changes
9. **`src/pages/Branding.tsx`** — Enhanced whitelabel: add image carousel builder for landing page, improve UI
10. **`src/pages/LandingPageEditor.tsx`** — Add carousel/banner management section, modernize editor with more customization options
11. **`src/pages/Dashboard.tsx`** / **`src/components/admin/SuperAdminDashboard.tsx`** — Fix Edge Functions status display, improve dashboard cards and data
12. **`src/pages/ThemeManagement.tsx`** — Fix theme preview functionality
13. **`src/pages/AuditLogs.tsx`** — Fix empty data issue (likely RLS or query problem)

## Execution Order

1. Fix 3 TypeScript build errors (NodeJS.Timeout) — unblocks everything
2. Fix PDV `total` column insert error
3. Add missing i18n keys and integrate `useLanguage` in AccountsReceivable and SupportHub
4. Fix sidebar flickering
5. Fix Support Hub chat routing
6. Improve PDV design and cash register history
7. Fix theme preview, audit logs, dashboard improvements
8. Landing page editor enhancements (carousel/banners)
9. Branding/whitelabel improvements

