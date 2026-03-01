

# OmniFlow v8.9.7 - Fix Menu Options "undefined" Across All Channels

## Root Cause (Confirmed via Logs)

The deployed edge functions are running an **outdated version** of `_shared/menu-routing.ts`. Evidence:

- DB has correct data: `option_label = "financeiro"` and `option_label = "matricula"`
- Deployed function sends: `"1. undefined\n2. undefined"` (no emoji prefix)
- Current repo code would send: `"1. financeiro\n2. matricula"` (with emoji prefix)
- The old deployed code likely uses `item.label` instead of `item.option_label`

## Fix

### Phase 1: Redeploy All Channel Webhook Functions

Force redeployment of all edge functions that import `menu-routing.ts`:

1. `telegram-webhook` - confirmed broken via logs
2. `waba-webhook` - uses same shared module
3. `facebook-webhook` - uses same shared module

No code changes needed -- the repo code is already correct. The functions just need to be redeployed so the updated `_shared/menu-routing.ts` (with `getResolvedOptionLabel` and `normalizeTextValue`) takes effect.

### Phase 2: Add Defensive Logging to menu-routing.ts

Add a single log line inside `buildMenuText` to make future debugging easier:

```typescript
// In buildMenuText, after resolving items:
console.log(`[menu-routing] buildMenuText: ${items.length} items, labels: ${items.map(i => i.option_label).join(', ')}`);
```

This ensures we can trace label resolution in production logs.

### Phase 3: Verify GitHub Sync

After redeployment, verify that the edge function logs now show the correct menu text with proper labels and emoji prefix.

## Files to Modify

| File | Change |
|------|--------|
| `supabase/functions/_shared/menu-routing.ts` | Add debug log in `buildMenuText` |

## Deployment Actions

| Function | Action |
|----------|--------|
| `telegram-webhook` | Redeploy |
| `waba-webhook` | Redeploy |
| `facebook-webhook` | Redeploy |

## Expected Result

- Menu options display correctly: "1. financeiro" / "2. matricula" (not "undefined")
- All channels (Telegram, WhatsApp, Facebook) use the same corrected menu-routing logic
- Greeting message, timeout message, and offline message all work correctly
- Queue routing after menu selection works as configured
