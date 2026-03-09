

# OmniFlow v9.4 — PDV Payment Flow, Broadcast Email, Calendar & Channel Fixes

## Problems Found

### 1. PDV Payment Selection NOT Enforced
The payment method buttons exist in the code (lines 922-933), but the "Finalizar" button (line 938) calls `saveMutation.mutate()` **without validating** that payments were selected. Users can finalize sales with zero payments. The `remaining > 0` gate on the payment buttons works, but there's no block on save when `payments.length === 0`.

**Fix**: Add validation before save — if `items.length > 0` and `payments.length === 0`, show error "Selecione uma forma de pagamento". Also make the payment section more prominent with a visual indicator when no payment is selected.

### 2. Broadcast Does NOT Support Email
- **Frontend** (`BroadcastMessages.tsx` lines 395-407): Only handles `telegram` and `whatsapp/waba` — no `email` case
- **Backend** (`execute-broadcast/index.ts` lines 156-270): Same — no `email` case in the channel switch
- Email contacts are detected (line 209) but never actually sent to

**Fix**: Add `case "email"` to both the frontend broadcast loop and the `execute-broadcast` edge function, calling `send-email-message` with `channelId`, `to` (contact.email), `subject` (campaign name), and `message`.

### 3. Calendar Design
Current implementation already has time-grid (8h-20h), tooltips, gradients. But:
- No visual distinction between appointment types/colors
- Status colors are subtle
- Missing "today" indicator line (current time marker)
- Delete appointment button missing from edit dialog

**Fix**: Add current-time indicator line, stronger status gradients, delete button in edit dialog, and color-coded appointment categories.

### 4. Previous Plan Items NOT Fully Working
- PDV payment validation (as above)
- Broadcast email support missing
- Calendar improvements needed

---

## Implementation Plan

### Phase 1: PDV Payment Validation (ServiceOrders.tsx)
- **Block save without payment**: In `saveMutation`, add check: if `items.length > 0 && payments.length === 0 && formData.status !== 'cancelled'`, show toast error and return
- **Visual indicator**: Add a pulsing border/alert on the payment panel when total > 0 and no payments selected
- **Auto-suggest**: When only one payment method remains and total > 0, show a prominent "Adicionar pagamento" prompt

### Phase 2: Broadcast Email Support
**Frontend** (`BroadcastMessages.tsx`):
- Add `case "email"` in the `handleSendBroadcast` loop (after line 407):
  - `functionName = "send-email-message"`
  - `body = { channelId: channel.id, to: contact.email, subject: campaignName, message: personalizedMessage }`
- Validate contact has email before sending

**Backend** (`execute-broadcast/index.ts`):
- Add `case "email"` in the channel switch (after facebook case, line 267):
  - `functionName = "send-email-message"`
  - `body = { channelId: channel.id, to: contact.email, subject: campaign.name, message: personalizedMessage }`

### Phase 3: Calendar Improvements (AppointmentsCalendar.tsx)
- Add current-time red line indicator in weekly view
- Add delete button in appointment edit dialog
- Enhance status gradients with stronger visual contrast
- Add appointment count per day in the header cells

### Phase 4: WhiteLabel & WebChat Polish
**Branding.tsx**: Add dashboard theme color preview (accent colors applied in real-time)
**WebChatSetup.tsx**: Add live preview widget showing current settings, typing indicator toggle, sound notification toggle

### Phase 5: Channel API Verification
- Meta Graph API v24.0 is already in use across all Facebook/Instagram/WABA functions — confirmed current
- Telegram Bot API — stable, no changes needed
- Email channel — already implemented with SMTP/IMAP
- Evolution API — current version in use

---

## Files to Modify

1. `src/pages/ServiceOrders.tsx` — payment validation before save, visual payment indicator
2. `src/pages/BroadcastMessages.tsx` — add email case in broadcast send loop
3. `supabase/functions/execute-broadcast/index.ts` — add email case in channel switch
4. `src/pages/AppointmentsCalendar.tsx` — current-time line, delete button, enhanced gradients
5. `src/pages/Branding.tsx` — dashboard theme preview
6. `src/pages/WebChatSetup.tsx` — live preview, extra toggles

## Execution Order
1. PDV payment validation (critical fix)
2. Broadcast email support
3. Calendar improvements
4. WhiteLabel & WebChat polish

