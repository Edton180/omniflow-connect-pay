
# Plano de Correção OmniFlow v8.9.1 - Correção Crítica

## Problemas Identificados

### 1. Super Admin Sem Role (CRÍTICO)
O usuário `admin@admin.com` (ID: `020100a6-7dbb-4e65-aa8a-fb773565eac2`) não possui nenhum registro na tabela `user_roles`. Isso acontece porque o trigger `ensure_first_user_is_super_admin` só funciona para NOVOS usuários criados após a migration, mas o usuário existente não recebeu a role.

**Resultado**: O sistema não reconhece o usuário como super_admin, não exibindo as funções administrativas.

### 2. Botão "Sair" Não Funciona
O `signOut` no `useAuth.tsx` está com problema de fluxo:
- Chama `await supabase.auth.signOut()` mas o estado já foi limpo antes
- O `window.location.href = '/auth'` pode ser interrompido por re-renders
- Possível race condition entre estados React e navegação

### 3. Sistema Travando e Demorando Carregar
- Páginas como `BroadcastMessages` verificam `tenantId` e redirecionam super_admin sem tenant para dashboard
- Múltiplas queries simultâneas sem tratamento adequado de loading
- AuthGuard resetando `isReady` em cada mudança de rota (linha 84-89)

### 4. Sobreposição de Elementos (Layout Mobile)
Nas screenshots, o botão do menu mobile está sobrepondo o título "Painel de Controle". Isso é causado por:
- O botão de menu fixo (`fixed top-4 left-4`) sobrepondo o conteúdo
- Falta de padding-left no container principal para dispositivos móveis

---

## Plano de Implementação

### FASE 1: Correção do Super Admin (Migração SQL)

**Ação**: Inserir manualmente a role `super_admin` para o usuário existente.

```sql
-- Inserir super_admin role para o usuário admin existente
INSERT INTO public.user_roles (user_id, tenant_id, role)
SELECT 
  '020100a6-7dbb-4e65-aa8a-fb773565eac2',
  NULL,
  'super_admin'
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_roles 
  WHERE user_id = '020100a6-7dbb-4e65-aa8a-fb773565eac2' 
  AND role = 'super_admin'
);
```

### FASE 2: Correção do Logout (useAuth.tsx)

**Problema**: O `signOut` atual mistura limpeza de estado com navegação, causando race conditions.

**Correção**:
1. Primeiro chamar `supabase.auth.signOut()`
2. Usar `window.location.replace('/auth')` em vez de `window.location.href`
3. Adicionar flag para evitar múltiplos cliques
4. Não limpar estados manualmente antes do signOut

### FASE 3: Correção do AuthGuard (AuthGuard.tsx)

**Problema**: O `setIsReady(false)` na linha 84-89 causa re-verificações desnecessárias.

**Correção**:
1. Remover o reset de `isReady` em mudança de rota
2. Usar `useMemo` para calcular estados derivados
3. Simplificar a lógica de verificação

### FASE 4: Correção do Layout Mobile (AppLayout.tsx)

**Problema**: Botão de menu sobrepõe o conteúdo.

**Correção**:
1. Adicionar `pt-16` ou `pt-[72px]` no container principal para mobile
2. Ajustar o z-index do header da sidebar
3. Usar safe-area-insets corretamente

### FASE 5: Otimização de Páginas Lentas

**Problema**: Páginas fazem muitas queries simultâneas.

**Correção**:
1. Adicionar loading states adequados
2. Usar Suspense e lazy loading
3. Otimizar queries com cache do React Query

---

## Arquivos a Modificar

| Arquivo | Mudança |
|---------|---------|
| Migração SQL | Inserir role super_admin para usuário existente |
| `src/hooks/useAuth.tsx` | Corrigir função signOut |
| `src/components/AuthGuard.tsx` | Remover reset de isReady em mudança de rota |
| `src/components/layout/AppLayout.tsx` | Adicionar padding-top para mobile |
| `src/components/layout/AppSidebar.tsx` | Ajustar z-index do botão de menu |
| `src/pages/Dashboard.tsx` | Verificar fluxo de loading |

---

## Detalhes Técnicos

### useAuth.tsx - Nova Função signOut

```typescript
const signOut = useCallback(async () => {
  try {
    // Sign out from Supabase FIRST
    await supabase.auth.signOut();
    
    // Clear session cache
    try {
      localStorage.removeItem(SESSION_CACHE_KEY);
    } catch (e) {}
    
    // Force full page reload to /auth
    window.location.replace('/auth');
  } catch (error) {
    logger.error('Error signing out:', error);
    // Force redirect anyway
    window.location.replace('/auth');
  }
}, []);
```

### AuthGuard.tsx - Remover Reset Problemático

```typescript
// REMOVER este useEffect:
// useEffect(() => {
//   if (!isPublicPath) {
//     setIsReady(false);
//   }
// }, [location.pathname, isPublicPath]);
```

### AppLayout.tsx - Padding Mobile

```tsx
<main className="flex-1 overflow-y-auto pt-16 md:pt-0">
  {/* conteúdo */}
</main>
```

---

## Resultado Esperado

1. **Super Admin Funcional**: Usuário `admin@admin.com` terá role `super_admin` e verá todas as funções administrativas
2. **Logout Funcionando**: Botão "Sair" deslogará corretamente e redirecionará para `/auth`
3. **Sistema Mais Rápido**: Menos re-renders e verificações redundantes
4. **Layout Mobile Correto**: Sem sobreposição de elementos

---

## Atualização de Documentação

Atualizar os seguintes documentos:
- `CHANGELOG.md` - Adicionar v8.9.1 com correções
- `TROUBLESHOOTING.md` - Adicionar seção sobre problemas de super_admin
- `SUPER_ADMIN_SETUP.md` - Atualizar instruções para recuperação de conta
