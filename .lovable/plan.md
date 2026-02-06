
# OmniFlow v8.9.3 - Correção Crítica de Erros e Melhorias Abrangentes

## Diagnóstico Completo

Após análise detalhada do código, banco de dados e políticas RLS, identifiquei os seguintes problemas:

---

## PROBLEMA 1: Templates WhatsApp Não Abre

**Causa**: A página `WhatsAppTemplates.tsx` usa `profile?.tenant_id` para buscar canais (linha 112-125), mas o Super Admin não tem `tenant_id` no profile - ele tem `tenant_id: null`.

**Solução**: Implementar o hook `useTenantAccess` para permitir que o Super Admin selecione um tenant antes de gerenciar templates.

---

## PROBLEMA 2: WebChat Não Funciona

**Causas**:
1. A função `loadTenantInfo` em `WebChatSetup.tsx` busca apenas `user_roles.tenant_id` (linha 41-46), que é null para super_admin
2. Se `tenantId` é null, o embed code não é gerado e as configurações não são carregadas

**Solução**: Adicionar seletor de tenant para Super Admin, similar ao CRM.

---

## PROBLEMA 3: Disparo em Massa e Menus Bloqueados

**Causa**: `BroadcastMessages.tsx` verifica `profile?.tenant_id` (linha 111-129) e redireciona para dashboard se não encontrar tenant. O mesmo ocorre em outras páginas.

**Solução**: Usar `useTenantAccess` hook consistentemente em todas as páginas que requerem tenant_id.

---

## PROBLEMA 4: Menu Lateral Piscando/Travando

**Causa**: O `AppSidebar.tsx` usa `AnimatePresence` com `layoutId="activeIndicator"` que causa re-renders excessivos quando há mudança de rota rápida.

**Solução**: 
- Remover `layoutId` do indicador ativo
- Simplificar animações
- Adicionar `key` estável nos NavLinks

---

## PROBLEMA 5: Visualizações de Tickets Não Atualizadas

**Causa**: Os componentes `TicketKanban.tsx` e `TicketList.tsx` verificam `userRole?.tenant_id` e retornam se for null (linhas 63-69 do Kanban).

**Solução**: 
- Implementar `useTenantAccess` para permitir seleção de tenant
- Usar o novo `TicketCard.tsx` criado anteriormente

---

## PROBLEMA 6: Disparo em Massa Limitado a Alguns Canais

**Causa**: `BroadcastMessages.tsx` linha 176-186 filtra apenas canais `telegram`, `whatsapp`, `waba`.

**Solução**: Incluir todos os canais suportados: `webchat`, `facebook`, `instagram`, `email`.

---

## PROBLEMA 7: Erro "Não Associado a Empresa" Após Associação

**Causa**: O hook `useTenantAccess` busca `tenant_id` de `roles`, mas muitas páginas buscam direto do `profile.tenant_id` que pode estar desatualizado.

**Análise do `has_tenant_access`**:
```sql
SELECT EXISTS (
  SELECT 1 FROM user_roles ur
  WHERE ur.user_id = _user_id AND ur.tenant_id = _tenant_id
) OR has_role(_user_id, 'super_admin')
```

O problema: quando `_tenant_id` é NULL, a função verifica se existe user_role com tenant_id = NULL, que não existe para usuários normais.

**Solução**: As páginas devem usar o `useTenantAccess` hook que já trata corretamente o acesso.

---

## PROBLEMA 8: Não Consigo Criar Filas

**Causa**: `QueueDialog.tsx` usa `profile?.tenant_id` (linha 63), que é null para Super Admin.

**Solução**: Adicionar seletor de tenant para Super Admin no QueueDialog.

---

## PROBLEMA 9: Menus & Roteamento Não Funciona

**Causa**: A tabela `channel_menus` tem políticas RLS que usam:
```sql
channel_id IN (
  SELECT id FROM channels 
  WHERE has_tenant_access(auth.uid(), tenant_id)...
)
```
Isso funciona, mas se `selectedMenu` não carregar, o componente não mostra erro claro.

**Solução**: Adicionar tratamento de erro melhor e verificar se o canal existe antes de criar menus.

---

## PROBLEMA 10: Canais Aparecem Desconectados

**Causa**: O status "connected" é determinado por `channel.status === "active"`. Quando um canal é criado, o status inicial é "inactive".

**Solução**: 
- Criar função de verificação de conexão para cada tipo de canal
- Atualizar status automaticamente após teste de conexão bem-sucedido

---

## PROBLEMA 11: Logout Às Vezes Não Funciona

**Causa**: O `signOut` atual pode ter race conditions entre limpar estados e redirecionar.

**Análise do código atual**:
```typescript
const signOut = useCallback(async () => {
  try {
    await supabase.auth.signOut();
    localStorage.removeItem(SESSION_CACHE_KEY);
    window.location.replace('/auth');
  } catch (error) {
    window.location.replace('/auth');
  }
}, []);
```

**Solução**: Adicionar um pequeno delay antes do redirect e garantir que o signOut não seja chamado múltiplas vezes.

---

## PROBLEMA 12: Importação de Contatos com Canais

**Causa**: O `ContactImportDialog.tsx` criado anteriormente não identifica canais compatíveis.

**Solução**: Ao importar, verificar:
- Se tem `phone` → compatível com WhatsApp, Twilio, Telegram (se tiver chat_id)
- Se tem `email` → compatível com Email
- Se tem `metadata.webchat_session_id` → compatível com WebChat
- Se tem `metadata.telegram_chat_id` → compatível com Telegram
- Se tem `metadata.facebook_psid` → compatível com Facebook/Instagram

---

## Plano de Implementação

### FASE 1: Correção de Acesso do Super Admin (CRÍTICO)

**1.1 Atualizar `useTenantAccess.tsx`**
- Adicionar lógica mais robusta para Super Admin
- Garantir que sempre retorne um tenant válido selecionável

**1.2 Aplicar hook em páginas críticas:**
- `WhatsAppTemplates.tsx`
- `WebChatSetup.tsx`
- `BroadcastMessages.tsx`
- `Queues.tsx` / `QueueDialog.tsx`
- `TicketKanban.tsx`
- `TicketsImproved.tsx`

### FASE 2: Correção do Menu Lateral

**2.1 Simplificar `AppSidebar.tsx`**
- Remover `layoutId` que causa conflitos
- Usar `key` baseada em `pathname` ao invés de animação complexa
- Reduzir número de `AnimatePresence` aninhados

### FASE 3: Expandir Disparo em Massa

**3.1 Atualizar `BroadcastMessages.tsx`**
- Incluir todos os canais na query de canais
- Adicionar edge functions de envio para cada canal
- Melhorar filtro de contatos por canal compatível

### FASE 4: Corrigir Status de Conexão de Canais

**4.1 Criar função de teste de conexão por tipo**
- Telegram: Verificar bot token via getMe
- WhatsApp: Verificar phone_number_id válido
- Facebook/Instagram: Verificar access_token
- WebChat: Sempre ativo se configurado

**4.2 Atualizar status após configuração**

### FASE 5: Melhorar Logout

**5.1 Adicionar proteção contra múltiplos cliques**
**5.2 Garantir limpeza completa antes de redirect**

### FASE 6: Contatos com Canais Compatíveis

**6.1 Atualizar `ContactImportDialog.tsx`**
- Detectar canais durante importação
- Mostrar badges de canais no `ContactList.tsx`

---

## Arquivos a Modificar

| Arquivo | Mudanças |
|---------|----------|
| `src/hooks/useTenantAccess.tsx` | Melhorar lógica de seleção para Super Admin |
| `src/pages/WhatsAppTemplates.tsx` | Usar useTenantAccess |
| `src/pages/WebChatSetup.tsx` | Usar useTenantAccess |
| `src/pages/BroadcastMessages.tsx` | Usar useTenantAccess + expandir canais |
| `src/pages/Queues.tsx` | Usar useTenantAccess |
| `src/components/queues/QueueDialog.tsx` | Adicionar seletor de tenant |
| `src/pages/TicketKanban.tsx` | Usar useTenantAccess |
| `src/pages/TicketsImproved.tsx` | Usar useTenantAccess |
| `src/components/layout/AppSidebar.tsx` | Simplificar animações |
| `src/hooks/useAuth.tsx` | Melhorar signOut |
| `src/components/contacts/ContactList.tsx` | Mostrar canais compatíveis |
| `src/components/contacts/ContactImportDialog.tsx` | Detectar canais na importação |
| `src/components/channels/ChannelCard.tsx` | Adicionar teste de conexão |

---

## Resultado Esperado

1. **Super Admin acessa TUDO**: Todas as páginas funcionam com seletor de tenant
2. **Templates WhatsApp**: Abre e funciona corretamente
3. **WebChat**: Configuração funcional com embed code
4. **Disparo em Massa**: Todos os canais disponíveis
5. **Menu Lateral**: Sem travamentos ou piscadas
6. **Tickets**: Todas as visualizações funcionando
7. **Filas**: Criação e edição funcionando
8. **Menus de Canal**: Configuração funcionando
9. **Canais**: Status de conexão correto
10. **Logout**: Sempre funciona na primeira tentativa
11. **Contatos**: Mostram canais compatíveis para iniciar conversa

---

## Detalhes Técnicos

### Hook useTenantAccess Melhorado

```typescript
export function useTenantAccess(): TenantAccessState {
  // Se Super Admin sem tenant específico selecionado
  // - Carregar lista de tenants
  // - Permitir seleção
  // - Manter seleção em localStorage
  
  // Se usuário normal
  // - Usar tenant_id da role
  // - Não mostrar seletor
}
```

### Padrão de Uso nas Páginas

```typescript
const { tenantId, tenants, isSuperAdmin, setSelectedTenantId } = useTenantAccess();

// Renderizar seletor de tenant se Super Admin
{isSuperAdmin && tenants.length > 0 && (
  <TenantSelector 
    tenants={tenants} 
    value={tenantId} 
    onChange={setSelectedTenantId} 
  />
)}

// Usar tenantId nas queries
const { data } = useQuery({
  queryKey: ["data", tenantId],
  queryFn: () => fetchData(tenantId),
  enabled: !!tenantId,
});
```

### Sidebar Simplificado

```typescript
// Remover layoutId e simplificar
<NavLink to={item.href} className={cn(...)}>
  {isActive && (
    <div className="absolute inset-0 bg-white/20 rounded-xl" />
  )}
  <item.icon className="h-5 w-5" />
  {!collapsed && <span>{t(item.titleKey)}</span>}
</NavLink>
```
