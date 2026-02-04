
# OmniFlow v8.9.2 - Correções e Melhorias Abrangentes

## Visão Geral

Este plano aborda 7 áreas críticas de melhoria para garantir estabilidade total após resets, fluidez do sistema, e atualizações de APIs.

---

## FASE 1: Correção do Sistema de Reset e Primeiro Usuário Super Admin

### Problema Atual
A função `ensure_first_user_is_super_admin` funciona corretamente para novos usuários, mas há inconsistências após reset:
1. A função trigger só dispara quando um `profile` é criado
2. Se o perfil é criado antes da tabela `user_roles` estar limpa, pode falhar
3. O hook `useAuth.tsx` já implementa lógica de fallback, mas pode ter race conditions

### Solução

**1.1 Criar nova Edge Function `signup-user` robusta**

Criar uma Edge Function dedicada para registro que garanta:
- Criação atômica de auth user + profile + role
- Verificação explícita de super_admin existente
- Tratamento de erros sem corromper dados

```typescript
// supabase/functions/signup-user/index.ts
- Receber email, password, full_name
- Verificar se existe super_admin em user_roles
- Criar usuário via supabase.auth.admin.createUser
- Criar profile
- Se não houver super_admin, atribuir role super_admin
- Retornar sucesso com indicação de role
```

**1.2 Melhorar função SQL existente**

Adicionar verificações extras para evitar conflitos:

```sql
CREATE OR REPLACE FUNCTION public.ensure_first_user_is_super_admin()
RETURNS TRIGGER AS $$
DECLARE
  super_admin_exists BOOLEAN;
  role_already_assigned BOOLEAN;
BEGIN
  -- Verificar se este usuário já tem alguma role
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = NEW.id
  ) INTO role_already_assigned;
  
  IF role_already_assigned THEN
    RETURN NEW;
  END IF;

  -- Verificar se já existe algum super_admin
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE role = 'super_admin'
  ) INTO super_admin_exists;
  
  -- Se não existe super_admin, fazer este o primeiro
  IF NOT super_admin_exists THEN
    INSERT INTO public.user_roles (user_id, role, tenant_id)
    VALUES (NEW.id, 'super_admin', NULL)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

**1.3 Atualizar páginas de Reset**

- `SystemReset.tsx` e `EmergencyReset.tsx`: Adicionar verificação pós-reset que confirma limpeza completa
- Garantir que após reset, o sistema esteja em "estado limpo"

---

## FASE 2: Atualização das APIs de Canais

### Edge Functions a Atualizar (Deno 0.208.0 + Supabase-JS 2.74.0)

| Edge Function | Versão Atual | Mudanças |
|--------------|--------------|----------|
| `facebook-webhook` | 0.168.0 | Atualizar imports, Graph API v24.0 |
| `send-facebook-message` | Verificar | Atualizar para Graph API v24.0 |
| `send-instagram-message` | Verificar | Atualizar para Graph API v24.0 |
| `send-telegram-message` | Verificar | Já atualizado |
| `send-telegram-media` | Verificar | Sincronizar versões |
| `webchat-webhook` | Verificar | Padronizar |
| `twilio-webhook` | Verificar | Padronizar |
| `send-twilio-message` | Verificar | Padronizar |

### Padrão de Atualização

```typescript
// Cabeçalho padrão para todas as Edge Functions
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
```

---

## FASE 3: Atualização das APIs de Pagamento (Gateways)

### Edge Functions a Atualizar

| Edge Function | Versão Atual | Status |
|--------------|--------------|--------|
| `asaas-webhook` | 0.168.0 | Atualizar para 0.208.0 |
| `paypal-webhook` | 0.168.0 | Atualizar para 0.208.0 |
| `stripe-webhook` | 0.208.0 | ✅ Já atualizado |
| `mercadopago-webhook` | 0.208.0 | ✅ Já atualizado |
| `init-checkout` | 0.208.0 | ✅ Já atualizado |
| `process-invoice-payment` | Verificar | Padronizar |

### Melhorias nos Gateways

1. **Adicionar retry logic** para falhas de rede
2. **Melhorar logs** para debugging
3. **Padronizar tratamento de erros** com mensagens claras
4. **Adicionar timeout configurável** em todas as chamadas

---

## FASE 4: Melhorar Templates WhatsApp

### Melhorias na Página `WhatsAppTemplates.tsx`

1. **Adicionar preview em tempo real** do template
2. **Validação de campos** antes de enviar
3. **Suporte a mais tipos de componentes** (catálogos, produtos)
4. **Melhorar UX com skeleton loading**
5. **Adicionar tutorial inline** sobre boas práticas

### Nova funcionalidade: Biblioteca de Templates

```typescript
// Adicionar templates prontos para copiar
const TEMPLATE_LIBRARY = [
  {
    name: "Confirmação de Pedido",
    category: "UTILITY",
    body: "Olá {{1}}! Seu pedido #{{2}} foi confirmado...",
    variables: ["nome", "numero_pedido"]
  },
  // ... mais templates
];
```

---

## FASE 5: Melhorar Landing Page Editor

### Problemas Atuais

1. Interface com muitas abas (10 abas)
2. Não há preview em tempo real
3. Campos de SEO são básicos

### Melhorias

**5.1 Reorganizar Interface**

```typescript
// Reduzir para 5 seções principais:
const SECTIONS = [
  "Conteúdo",      // Hero, Stats, Features, Benefits, Testimonials
  "CTA & Footer",  // CTA e Footer unificados
  "Cores & Estilo", // Colors e visual
  "Links",          // Social, Support, Legal
  "SEO & Meta"      // SEO unificado
];
```

**5.2 Adicionar Preview em Tempo Real**

- Split view com editor à esquerda e preview à direita
- Preview responsivo (desktop/mobile toggle)

**5.3 Upload de Imagens Direto**

- Integrar com Supabase Storage para upload de logo/hero
- Drag & drop support

---

## FASE 6: Melhorar Fluidez do Sistema

### Problemas Identificados

1. Múltiplas queries simultâneas causando lentidão
2. Re-renders desnecessários em componentes
3. Falta de loading states consistentes

### Soluções

**6.1 Otimizar Queries com React Query**

```typescript
// Adicionar staleTime e cacheTime para reduzir refetches
const { data } = useQuery({
  queryKey: ["stats"],
  queryFn: fetchStats,
  staleTime: 5 * 60 * 1000, // 5 minutos
  cacheTime: 10 * 60 * 1000, // 10 minutos
});
```

**6.2 Lazy Loading de Componentes Pesados**

```typescript
// Dashboard components
const TicketsChart = lazy(() => import("./TicketsChart"));
const ChannelStats = lazy(() => import("./ChannelStats"));

// Usar Suspense
<Suspense fallback={<ChartSkeleton />}>
  <TicketsChart />
</Suspense>
```

**6.3 Skeleton Loading Consistente**

- Padronizar skeletons em todas as páginas
- Usar os componentes já existentes em `src/components/skeletons/`

**6.4 Debounce em Inputs de Busca**

```typescript
const debouncedSearch = useDebouncedValue(searchTerm, 300);
```

---

## FASE 7: Melhorar Marca Branca (White Label)

### Melhorias na Página `Branding.tsx`

**7.1 Adicionar mais opções de personalização**

- Favicon upload
- Email templates personalizados
- Footer customizado

**7.2 Preview em tempo real**

- Mostrar como ficará o dashboard com as cores escolhidas

**7.3 Exportar/Importar configurações**

```typescript
// Permitir salvar configuração como JSON
const exportBranding = () => {
  const config = JSON.stringify(formData, null, 2);
  downloadAsFile(config, "branding-config.json");
};
```

**7.4 Integração com Landing Page**

- Sincronizar cores do branding com landing page automaticamente

---

## Arquivos a Criar/Modificar

### Novos Arquivos

| Arquivo | Descrição |
|---------|-----------|
| `supabase/functions/signup-user/index.ts` | Edge Function para registro seguro |

### Arquivos a Modificar

| Arquivo | Mudanças |
|---------|----------|
| `src/hooks/useAuth.tsx` | Usar `signup-user` edge function |
| `src/pages/Auth.tsx` | Integrar com nova edge function |
| `src/pages/WhatsAppTemplates.tsx` | Melhorar UX e adicionar preview |
| `src/pages/LandingPageEditor.tsx` | Reorganizar e adicionar preview |
| `src/pages/Branding.tsx` | Adicionar mais opções |
| `src/components/admin/SuperAdminDashboard.tsx` | Otimizar queries |
| `supabase/functions/asaas-webhook/index.ts` | Atualizar Deno 0.208.0 |
| `supabase/functions/paypal-webhook/index.ts` | Atualizar Deno 0.208.0 |
| `supabase/functions/facebook-webhook/index.ts` | Atualizar Graph API v24.0 |
| `supabase/functions/send-facebook-message/index.ts` | Atualizar Graph API v24.0 |
| `supabase/functions/send-instagram-message/index.ts` | Atualizar Graph API v24.0 |

### Documentação a Atualizar

| Arquivo | Mudanças |
|---------|----------|
| `CHANGELOG.md` | Adicionar v8.9.2 |
| `TROUBLESHOOTING.md` | Adicionar seções de reset |
| `SUPER_ADMIN_SETUP.md` | Atualizar instruções |

---

## Detalhes Técnicos

### Edge Function signup-user

```typescript
serve(async (req) => {
  // 1. Verificar se é POST
  // 2. Parse body (email, password, full_name)
  // 3. Verificar se existe super_admin
  // 4. Criar usuário com supabase.auth.admin.createUser
  // 5. Criar profile
  // 6. Se não houver super_admin, criar role
  // 7. Retornar sucesso com user_id e is_super_admin flag
});
```

### Otimização de Queries

```typescript
// SuperAdminDashboard.tsx
// Substituir Promise.all individual por uma única query agregada
const { data: stats } = await supabase.rpc('get_admin_dashboard_stats');

// Criar função SQL:
CREATE OR REPLACE FUNCTION get_admin_dashboard_stats()
RETURNS JSON AS $$
  SELECT json_build_object(
    'total_tenants', (SELECT COUNT(*) FROM tenants),
    'total_users', (SELECT COUNT(*) FROM profiles),
    'active_tickets', (SELECT COUNT(*) FROM tickets WHERE status = 'open'),
    ...
  );
$$ LANGUAGE SQL SECURITY DEFINER;
```

---

## Resultado Esperado

1. **Reset Perfeito**: Após reset, primeiro usuário é automaticamente super_admin sem erros
2. **APIs Atualizadas**: Todas as Edge Functions usando Deno 0.208.0 + Supabase-JS 2.74.0
3. **Templates WhatsApp**: Interface melhorada com preview e validação
4. **Landing Page**: Editor mais intuitivo com preview em tempo real
5. **Sistema Fluido**: Menos re-renders, loading states consistentes
6. **Marca Branca**: Mais opções de personalização com preview

---

## Ordem de Implementação

1. Criar `signup-user` Edge Function (crítico para reset)
2. Atualizar `useAuth.tsx` para usar nova function
3. Atualizar webhooks de pagamento (asaas, paypal)
4. Atualizar webhooks de canais (facebook, instagram)
5. Melhorar `WhatsAppTemplates.tsx`
6. Melhorar `LandingPageEditor.tsx`
7. Melhorar `Branding.tsx`
8. Otimizar queries do dashboard
9. Atualizar documentação
