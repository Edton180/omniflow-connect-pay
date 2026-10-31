# 📄 OmniFlow - Documentação de Páginas

Documentação completa de todas as páginas e rotas do sistema OmniFlow.

---

## 📑 Índice

1. [Páginas Públicas](#-páginas-públicas)
2. [Autenticação](#-autenticação)
3. [Dashboard e Relatórios](#-dashboard-e-relatórios)
4. [Tickets e Atendimento](#-tickets-e-atendimento)
5. [CRM e Contatos](#-crm-e-contatos)
6. [Canais de Comunicação](#-canais-de-comunicação)
7. [Configurações](#-configurações)
8. [Administração Super Admin](#-administração-super-admin)
9. [Financeiro e Faturamento](#-financeiro-e-faturamento)
10. [Integrações](#-integrações)

---

## 🌐 Páginas Públicas

### `/` - Landing Page
- **Arquivo**: `src/pages/LandingPage.tsx`
- **Permissão**: Pública
- **Função**: Página inicial do sistema com apresentação do produto, features, planos e call-to-action para registro
- **Componentes**: Hero, Features, Pricing, Footer
- **Personalizável**: Sim, via painel de Super Admin

### `/signup` - Registro de Conta
- **Arquivo**: `src/pages/Signup.tsx`
- **Permissão**: Pública
- **Função**: Permite novos usuários criarem conta no sistema
- **Validações**: Email válido, senha mínima 6 caracteres
- **Fluxo**: Após registro, usuário é redirecionado para `/auth`

### `/payment-required` - Pagamento Necessário
- **Arquivo**: `src/pages/PaymentRequired.tsx`
- **Permissão**: Pública
- **Função**: Exibida quando tenant está com assinatura vencida
- **Ações**: Redireciona para gateway de pagamento

### `/manual-payment-proof/:invoiceId` - Comprovante de Pagamento
- **Arquivo**: `src/pages/ManualPaymentProof.tsx`
- **Permissão**: Pública (com token)
- **Função**: Upload de comprovante de pagamento manual (PIX/Boleto)
- **Parâmetros**: `invoiceId` - ID da fatura

---

## 🔐 Autenticação

### `/auth` - Login
- **Arquivo**: `src/pages/Auth.tsx`
- **Permissão**: Pública
- **Função**: Tela de login do sistema
- **Métodos**: Email/Senha
- **Segurança**: Rate limiting, proteção contra brute force

### `/force-logout` - Logout Forçado
- **Arquivo**: `src/pages/ForceLogout.tsx`
- **Permissão**: Autenticado
- **Função**: Força logout do usuário atual e limpa sessão
- **Uso**: Problemas de sessão, troca de conta

---

## 📊 Dashboard e Relatórios

### `/dashboard` - Dashboard Principal
- **Arquivo**: `src/pages/Dashboard.tsx`
- **Permissão**: Autenticado (qualquer role)
- **Função**: Visão geral do sistema com métricas principais
- **Componentes**:
  - `DashboardStats`: Cards com totais (tickets, contatos, canais)
  - `TicketsChart`: Gráfico de tickets por período
  - `ChannelStats`: Estatísticas por canal
- **Dados em tempo real**: Sim, via Supabase Realtime

### `/advanced-analytics` - Análises Avançadas
- **Arquivo**: `src/pages/AdvancedAnalytics.tsx`
- **Permissão**: Tenant Admin, Manager, Super Admin
- **Função**: Relatórios detalhados e métricas avançadas
- **Features**:
  - Gráficos de tendência
  - Comparativos por período
  - Exportação de dados

### `/agent-reports` - Relatórios de Agentes
- **Arquivo**: `src/pages/AgentReports.tsx`
- **Permissão**: Tenant Admin, Manager, Super Admin
- **Função**: Performance individual dos agentes
- **Métricas**:
  - Tickets atendidos
  - Tempo médio de resposta
  - Taxa de resolução
  - Avaliações recebidas

### `/evaluation-dashboard` - Dashboard de Avaliações
- **Arquivo**: `src/pages/EvaluationDashboard.tsx`
- **Permissão**: Tenant Admin, Manager
- **Função**: Métricas de satisfação do cliente (CSAT)
- **Dados**: Notas, feedbacks, tendências

### `/evaluation-ranking` - Ranking de Avaliações
- **Arquivo**: `src/pages/EvaluationRanking.tsx`
- **Permissão**: Tenant Admin, Manager
- **Função**: Ranking dos agentes por avaliação
- **Ordenação**: Por nota média, quantidade de avaliações

### `/export-reports` - Exportar Relatórios
- **Arquivo**: `src/pages/ExportReports.tsx`
- **Permissão**: Tenant Admin, Manager
- **Função**: Geração de relatórios em PDF/Excel
- **Tipos**: Tickets, Agentes, Financeiro, Contatos

### `/audit-logs` - Logs de Auditoria
- **Arquivo**: `src/pages/AuditLogs.tsx`
- **Permissão**: Tenant Admin, Super Admin
- **Função**: Histórico de ações no sistema
- **Registra**: Login, CRUD, alterações de configuração
- **Filtros**: Por usuário, data, tipo de ação

---

## 🎫 Tickets e Atendimento

### `/tickets` - Lista de Tickets
- **Arquivo**: `src/pages/Tickets.tsx`
- **Permissão**: Agent, Manager, Tenant Admin
- **Função**: Lista todos os tickets do tenant
- **Features**:
  - Filtros por status, prioridade, canal
  - Busca por texto
  - Ações em massa (bulk actions)
  - Ordenação customizável

### `/tickets-improved` - Lista de Tickets (Nova)
- **Arquivo**: `src/pages/TicketsImproved.tsx`
- **Permissão**: Agent, Manager, Tenant Admin
- **Função**: Versão melhorada da lista de tickets
- **Melhorias**: Performance, UX, filtros avançados

### `/ticket-kanban` - Kanban de Tickets
- **Arquivo**: `src/pages/TicketKanban.tsx`
- **Permissão**: Agent, Manager, Tenant Admin
- **Função**: Visualização Kanban dos tickets
- **Colunas**: Novo, Em Atendimento, Aguardando, Resolvido, Fechado
- **Drag & Drop**: Sim

### `/ticket/:id` - Detalhe do Ticket
- **Arquivo**: `src/pages/TicketDetail.tsx`
- **Permissão**: Agent (próprios), Manager, Tenant Admin
- **Parâmetros**: `id` - UUID do ticket
- **Função**: Conversa completa do ticket
- **Features**:
  - Chat em tempo real
  - Envio de mídia (imagens, áudio, documentos)
  - Notas privadas
  - Sugestões de IA
  - Histórico de ações
  - Transferência entre agentes/filas

### `/view-tickets` - Visualizar Tickets (Público)
- **Arquivo**: `src/pages/ViewTickets.tsx`
- **Permissão**: Público (com token)
- **Função**: Cliente visualiza seus próprios tickets
- **Acesso**: Via link enviado por email/WhatsApp

### `/internal-chat` - Chat Interno
- **Arquivo**: `src/pages/InternalChat.tsx`
- **Permissão**: Agent, Manager, Tenant Admin
- **Função**: Comunicação entre membros da equipe
- **Features**:
  - Chat 1:1
  - Grupos por equipe
  - Envio de arquivos
  - Notificações

---

## 👥 CRM e Contatos

### `/contacts` - Lista de Contatos
- **Arquivo**: `src/pages/Contacts.tsx`
- **Permissão**: Agent, Manager, Tenant Admin
- **Função**: Gerenciamento de contatos do tenant
- **Features**:
  - CRUD de contatos
  - Tags/segmentação
  - Histórico de interações
  - Importação/Exportação

### `/crm` - CRM Kanban
- **Arquivo**: `src/pages/CRM.tsx`
- **Permissão**: Manager, Tenant Admin
- **Função**: Pipeline de vendas estilo Kanban
- **Features**:
  - Colunas customizáveis
  - Leads com valor estimado
  - Drag & Drop
  - Vinculação com tickets

### `/broadcast-messages` - Mensagens em Massa
- **Arquivo**: `src/pages/BroadcastMessages.tsx`
- **Permissão**: Manager, Tenant Admin
- **Função**: Envio de mensagens para múltiplos contatos
- **Canais**: WhatsApp, Telegram, Email
- **Features**:
  - Templates de mensagem
  - Segmentação de contatos
  - Agendamento
  - Relatório de entrega

---

## 📱 Canais de Comunicação

### `/channels` - Lista de Canais
- **Arquivo**: `src/pages/Channels.tsx`
- **Permissão**: Tenant Admin
- **Função**: Gerenciamento de canais de atendimento
- **Tipos Suportados**:
  - WhatsApp Business API (WABA)
  - Telegram Bot
  - Email SMTP
  - WebChat
  - Facebook Messenger
  - Instagram Direct

### `/channel-config/:id` - Configuração de Canal
- **Arquivo**: `src/pages/ChannelConfig.tsx`
- **Permissão**: Tenant Admin
- **Parâmetros**: `id` - UUID do canal
- **Função**: Configurações detalhadas do canal
- **Seções**:
  - Credenciais/API Keys
  - Horário de funcionamento
  - Mensagens automáticas
  - Menu de atendimento
  - Chatbot/IA

### `/webchat-setup` - Configuração WebChat
- **Arquivo**: `src/pages/WebChatSetup.tsx`
- **Permissão**: Tenant Admin
- **Função**: Geração de widget de chat para sites
- **Output**: Código JavaScript para embed

### `/queues` - Filas de Atendimento
- **Arquivo**: `src/pages/Queues.tsx`
- **Permissão**: Tenant Admin
- **Função**: Gerenciamento de filas de atendimento
- **Features**:
  - Criar/Editar filas
  - Atribuir agentes
  - Definir prioridades
  - Distribuição automática

### `/whatsapp-templates` - Templates WhatsApp
- **Arquivo**: `src/pages/WhatsAppTemplates.tsx`
- **Permissão**: Tenant Admin
- **Função**: Gerenciamento de templates aprovados pelo WhatsApp
- **Features**:
  - Criar templates
  - Verificar status de aprovação
  - Usar em campanhas

---

## ⚙️ Configurações

### `/settings` - Configurações Gerais
- **Arquivo**: `src/pages/Settings.tsx`
- **Permissão**: Tenant Admin
- **Função**: Configurações gerais do tenant
- **Abas**:
  - Perfil da empresa
  - Notificações
  - Integrações
  - Avaliações (CSAT)
  - Secrets de pagamento

### `/profile` - Perfil do Usuário
- **Arquivo**: `src/pages/Profile.tsx`
- **Permissão**: Autenticado
- **Função**: Dados pessoais do usuário logado
- **Edita**: Nome, telefone, avatar, senha

### `/users` - Gerenciamento de Usuários
- **Arquivo**: `src/pages/Users.tsx`
- **Permissão**: Tenant Admin
- **Função**: CRUD de usuários do tenant
- **Features**:
  - Criar usuários
  - Atribuir roles
  - Definir equipes
  - Ativar/Desativar

### `/tenant-settings` - Configurações do Tenant
- **Arquivo**: `src/pages/TenantSettings.tsx`
- **Permissão**: Tenant Admin
- **Função**: Configurações avançadas do tenant
- **Inclui**: Limites, planos, domínio

### `/branding` - Personalização de Marca
- **Arquivo**: `src/pages/Branding.tsx`
- **Permissão**: Tenant Admin
- **Função**: White-label do sistema
- **Customiza**: Logo, cores, nome

### `/theme-management` - Gerenciamento de Temas
- **Arquivo**: `src/pages/ThemeManagement.tsx`
- **Permissão**: Super Admin
- **Função**: Temas globais do sistema
- **Features**: Cores, gradientes, CSS customizado

### `/chatbot-settings` - Configurações do Chatbot
- **Arquivo**: `src/pages/ChatbotSettings.tsx`
- **Permissão**: Tenant Admin
- **Função**: Configuração do chatbot com IA
- **Abas**:
  - Provedor de IA (OpenAI, Google Gemini, Anthropic Claude, xAI, DeepSeek, Mistral, Cohere, Groq)
  - Base de conhecimento
  - Intents/Intenções
  - Personalidade

---

## 👑 Administração Super Admin

### `/admin/tenants` - Gerenciar Tenants
- **Arquivo**: `src/components/admin/TenantManagement.tsx`
- **Permissão**: Super Admin
- **Função**: CRUD de tenants (empresas clientes)
- **Features**:
  - Criar/Editar tenants
  - Atribuir planos
  - Ativar/Desativar
  - Definir data de expiração

### `/admin/users` - Gerenciar Todos os Usuários
- **Arquivo**: `src/components/admin/UserManagement.tsx`
- **Permissão**: Super Admin
- **Função**: Visualização de todos os usuários do sistema
- **Features**:
  - Busca global
  - Filtro por tenant
  - Edição de roles

### `/admin/plans` - Gerenciar Planos
- **Arquivo**: `src/components/plans/PlansList.tsx`
- **Permissão**: Super Admin
- **Função**: CRUD de planos de assinatura
- **Campos**:
  - Nome, preço, período
  - Limites (usuários, tickets, canais)
  - Features incluídas

### `/admin/payments` - Gateways de Pagamento
- **Arquivo**: `src/pages/Payments.tsx`
- **Permissão**: Super Admin
- **Função**: Configuração de gateways de pagamento
- **Suportados**: Stripe, Mercado Pago, Asaas, PayPal, Manual

### `/admin/channels` - Canais Globais
- **Arquivo**: `src/pages/SuperAdminChannels.tsx`
- **Permissão**: Super Admin
- **Função**: Visão de todos os canais de todos os tenants

### `/admin/tickets` - Tickets Globais
- **Arquivo**: `src/pages/SuperAdminTickets.tsx`
- **Permissão**: Super Admin
- **Função**: Visão de todos os tickets de todos os tenants

### `/admin/invoices` - Faturas Globais
- **Arquivo**: `src/pages/SuperAdminInvoices.tsx`
- **Permissão**: Super Admin
- **Função**: Gerenciamento de todas as faturas
- **Ações**: Aprovar comprovantes, cancelar, reemitir

### `/admin/backup` - Backup do Sistema
- **Arquivo**: `src/pages/SuperAdminBackup.tsx`
- **Permissão**: Super Admin
- **Função**: Backup e restore do sistema
- **Features**: Backup manual, agendamento

### `/admin/crm` - CRM Global
- **Arquivo**: `src/pages/SuperAdminCRM.tsx`
- **Permissão**: Super Admin
- **Função**: Visão do CRM de todos os tenants

### `/admin/ai-config` - Configuração IA Global
- **Arquivo**: `src/pages/SuperAdminAIConfig.tsx`
- **Permissão**: Super Admin
- **Função**: Configuração global de IA
- **Define**: Provedor padrão, limites, custos

### `/landing-page-editor` - Editor Landing Page
- **Arquivo**: `src/pages/LandingPageEditor.tsx`
- **Permissão**: Super Admin
- **Função**: Personalização da landing page pública
- **Edita**: Textos, imagens, cores, links

### `/system-reset` - Reset do Sistema
- **Arquivo**: `src/pages/SystemReset.tsx`
- **Permissão**: Super Admin
- **Função**: Reset completo do sistema (CUIDADO!)
- **Requer**: Confirmação múltipla

---

## 💰 Financeiro e Faturamento

### `/invoices` - Minhas Faturas
- **Arquivo**: `src/pages/Invoices.tsx`
- **Permissão**: Tenant Admin
- **Função**: Lista de faturas do tenant
- **Status**: Pendente, Paga, Vencida, Cancelada
- **Ações**: Pagar, Ver detalhes, Baixar PDF

### `/revenue` - Receita (Super Admin)
- **Arquivo**: `src/pages/Revenue.tsx`
- **Permissão**: Super Admin
- **Função**: Dashboard financeiro global
- **Métricas**: MRR, ARR, Churn, LTV

### `/financial-reports` - Relatórios Financeiros
- **Arquivo**: `src/pages/FinancialReports.tsx`
- **Permissão**: Super Admin
- **Função**: Relatórios detalhados de receita
- **Gráficos**: Por período, por plano, por gateway

### `/transaction-history` - Histórico de Transações
- **Arquivo**: `src/pages/TransactionHistory.tsx`
- **Permissão**: Tenant Admin, Super Admin
- **Função**: Lista de pagamentos realizados
- **Filtros**: Por data, status, gateway

### `/manual-payment-proofs` - Comprovantes Pendentes
- **Arquivo**: `src/pages/ManualPaymentProofs.tsx`
- **Permissão**: Super Admin
- **Função**: Aprovação de comprovantes de pagamento manual
- **Ações**: Aprovar, Rejeitar, Solicitar novo

---

## 🔌 Integrações

### `/n8n-integration` - Integração n8n
- **Arquivo**: `src/pages/N8NIntegration.tsx`
- **Permissão**: Tenant Admin
- **Função**: Configuração de webhooks para n8n
- **Features**: Automações, triggers, actions

### `/webhook-config` - Configuração de Webhooks
- **Arquivo**: `src/pages/WebhookConfig.tsx`
- **Permissão**: Tenant Admin
- **Função**: Configuração de webhooks customizados
- **Eventos**: Novo ticket, mensagem, etc.

### `/webhook-dashboard` - Dashboard de Webhooks
- **Arquivo**: `src/pages/WebhookDashboard.tsx`
- **Permissão**: Tenant Admin
- **Função**: Monitoramento de webhooks
- **Exibe**: Logs, erros, latência

---

## 📱 Páginas de Erro

### `/not-found` - Página 404
- **Arquivo**: `src/pages/NotFound.tsx`
- **Permissão**: Pública
- **Função**: Exibida quando rota não existe
- **Ação**: Link para voltar ao início

---

## 🔒 Níveis de Permissão

| Role | Descrição | Acesso |
|------|-----------|--------|
| `user` | Usuário básico | Perfil, tickets próprios |
| `agent` | Agente de atendimento | Tickets, contatos, chat interno |
| `manager` | Gerente | Tudo do Agent + relatórios, CRM |
| `tenant_admin` | Admin do Tenant | Tudo do tenant |
| `super_admin` | Super Administrador | Acesso total ao sistema |

---

## 📝 Notas Técnicas

### Componente AuthGuard
Todas as rotas protegidas usam o componente `AuthGuard` que:
1. Verifica se usuário está autenticado
2. Valida a role do usuário
3. Redireciona para `/auth` se não autenticado
4. Redireciona para `/dashboard` se não tem permissão

### Realtime
Páginas com atualização em tempo real:
- Dashboard
- Lista de Tickets
- Detalhe do Ticket
- Chat Interno
- Kanban

### Cache
O sistema usa React Query para cache de dados com:
- `staleTime`: 5 minutos para dados estáticos
- `cacheTime`: 30 minutos
- Refetch automático em reconexão

---

**Última atualização**: Dezembro 2024
