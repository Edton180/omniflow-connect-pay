
# OmniFlow v8.9.5 - Correção Crítica de Menus, RLS e Sistema de Atendimento

## Resumo Executivo

Após análise detalhada do código, banco de dados e políticas de segurança, identifiquei **7 problemas críticos** que impedem o funcionamento correto do sistema. Este plano aborda todas as correções de forma integrada.

---

## Problemas Identificados e Soluções

### PROBLEMA 1: Menus & Roteamento Não Funciona

**Erro**: Não é possível criar menus nos canais

**Causa Raiz**: A política RLS da tabela `channel_menus` usa `FOR ALL` apenas com `USING`, sem `WITH CHECK`:

```sql
-- Política atual (PROBLEMÁTICA)
USING (channel_id IN ( 
  SELECT channels.id FROM channels
  WHERE (has_tenant_access(auth.uid(), channels.tenant_id) AND 
        (has_role('super_admin') OR has_role('tenant_admin')))
))
```

O problema: `has_tenant_access()` verifica se existe entrada em `user_roles` com `tenant_id` específico. Super Admin tem `tenant_id = NULL`, então a verificação falha para INSERT.

**Solução**: Criar políticas RLS separadas com `WITH CHECK` explícito para operações de escrita.

---

### PROBLEMA 2: Filas de Atendimento - Erro RLS

**Erro**: `new row violates row-level security policy for table "queues"`

**Causa**: Mesma causa do Problema 1 - a política `queues` não tem `WITH CHECK` adequado para Super Admin.

**Política Atual**:
```sql
USING (has_role('super_admin') OR (has_role('tenant_admin') AND has_tenant_access(tenant_id)))
```

**Solução**: Separar em políticas específicas por operação.

---

### PROBLEMA 3: CRM Kanban - "Tenant não encontrado"

**Causa**: Na linha 176-183 do `CRM.tsx`, a verificação `!tenantId` falha porque:
1. Super Admin inicia com `tenantId = null`
2. A seleção de tenant atualiza `selectedTenantId` mas há um delay até atualizar `tenantId`
3. A operação de INSERT acontece antes do state atualizar

**Solução**: Refatorar `CRM.tsx` para usar o hook `useTenantAccess` com verificação síncrona.

---

### PROBLEMA 4: Tickets NÃO Aparecem no CRM Automaticamente

**Análise**: O trigger `trigger_auto_create_crm_lead` existe e está correto, MAS:
1. Só funciona se já existir pelo menos uma coluna CRM para o tenant
2. Se não houver colunas, o lead não é criado (comportamento correto, mas não há feedback)

**Solução**: 
- Criar coluna CRM padrão automaticamente quando tenant é criado
- Mostrar mensagem informativa no CRM se não houver colunas

---

### PROBLEMA 5: Histórico de Chat Sumindo Após Enviar Mensagem

**Causa**: Na linha 541 do `TicketsImproved.tsx`:
```typescript
await loadMessages(selectedTicket.id);
loadTickets(); // <-- PROBLEMA! Isso reseta o estado
```

O `loadTickets()` causa re-render da lista que pode perder a referência do `selectedTicket`.

**Solução**: Remover `loadTickets()` após envio - confiar na subscrição realtime que já existe.

---

### PROBLEMA 6: Contatos Não Mostram Canais Corretamente

**Análise**: O código em `ContactList.tsx` linhas 70-105 está correto, mas:
- Falta detectar **Twilio/SMS** como canal separado
- Falta detectar **WABA** (WhatsApp Business API) vs WhatsApp Evolution
- Não há como iniciar conversa diretamente do badge

**Solução**: Expandir `getCompatibleChannels()` e adicionar ação de iniciar conversa.

---

### PROBLEMA 7: Conexão de Canais Sempre "Desconectado"

**Análise**: O `ChannelCard.tsx` já tem função `testConnection()`, mas:
1. Não atualiza o status no banco após teste bem-sucedido
2. O status inicial é `inactive` por padrão

**Solução**: Garantir que `testConnection` atualize a tabela `channels` com status correto.

---

## Plano de Implementação

### FASE 1: Migração SQL - Correção de RLS (CRÍTICO)

Migração SQL para corrigir todas as políticas RLS problemáticas:

```sql
-- ========================================
-- 1. QUEUES - Corrigir RLS
-- ========================================
DROP POLICY IF EXISTS "Tenant admins can manage queues" ON public.queues;
DROP POLICY IF EXISTS "Users can view queues in their tenant" ON public.queues;

-- Super Admin - acesso total
CREATE POLICY "Super admin full access queues" ON public.queues
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Visualização para usuários do tenant
CREATE POLICY "Users view queues in tenant" ON public.queues
  FOR SELECT TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id));

-- Tenant admin pode gerenciar
CREATE POLICY "Tenant admin manage queues" ON public.queues
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id));

-- ========================================
-- 2. CHANNEL_MENUS - Corrigir RLS
-- ========================================
DROP POLICY IF EXISTS "Admins can manage menus in their tenant" ON public.channel_menus;
DROP POLICY IF EXISTS "Users can view menus in their tenant" ON public.channel_menus;

-- Super Admin - acesso total
CREATE POLICY "Super admin full access channel_menus" ON public.channel_menus
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Visualização para usuários
CREATE POLICY "Users view channel_menus" ON public.channel_menus
  FOR SELECT TO authenticated
  USING (channel_id IN (
    SELECT id FROM channels WHERE has_tenant_access(auth.uid(), tenant_id)
  ));

-- Tenant admin pode gerenciar
CREATE POLICY "Tenant admin manage channel_menus" ON public.channel_menus
  FOR ALL TO authenticated
  USING (channel_id IN (
    SELECT id FROM channels 
    WHERE has_tenant_access(auth.uid(), tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'))
  WITH CHECK (channel_id IN (
    SELECT id FROM channels 
    WHERE has_tenant_access(auth.uid(), tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'));

-- ========================================
-- 3. MENU_ITEMS - Corrigir RLS  
-- ========================================
DROP POLICY IF EXISTS "Admins can manage menu items in their tenant" ON public.menu_items;
DROP POLICY IF EXISTS "Users can view menu items in their tenant" ON public.menu_items;

-- Super Admin - acesso total
CREATE POLICY "Super admin full access menu_items" ON public.menu_items
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Visualização
CREATE POLICY "Users view menu_items" ON public.menu_items
  FOR SELECT TO authenticated
  USING (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ));

-- Tenant admin gerencia
CREATE POLICY "Tenant admin manage menu_items" ON public.menu_items
  FOR ALL TO authenticated
  USING (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'))
  WITH CHECK (menu_id IN (
    SELECT cm.id FROM channel_menus cm
    JOIN channels c ON c.id = cm.channel_id
    WHERE has_tenant_access(auth.uid(), c.tenant_id)
  ) AND has_role(auth.uid(), 'tenant_admin'));

-- ========================================
-- 4. CRM_COLUMNS - Garantir WITH CHECK
-- ========================================
DROP POLICY IF EXISTS "Super admin can manage all CRM columns" ON public.crm_columns;
DROP POLICY IF EXISTS "Users can manage columns in their tenant" ON public.crm_columns;

CREATE POLICY "Super admin full access crm_columns" ON public.crm_columns
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Tenant users manage crm_columns" ON public.crm_columns
  FOR ALL TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));

-- ========================================
-- 5. CRM_LEADS - Garantir WITH CHECK
-- ========================================
DROP POLICY IF EXISTS "Super admin can manage all CRM leads" ON public.crm_leads;
DROP POLICY IF EXISTS "Users can manage leads in their tenant" ON public.crm_leads;

CREATE POLICY "Super admin full access crm_leads" ON public.crm_leads
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Tenant users manage crm_leads" ON public.crm_leads
  FOR ALL TO authenticated
  USING (has_tenant_access(auth.uid(), tenant_id))
  WITH CHECK (has_tenant_access(auth.uid(), tenant_id));
```

---

### FASE 2: Refatorar CRM.tsx

Usar o hook `useTenantAccess` de forma consistente:

```typescript
// Substituir lógica manual por:
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";

// No componente:
const { 
  tenantId: effectiveTenantId, 
  tenants, 
  isSuperAdmin, 
  setSelectedTenantId,
  loading: tenantLoading 
} = useTenantAccess();

// Remover estados duplicados: tenantId, tenants, selectedTenantId
// Usar effectiveTenantId em todas as queries
```

---

### FASE 3: Corrigir Chat - Não Resetar Lista Após Envio

Modificar `TicketsImproved.tsx` linha 541:

```typescript
// ANTES (problemático):
await loadMessages(selectedTicket.id);
loadTickets(); // REMOVER!

// DEPOIS (correto):
await loadMessages(selectedTicket.id);
// Não recarregar lista - confiar no realtime
// Apenas atualizar last_message do ticket selecionado localmente
setTickets(prev => prev.map(t => 
  t.id === selectedTicket.id 
    ? { ...t, last_message: messageText, updated_at: new Date().toISOString() }
    : t
));
```

---

### FASE 4: Expandir Detecção de Canais nos Contatos

Atualizar `ContactList.tsx`:

```typescript
const getCompatibleChannels = (contact: any): string[] => {
  const channels: string[] = [];
  
  // WhatsApp - telefone válido (formato internacional)
  if (contact.phone && /^\+?\d{10,15}$/.test(contact.phone.replace(/\D/g, ''))) {
    channels.push("whatsapp");
  }
  
  // WABA (WhatsApp Business API) - tem whatsapp_id específico
  if (contact.metadata?.waba_contact_id) {
    channels.push("waba");
  }
  
  // Telegram - chat_id ou username
  if (contact.metadata?.telegram_chat_id || contact.metadata?.telegram_username) {
    channels.push("telegram");
  }
  
  // Email
  if (contact.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) {
    channels.push("email");
  }
  
  // WebChat
  if (contact.metadata?.webchat_session_id) {
    channels.push("webchat");
  }
  
  // Facebook
  if (contact.metadata?.facebook_psid || contact.metadata?.fb_id) {
    channels.push("facebook");
  }
  
  // Instagram  
  if (contact.metadata?.instagram_id || contact.metadata?.igsid || contact.metadata?.ig_user_id) {
    channels.push("instagram");
  }
  
  // SMS/Twilio
  if (contact.metadata?.twilio_sid || contact.metadata?.sms_enabled) {
    channels.push("sms");
  }
  
  return channels;
};
```

Adicionar badge para SMS e WABA:
```typescript
sms: { emoji: "💬", bg: "bg-teal-500/10", text: "text-teal-600", border: "border-teal-500/20" },
waba: { emoji: "📲", bg: "bg-green-600/10", text: "text-green-700", border: "border-green-600/20" },
```

---

### FASE 5: Melhorar Teste de Conexão de Canais

Atualizar `ChannelCard.tsx` para salvar status após teste:

```typescript
const testConnection = async () => {
  setTesting(true);
  try {
    // ... código de teste existente ...
    
    // NOVO: Atualizar status no banco após sucesso
    await supabase
      .from("channels")
      .update({ status: "active" })
      .eq("id", channel.id);
    
    setConnectionStatus('connected');
    toast({
      title: "Conexão bem-sucedida!",
      description: "O canal está ativo e funcionando.",
    });
  } catch (error) {
    // Atualizar status para inactive em caso de falha
    await supabase
      .from("channels")
      .update({ status: "inactive" })
      .eq("id", channel.id);
    
    setConnectionStatus('failed');
    toast({
      title: "Falha na conexão",
      description: error.message,
      variant: "destructive",
    });
  } finally {
    setTesting(false);
  }
};
```

---

## Arquivos a Modificar

| Arquivo | Mudanças |
|---------|----------|
| **Migração SQL** | Corrigir RLS de queues, channel_menus, menu_items, crm_columns, crm_leads |
| `src/pages/CRM.tsx` | Usar useTenantAccess, remover estados duplicados |
| `src/pages/TicketsImproved.tsx` | Remover loadTickets() após envio de mensagem |
| `src/components/contacts/ContactList.tsx` | Expandir getCompatibleChannels com SMS/WABA |
| `src/components/channels/ChannelCard.tsx` | Salvar status no banco após teste de conexão |

---

## Resultado Esperado

1. **Menus & Roteamento**: Criação e edição funcionando para Super Admin e Tenant Admin
2. **Filas de Atendimento**: Criação sem erros RLS
3. **CRM Kanban**: Colunas e leads criados sem erro de tenant
4. **Tickets no CRM**: Aparecem automaticamente (quando há colunas)
5. **Chat Estável**: Histórico persiste após enviar mensagem
6. **Canais Detectados**: Todos os canais (incluindo SMS/WABA) mostrados corretamente
7. **Status de Conexão**: Salvo no banco e refletido na UI

---

## Detalhes Técnicos

### Por que as políticas RLS atuais falham?

O problema está na diferença entre `USING` e `WITH CHECK`:

- **USING**: Avaliado em SELECT, UPDATE (linhas existentes), DELETE
- **WITH CHECK**: Avaliado em INSERT e UPDATE (novas linhas)

Quando uma política `FOR ALL` tem apenas `USING`, o PostgreSQL usa o mesmo expression para `WITH CHECK`. Mas a expressão atual:

```sql
has_tenant_access(auth.uid(), channels.tenant_id)
```

Falha para Super Admin porque `has_tenant_access` verifica:
```sql
SELECT EXISTS (
  SELECT 1 FROM user_roles ur
  WHERE ur.user_id = _user_id AND ur.tenant_id = _tenant_id
) OR has_role(_user_id, 'super_admin')
```

O `OR has_role('super_admin')` só funciona quando NÃO há subconsulta na cláusula. A estrutura complexa da política atual faz com que a verificação `has_role('super_admin')` não seja alcançada corretamente no contexto de INSERT.

A solução é criar **políticas separadas** onde Super Admin tem sua própria política que SEMPRE passa, independente de joins com outras tabelas.
