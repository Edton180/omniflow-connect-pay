
# OmniFlow v8.10.0 - Ordem de Servico, Funil de Vendas, Feature Gating e Fix Instagram

## Diagnostico

### BUG CRITICO: Instagram webhook duplica variavel (build error)
- Linha 764-765 de `facebook-webhook/index.ts`: `const { withinBusinessHours } = evaluateBusinessHours(channel);` esta declarado DUAS VEZES, causando erro de build `SyntaxError: Identifier 'withinBusinessHours' has already been declared`
- Isso impede o funcionamento do canal Instagram por completo

### Falta de features no sistema
- Nao existe modulo de Ordem de Servico (service orders)
- Nao existe funil de vendas estruturado (CRM atual e basico, sem etapas de venda)
- Nao existe integracao com Google Calendar
- O sistema de planos nao tem feature gating (quais funcoes cada plano libera)

---

## Plano de Implementacao

### Fase 1: Fix Instagram webhook (prioridade maxima)

Corrigir `supabase/functions/facebook-webhook/index.ts`:
- Remover a linha 764 duplicada (`const { withinBusinessHours } = evaluateBusinessHours(channel);`)
- Manter apenas a linha 765 com indentacao correta
- Deploy imediato apos correcao

### Fase 2: Feature Gating nos Planos de Assinatura

**Migracao SQL**: Adicionar coluna `allowed_modules` (jsonb) na tabela `plans` e `tenant_feature_overrides` (nova tabela) para personalizacao por empresa.

```text
plans.features (jsonb) -> expandir com:
{
  "modules": {
    "tickets": true,
    "crm": true,
    "service_orders": true,
    "sales_funnel": true,
    "calendar": true,
    "broadcast": true,
    "chatbot": true,
    "internal_chat": true,
    "analytics": true,
    "contacts": true,
    "queues": true
  },
  "limits": {
    "max_users": 10,
    "max_tickets": 500,
    "max_channels": 5
  }
}
```

Nova tabela `tenant_feature_overrides`:
- `id`, `tenant_id`, `feature_key`, `enabled` (boolean), `created_by`, timestamps
- Permite Super Admin habilitar/desabilitar funcoes especificas por empresa (planos personalizados)
- RLS: super_admin full access, tenant_admin pode ler apenas do proprio tenant

**Frontend - PlanDialog**: Adicionar secao de checkboxes para modulos do sistema no dialog de criacao/edicao de plano. Super Admin marca quais funcoes o plano inclui.

**Frontend - TenantDialog**: Adicionar aba "Funcoes" onde Super Admin pode habilitar/desabilitar funcoes especificas para uma empresa, independente do plano.

**Hook `useFeatureAccess`**: Novo hook que verifica se o tenant atual tem acesso a um modulo especifico. Consulta: plano do tenant + overrides. Usado pelo sidebar e pelas paginas para esconder/bloquear funcoes nao contratadas.

### Fase 3: Ordem de Servico (Service Orders)

**Migracao SQL**: Nova tabela `service_orders`:
- `id`, `tenant_id`, `contact_id`, `ticket_id` (opcional), `assigned_to`, `title`, `description`, `status` (open/in_progress/completed/cancelled), `priority`, `due_date`, `completed_at`, `total_value`, `notes`, `metadata` (jsonb), timestamps
- RLS por tenant_access

Nova tabela `service_order_items`:
- `id`, `service_order_id`, `description`, `quantity`, `unit_price`, `total`, timestamps

**Frontend - ServiceOrders.tsx**: Pagina com listagem, filtros, criacao e edicao de OS. Cards com status, prioridade, valor, responsavel. Dialog de criacao com campos do cliente, descricao do servico, itens, valor.

**Frontend - ServiceOrderDetail.tsx**: Detalhe da OS com timeline, itens, valor total, historico de status, impressao/PDF.

Navegacao: Adicionado ao sidebar para tenant_admin e agent.

### Fase 4: Funil de Vendas (Sales Funnel)

**Migracao SQL**: Nova tabela `sales_funnel_stages`:
- `id`, `tenant_id`, `name`, `position`, `color`, `is_active`, timestamps

Nova tabela `sales_opportunities`:
- `id`, `tenant_id`, `stage_id`, `contact_id`, `title`, `value`, `probability`, `expected_close_date`, `assigned_to`, `status` (open/won/lost), `notes`, `metadata`, timestamps

**Frontend - SalesFunnel.tsx**: Kanban board profissional com:
- Colunas por estagio (Prospeccao, Qualificacao, Proposta, Negociacao, Fechamento)
- Cards de oportunidades com valor, contato, probabilidade
- Drag and drop entre estagios
- Filtros por responsavel, periodo, valor
- Metricas no topo (total pipeline, taxa conversao, valor medio)

Navegacao: Item no sidebar para tenant_admin e agent.

### Fase 5: Integracao Google Calendar

**Arquitetura**: Usar Google OAuth (ja suportado pelo sistema de auth) para acessar a Calendar API. Armazenar tokens de acesso no banco por usuario.

**Migracao SQL**: Nova tabela `calendar_integrations`:
- `id`, `user_id`, `tenant_id`, `google_refresh_token_encrypted`, `calendar_id`, `sync_enabled`, timestamps

Nova tabela `appointments`:
- `id`, `tenant_id`, `contact_id`, `user_id`, `title`, `description`, `start_time`, `end_time`, `location`, `google_event_id`, `status` (scheduled/completed/cancelled), `metadata`, timestamps

**Edge Function `google-calendar-sync`**: Sincroniza agendamentos entre o OmniFlow e o Google Calendar. Cria/atualiza/cancela eventos.

**Frontend - Calendar.tsx**: Pagina com visualizacao semanal/mensal de compromissos. Criacao de agendamento vinculado a contato. Status de sincronizacao com Google.

Navegacao: Item no sidebar.

### Fase 6: Deploy e Validacao

- Deploy do facebook-webhook corrigido (Instagram fix)
- Deploy de novas edge functions (google-calendar-sync)
- Validacao de feature gating no sidebar
- Verificacao de RLS em todas as novas tabelas

---

## Arquivos a Criar/Modificar

| Arquivo | Acao |
|---------|------|
| `supabase/functions/facebook-webhook/index.ts` | Fix duplicacao Instagram |
| Nova migracao SQL | Tabelas: service_orders, service_order_items, sales_funnel_stages, sales_opportunities, calendar_integrations, appointments, tenant_feature_overrides + expansao plans.features |
| `src/hooks/useFeatureAccess.tsx` | Novo hook de feature gating |
| `src/pages/ServiceOrders.tsx` | Novo - listagem de OS |
| `src/pages/ServiceOrderDetail.tsx` | Novo - detalhe da OS |
| `src/pages/SalesFunnel.tsx` | Novo - kanban funil de vendas |
| `src/pages/Calendar.tsx` | Novo - agenda integrada |
| `src/components/plans/PlanDialog.tsx` | Expandir com modulos |
| `src/components/admin/TenantDialog.tsx` | Aba de funcoes por empresa |
| `src/components/layout/AppSidebar.tsx` | Novos itens de nav + feature gating |
| `src/App.tsx` | Novas rotas |
| `supabase/functions/google-calendar-sync/index.ts` | Novo - sync com Google Calendar |

## Sequencia de Execucao

1. Fix Instagram (remover linha duplicada + deploy)
2. Migracao SQL (todas as novas tabelas de uma vez)
3. Hook useFeatureAccess
4. Feature gating no PlanDialog + TenantDialog
5. Ordem de Servico (paginas + componentes)
6. Funil de Vendas (paginas + componentes)
7. Agenda Google Calendar (paginas + edge function)
8. Sidebar + rotas atualizados
9. Deploy final de todas as functions

## Resultado Esperado

- Instagram funciona com menu routing (bug de variavel duplicada corrigido)
- Super Admin controla quais funcoes cada plano de assinatura libera
- Super Admin pode personalizar funcoes por empresa individual
- Modulo de Ordem de Servico profissional com itens, valores e impressao
- Funil de Vendas com kanban, estagios e metricas
- Agenda integrada com Google Calendar
- Sidebar exibe apenas funcoes liberadas pelo plano do tenant
