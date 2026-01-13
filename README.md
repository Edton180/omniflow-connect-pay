# 🚀 OmniFlow v8.6.4 - Plataforma Multi-Tenant de Atendimento

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-18-61DAFB.svg)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6.svg)](https://www.typescriptlang.org/)
[![Lovable](https://img.shields.io/badge/Built%20with-Lovable-ff69b4.svg)](https://lovable.dev)
[![Version](https://img.shields.io/badge/version-8.6.3-green.svg)](CHANGELOG.md)
[![Installer](https://img.shields.io/badge/Installer-v8.6.3-blue.svg)](scripts/auto-install.sh)
[![Node.js](https://img.shields.io/badge/Node.js-20%20LTS-339933.svg)](https://nodejs.org/)

Sistema completo de atendimento multi-tenant com suporte a múltiplos canais (WhatsApp, Email, Telegram, Instagram, Facebook) e gestão de tickets.

---

## 💝 Apoie o Projeto

Se este projeto foi útil para você, considere fazer uma doação:

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 046.469.472-85 (CPF)                    │
│  Qualquer valor ajuda a manter o projeto vivo!  │
└──────────────────────────────────────────────────┘
```

> ⚠️ **AVISO IMPORTANTE**: Este projeto é fornecido "como está", sem garantias. Não oferecemos suporte técnico para instalação, configuração ou correção de bugs. Usuários que desejam instalar ou modificar o sistema devem possuir conhecimentos de programação (React, TypeScript, Node.js, Docker, PostgreSQL). A responsabilidade pelo uso, instalação e manutenção é exclusivamente do usuário.

---

## ✨ Features Principais

### Multi-tenant & Roles
- ✅ Sistema completo multi-tenant com isolamento de dados
- ✅ Super Admin, Tenant Admin e Agent roles
- ✅ Gestão de tenants pelo Super Admin

### Atendimento Omnichannel
- ✅ **WhatsApp Business API (WABA)**: Integração oficial via Cloud API v24.0
- ✅ **Evolution API v2**: Suporte completo ao Evolution API
- ✅ **Twilio WhatsApp**: Integração via Twilio com Content API
- ✅ **Email**: SMTP configurável por tenant
- ✅ **Telegram**: Bot integration com webhooks (API v7.2)
- ✅ **Instagram**: Direct Messages via Graph API v21.0
- ✅ **Facebook**: Messenger Platform v21.0
- ✅ **WebChat**: Widget personalizável para seu site

### Sistema de Tickets
- ✅ Gestão completa de atendimentos
- ✅ Chat em tempo real (Realtime WebSocket)
- ✅ Histórico de mensagens
- ✅ Status e prioridades
- ✅ Atribuição automática de agentes
- ✅ Encaminhamento para filas/agentes/bot

### Filas & Distribuição
- ✅ Filas customizáveis por tenant
- ✅ SLA configurável
- ✅ Cores e identificação visual
- ✅ Distribuição round-robin inteligente

### Pagamentos Integrados
- ✅ **ASAAS**: Gateway brasileiro completo
- ✅ **Mercado Pago**: Pagamentos e cobranças (PIX, Cartão, Boleto)
- ✅ **Stripe**: Pagamentos internacionais
- ✅ **PayPal**: Pagamentos globais
- ✅ **Pagamento Manual**: Comprovantes e aprovação manual
- ✅ Sistema de planos e assinaturas recorrentes
- ✅ **Sistema de Faturas**: Geração automática e manual
- ✅ **Controle de Vencimentos**: Alertas e bloqueio automático
- ✅ **Dashboard de Receita**: Gráficos e relatórios financeiros

### Marca Branca (White Label)
- ✅ Upload de logo personalizado
- ✅ Cores primárias e secundárias customizáveis
- ✅ Domínio personalizado
- ✅ Favicon e meta tags configuráveis
- ✅ Landing page totalmente editável

### Inteligência Artificial
- ✅ **Lovable AI**: IA integrada sem necessidade de API key
- ✅ Sugestões de respostas automáticas
- ✅ Análise de sentimento
- ✅ Resumo de conversas
- ✅ Base de conhecimento inteligente

### Dashboard & Analytics
- ✅ Métricas em tempo real
- ✅ Gráficos de tickets
- ✅ Status de canais
- ✅ Estatísticas de performance
- ✅ **Dashboard de Receita**: Análise financeira completa
- ✅ **Logs de Auditoria**: Rastreamento completo de ações

## 🛠️ Stack Tecnológico

### Frontend
- **React 18** + TypeScript
- **Vite** - Build tool
- **TailwindCSS** - Styling
- **shadcn/ui** - Component library
- **React Query** - Data fetching
- **React Router** - Routing

### Backend
- **Lovable Cloud** (PostgreSQL)
- **Edge Functions** - Serverless functions
- **Row Level Security** - Security
- **Realtime** - WebSocket subscriptions
- **Storage** - File uploads

### Infrastructure
- **Docker** + Docker Compose
- **Nginx** - Web server
- **PM2** - Process manager com ecosystem.config.js
- **Node.js 20 LTS**
- **Multi-stage builds**
- **Health checks**

---

## 📦 Instalação Rápida

### 🚀 Instalador Automático v8.3.1 (Recomendado)

O OmniFlow possui um instalador profissional que detecta e instala **TODAS** as dependências automaticamente:

```bash
# Método 1: Download e execução (Recomendado)
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Método 2: Alternativa com curl
curl -O https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Método 3: Modo não-interativo (--mode ou atalhos)
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl
sudo bash auto-install.sh --vps --domain meusite.com --ssl  # Formato alternativo
```

### ✅ O que o instalador v8.3.1 faz automaticamente:

| Dependência | Ubuntu/Debian | CentOS/RHEL | Fedora | macOS |
|-------------|---------------|-------------|--------|-------|
| **Git** | ✅ apt | ✅ yum | ✅ dnf | ✅ xcode-select |
| **Node.js 20** | ✅ NodeSource | ✅ NodeSource | ✅ NodeSource | ✅ Homebrew |
| **PM2** | ✅ npm global | ✅ npm global | ✅ npm global | ✅ npm global |
| **Docker** | ✅ docker.io | ✅ docker-ce | ✅ docker-ce | ✅ Docker Desktop |
| **Docker Compose** | ✅ v2.20+ | ✅ v2.20+ | ✅ v2.20+ | ✅ Incluído |
| **Nginx** | ✅ apt | ✅ yum | ✅ dnf | ✅ brew |
| **Certbot** | ✅ apt | ✅ epel | ✅ dnf | ✅ brew |
| **build-essential** | ✅ apt | ✅ yum | ✅ dnf | ✅ xcode-select |
| **libvips-dev** | ✅ apt | ✅ yum | ✅ dnf | ✅ brew |

### 📋 Modos de Instalação (Menu com 8 opções)

| Modo | Descrição | Uso |
|------|-----------|-----|
| **1. VPS/Cloud** | Instalação completa em servidor | Produção |
| **2. Portainer** | Apenas Portainer + Docker | Gerenciamento |
| **3. Docker Compose** | Apenas containers | Staging |
| **4. cPanel** | Guia para hospedagem compartilhada | Shared hosting |
| **5. Localhost** | Desenvolvimento local | Desenvolvimento |
| **6. VirtualBox** | Instalação em máquina virtual | Testes/Lab |
| **7. Diagnóstico** | Verificar problemas do sistema | Troubleshooting |
| **0. Sair** | Encerrar instalador | - |

### 🎛️ Argumentos CLI

```bash
# Formato com --mode
--mode vps              # Instalação VPS completa
--mode docker           # Instalação Docker Compose
--mode localhost        # Instalação para desenvolvimento
--mode cpanel           # Mostrar instruções cPanel
--mode virtualbox       # Instalação VirtualBox/VM
--mode portainer        # Instalar apenas Portainer
--mode diagnose         # Executar diagnóstico

# Atalhos (compatibilidade)
--vps                    # Igual a --mode vps
--docker                 # Igual a --mode docker
--localhost              # Igual a --mode localhost

# Opções adicionais
--domain DOMAIN          # Domínio para configuração
--email EMAIL            # Email para SSL Let's Encrypt
--ssl                    # Instalar certificado SSL
--help                   # Mostrar ajuda
```

### 📚 Guias Completos de Instalação

- **[INSTALLATION.md](INSTALLATION.md)** - Guia completo passo a passo
- **[DEPLOY.md](DEPLOY.md)** - Deploy em produção (VPS, Docker)
- **[MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)** - Instalação em cPanel
- **[MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md)** - Instalação em VirtualBox

---

## 🔧 Outras Opções de Instalação

### Opção 1: Lovable (Desenvolvimento)

O OmniFlow usa Lovable Cloud como backend, que já inclui banco de dados, autenticação, storage e edge functions.

### Opção 2: Docker Compose Manual

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Configure as variáveis de ambiente
cp .env.example .env
nano .env

# 3. Build e start
docker-compose up -d --build

# 4. Verificar status
docker-compose ps
```

### Opção 3: Desenvolvimento Local

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Instale as dependências
npm install

# 3. Configure .env
cp .env.example .env

# 4. Execute em modo desenvolvimento
npm run dev
```

---

## 🔧 Configuração

### Variáveis de Ambiente

```env
# Lovable Cloud - Configuradas automaticamente pelo Lovable
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua-chave-publica
VITE_SUPABASE_PROJECT_ID=seu-project-id

# Produção
NODE_ENV=production
```

### Primeiro Acesso

1. Acesse a aplicação
2. Clique em **Criar Conta** ou **Começar Agora**
3. Preencha seus dados (email, senha e nome completo)
4. O primeiro usuário será automaticamente configurado como **Super Admin**
5. Você será redirecionado para a página de setup
6. Após o setup, acesse o painel Super Admin para:
   - Configurar canais de atendimento
   - Criar tenants (empresas)
   - Configurar planos e preços
   - Personalizar a landing page
   - Gerenciar gateways de pagamento

---

## 🚀 Deploy

### Deploy via Lovable

1. Abra o projeto no Lovable
2. Clique em **Share → Publish**
3. Seu app estará online!

### Deploy em VPS/Cloud

Consulte o [Guia Completo de Deploy](DEPLOY.md) para instruções detalhadas sobre:
- AWS EC2
- Google Cloud Platform
- DigitalOcean
- Azure
- VPS genérico

### Docker em Produção

```bash
# Build para produção
docker-compose -f docker-compose.yml up -d --build

# Ver logs
docker-compose logs -f

# Parar
docker-compose down
```

---

## 📚 Documentação

### 📖 Manual do Usuário
- **[USER_MANUAL.md](USER_MANUAL.md)** - 📖 **Manual completo de uso do sistema**

### 🔧 Guias de Instalação e Deploy
- **[INSTALLATION.md](INSTALLATION.md)** - Instalação completa passo a passo
- **[DEPLOY.md](DEPLOY.md)** - Deploy para produção em VPS/Cloud
- **[HTTPS_SETUP.md](HTTPS_SETUP.md)** - 🔒 Configuração SSL/HTTPS com Let's Encrypt
- **[MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)** - Instalação em cPanel
- **[MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md)** - Instalação em VirtualBox
- **[SUPER_ADMIN_SETUP.md](SUPER_ADMIN_SETUP.md)** - Configuração Super Admin
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - 🔧 Solução de problemas

### 📋 Referência Técnica
- **[PAGES_DOCUMENTATION.md](PAGES_DOCUMENTATION.md)** - Documentação de todas as páginas
- **[API_REFERENCE.md](API_REFERENCE.md)** - Referência completa das APIs/Edge Functions
- **[SECURITY_GUIDE.md](SECURITY_GUIDE.md)** - 🔐 Guia de segurança e boas práticas

### 💳 Sistemas e Integrações
- **[BILLING_SYSTEM.md](BILLING_SYSTEM.md)** - Sistema de Faturamento
- **[WEBHOOK_SETUP_GUIDE.md](WEBHOOK_SETUP_GUIDE.md)** - Configuração de Webhooks
- **[INTEGRATION_GUIDE.md](INTEGRATION_GUIDE.md)** - Guia de Integrações
- **[BRANDING_GUIDE.md](BRANDING_GUIDE.md)** - Customização de marca

### 👥 Contribuição
- **[CONTRIBUTING.md](CONTRIBUTING.md)** - Como contribuir
- **[CHANGELOG.md](CHANGELOG.md)** - Histórico de versões

---

## 🏗️ Estrutura do Projeto

```
omniflow/
├── src/
│   ├── components/          # Componentes React
│   │   ├── ui/             # shadcn/ui components
│   │   ├── admin/          # Administração
│   │   ├── channels/       # Canais de comunicação
│   │   ├── contacts/       # Gestão de contatos
│   │   ├── dashboard/      # Dashboard e métricas
│   │   ├── payments/       # Pagamentos
│   │   ├── queues/         # Filas
│   │   └── tickets/        # Tickets
│   ├── pages/              # Páginas/Rotas
│   ├── hooks/              # Custom hooks
│   ├── integrations/       # Integrações (Supabase)
│   └── lib/                # Utilitários
├── supabase/               # Configuração Supabase
│   └── functions/          # Edge Functions
├── scripts/                # Scripts de deploy/manutenção
│   ├── auto-install.sh     # Instalador automático v8.3.1
│   ├── bootstrap.sh        # Bootstrap script
│   ├── install.sh          # Instalador simples
│   ├── update.sh           # Script de atualização
│   ├── backup.sh           # Script de backup
│   ├── restore.sh          # Script de restauração
│   ├── diagnose.sh         # Script de diagnóstico
│   └── health-check.sh     # Verificação de saúde
├── Dockerfile              # Docker image
├── docker-compose.yml      # Orquestração
├── nginx.conf              # Nginx config
└── INSTALLATION.md         # Documentação de instalação
```

---

## 🔐 Segurança

- **Row Level Security (RLS)** em todas as tabelas
- **Isolamento completo** entre tenants
- **Autenticação** via Auth integrado
- **Storage seguro** com RLS policies
- **HTTPS** obrigatório em produção
- **Rate limiting** configurado no Nginx
- **Logs de Auditoria** para rastreamento

---

## 📈 Performance

- Build otimizado com **Vite**
- **Code splitting** automático
- **Lazy loading** de componentes
- Compressão **Gzip/Brotli**
- Cache de assets estáticos
- **Realtime** otimizado

---

## 🛠️ Comandos Úteis

```bash
# Desenvolvimento
npm run dev              # Dev server com hot reload
npm run build            # Build para produção
npm run preview          # Preview do build local

# Docker
docker-compose up -d     # Iniciar em background
docker-compose down      # Parar e remover containers
docker-compose logs -f   # Ver logs em tempo real
docker-compose restart   # Reiniciar serviços

# Manutenção (Produção - após instalação v8.3.1)
omniflow-update          # Atualizar aplicação
omniflow-backup          # Criar backup
omniflow-health          # Verificar saúde do sistema
omniflow-diagnose        # Diagnosticar problemas

# PM2 (Gerenciamento de processos)
pm2 status               # Ver status dos processos
pm2 logs omniflow        # Ver logs da aplicação
pm2 restart omniflow     # Reiniciar aplicação
pm2 monit                # Monitor em tempo real

# Manutenção (Scripts manuais)
./scripts/update.sh      # Atualizar aplicação
./scripts/backup.sh      # Criar backup
./scripts/diagnose.sh    # Diagnosticar problemas
./scripts/health-check.sh # Verificar saúde
```

---

## 🤝 Contribuindo

Contribuições são bem-vindas! Por favor, leia nosso [Guia de Contribuição](CONTRIBUTING.md).

1. Fork o projeto
2. Crie uma branch (`git checkout -b feature/NovaFeature`)
3. Commit suas mudanças (`git commit -m 'feat: adiciona NovaFeature'`)
4. Push para a branch (`git push origin feature/NovaFeature`)
5. Abra um Pull Request

---

## 🗺️ Roadmap

- [ ] **Automações Avançadas**: Workflows customizáveis
- [ ] **CRM Integration**: HubSpot, Salesforce, Pipedrive
- [ ] **App Mobile**: React Native para iOS e Android
- [ ] **API Pública**: REST API documentada
- [ ] **Templates**: Templates de mensagens avançados
- [ ] **Reports**: Relatórios avançados e exportação
- [ ] **ERP Integration**: Integração com ERPs

---

## 🤖 Assistente de Instalação com IA

Para facilitar a instalação e configuração do OmniFlow, você pode usar o **Google Gemini** ou outra IA como assistente. A IA pode ajudá-lo a entender a documentação e resolver problemas.

### Como Usar

1. Acesse [Google Gemini](https://gemini.google.com/) ou [Claude](https://claude.ai/)
2. Cole este prompt inicial:

```
Vou te enviar a documentação técnica do OmniFlow, um sistema de 
atendimento multi-tenant. Por favor, analise e me ajude com a 
instalação no meu servidor VPS Ubuntu 22.04.
```

3. Envie o conteúdo do arquivo `COMPLETE_INSTALLATION_GUIDE.md` ou `INSTALLATION.md`
4. Faça suas perguntas específicas

### Exemplos de Perguntas

- "Como configurar o SSL com Let's Encrypt?"
- "Como conectar o WhatsApp Business API?"
- "Como configurar o Stripe para pagamentos?"
- "Como fazer backup do banco de dados?"
- "Como atualizar o sistema para nova versão?"
- "Como configurar o Nginx como reverse proxy?"
- "Como resolver erro de permissão no Docker?"

### Alternativas de IA

| IA | Melhor para | Link |
|----|-------------|------|
| **Google Gemini** | Análise de documentação longa | [gemini.google.com](https://gemini.google.com/) |
| **Claude** | Código e explicações técnicas | [claude.ai](https://claude.ai/) |
| **ChatGPT** | Troubleshooting geral | [chat.openai.com](https://chat.openai.com/) |

> **Dica**: Copie o conteúdo dos arquivos de documentação e peça à IA para explicar passo a passo.

---

## 🆘 Suporte

- 📚 [Documentação Completa](INSTALLATION.md)
- 🔧 [Troubleshooting](TROUBLESHOOTING.md)
- 🐛 [Reportar Bug](https://github.com/Edton180/omniflow-connect-pay/issues)
- 💡 [Solicitar Feature](https://github.com/Edton180/omniflow-connect-pay/issues)

---

## 📄 Licença

Este projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.

⚠️ **Aviso Legal**: O uso comercial sem licença, redistribuição sem autorização, remoção de créditos ou engenharia reversa são proibidos.

---

## 💝 Apoie o Projeto

```
┌────────────────────────────────────────────────────────────────────────────┐
│                                                                            │
│    ████████████████████████████████████████████████████████████████████    │
│    ██                                                              ██      │
│    ██   🔑 PIX: 046.469.472-85 (CPF)                               ██      │
│    ██                                                              ██      │
│    ██   Sua doação ajuda a manter este projeto open source!        ██      │
│    ██                                                              ██      │
│    ████████████████████████████████████████████████████████████████████    │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 🙏 Agradecimentos

- [Lovable](https://lovable.dev) - Plataforma de desenvolvimento
- [shadcn/ui](https://ui.shadcn.com) - Component library
- [Tailwind CSS](https://tailwindcss.com) - CSS framework
- A todos os contribuidores e apoiadores!

---

**Desenvolvido com ❤️ por [Edton180](https://github.com/Edton180)**

**© 2024-2026 OmniFlow. Todos os direitos reservados.**

**Status do Projeto**: ✅ Versão 8.3.4 - Pronto para Produção

- ✅ Fase 1: Fundação Multi-tenant
- ✅ Fase 2: Sistema de Atendimento
- ✅ Fase 3: Integrações de Canais
- ✅ Fase 4: Pagamentos
- ✅ Fase 5: Marca Branca
- ✅ Fase 6: Deploy e Infraestrutura
- ✅ Fase 7: Instalador Profissional v6.0
- ✅ Fase 8: Melhorias PM2, Node.js 20, Correções v8.3.4
