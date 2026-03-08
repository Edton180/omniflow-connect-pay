

# Email Channel Backend Implementation

## Current State
- **UI exists**: `ChannelList.tsx` has full IMAP/SMTP config fields (lines 729-811) for creating email channels
- **No backend**: No `send-email-message` or `email-webhook` edge functions exist
- **MessageTester broken for email**: Falls to `default` case throwing "Tipo de canal não suportado"
- **Validation supports it**: `_shared/validation.ts` already lists `"email"` as valid channel type

## Implementation Plan

### 1. Create `send-email-message` Edge Function
**File**: `supabase/functions/send-email-message/index.ts`
- Read SMTP config from the channel's `config` JSON (smtp_host, smtp_port, email, password)
- Use Deno's `npm:nodemailer` to send emails via tenant's SMTP server
- Accept: `channelId`, `to`, `subject`, `message`, optional `html`
- Save sent message to `messages` table with `channel = 'email'`
- Register in `config.toml` with `verify_jwt = true`

### 2. Create `email-webhook` Edge Function
**File**: `supabase/functions/email-webhook/index.ts`
- Polling-on-demand approach (edge functions are stateless, no persistent IMAP)
- Connects to IMAP using channel config, fetches unread messages
- For each unread email: find or create contact by email address, create/update ticket, insert message
- Can be triggered manually from UI or via scheduled cron
- Register in `config.toml` with `verify_jwt = true`

### 3. Update `MessageTester.tsx`
- Add `case "email"` in the switch to call `send-email-message`
- Add a "Subject" field visible only when channel type is `email`
- Update label/placeholder for email recipient field

### 4. Update `ChannelList.tsx`
- Add a "Test SMTP Connection" button for email channels (calls `send-email-message` with a test flag)

### Files to Create/Modify
1. **Create** `supabase/functions/send-email-message/index.ts`
2. **Create** `supabase/functions/email-webhook/index.ts`
3. **Edit** `src/components/channels/MessageTester.tsx` — add email case + subject field
4. **Edit** `src/components/channels/ChannelList.tsx` — minor: no changes needed (config fields already exist)
5. **Auto** `supabase/config.toml` — register both new functions

