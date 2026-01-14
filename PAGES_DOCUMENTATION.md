# 📄 OmniFlow v8.7.0 - Documentação de Páginas

Documentação completa de todas as 59 páginas e rotas do sistema OmniFlow.

---

## 📊 Visão Geral

| Categoria | Quantidade | Descrição |
|-----------|------------|-----------|
| **Públicas** | 4 | Landing page, signup, pagamento |
| **Autenticação** | 3 | Login, logout, reset |
| **Dashboard** | 8 | Métricas e relatórios |
| **Tickets** | 6 | Atendimento e chat |
| **CRM/Contatos** | 4 | Gestão de contatos e leads |
| **Canais** | 5 | Configuração de canais |
| **Configurações** | 8 | Settings do sistema |
| **Super Admin** | 14 | Administração global |
| **Financeiro** | 5 | Faturas e pagamentos |
| **Integrações** | 3 | Webhooks e n8n |

---

## 📑 Índice

1. [Páginas Públicas](#-páginas-públicas)
2. [Autenticação](#-autenticação)
3. [Dashboard e Relatórios](#-dashboard-e-relatórios)
4. [Tickets e Atendimento](#-tickets-e-atendimento)
5. [CRM e Contatos](#-crm-e-contatos)
6. [Canais de Comunicação](#-canais-de-comunicação)
7. [Configurações](#️-configurações)
8. [Administração Super Admin](#-administração-super-admin)
9. [Financeiro e Faturamento](#-financeiro-e-faturamento)
10. [Integrações](#-integrações)
11. [Níveis de Permissão](#-níveis-de-permissão)

---

## 🌐 Páginas Públicas

### `/` - Landing Page

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/LandingPage.tsx` |
| **Permissão** | Pública |
| **Função** | Página inicial com apresentação do produto |

**Componentes:**
- `Hero` - Banner principal com CTA
- `Features` - Lista de funcionalidades
- `Pricing` - Planos e preços
- `Footer` - Links e informações

**Personalizável:** Sim, via painel Super Admin (`/landing-page-editor`)

**Dados carregados:**
```typescript
// Carrega de landing_page_settings
const { data: settings } = useQuery({
  queryKey: ['landing-settings'],
  queryFn: () => supabase.from('landing_page_settings').select('*').maybeSingle()
});
```

---

### `/signup` - Registro de Conta

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Signup.tsx` |
| **Permissão** | Pública |
| **Função** | Criar nova conta no sistema |

**Fluxo de Cadastro:**

```
┌────────────────────────────────────────────────┐
│                TIPOS DE SIGNUP                  │
├────────────────────────────────────────────────┤
│                                                │
│  [Cadastro Rápido]     [Cadastro Completo]     │
│        │                       │               │
│        ▼                       ▼               │
│   Email + Senha          Email + Senha         │
│   Nome Completo          Nome Completo         │
│        │                 Nome Empresa          │
│        │                 CNPJ/CPF              │
│        ▼                       │               │
│   Role: user                   ▼               │
│        │                 Cria Tenant           │
│        │                 Role: tenant_admin    │
│        │                       │               │
│        └───────────┬───────────┘               │
│                    ▼                           │
│            Edge Function: signup-user          │
│                    │                           │
│                    ▼                           │
│     ┌──────────────────────────────┐           │
│     │ Primeiro usuário?            │           │
│     │   SIM → super_admin          │           │
│     │   NÃO → role definida acima  │           │
│     └──────────────────────────────┘           │
│                                                │
└────────────────────────────────────────────────┘
```

**Validações:**
- Email: Formato válido
- Senha: Mínimo 6 caracteres
- Nome: Mínimo 2 caracteres

---

### `/payment-required` - Pagamento Necessário

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/PaymentRequired.tsx` |
| **Permissão** | Pública |
| **Função** | Exibida quando tenant está com assinatura vencida |

**Quando exibida:**
- Assinatura expirada
- Fatura em atraso
- Plano cancelado

---

### `/manual-payment-proof/:invoiceId` - Comprovante de Pagamento

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ManualPaymentProof.tsx` |
| **Permissão** | Pública (com token) |
| **Parâmetro** | `invoiceId` - UUID da fatura |
| **Função** | Upload de comprovante de pagamento manual |

---

## 🔐 Autenticação

### `/auth` - Login

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Auth.tsx` |
| **Permissão** | Pública |
| **Função** | Tela de login do sistema |

**Métodos de Login:**
- Email/Senha
- OAuth (se configurado)

**Segurança:**
- Rate limiting
- Proteção contra brute force
- Senha mínima 6 caracteres

---

### `/force-logout` - Logout Forçado

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ForceLogout.tsx` |
| **Permissão** | Autenticado |
| **Função** | Força logout e limpa sessão |

---

### `/emergency-reset` - Reset de Emergência

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/EmergencyReset.tsx` |
| **Permissão** | Super Admin |
| **Função** | Reset de senha de emergência |

---

## 📊 Dashboard e Relatórios

### `/dashboard` - Dashboard Principal

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Dashboard.tsx` |
| **Permissão** | Autenticado |
| **Função** | Visão geral com métricas principais |

**Componentes:**

| Componente | Descrição |
|------------|-----------|
| `DashboardStats` | Cards com totais (tickets, contatos, canais) |
| `TicketsChart` | Gráfico de tickets por período |
| `ChannelStats` | Estatísticas por canal |

**Dados em Tempo Real:** Sim, via Supabase Realtime

```typescript
// Subscription para atualizações em tempo real
useEffect(() => {
  const channel = supabase
    .channel('dashboard-updates')
    .on('postgres_changes', { 
      event: '*', 
      schema: 'public', 
      table: 'tickets' 
    }, handleTicketChange)
    .subscribe();
}, []);
```

---

### `/advanced-analytics` - Análises Avançadas

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/AdvancedAnalytics.tsx` |
| **Permissão** | Tenant Admin, Manager, Super Admin |
| **Função** | Relatórios detalhados e métricas avançadas |

**Features:**
- Gráficos de tendência
- Comparativos por período
- Exportação de dados (PDF, Excel)
- Filtros avançados

---

### `/agent-reports` - Relatórios de Agentes

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/AgentReports.tsx` |
| **Permissão** | Tenant Admin, Manager, Super Admin |
| **Função** | Performance individual dos agentes |

**Métricas:**
- Tickets atendidos
- Tempo médio de resposta
- Tempo médio de resolução
- Taxa de resolução
- Avaliações recebidas (CSAT)
- Tickets por status

---

### `/evaluation-dashboard` - Dashboard de Avaliações

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/EvaluationDashboard.tsx` |
| **Permissão** | Tenant Admin, Manager |
| **Função** | Métricas de satisfação do cliente (CSAT) |

---

### `/evaluation-ranking` - Ranking de Avaliações

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/EvaluationRanking.tsx` |
| **Permissão** | Tenant Admin, Manager |
| **Função** | Ranking dos agentes por avaliação |

---

### `/export-reports` - Exportar Relatórios

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ExportReports.tsx` |
| **Permissão** | Tenant Admin, Manager |
| **Função** | Geração de relatórios em PDF/Excel |

**Tipos de Relatório:**
- Tickets por período
- Performance de agentes
- Financeiro
- Contatos e leads

---

### `/audit-logs` - Logs de Auditoria

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/AuditLogs.tsx` |
| **Permissão** | Tenant Admin, Super Admin |
| **Função** | Histórico de ações no sistema |

**Eventos Registrados:**
- Login/Logout
- CRUD de entidades
- Alterações de configuração
- Ações em tickets
- Alterações de roles

**Filtros Disponíveis:**
- Por usuário
- Por data
- Por tipo de ação
- Por entidade

---

## 🎫 Tickets e Atendimento

### `/tickets` - Lista de Tickets

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Tickets.tsx` |
| **Permissão** | Agent, Manager, Tenant Admin |
| **Função** | Lista todos os tickets do tenant |

**Features:**
- Filtros por status, prioridade, canal
- Busca por texto
- Ações em massa (bulk actions)
- Ordenação customizável
- Paginação

---

### `/tickets-improved` - Lista de Tickets (Nova)

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/TicketsImproved.tsx` |
| **Permissão** | Agent, Manager, Tenant Admin |
| **Função** | Versão melhorada da lista de tickets |

**Melhorias:**
- Performance otimizada
- UX aprimorada
- Filtros avançados
- Loading states

---

### `/ticket-kanban` - Kanban de Tickets

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/TicketKanban.tsx` |
| **Permissão** | Agent, Manager, Tenant Admin |
| **Função** | Visualização Kanban dos tickets |

**Colunas Padrão:**
1. Novo
2. Em Atendimento
3. Aguardando
4. Resolvido
5. Fechado

**Drag & Drop:** Sim

---

### `/ticket/:id` - Detalhe do Ticket

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/TicketDetail.tsx` |
| **Permissão** | Agent (próprios), Manager, Tenant Admin |
| **Parâmetro** | `id` - UUID do ticket |
| **Função** | Conversa completa do ticket |

**Features:**

| Feature | Descrição |
|---------|-----------|
| Chat em tempo real | WebSocket via Supabase Realtime |
| Envio de mídia | Imagens, áudio, documentos |
| Notas privadas | Comunicação interna |
| Sugestões de IA | Respostas sugeridas |
| Histórico | Timeline de ações |
| Transferência | Entre agentes/filas/bot |
| Quick replies | Respostas rápidas pré-definidas |

**Layout:**

```
┌──────────────────────────────────────────────────────────┐
│  ← Voltar  │  Ticket #1234  │  Status: Em Atendimento   │
├────────────────────────────────┬─────────────────────────┤
│                                │                         │
│   ┌─────────────────────────┐  │  📋 Informações        │
│   │ Mensagem do cliente     │  │  Cliente: João Silva   │
│   └─────────────────────────┘  │  Canal: WhatsApp        │
│                                │  Prioridade: Alta       │
│         ┌───────────────────┐  │  SLA: 2h restantes     │
│         │ Resposta do agente│  │                         │
│         └───────────────────┘  ├─────────────────────────┤
│                                │  🤖 Sugestões IA        │
│   ┌─────────────────────────┐  │  • "Olá, entendo..."   │
│   │ [NOTA PRIVADA]          │  │  • "Vou verificar..."  │
│   └─────────────────────────┘  │                         │
│                                ├─────────────────────────┤
├────────────────────────────────┤  📁 Arquivos            │
│ 📎 📷 🎤 📋                    │  • doc1.pdf             │
│ [Digite sua mensagem...]   ➤  │  • foto.jpg             │
└────────────────────────────────┴─────────────────────────┘
```

---

### `/view-tickets` - Visualizar Tickets (Público)

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ViewTickets.tsx` |
| **Permissão** | Público (com token) |
| **Função** | Cliente visualiza seus próprios tickets |

---

### `/internal-chat` - Chat Interno

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/InternalChat.tsx` |
| **Permissão** | Agent, Manager, Tenant Admin |
| **Função** | Comunicação entre membros da equipe |

**Features:**
- Chat 1:1
- Grupos por equipe
- Envio de arquivos
- Notificações

---

## 👥 CRM e Contatos

### `/contacts` - Lista de Contatos

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Contacts.tsx` |
| **Permissão** | Agent, Manager, Tenant Admin |
| **Função** | Gerenciamento de contatos do tenant |

**Features:**
- CRUD de contatos
- Tags/segmentação
- Histórico de interações
- Importação/Exportação (CSV, Excel)
- Notas por contato

---

### `/crm` - CRM Kanban

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/CRM.tsx` |
| **Permissão** | Manager, Tenant Admin |
| **Função** | Pipeline de vendas estilo Kanban |

**Features:**
- Colunas customizáveis
- Leads com valor estimado
- Drag & Drop
- Vinculação com tickets
- Filtros por valor, status

---

### `/broadcast-messages` - Mensagens em Massa

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/BroadcastMessages.tsx` |
| **Permissão** | Manager, Tenant Admin |
| **Função** | Envio de mensagens para múltiplos contatos |

**Canais Suportados:**
- WhatsApp (WABA, Evolution, Twilio)
- Telegram
- Email

**Features:**
- Templates de mensagem
- Segmentação por tags
- Agendamento
- Relatório de entrega

---

## 📱 Canais de Comunicação

### `/channels` - Lista de Canais

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Channels.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Gerenciamento de canais de atendimento |

**Tipos Suportados:**

| Canal | Tipo | API |
|-------|------|-----|
| WhatsApp Business | `waba` | Cloud API v24.0 |
| WhatsApp Evolution | `evolution` | Evolution API v2 |
| WhatsApp Twilio | `twilio` | Twilio API |
| Telegram | `telegram` | Bot API v7.2 |
| Instagram | `instagram` | Graph API v21.0 |
| Facebook | `facebook` | Messenger v21.0 |
| Email | `email` | SMTP |
| WebChat | `webchat` | Widget |

---

### `/channel-config/:id` - Configuração de Canal

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ChannelConfig.tsx` |
| **Permissão** | Tenant Admin |
| **Parâmetro** | `id` - UUID do canal |
| **Função** | Configurações detalhadas do canal |

**Seções:**
- Credenciais/API Keys
- Horário de funcionamento
- Mensagens automáticas
- Menu de atendimento
- Chatbot/IA

---

### `/webchat-setup` - Configuração WebChat

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/WebChatSetup.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Geração de widget de chat para sites |

**Output:** Código JavaScript para embed

```html
<script src="https://seu-omniflow.com/webchat.js"></script>
<script>
  OmniflowChat.init({
    tenantId: 'seu-tenant-id',
    channelId: 'seu-channel-id'
  });
</script>
```

---

### `/queues` - Filas de Atendimento

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Queues.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Gerenciamento de filas de atendimento |

**Features:**
- Criar/Editar filas
- Atribuir agentes
- Definir prioridades
- Configurar SLA
- Distribuição automática

---

### `/whatsapp-templates` - Templates WhatsApp

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/WhatsAppTemplates.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Gerenciamento de templates aprovados |

---

## ⚙️ Configurações

### `/settings` - Configurações Gerais

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Settings.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Configurações gerais do tenant |

**Abas:**
- Perfil da empresa
- Notificações
- Integrações
- Avaliações (CSAT)
- Secrets de pagamento

---

### `/profile` - Perfil do Usuário

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Profile.tsx` |
| **Permissão** | Autenticado |
| **Função** | Dados pessoais do usuário |

**Campos Editáveis:**
- Nome completo
- Telefone
- Avatar
- Senha

---

### `/users` - Gerenciamento de Usuários

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Users.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | CRUD de usuários do tenant |

---

### `/tenant-settings` - Configurações do Tenant

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/TenantSettings.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Configurações avançadas do tenant |

---

### `/branding` - Personalização de Marca

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Branding.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | White-label do sistema |

---

### `/theme-management` - Gerenciamento de Temas

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ThemeManagement.tsx` |
| **Permissão** | Super Admin |
| **Função** | Temas globais do sistema |

---

### `/chatbot-settings` - Configurações do Chatbot

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/ChatbotSettings.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Configuração do chatbot com IA |

**Abas:**
- Provedor de IA (OpenAI, Google, Lovable AI)
- Base de conhecimento
- Intents/Intenções
- Personalidade

---

## 👑 Administração Super Admin

### `/admin/tenants` - Gerenciar Tenants

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/components/admin/TenantManagement.tsx` |
| **Permissão** | Super Admin |
| **Função** | CRUD de tenants (empresas) |

---

### `/admin/users` - Gerenciar Todos os Usuários

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/components/admin/UserManagement.tsx` |
| **Permissão** | Super Admin |
| **Função** | Visualização de todos os usuários |

---

### `/admin/plans` - Gerenciar Planos

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/components/plans/PlansList.tsx` |
| **Permissão** | Super Admin |
| **Função** | CRUD de planos de assinatura |

---

### `/admin/payments` - Gateways de Pagamento

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Payments.tsx` |
| **Permissão** | Super Admin |
| **Função** | Configuração de gateways |

**Gateways Suportados:**
- Stripe
- Mercado Pago
- Asaas
- PayPal
- Manual

---

### `/landing-page-editor` - Editor Landing Page

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/LandingPageEditor.tsx` |
| **Permissão** | Super Admin |
| **Função** | Personalização da landing page |

---

### `/system-reset` - Reset do Sistema

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/SystemReset.tsx` |
| **Permissão** | Super Admin |
| **Função** | Reset completo (CUIDADO!) |

---

## 💰 Financeiro e Faturamento

### `/invoices` - Minhas Faturas

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Invoices.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Lista de faturas do tenant |

**Status:**
- Pendente
- Paga
- Vencida
- Cancelada

---

### `/revenue` - Receita (Super Admin)

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/Revenue.tsx` |
| **Permissão** | Super Admin |
| **Função** | Dashboard financeiro global |

**Métricas:**
- MRR (Monthly Recurring Revenue)
- ARR (Annual Recurring Revenue)
- Churn Rate
- LTV (Lifetime Value)

---

### `/financial-reports` - Relatórios Financeiros

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/FinancialReports.tsx` |
| **Permissão** | Super Admin |
| **Função** | Relatórios detalhados de receita |

---

### `/transaction-history` - Histórico de Transações

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/TransactionHistory.tsx` |
| **Permissão** | Tenant Admin, Super Admin |
| **Função** | Lista de pagamentos realizados |

---

## 🔌 Integrações

### `/n8n-integration` - Integração n8n

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/N8NIntegration.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Configuração de webhooks para n8n |

---

### `/webhook-config` - Configuração de Webhooks

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/WebhookConfig.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Webhooks customizados |

---

### `/webhook-dashboard` - Dashboard de Webhooks

| Propriedade | Valor |
|-------------|-------|
| **Arquivo** | `src/pages/WebhookDashboard.tsx` |
| **Permissão** | Tenant Admin |
| **Função** | Monitoramento de webhooks |

---

## 🔒 Níveis de Permissão

### Hierarquia de Roles

```
┌─────────────────────────────────────────────────────────┐
│                    SUPER ADMIN (5)                       │
│  ┌───────────────────────────────────────────────────┐  │
│  │              TENANT ADMIN (4)                      │  │
│  │  ┌─────────────────────────────────────────────┐  │  │
│  │  │              MANAGER (3)                     │  │  │
│  │  │  ┌───────────────────────────────────────┐  │  │  │
│  │  │  │              AGENT (2)                 │  │  │  │
│  │  │  │  ┌─────────────────────────────────┐  │  │  │  │
│  │  │  │  │           USER (1)               │  │  │  │  │
│  │  │  │  └─────────────────────────────────┘  │  │  │  │
│  │  │  └───────────────────────────────────────┘  │  │  │
│  │  └─────────────────────────────────────────────┘  │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### Matriz de Acesso

| Role | Dashboard | Tickets | Contatos | CRM | Canais | Config | Admin |
|------|-----------|---------|----------|-----|--------|--------|-------|
| `user` | ✅ | Próprios | ❌ | ❌ | ❌ | Perfil | ❌ |
| `agent` | ✅ | Atribuídos | ✅ (view) | ❌ | ❌ | Perfil | ❌ |
| `manager` | ✅ | Equipe | ✅ | ✅ | ❌ | Equipe | ❌ |
| `tenant_admin` | ✅ | Todos | ✅ | ✅ | ✅ | Tudo | Tenant |
| `super_admin` | ✅ | Todos | ✅ | ✅ | ✅ | Tudo | Sistema |

---

## 📝 Notas Técnicas

### Componente AuthGuard

Todas as rotas protegidas usam o `AuthGuard`:

```typescript
// src/components/AuthGuard.tsx
const AuthGuard = ({ children, allowedRoles }: AuthGuardProps) => {
  const { user, role, isLoading } = useAuth();

  if (isLoading) return <Skeleton />;
  if (!user) return <Navigate to="/auth" />;
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/dashboard" />;
  }

  return children;
};
```

### Roteamento

```typescript
// src/App.tsx
<Routes>
  {/* Públicas */}
  <Route path="/" element={<LandingPage />} />
  <Route path="/auth" element={<Auth />} />
  
  {/* Protegidas */}
  <Route element={<AuthGuard />}>
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/tickets" element={<Tickets />} />
    {/* ... */}
  </Route>
  
  {/* Super Admin */}
  <Route element={<AuthGuard allowedRoles={['super_admin']} />}>
    <Route path="/admin/*" element={<AdminRoutes />} />
  </Route>
</Routes>
```

---

**Última atualização:** v8.7.0 - Janeiro 2026
