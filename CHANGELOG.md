# Changelog

## [8.9.5] - 2026-02-09

### Fixed - CRITICAL RLS SECURITY
- **Queues RLS**: Fixed row-level security policies with proper WITH CHECK for Super Admin INSERT operations
- **Channel Menus RLS**: Added separate policies for Super Admin full access with explicit WITH CHECK
- **Menu Items RLS**: Corrected policies to allow Super Admin to create/edit menu items
- **CRM Columns RLS**: Fixed policies to allow Super Admin to create columns for any tenant
- **CRM Leads RLS**: Fixed policies to allow Super Admin to create leads for any tenant

### Fixed - Application Issues
- **CRM.tsx**: Refactored to use `useTenantAccess` hook - eliminates "Tenant não encontrado" error
- **Chat History**: Fixed issue where chat history disappeared after sending message - removed unnecessary `loadTickets()` call
- **Super Admin Access**: All CRM operations now work correctly for Super Admin

### Added
- **SMS/Twilio Channel Detection**: Contacts now detect and display SMS channel badge
- **WABA Channel Detection**: Separate detection for WhatsApp Business API vs Evolution API
- **Expanded Metadata Detection**: Now detects `waba_contact_id`, `twilio_sid`, `visitor_id`, `facebook_id`

### Improved
- Contact channel detection now validates phone format with regex for WhatsApp
- Email validation improved with proper regex pattern
- CRM uses `effectiveTenantId` from `useTenantAccess` hook for consistent tenant handling

## [8.9.4] - 2026-02-07

### Fixed
- **TicketsImproved**: Now uses `useTenantAccess` hook for proper Super Admin access
- **TicketList**: Added tenant selector for Super Admin, proper filtering by tenant
- **ContactList**: Improved to show ALL compatible channels for each contact (WhatsApp, Telegram, Email, WebChat, Facebook, Instagram)
- **ChannelCard**: Added real-time connection testing for all channel types

### Added
- **Connection Test Button**: Each channel card now has a button to test and update connection status
- **Multi-Channel Badges**: Contacts now display all available communication channels as compact badges
- **Channel Detection**: System now detects Facebook PSID, Instagram ID, Telegram chat_id, and WebChat session
- **Tenant Header in Tickets**: Super Admin sees tenant selector directly in the tickets header

### Improved
- Channel status now properly updates after connection test (Telegram getMe, WABA validation, etc.)
- Contact import detects channel compatibility based on phone, email, and metadata fields
- All ticket views (List, Kanban, Improved) now consistently use `useTenantAccess`

## [8.9.3] - 2026-02-06

### Fixed
- **Super Admin Tenant Access**: All pages now use `useTenantAccess` hook with tenant selector for Super Admin
- **Sidebar Flickering**: Removed complex `AnimatePresence` animations causing re-render issues
- **Logout Issues**: Added protection against multiple simultaneous sign-out attempts
- **WhatsApp Templates**: Now works for Super Admin with tenant selection
- **WebChat Setup**: Added tenant selector for Super Admin access
- **Queues Management**: Fixed tenant access for creating/editing queues
- **Ticket Kanban**: Added tenant selector and proper access control
- **Broadcast Channels**: Expanded to support all channels (telegram, whatsapp, waba, facebook, instagram, webchat, email)

### Added
- `TenantSelector` component for consistent tenant selection UI
- Improved `useTenantAccess` hook with localStorage persistence for Super Admin
- Better error handling for tenant-restricted pages


## [8.9.2] - 2025-02-04

### Added
- Landing Page Editor: Real-time preview with desktop/mobile toggle
- Branding: Live preview, favicon upload, export config feature
- Broadcast: BroadcastStats and ContactSelector components
- Tickets: TicketCard component with compact/default/detailed variants
- useDebounce hook for performance optimization

### Improved
- Landing Page Editor reorganized to 5 tabs (Content, Features, CTA, Style, SEO)
- Branding page with side-by-side preview
- WhatsApp Templates with library and preview (v8.9.1)
- All payment/channel Edge Functions updated to Deno 0.208.0 + Supabase-JS 2.74.0
- Facebook/Instagram APIs updated to Graph API v24.0

### Fixed
- System reset now guarantees first user becomes super_admin
- signup-user Edge Function for atomic user creation

## [8.9.2] - 2026-02-04

### Added
- **Robust Signup Edge Function**: New `signup-user` edge function for atomic user creation with automatic super_admin assignment
- **Template Library**: Pre-built WhatsApp template library with 8+ ready-to-use templates
- **Template Preview**: Real-time WhatsApp-style preview for template creation with validation tips

### Changed
- **All APIs Updated to Deno 0.208.0 + Supabase-JS 2.74.0**: Standardized all edge functions
- **Facebook/Instagram Graph API v24.0**: Updated from v21.0 to latest v24.0
- **useAuth Hook**: Now uses robust signup-user edge function with fallback support
- **Improved Reset Flow**: First user after system reset automatically becomes super_admin

### Fixed
- **Post-Reset Permission Errors**: Eliminated permission issues after system reset
- **Super Admin Assignment Race Condition**: Fixed timing issues with role assignment
- **Webhook Timeout Handling**: Added proper timeouts to all payment and channel webhooks

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [8.9.1] - 2026-02-04

### 🔧 Correção Crítica de Autenticação e Super Admin

### 🐛 Corrigido
- **Super Admin sem role**: Inserido manualmente role `super_admin` para usuário existente que não recebeu automaticamente
- **Logout não funcionando**: Corrigido race condition no `signOut` - agora chama `supabase.auth.signOut()` primeiro e usa `window.location.replace()`
- **Sistema travando/carregando lentamente**: Removido reset de `isReady` no AuthGuard que causava re-verificações desnecessárias em cada mudança de rota
- **Sobreposição de elementos mobile**: Adicionado `pt-16 md:pt-0` no AppLayout para evitar botão de menu sobrepor conteúdo

### 📚 Documentação
- Atualizado TROUBLESHOOTING.md com seção sobre problemas de super_admin
- Atualizado SUPER_ADMIN_SETUP.md com instruções de recuperação de conta

---

## [8.9.0] - 2026-02-03

### 🚀 Autenticação Estável + Design Nativo + APIs Atualizadas

### ✨ Adicionado
- **Session refs**: Prevenção de re-renders desnecessários com refs
- **Retry logic**: Exponential backoff para fetch de profile
- **Framer Motion transitions**: Animações suaves entre páginas
- **Mobile gestures**: Drawer com suporte a gestos na sidebar
- **Glassmorphism UI**: Efeitos visuais modernos

### 🔄 Alterado
- `useAuth.tsx`: Nunca faz logout automático por erro de fetch
- `AuthGuard.tsx`: Simplificado para apenas verificar autenticação
- `AppLayout.tsx` e `AppSidebar.tsx`: Design nativo com animações
- Edge Functions atualizadas para Deno 0.208.0 + Supabase-JS 2.74.0

### 🐛 Corrigido
- Race conditions no gerenciamento de sessão
- Múltiplos re-renders no AuthGuard
- Layout mobile com safe-area-insets

---

## [8.6.0] - 2026-01-10

### 🚀 Consolidação e Melhorias Gerais

Release focada em consolidação de código, segurança e melhorias de APIs.

### ✨ Adicionado
- **Shared Utilities Consolidation**: Novo módulo `_shared/index.ts` com re-exports organizados
- **Twilio Content API**: Nova edge function `manage-twilio-templates` para gestão de templates
- **Skeleton Loaders**: Componentes de loading para TicketList, Dashboard, ChannelList e ContactList
- **AI Chatbot Enhanced**: Integração completa com base de conhecimento para respostas diretas
- **Instagram API v21.0**: Suporte completo para DMs do Instagram

### 🔄 Alterado
- Padronização de imports em todas edge functions para `supabase-js@2.74.0`
- AI Chatbot agora usa base de conhecimento para respostas contextuais
- Atualização do modelo padrão de IA para melhor performance
- Melhorias no sistema de broadcast multi-provedor

### 🐛 Corrigido
- Versão inconsistente no README (era 8.3.4, agora 8.6.0)
- Conflitos de exports em módulos compartilhados
- config.toml atualizado com função `manage-twilio-templates`

---

## [8.5.0] - 2026-01-09

### 🔧 APIs e Integrações Atualizadas

### ✨ Adicionado
- **Evolution API v2**: Suporte completo conforme doc.evolution-api.com
- **Twilio WhatsApp**: Validação de assinatura HMAC-SHA1
- **Instagram Graph API v21.0**: Edge function dedicada para envio de DMs
- **Multi-provider Broadcast**: Suporte a WABA, Evolution, Twilio, Telegram, Instagram, Facebook

### 🔄 Alterado
- Facebook Graph API atualizada para v21.0
- Evolution API payloads corrigidos conforme documentação v2
- Rate limiting dinâmico por provedor no broadcast

---

## [8.4.0] - 2026-01-08

### 📱 Evolution API e Twilio

### ✨ Adicionado
- Integração Evolution API para WhatsApp
- Integração Twilio WhatsApp
- Edge functions `send-evolution-message` e `send-twilio-message`
- Webhooks para ambos provedores

---

## [8.3.0] - 2026-01-01

### 🔧 Correção Definitiva dos Instaladores

Correções críticas nos scripts de instalação baseadas no Whazing-SaaS.

### ✨ Adicionado
- Verificação de reboot pendente (`check_reboot_required()`)
- Leitura robusta de menu com `read </dev/tty`
- Reset de cores com `tput init`
- Tratamento granular de erros em todos os scripts
- Script `omniflow-diagnose` para troubleshooting

### 🔄 Alterado
- Removido `set -e` de todos os scripts (causa saídas inesperadas)
- Removido `set -euo pipefail` dos scripts de manutenção
- Menu agora tem 7 opções (Diagnóstico como opção 6)
- `DEBIAN_FRONTEND=noninteractive` em instalações apt
- Melhorado loop principal do menu para evitar loops infinitos

### 🐛 Corrigido
- ENTER não funcionando no menu quando executado via pipe
- Menu em loop infinito/tela piscando
- Falhas silenciosas durante instalação
- Cores não resetando corretamente no terminal

---

## [8.2.0] - 2025-12-20

### 🔧 Melhorias PM2 e Node.js 20

### ✨ Adicionado
- Suporte a Node.js 20 LTS
- PM2 com `ecosystem.config.js` para gerenciamento de processos
- Limite de memória 500MB configurado
- Logs estruturados em `/var/log/omniflow/`
- Build-essential e libvips-dev como dependências

### 🔄 Alterado
- Atualizado Node.js de 18 para 20 LTS
- PM2 agora usa arquivo de configuração padronizado
- Melhorado gerenciamento de logs

---

## [8.1.0] - 2025-12-15

### 🔐 Melhorias de Segurança e UI

### ✨ Adicionado
- Rate limiting avançado no Nginx por endpoint
- Headers de segurança aprimorados (CSP, HSTS)
- Proteção contra brute force em endpoints de login

### 🔄 Alterado
- Melhorias na interface do instalador
- Feedback visual aprimorado durante instalação

---

## [8.0.0] - 2025-12-01

### 🎉 Major Update

### ✨ Adicionado
- Sistema de avaliação de atendimento (CSAT)
- CRM Kanban integrado
- Broadcast de mensagens em massa
- Dashboard de ranking de agentes
- Relatórios financeiros exportáveis

### 🔐 Segurança
- Audit logs para todas as ações
- Validação de webhooks com assinatura
- RLS policies aprimoradas

---

## [7.0.0] - 2025-11-15

### 🚀 Sistema de Avaliação e CRM

### ✨ Adicionado
- Sistema CSAT automático
- Kanban de leads
- Notas por contato
- Tags de contatos

---

## [6.0.0] - 2025-10-01

### 📦 Instalador Profissional Multi-Plataforma

### ✨ Adicionado
- Instalador automático v6.0 com menu interativo
- Suporte a Ubuntu, Debian, CentOS, RHEL, Fedora, macOS
- 6 modos de instalação (VPS, Portainer, Docker, cPanel, Localhost, VirtualBox)
- Scripts de manutenção (backup, update, restore, diagnose)
- Comandos globais (omniflow-update, omniflow-backup, omniflow-health)
- Backup automático diário com cron

### 🔧 Infraestrutura
- Docker + Docker Compose v2
- Nginx com configuração otimizada
- SSL automático com Let's Encrypt
- Firewall configurado (UFW/Firewalld)

---

## [5.0.0] - 2025-08-15

### 💳 Sistema de Pagamentos Completo

### ✨ Adicionado
- Gateway ASAAS (boleto, PIX, cartão)
- Gateway Mercado Pago
- Gateway Stripe
- Gateway PayPal
- Pagamento Manual com comprovantes
- Sistema de planos e assinaturas
- Geração automática de faturas
- Dashboard de receita

---

## [4.0.0] - 2025-07-01

### 📱 Integrações de Canais

### ✨ Adicionado
- WhatsApp Business API (Cloud API)
- Telegram Bot API
- Instagram Direct (Graph API)
- Facebook Messenger
- WebChat widget
- Email SMTP por tenant

---

## [3.0.0] - 2025-05-15

### 🎫 Sistema de Tickets

### ✨ Adicionado
- Gestão completa de tickets
- Chat em tempo real (WebSocket)
- Status e prioridades
- Atribuição automática (round-robin)
- Filas customizáveis
- SLA por fila
- Notas privadas

---

## [2.0.0] - 2025-04-01

### 🏢 Multi-tenant e Autenticação

### ✨ Adicionado
- Sistema multi-tenant com RLS
- Super Admin, Tenant Admin, Agent
- Autenticação segura
- Marca branca por tenant
- Landing page editável

---

## [1.0.0] - 2025-01-15

### 🎉 Release Inicial

Primeira versão estável do OmniFlow - Plataforma Multi-Tenant de Atendimento.

### ✨ Adicionado

#### Multi-tenant & Autenticação
- Sistema completo multi-tenant com isolamento de dados via RLS
- Três níveis de usuários: Super Admin, Tenant Admin e Agent
- Gestão de tenants pelo Super Admin
- Autenticação segura com confirmação automática de email
- Logs de auditoria para rastreamento de ações

#### Atendimento Omnichannel
- Integração com WhatsApp Business API (Cloud API oficial)
- Integração com Telegram via Bot API com webhooks
- Integração com Instagram Direct via Graph API
- Integração com Facebook Messenger
- WebChat personalizável para sites
- SMTP configurável por tenant para email

#### Sistema de Tickets
- Gestão completa de atendimentos
- Chat em tempo real via WebSocket (Realtime)
- Histórico completo de mensagens
- Status configuráveis (aberto, pendente, resolvido, fechado)
- Prioridades (baixa, média, alta, urgente)
- Atribuição automática de agentes (round-robin)
- Encaminhamento para filas, agentes ou bot
- Notas privadas entre agentes
- Menções de usuários nas conversas

#### Filas & Distribuição
- Filas customizáveis por tenant
- SLA configurável por fila
- Cores e identificação visual
- Distribuição inteligente round-robin
- Contagem de tickets por agente

#### Pagamentos Integrados
- Gateway ASAAS (boleto, PIX, cartão)
- Gateway Mercado Pago (PIX, cartão, boleto)
- Gateway Stripe (internacional)
- Gateway PayPal (global)
- Pagamento Manual com comprovantes
- Sistema de planos e assinaturas recorrentes
- Geração automática de faturas
- Controle de vencimentos com alertas
- Dashboard de receita em tempo real
- Webhooks para processamento de pagamentos

#### Marca Branca (White Label)
- Upload de logo personalizado
- Cores primárias e secundárias customizáveis
- Domínio personalizado
- Favicon e meta tags configuráveis
- Landing page totalmente editável
- Temas globais gerenciáveis

#### Inteligência Artificial
- Lovable AI integrado (sem necessidade de API key externa)
- Sugestões de respostas automáticas
- Melhoria de tom de mensagens
- Resumo de conversas
- Base de conhecimento por tenant
- Teste de conexão com IA

#### Dashboard & Analytics
- Dashboard com métricas em tempo real
- Gráficos de tickets por período
- Status de canais
- Estatísticas de performance de agentes
- Relatórios financeiros exportáveis
- Ranking de avaliações

#### CRM Integrado
- Kanban de leads
- Colunas customizáveis
- Integração com contatos e tickets
- Notas por contato

#### Broadcast & Campanhas
- Disparo de mensagens em massa
- Filtros por tags de contatos
- Templates de mensagens
- Estatísticas de envio

#### Avaliação de Atendimento
- CSAT automático ao fechar tickets
- Escala configurável (1-5, 1-10)
- Mensagens personalizáveis
- Dashboard de satisfação

### 🔐 Segurança
- Row Level Security (RLS) em todas as tabelas
- Isolamento completo entre tenants
- Autenticação via Auth integrado
- Storage seguro com RLS policies
- Rate limiting no Nginx
- Logs de auditoria completos
- Validação de webhooks com assinatura
- Proteção contra SQL injection

### 🏗️ Infraestrutura
- Docker + Docker Compose
- Nginx como reverse proxy
- Multi-stage builds otimizados
- Health checks automáticos
- Scripts de backup e restauração
- Scripts de atualização
- SSL/HTTPS com Let's Encrypt

### 📚 Documentação
- README completo
- Guia de instalação passo a passo
- Guia de deploy em produção
- Guia de integrações
- Guia de branding/white label
- Guia de webhooks
- Guia de contribuição

---

## Legenda

- ✨ **Adicionado** - Novas funcionalidades
- 🔄 **Alterado** - Mudanças em funcionalidades existentes
- 🗑️ **Removido** - Funcionalidades removidas
- 🐛 **Corrigido** - Correções de bugs
- 🔐 **Segurança** - Correções de vulnerabilidades
- 📚 **Documentação** - Atualizações na documentação
- 🔧 **Infraestrutura** - Melhorias na infraestrutura
