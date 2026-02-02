
# OmniFlow v8.9.0 - Correção Definitiva de Autenticação + Design Nativo + APIs Atualizadas

## Diagnóstico Completo

### 1. Problema de Logout Automático (CRÍTICO)

**Causa Raiz Identificada:**
O problema está em múltiplos lugares que causam conflito:

1. **useAuth.tsx - Race Condition**: O `onAuthStateChange` está chamando `fetchProfile` com `setTimeout(100)` que pode falhar e disparar logout inadvertidamente quando as queries do profile/roles retornam erro (RLS blocks, etc.)

2. **AuthGuard.tsx - Verificações Agressivas**: 
   - A cada mudança de rota, `checkedRef` é resetado e novas verificações de subscription são feitas
   - Se qualquer query falhar (tenants, invoices), pode redirecionar para `/auth` ou `/payment-required`
   - O estado `checking` causa re-renderização excessiva

3. **localStorage.clear() no signOut**: Quando acontece qualquer erro, o sistema limpa todo o localStorage, incluindo tokens de sessão válidos, causando logout

4. **Múltiplos botões de signOut em várias páginas**: Existem 18+ arquivos com lógica de signOut duplicada, sem controle centralizado

### 2. Design Atual vs Design Nativo

**Problemas:**
- Layout básico sem hierarquia visual clara
- Sidebar sem animações suaves
- Falta de indicadores de loading consistentes
- Cards sem profundidade/elevação adequada
- Ausência de transições entre páginas

### 3. APIs Desatualizadas

**Edge Functions com versões antigas:**
- `telegram-webhook`: Deno 0.168.0 + Supabase-JS 2.7.1
- `init-checkout`: Deno 0.168.0 + Supabase-JS 2.7.1
- `stripe-webhook`: Deno 0.168.0
- `mercadopago-webhook`: Deno 0.168.0

---

## Plano de Implementação

### FASE 1: Correção Definitiva de Autenticação (Prioridade Máxima)

#### 1.1 Reescrever useAuth.tsx
```typescript
// Mudanças principais:
1. Manter sessão em ref para evitar re-renders desnecessários
2. Nunca fazer logout automático por erro de fetch
3. Separar lógica de refresh de token
4. Adicionar retry logic para fetchProfile
5. Nunca limpar localStorage exceto em logout explícito
6. Adicionar flag `isAuthenticating` para evitar race conditions
```

#### 1.2 Simplificar AuthGuard.tsx
```typescript
// Mudanças principais:
1. Remover verificação de subscription do AuthGuard (mover para página específica)
2. Usar useMemo para evitar re-cálculos
3. Remover checkedRef que causa inconsistências
4. Adicionar cache de verificações por sessão
5. Não redirecionar em caso de erro de fetch
```

#### 1.3 Criar SessionManager centralizado
```typescript
// Novo componente que gerencia:
1. Refresh automático de token antes de expirar
2. Detectar inatividade sem forçar logout
3. Sincronizar estado entre abas
4. Persistir estado de forma segura
```

### FASE 2: Design Nativo (App-like)

#### 2.1 Atualizar index.css
```css
/* Adicionar:
1. Variáveis para safe-area-inset (mobile)
2. Transições suaves globais
3. Skeleton loading padrão
4. Focus states acessíveis
5. Backdrop-blur para overlays
6. Animações de entrada/saída
*/
```

#### 2.2 Melhorar AppLayout.tsx
```typescript
// Adicionar:
1. Animação de transição entre páginas
2. Safe area para dispositivos móveis
3. Pull-to-refresh gesture
4. Skeleton loading global
5. Toast notifications posicionados
```

#### 2.3 Redesenhar AppSidebar.tsx
```typescript
// Melhorias:
1. Animação suave de collapse/expand
2. Indicador de item ativo animado
3. Agrupamento visual melhorado
4. Mobile drawer com gestos
5. Hover effects elegantes
6. Tooltips quando colapsado
```

### FASE 3: Atualizar APIs de Comunicação

#### 3.1 telegram-webhook/index.ts
- Atualizar para Deno 0.208.0 + Supabase-JS 2.74.0
- Adicionar retry logic
- Melhorar handling de erros

#### 3.2 Outros webhooks
- Padronizar todas as Edge Functions
- Usar `_shared/api-utils.ts` consistentemente

### FASE 4: Atualizar APIs de Pagamento

#### 4.1 init-checkout/index.ts
- Atualizar versões
- Melhorar handling de erros por gateway

#### 4.2 stripe-webhook/index.ts
- Atualizar para Deno 0.208.0

#### 4.3 mercadopago-webhook/index.ts
- Atualizar imports
- Melhorar verificação de assinatura

---

## Arquivos a Modificar

| Arquivo | Mudança |
|---------|---------|
| `src/hooks/useAuth.tsx` | Reescrever com proteção contra logout |
| `src/components/AuthGuard.tsx` | Simplificar e remover verificações agressivas |
| `src/components/layout/AppLayout.tsx` | Adicionar design nativo |
| `src/components/layout/AppSidebar.tsx` | Redesenhar com animações |
| `src/index.css` | Adicionar estilos nativos |
| `supabase/functions/telegram-webhook/index.ts` | Atualizar versões |
| `supabase/functions/init-checkout/index.ts` | Atualizar versões |
| `supabase/functions/stripe-webhook/index.ts` | Atualizar versões |
| `supabase/functions/mercadopago-webhook/index.ts` | Atualizar versões |

---

## Detalhes Técnicos

### useAuth.tsx - Nova Implementação

```typescript
// Princípios:
1. Nunca chamar signOut() automaticamente por erro
2. Usar AbortController para cancelar fetches em desmonte
3. Retry com exponential backoff para fetchProfile
4. Separar estados: isLoading, isAuthenticating, isRefreshing
5. Manter última sessão válida em ref mesmo se fetch falhar
6. Só limpar localStorage em signOut explícito pelo usuário
```

### AuthGuard.tsx - Nova Implementação

```typescript
// Princípios:
1. Apenas verificar autenticação, não subscription
2. Cache verificações por 5 minutos
3. Em caso de erro, assumir acesso permitido (fail-open)
4. Usar Suspense para loading
5. Não resetar estado em mudança de rota
```

### AppSidebar.tsx - Melhorias de Design

```typescript
// Adições:
1. Framer Motion para animações
2. Drawer para mobile com gestos
3. Glassmorphism effect
4. Active indicator pill animado
5. Notification badges
6. User avatar e quick actions
```

---

## Resultado Esperado

1. **Autenticação Estável**: Usuário permanece logado indefinidamente até fazer logout explícito
2. **Design Nativo**: Interface com aparência de app nativo (iOS/Android)
3. **APIs Atualizadas**: Todas as Edge Functions usando versões mais recentes
4. **Zero Erros**: Sistema robusto com tratamento de erros adequado
5. **Performance**: Menos re-renders e verificações desnecessárias
