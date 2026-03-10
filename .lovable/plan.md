

# OmniFlow v9.5 — Multi-Payment, Store Management, Subscription Enforcement & System-Wide Fixes

## Issues Identified

### 1. PDV: Only One Payment Method Allowed Per Sale
Currently the payment UI allows adding multiple methods via buttons, but the "Carnê" (store credit/installment plan) has no accounts receivable system. Users need to split payments across methods (e.g., part cash + part card), and when "Carnê" is used, installments must be tracked as receivables.

### 2. No Store Creation UI
The `stores` table exists in the database, and the inventory tab shows stores — but there is **no UI to create, edit, or delete stores**. The product form also lacks a store assignment field for initial inventory.

### 3. Broadcast: Channel Selector Not Showing All Channels
The `loadChannels` query (line 183) correctly fetches all channel types including email, facebook, instagram, webchat. The channel selector dropdown (line 700-710) renders them. **Bug is likely that no active channels of these types exist in the tenant**, OR the channel filter in contact selection (line 588-599) is too limited. Need to also add `facebook` and `instagram` to the channel filter options.

### 4. Frontend Flickering/Disappearing on Navigation
The `AuthGuard` component shows a loading spinner whenever `!isReady && !isPublicPath` (line 88). When navigating between routes, `isReady` stays true (line 84 comment says reset was removed), but the `loading` state from `useAuth` can briefly flicker. This causes the UI to flash. Fix: add transition stability.

### 5. Subscription Enforcement Not Working
`AuthGuard` has NO subscription check logic. It checks auth and roles but never queries the tenant's `subscription_status` or `expiry_date`. Expired tenants are never redirected to `/payment-required`.

### 6. WebChat: No Live Test Widget
`WebChatSetup.tsx` has configuration but no embedded preview/test widget.

### 7. Profile Photos Already Work
`Profile.tsx` already has `AvatarUpload` component (line 11, line 19). This is functional.

### 8. Social Login (Google, Apple, etc.)
Only Google and Apple are supported by Lovable Cloud. Facebook, Microsoft are not available. Will implement Google OAuth toggle controlled by super admin.

### 9. Support Tab with Tutorials & Internal Chat
Need a dedicated support page where super admin registers YouTube tutorial links and users can open a support chat that routes to the internal chat system.

---

## Implementation Plan

### Phase 1: Store Management CRUD (ProductCatalog.tsx)
- Add a "Lojas" (Stores) tab alongside Products and Inventory
- Create/Edit/Delete store dialog with fields: name, address, phone, manager
- In the product form's "Estoque" tab, add a store selector to assign initial inventory to a specific store via `store_inventory` table

### Phase 2: PDV Multi-Payment & Accounts Receivable
- The multi-payment system already works (add multiple payment lines). Ensure the remaining balance auto-fills when adding a new method
- **Carnê/Crediário system**: When payment method is "carne", show installment count and generate receivable entries
- Create new DB table `accounts_receivable` (tenant_id, contact_id, service_order_id, installment_number, total_installments, amount, due_date, status, paid_at)
- Add new page/tab "Contas a Receber" showing all pending carnê installments with filters and mark-as-paid
- Modernize payment method selector with icon cards instead of small outline buttons

### Phase 3: Fix Broadcast Channel Visibility
- Add missing filter options: `facebook`, `instagram` to the channel filter dropdown (line 594-599)
- Ensure the channel type badge shows correctly for all types in the contact list

### Phase 4: Fix Frontend Flickering
- In `AuthGuard`, prevent re-rendering the loading state on route changes by caching `isReady` more aggressively
- Add CSS transition to prevent flash of loading spinner during fast auth checks

### Phase 5: Subscription Enforcement
- Add subscription check in `AuthGuard`: query tenant's `subscription_status` and `expiry_date`
- If expired/past_due and user is not super_admin, redirect to `/payment-required`
- Cache the check for 5 minutes (infrastructure already exists at line 26-27)

### Phase 6: WebChat Live Test Widget
- Add an embedded iframe/widget preview in `WebChatSetup.tsx` that loads the actual webchat widget with current settings for real-time testing

### Phase 7: Social Login (Google OAuth)
- Add Google sign-in button on Auth page using `lovable.auth.signInWithOAuth("google")`
- Add super admin toggle in Settings to enable/disable social login providers
- Store provider settings in tenant configuration

### Phase 8: Support Hub Page
- Create `src/pages/SupportHub.tsx` with:
  - YouTube tutorial cards (fetched from `help_resources` table which already exists)
  - "Open Support Chat" button that navigates to Internal Chat with a pre-selected support conversation
- Add route and sidebar link

### Phase 9: Branding Enhancements
- Research-based improvements: add email template branding, custom login background image upload, white-label domain instructions panel, export/import theme as JSON

---

## Database Changes Required

1. **New table: `accounts_receivable`**
   - id, tenant_id, contact_id, service_order_id, installment_number, total_installments, amount, due_date, status (pending/paid/overdue), paid_at, payment_method, notes, created_at, updated_at
   - RLS: tenant access only

## Files to Modify

1. `src/pages/ProductCatalog.tsx` — Store CRUD, product-store assignment
2. `src/pages/ServiceOrders.tsx` — Modern payment UI, carnê receivables generation
3. `src/pages/BroadcastMessages.tsx` — Add missing channel filters
4. `src/components/AuthGuard.tsx` — Fix flickering, add subscription check
5. `src/pages/WebChatSetup.tsx` — Live test widget
6. `src/pages/Auth.tsx` — Google sign-in button
7. `src/pages/Settings.tsx` — Social login toggle for super admin
8. **NEW** `src/pages/AccountsReceivable.tsx` — Contas a receber
9. **NEW** `src/pages/SupportHub.tsx` — Support tutorials & chat
10. `src/App.tsx` — New routes
11. `src/components/layout/AppSidebar.tsx` — New sidebar links
12. `src/pages/Branding.tsx` — Enhanced whitelabel features

## Execution Order
1. DB migration (accounts_receivable table)
2. Store CRUD + product-store link
3. PDV payment modernization + carnê + accounts receivable page
4. Broadcast channel filter fix
5. AuthGuard flickering fix + subscription enforcement
6. WebChat live test
7. Google OAuth
8. Support Hub
9. Branding polish

