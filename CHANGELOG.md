# Changelog

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [8.6.4] - 2026-01-13

### 🚀 Otimização Completa para Produção

Release focada em padronização total de edge functions, estabilidade de APIs e documentação.

### 🔧 Padronização de Edge Functions

Todas as 25+ edge functions foram atualizadas para usar versões consistentes:

```typescript
// Padrão OBRIGATÓRIO para todas edge functions:
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
```

**Edge Functions Atualizadas:**
- `ai-chatbot` - v8.6.4
- `ai-suggestions` - v8.6.4
- `waba-webhook` - v8.6.4
- `telegram-webhook` - v8.6.4
- `facebook-webhook` - v8.6.4
- `send-waba-message` - v8.6.4
- `send-telegram-message` - v8.6.4
- `send-telegram-media` - v8.6.4
- `send-instagram-message` - v8.6.4
- `send-facebook-message` - v8.6.4
- `send-auto-message` - v8.6.4
- `execute-broadcast` - v8.6.4
- `init-checkout` - v8.6.4
- `test-gateway` - v8.6.4
- `asaas-webhook` - v8.6.4
- `stripe-webhook` - v8.6.4
- `mercadopago-webhook` - v8.6.4

### ✨ Melhorias

- **Estabilidade**: Todas funções agora usam Deno 0.208.0 (última estável)
- **Compatibilidade**: Supabase-JS 2.74.0 em todas funções
- **Documentação**: Headers de versão adicionados em todas funções
- **Timeout Handling**: Implementado em todas chamadas de API externas
- **Error Handling**: Padronizado retorno 200 em webhooks para evitar retry loops

### 📚 Documentação

- `_shared/index.ts` atualizado para v8.6.4
- Headers de versão consistentes em todas edge functions
- CHANGELOG detalhado com todas mudanças

### 🔒 Segurança

- Validação de assinatura em todos webhooks de pagamento
- Idempotency checks em processamento de pagamentos
- Rate limiting configurado por provedor

---

## [8.6.3] - 2026-01-13

### 🔧 Varredura Completa de Produção

Release focada em correções definitivas de roles, padronização de edge functions e preparação para produção.

### 🐛 Corrigido
- **BUG CRÍTICO - super_admin**: Correção definitiva para evitar que novos usuários recebam role `super_admin`
  - Implementada verificação com `count` ao invés de `select` para evitar false negatives
  - Adicionado double-check para prevenir race conditions
  - Primeiro usuário é GARANTIDAMENTE o único super_admin
- **Deno STD Version**: Padronização de todas edge functions para `deno.land/std@0.208.0`
- **Supabase-JS Version**: Padronização para `supabase-js@2.74.0` em TODAS as funções

### ✨ Melhorado
- **signup-user**: Lógica reescrita para garantir integridade de roles
- **create-user**: Atualizada versão de imports
- **send-evolution-message**: Atualizado para v8.6.3
- **evolution-webhook**: Atualizado para v8.6.3
- **_shared/index.ts**: Atualizado para v8.6.3

### 🔒 Segurança
- Verificação dupla de super_admin antes de atribuir role
- Race condition handling na criação do primeiro usuário
- Fallback para role 'user' caso race condition seja detectada

### 📦 Padronização de Imports
```typescript
// Padrão para TODAS edge functions:
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
```

---

## [8.6.2] - 2026-01-12

### 🔧 Varredura Completa e Correções de Produção

Release focada em correções críticas de autenticação, roles e estabilidade do sistema.

### 🐛 Corrigido
- **BUG CRÍTICO - Roles**: Novos usuários não recebiam mais role `super_admin` incorretamente
- **LandingPage PGRST116**: Corrigido erro quando não há configurações da landing page (usa fallback)
- **useAuth.tsx**: Removida verificação client-side de super_admin que causava falhas com RLS
- **Auth.tsx**: Signup agora usa edge function para criação segura de usuários
- **Signup.tsx**: Cadastro completo agora usa edge function `signup-user`

### ✨ Adicionado
- **signup-user Edge Function**: Nova edge function para registro seguro de usuários
  - Verifica automaticamente se é o primeiro usuário (super_admin)
  - Cria tenant e roles apropriados para cadastro completo
  - Evita problemas de RLS na criação de roles
- **Fallback Settings**: Landing page agora exibe configurações padrão quando não há dados

### 🔒 Segurança
- Criação de roles agora é feita exclusivamente via edge functions (service role)
- Primeiro usuário se torna super_admin automaticamente no servidor
- Usuários subsequentes recebem role `user` até serem promovidos por admin
- Tenant admins são criados apenas via cadastro completo com empresa

### 🔄 Alterado
- `useAuth.signUp`: Simplificado - não tenta mais criar roles no cliente
- Fluxo de autenticação mais robusto e seguro
- Edge functions `signup-user` e `create-user` deployadas

---

## [8.6.1] - 2026-01-12

### 🔧 Correções Críticas

Release focada em correções de bugs críticos e melhorias de segurança.

### 🐛 Corrigido
- **Bug de Roles**: Corrigido erro "violates RLS policy" ao atualizar roles de usuários
- **UserManagement**: Atualização de usuários agora usa edge function para bypass de RLS
- **send-evolution-message**: Adicionado `break` faltando no case "text" (fall-through bug)
- **evolution-webhook**: Atualizado supabase-js de 2.7.1 para 2.74.0
- **Políticas RLS**: Corrigidas 5 políticas permissivas com `USING (true)`:
  - `channels`: Agora requer super_admin ou tenant access
  - `contacts`: Agora requer super_admin ou tenant access
  - `tickets`: Agora requer super_admin ou tenant access
  - `messages`: Agora requer super_admin ou ticket tenant access
  - `channel_sync_status`: Agora requer super_admin ou tenant access
  - `checkout_sessions`: Agora requer super_admin para gerenciar
  - `ticket_metrics`: Agora requer super_admin para gerenciar

### ✨ Adicionado
- **twilio_templates**: Nova tabela para armazenar templates do Twilio Content API
- **create-user action=update**: Edge function agora suporta atualização de usuários

### 🔄 Alterado
- Edge function `create-user` agora suporta ação de update para gerenciamento de usuários
- Todas as atualizações de roles são feitas via edge function (service role) para evitar conflitos RLS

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
