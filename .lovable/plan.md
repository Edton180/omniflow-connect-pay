
# OmniFlow v8.10.2 - Queue Routing Fix, PDV Payment Methods & Access Hierarchy

## Critical Issues Identified

### BUG 1: `conversation_state` column missing from `conversation_metadata` table
The `conversation_metadata` table has these columns: `id`, `ticket_id`, `channel_id`, `contact_id`, `menu_id`, `menu_item_id`, `user_choice`, `routed_to`, `routed_via`, `routed_target_id`, `metadata`, `created_at`.

There is **NO `conversation_state` column**. However, ALL webhook functions (Telegram, WABA, Facebook, Instagram, Webchat) write `conversation_state: "in_menu"` and `conversation_state: "routed_to_queue"` via `upsertConversationMetadata`. The Supabase client silently ignores these unknown columns on INSERT but **silently fails on UPDATE** because the payload includes invalid column names. This means:

1. When a new ticket is created, the insert works (extra fields are ignored by PostgRES) but the menu state is NOT persisted
2. When a user selects option "1", the update fails silently, so `menu_id` is never set correctly
3. The `route_ticket_transaction` RPC does set `queue_id` on the ticket, but the confirmation message may not be sent because the upsert fails before it

### BUG 2: Menu labels showing "undefined"
Screenshots show "1. undefined / 2. undefined" in older messages. The `buildMenuText` function uses `getResolvedOptionLabel` which reads `option_label`, `label`, or `name`. The data from the `menu_items` table only has `option_label` and `option_key` as required fields. If `option_label` was stored as `null` or empty string, labels show "undefined". The latest messages (12:10) show correct labels "1. financeiro / 2. matricula" so this was partially fixed but the queue routing still fails.

### BUG 3: No agent assignment after queue routing
The `route_ticket_transaction` RPC only sets `queue_id` and status on the ticket. There is NO `queue_members` table and NO logic to assign a ticket to an agent in the queue. The ticket gets assigned to a queue but no agent is notified or auto-assigned.

---

## Plan

### Phase 1: Database Migration

Add the missing `conversation_state` column and payment-related columns:

```sql
-- Fix queue routing: add missing column
ALTER TABLE conversation_metadata 
  ADD COLUMN IF NOT EXISTS conversation_state text;

-- PDV Payment methods
ALTER TABLE service_orders
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS payment_details jsonb DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS installments integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS discount_value numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS equipment text,
  ADD COLUMN IF NOT EXISTS defect_reported text,
  ADD COLUMN IF NOT EXISTS checklist jsonb DEFAULT '[]';

-- Queue members for agent assignment
CREATE TABLE IF NOT EXISTS public.queue_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id uuid NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE(queue_id, user_id)
);
ALTER TABLE queue_members ENABLE ROW LEVEL SECURITY;
-- RLS: tenant access + super admin

-- PDV access permissions per tenant
CREATE TABLE IF NOT EXISTS public.pdv_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  can_create_sale boolean DEFAULT true,
  can_cancel_sale boolean DEFAULT false,
  can_give_discount boolean DEFAULT false,
  can_view_reports boolean DEFAULT false,
  can_change_payment boolean DEFAULT false,
  can_change_price boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(user_id, tenant_id)
);
ALTER TABLE pdv_permissions ENABLE ROW LEVEL SECURITY;

-- Tenant payment gateway connections for PIX in PDV
CREATE TABLE IF NOT EXISTS public.tenant_payment_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  gateway_name text NOT NULL,
  api_key_encrypted text,
  config jsonb DEFAULT '{}',
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(tenant_id, gateway_name)
);
ALTER TABLE tenant_payment_connections ENABLE ROW LEVEL SECURITY;
```

Update the `route_ticket_transaction` function to also auto-assign an agent from queue members:

```sql
CREATE OR REPLACE FUNCTION public.route_ticket_transaction(
  p_ticket_id uuid,
  p_queue_id uuid,
  p_conversation_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_agent_id uuid;
BEGIN
  -- Find available agent in queue (round-robin by least assigned)
  SELECT qm.user_id INTO v_agent_id
  FROM queue_members qm
  LEFT JOIN (
    SELECT assigned_to, COUNT(*) as cnt 
    FROM tickets 
    WHERE queue_id = p_queue_id AND status IN ('open','in_progress')
    GROUP BY assigned_to
  ) t ON t.assigned_to = qm.user_id
  WHERE qm.queue_id = p_queue_id AND qm.is_active = true
  ORDER BY COALESCE(t.cnt, 0) ASC
  LIMIT 1;

  UPDATE tickets
  SET queue_id = p_queue_id,
      assigned_to = COALESCE(v_agent_id, assigned_to),
      status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END,
      updated_at = now()
  WHERE id = p_ticket_id;
END;
$$;
```

### Phase 2: Fix All Webhook Functions (Menu Routing)

Fix the `upsertConversationMetadata` calls in ALL webhook functions. The `conversation_state` field will now work after the migration. However, the critical fix is ensuring error handling is added so silent failures are caught:

**Files to fix** (same pattern in all - add error logging to upsert calls):
- `supabase/functions/_shared/menu-routing.ts` - Already correct structure, just needs the DB column to exist
- `supabase/functions/telegram-webhook/index.ts` - Inlined copy
- `supabase/functions/facebook-webhook/index.ts` - Inlined copy  
- `supabase/functions/waba-webhook/index.ts` - Inlined copy
- `supabase/functions/webchat-webhook/index.ts` - Inlined copy

The fix is adding proper error checking to `upsertConversationMetadata`:
```typescript
async function upsertConversationMetadata(sa, payload, ticketId) {
  const { data: cur, error: selectError } = await sa
    .from("conversation_metadata")
    .select("id")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  
  if (selectError) console.error("[menu-routing] metadata select error:", selectError);
  
  if (cur?.id) {
    const { error } = await sa.from("conversation_metadata").update(payload).eq("id", cur.id);
    if (error) console.error("[menu-routing] metadata update error:", error);
  } else {
    const { error } = await sa.from("conversation_metadata").insert({ ...payload, ticket_id: ticketId });
    if (error) console.error("[menu-routing] metadata insert error:", error);
  }
}
```

Deploy all 5 webhook functions after fixing.

### Phase 3: Queue Members Management UI

Add queue member management to the existing Queues page (`QueueDialog` or `QueueList`):
- When creating/editing a queue, show a multi-select of users in the tenant
- Save selected users to `queue_members` table
- Show member count on each queue card

**Files to modify:**
- `src/components/queues/QueueDialog.tsx` - Add member selection
- `src/components/queues/QueueList.tsx` - Show member count

### Phase 4: PDV Payment Methods in Service Orders

Add payment method selection to `ServiceOrders.tsx`:
- Payment method dropdown: Pix, Credit Card, Debit Card, Cash, Transfer, Payment Link, Credit (Installments), Internal Credit
- Installments selector (for credit card) with auto-calculation
- Discount field (% or fixed value)
- Payment status indicator (Pending, Paid, Partially Paid)
- Multiple payment methods per order (split payment)

Additional OS fields:
- Equipment field
- Defect reported field  
- Checklist (dynamic list of items to check)
- Extended status: Awaiting, In Progress, Awaiting Parts, Completed, Delivered

**Files to modify:**
- `src/pages/ServiceOrders.tsx` - Add payment fields to form dialog, extended statuses

### Phase 5: PDV Access Hierarchy

Create `PDVPermissionsDialog.tsx`:
- Accessible by tenant_admin and super_admin
- Shows list of users with checkboxes for each permission
- Permissions: Create Sale, Cancel, Give Discount, View Reports, Change Payment, Change Price

Add to Settings or Service Orders page as a gear icon button.

**Files to create:**
- `src/components/serviceOrders/PDVPermissionsDialog.tsx`

### Phase 6: Tenant Payment Connections (PIX White Label)

Allow tenants to connect their own payment gateways for receiving PIX payments in PDV:
- New settings tab showing supported gateways (Asaas, Mercado Pago, Stripe, etc.)
- API key input per gateway (encrypted storage)
- When generating PIX in PDV, use the tenant's own gateway to create the PIX charge

**Files to create:**
- `src/components/settings/TenantPaymentConnections.tsx` - Gateway connection UI

### Phase 7: i18n Keys Verification

The translation keys for `navigation.serviceOrders`, `navigation.salesFunnel`, `navigation.calendar`, and `navigation.products` already exist in `pt-BR.ts`. Verify they exist in `en.ts` and the other 24 language files. If missing, add them.

**Files to check/modify:**
- `src/i18n/translations/en.ts` and all other language files

---

## Execution Order

1. SQL Migration (conversation_state + payment columns + queue_members + pdv_permissions + tenant_payment_connections + updated RPC)
2. Fix all 5 webhook functions with error handling in upsertConversationMetadata
3. Deploy all webhook functions
4. Queue members management UI
5. PDV payment methods in ServiceOrders
6. PDV permissions dialog
7. Tenant payment connections UI
8. i18n verification across all language files

## Expected Results

- Menu routing works correctly: user selects "1" and gets routed to the correct queue
- Tickets are auto-assigned to agents in the selected queue (round-robin)
- Service Orders have payment method selection (Pix, Credit, Debit, Cash, etc.)
- Installments with auto-calculation
- PDV access controlled by tenant admin with granular permissions
- Tenants can connect their own bank/gateway for receiving PIX in PDV
- Sidebar shows translated names in all languages
