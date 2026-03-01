
# OmniFlow v8.10.1 - Professional PDV, Sales Funnel Upgrade, i18n & Google Calendar Integration

## Overview

This update addresses 5 major areas:
1. **i18n for new modules** - All new feature names use the translation system
2. **Sales Funnel upgrade** - Customizable stages (rename, create, delete) + more professional UI
3. **Service Orders -> Professional PDV** - Product/service catalog with photos/prices, receipt printing (fiscal/non-fiscal), cupom fiscal generation, NF-e integration config
4. **Google Calendar self-service integration** - Users connect their own Google Calendar via Google OAuth
5. **Translation keys** added to all 26 language files

---

## Phase 1: i18n - Add Translation Keys for New Modules

Add to `pt-BR.ts` and `en.ts` (and all other 24 language files) the following new navigation keys and module-specific translations:

**Navigation keys** (inside `navigation` object):
```
serviceOrders: 'Ordens de Servico' / 'Service Orders'
salesFunnel: 'Funil de Vendas' / 'Sales Funnel'
calendar: 'Agenda' / 'Calendar'
```

**New translation sections**: `serviceOrders`, `salesFunnel`, `calendar` with all labels used in those pages (statuses, priorities, form labels, buttons, etc).

### Files Modified
- All 26 files in `src/i18n/translations/` (add navigation keys + new sections)

---

## Phase 2: Sales Funnel - Stage Management

### Current Problem
- Stages are created with hardcoded Portuguese names
- No way to rename, delete, or reorder stages
- No stage management UI

### Solution
Add a **Stage Settings dialog** accessible from the Sales Funnel page header:
- List all stages with name, color, position
- Rename stages inline
- Change stage colors
- Delete stages (with confirmation - moves opportunities to first stage or blocks if has items)
- Create new stages
- Reorder stages (up/down buttons)

### Frontend Changes
- `src/pages/SalesFunnel.tsx`: Add Settings icon button in header, stage management dialog, use `t()` for all strings
- Add won/lost filter tabs to show historical opportunities

### No DB changes needed - `sales_funnel_stages` already has all required columns

---

## Phase 3: Service Orders -> Professional PDV

### Current Problem
- Items only have description/quantity/price inline
- No product/service catalog
- No receipt/invoice printing
- No fiscal coupon generation

### Database Changes (SQL Migration)
New table: `products`
```sql
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  name text NOT NULL,
  description text,
  sku text,
  category text,
  unit_price numeric DEFAULT 0,
  cost_price numeric DEFAULT 0,
  stock_quantity integer DEFAULT 0,
  image_url text,
  is_active boolean DEFAULT true,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
-- RLS policies for tenant isolation
-- Add image_url column to service_order_items for product photos
ALTER TABLE service_order_items ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES products(id);
ALTER TABLE service_order_items ADD COLUMN IF NOT EXISTS image_url text;
-- Add order_number sequence and receipt fields to service_orders
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS order_number serial;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS receipt_type text DEFAULT 'none';
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS fiscal_data jsonb DEFAULT '{}';
```

### New table: `fiscal_config`
```sql
CREATE TABLE public.fiscal_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) UNIQUE,
  cnpj text,
  inscricao_estadual text,
  razao_social text,
  nome_fantasia text,
  endereco jsonb DEFAULT '{}',
  csc_token text,
  csc_id text,
  ambiente text DEFAULT 'homologacao',
  serie_nfce integer DEFAULT 1,
  numero_nfce integer DEFAULT 1,
  certificado_digital_url text,
  is_active boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

### Frontend Changes

**Product Catalog page** (`src/pages/ProductCatalog.tsx`):
- Grid/list view of products with photos, name, price, stock
- Create/edit dialog with image upload (to existing `ticket-media` bucket or new `product-images` bucket)
- Import/export products
- Category filtering
- SKU management

**Enhanced Service Orders** (`src/pages/ServiceOrders.tsx`):
- Quick product selector: search and add products from catalog
- Auto-fill price/description from product
- Product photos shown in items
- Print receipt button (non-fiscal) - opens print dialog with formatted receipt
- Generate cupom fiscal button - formatted fiscal coupon using tenant's fiscal_config
- Order number auto-generated

**Receipt Printing Component** (`src/components/serviceOrders/ReceiptPrinter.tsx`):
- Non-fiscal receipt: company header, items, total, date, order number
- Cupom fiscal format: CNPJ, IE, address, items with NCM, totals, QR code placeholder
- Uses `window.print()` with print-specific CSS

**Fiscal Configuration** (`src/components/settings/FiscalConfigTab.tsx`):
- In tenant settings, tab for configuring CNPJ, IE, razao social, address
- CSC token/ID for NFC-e
- Ambiente selection (homologacao/producao)
- Certificate digital upload (for future NF-e integration)
- Info box explaining: for full NF-e automated emission (like Bling), the tenant needs to configure an external NF-e API (e.g., Nuvem Fiscal, Focus NFe, or eNotas) via API key

**NF-e Integration Section**:
- Settings page where tenant configures their NF-e provider API key
- Supported providers: Nuvem Fiscal, Focus NFe, eNotas (all have REST APIs)
- Edge function `emit-nfe` that calls the configured provider's API to emit NF-e/NFC-e
- The system prepares the XML/JSON payload based on the OS data and sends to the provider

### Navigation
- Add "Produtos" / "Products" to sidebar (under Service Orders area or as separate item)
- Add to `useFeatureAccess` ALL_MODULES: `{ key: "products", label: "Produtos" }`

---

## Phase 4: Google Calendar Self-Service Integration

### Current Problem
- `calendar_integrations` table exists but no OAuth flow for users
- No Google Calendar sync functionality

### Solution
Use Lovable Cloud's built-in Google OAuth (via `lovable.auth.signInWithOAuth("google")`) for the initial auth. However, for Calendar API access, users need to grant `calendar` scope which requires a custom OAuth flow.

### Implementation
- In the Calendar page, add a "Connect Google Calendar" button
- This opens Google OAuth consent with `calendar.events` scope
- Store the refresh token in `calendar_integrations`
- Edge function `google-calendar-sync` handles:
  - Creating events in Google Calendar when appointments are created
  - Fetching events from Google Calendar to show in the agenda
  - Updating/deleting synced events

**Note**: Full Google Calendar OAuth requires the user to configure their own Google Cloud credentials (Client ID + Secret) in tenant settings. The system provides instructions and a configuration form.

### Frontend Changes
- `src/pages/AppointmentsCalendar.tsx`: Add Google Calendar connect button, sync indicator, use `t()` for all strings
- `src/components/settings/GoogleCalendarConfig.tsx`: Configuration form for Google OAuth credentials per tenant

---

## Phase 5: Update All Pages to Use t() Translation Function

All three new pages (ServiceOrders, SalesFunnel, AppointmentsCalendar) currently have hardcoded Portuguese strings. Replace all with `t()` calls:

- Status labels, priority labels
- Button text, dialog titles, form labels
- Empty state messages, stats labels
- Day names in calendar

---

## Files to Create

| File | Description |
|------|-------------|
| SQL Migration | products, fiscal_config tables, service_orders columns |
| `src/pages/ProductCatalog.tsx` | Product/service catalog management |
| `src/components/serviceOrders/ReceiptPrinter.tsx` | Receipt printing component |
| `src/components/settings/FiscalConfigTab.tsx` | Fiscal configuration in settings |
| `src/components/settings/GoogleCalendarConfig.tsx` | Google Calendar OAuth config |
| `supabase/functions/google-calendar-sync/index.ts` | Google Calendar sync edge function |

## Files to Modify

| File | Change |
|------|--------|
| All 26 `src/i18n/translations/*.ts` | Add navigation keys + module sections |
| `src/pages/SalesFunnel.tsx` | Stage management, i18n, professional UI |
| `src/pages/ServiceOrders.tsx` | Product catalog integration, receipts, i18n |
| `src/pages/AppointmentsCalendar.tsx` | Google Calendar button, i18n |
| `src/components/layout/AppSidebar.tsx` | Add Products nav item |
| `src/hooks/useFeatureAccess.tsx` | Add products module |
| `src/App.tsx` | Add product catalog route |
| `src/pages/TenantSettings.tsx` or `Settings.tsx` | Add fiscal config tab |

## Execution Order

1. SQL migration (products, fiscal_config, service_orders columns)
2. i18n keys in pt-BR.ts and en.ts (other 24 langs get fallback)
3. Product Catalog page
4. ServiceOrders upgrade (product selector, receipts, cupom fiscal)
5. SalesFunnel upgrade (stage management, i18n)
6. Calendar upgrade (Google Calendar config, i18n)
7. Sidebar + routes + feature access updates
8. Receipt printer component
9. Fiscal config component
10. Deploy edge functions

## Technical Notes

### NF-e Integration Architecture
Full automated NF-e emission (like Bling) requires:
1. **Digital Certificate** (A1/A3) - tenant uploads
2. **NF-e Provider API** - tenant chooses and configures (Nuvem Fiscal, Focus NFe, eNotas)
3. **SEFAZ Communication** - handled by the provider
The system acts as an intermediary: collects sale data, formats the payload, and sends to the provider's API. This is the same architecture used by Bling, Tiny, and other Brazilian PDV systems.

### Google Calendar Scopes
The `https://www.googleapis.com/auth/calendar.events` scope is needed. Since Lovable Cloud's managed Google OAuth may not include this scope, users will need to configure their own Google Cloud project credentials in tenant settings to enable calendar sync.
