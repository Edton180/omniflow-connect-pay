# 📖 OmniFlow - Manual do Usuário

**Versão 1.0.0** | Última atualização: Dezembro 2025

---

## 📋 Índice

1. [Primeiros Passos](#capítulo-1-primeiros-passos)
2. [Dashboard e Navegação](#capítulo-2-dashboard-e-navegação)
3. [Gerenciamento de Tickets](#capítulo-3-gerenciamento-de-tickets)
4. [Configuração de Canais](#capítulo-4-configuração-de-canais)
5. [CRM e Contatos](#capítulo-5-crm-e-contatos)
6. [Sistema de Pagamentos e Faturas](#capítulo-6-sistema-de-pagamentos-e-faturas)
7. [Personalização (Branding)](#capítulo-7-personalização-branding)
8. [Relatórios e Analytics](#capítulo-8-relatórios-e-analytics)
9. [Administração (Super Admin)](#capítulo-9-administração-super-admin)
10. [FAQ e Troubleshooting](#capítulo-10-faq-e-troubleshooting)

---

## Capítulo 1: Primeiros Passos

### 1.1 Criando sua Conta

1. **Acesse a Landing Page**
   - Navegue até a URL do seu OmniFlow
   - Clique em **"Começar Agora"** ou **"Criar Conta"**

2. **Preencha seus Dados**
   ```
   - Email: seu-email@empresa.com
   - Senha: Mínimo 8 caracteres (letras, números e símbolos)
   - Nome Completo: Seu nome para identificação
   ```

3. **Confirmação de Email**
   - Verifique sua caixa de entrada
   - Clique no link de confirmação (se habilitado)

4. **Primeiro Acesso**
   - O primeiro usuário a se cadastrar é automaticamente **Super Admin**
   - Você será redirecionado para o **Wizard de Setup**

### 1.2 Wizard de Configuração Inicial

O assistente de configuração guia você pelos passos iniciais:

#### Passo 1: Informações da Empresa
- Nome da empresa
- Documento (CNPJ/CPF)
- Endereço completo
- Telefone de contato

#### Passo 2: Configuração de Marca
- Upload do logo
- Cores primária e secundária
- Favicon personalizado

#### Passo 3: Primeiro Canal
- Escolha seu primeiro canal de atendimento
- Configure as credenciais iniciais

#### Passo 4: Planos (Super Admin)
- Configure os planos disponíveis
- Defina preços e recursos

### 1.3 Entendendo os Papéis de Usuário

| Papel | Descrição | Permissões |
|-------|-----------|------------|
| **Super Admin** | Administrador global da plataforma | Acesso total, gerencia todos os tenants |
| **Tenant Admin** | Administrador de uma empresa | Gerencia sua empresa, usuários e configurações |
| **Manager** | Gerente de equipe | Supervisiona agentes, relatórios |
| **Agent** | Atendente | Atende tickets, visualiza contatos |
| **User** | Usuário básico | Acesso limitado |

### 1.4 Navegação Básica

```
┌─────────────────────────────────────────────────────┐
│ ┌─────────┐  OmniFlow         🔔 👤 ⚙️            │
│ │ LOGO    │                                         │
│ └─────────┘                                         │
├─────────────┬───────────────────────────────────────┤
│             │                                       │
│ 📊 Dashboard│                                       │
│ 🎫 Tickets  │         ÁREA DE CONTEÚDO             │
│ 👥 Contatos │                                       │
│ 📱 Canais   │                                       │
│ 💳 Faturas  │                                       │
│ ⚙️ Config   │                                       │
│             │                                       │
└─────────────┴───────────────────────────────────────┘
```

---

## Capítulo 2: Dashboard e Navegação

### 2.1 Visão Geral do Dashboard

O dashboard fornece uma visão instantânea do seu atendimento:

#### Métricas em Tempo Real
- **Tickets Abertos**: Total de tickets aguardando atendimento
- **Tickets Pendentes**: Aguardando resposta do cliente
- **Tickets Resolvidos Hoje**: Finalizados nas últimas 24h
- **Tempo Médio de Resposta**: Performance da equipe

#### Gráficos e Estatísticas
- **Tickets por Canal**: Distribuição WhatsApp, Email, Telegram, etc.
- **Tickets por Status**: Aberto, Em Atendimento, Resolvido
- **Performance Diária**: Evolução ao longo do tempo
- **Agentes Online**: Status da equipe

### 2.2 Atalhos de Teclado

Aumente sua produtividade com atalhos:

| Atalho | Ação |
|--------|------|
| `Ctrl/⌘ + K` | Abrir Command Palette (busca rápida) |
| `Ctrl/⌘ + /` | Exibir ajuda de atalhos |
| `Ctrl/⌘ + N` | Novo ticket |
| `Ctrl/⌘ + B` | Alternar sidebar |
| `Ctrl/⌘ + S` | Salvar alterações |
| `Esc` | Fechar modal/dialog |

### 2.3 Command Palette

Pressione `Ctrl/⌘ + K` para abrir a busca rápida:

- Buscar tickets por número ou assunto
- Navegar para qualquer página
- Buscar contatos
- Executar ações rápidas

### 2.4 Notificações

O sistema de notificações mantém você informado:

- 🔔 **Novos Tickets**: Quando um cliente inicia contato
- 💬 **Novas Mensagens**: Respostas em tickets atribuídos
- ⚠️ **SLA Próximo**: Tickets prestes a violar SLA
- ✅ **Ticket Resolvido**: Confirmação de fechamento

---

## Capítulo 3: Gerenciamento de Tickets

### 3.1 Lista de Tickets

#### Visualizações Disponíveis

1. **Lista Tradicional** (`/tickets`)
   - Visualização em tabela
   - Ordenação por colunas
   - Filtros avançados

2. **Kanban** (`/ticket-kanban`)
   - Arrastar e soltar
   - Colunas por status
   - Visual intuitivo

#### Filtros

| Filtro | Opções |
|--------|--------|
| **Status** | Aberto, Em Atendimento, Pendente, Resolvido, Fechado |
| **Prioridade** | Baixa, Média, Alta, Urgente |
| **Canal** | WhatsApp, Telegram, Email, Instagram, Facebook, WebChat |
| **Agente** | Todos, Meus tickets, Não atribuídos |
| **Período** | Hoje, Esta semana, Este mês, Personalizado |

### 3.2 Detalhes do Ticket

Ao clicar em um ticket, você acessa:

#### Informações do Ticket
- Número do ticket (#1234)
- Status atual
- Prioridade
- Canal de origem
- Data de criação
- SLA (tempo restante)

#### Área de Conversa
- Histórico completo de mensagens
- Mensagens do cliente (esquerda)
- Mensagens do agente (direita)
- Notas privadas (amarelo)

#### Ações Disponíveis

```
┌────────────────────────────────────────┐
│ 📎 Anexar  📷 Foto  🎤 Áudio  📋 Quick │
├────────────────────────────────────────┤
│                                        │
│  [Campo de mensagem]              ➤   │
│                                        │
└────────────────────────────────────────┘
```

### 3.3 Respondendo Tickets

#### Mensagem Normal
1. Digite sua mensagem
2. Clique em enviar ou pressione `Enter`

#### Anexar Mídia
1. Clique no ícone 📎
2. Selecione o arquivo
3. Formatos suportados: Imagens, PDFs, Documentos

#### Gravar Áudio
1. Clique no ícone 🎤
2. Grave sua mensagem
3. Clique para enviar

#### Respostas Rápidas (Quick Replies)
1. Clique em 📋
2. Selecione uma resposta pré-configurada
3. A mensagem será inserida automaticamente

### 3.4 Notas Privadas

Notas visíveis apenas para a equipe:

1. Clique em "Nota Privada"
2. Digite sua nota
3. A nota aparece com fundo amarelo
4. **Nunca enviada ao cliente**

### 3.5 Transferência de Tickets

#### Transferir para Agente
1. Clique em "Transferir"
2. Selecione o agente
3. Opcionalmente, adicione uma nota

#### Transferir para Fila
1. Clique em "Transferir"
2. Selecione a fila
3. O ticket entra na distribuição

#### Transferir para Bot
1. Clique em "Transferir"
2. Selecione "Bot/IA"
3. O chatbot assume

### 3.6 Ações em Massa

Selecione múltiplos tickets para:

- **Resolver em Massa**: Fechar vários tickets
- **Atribuir em Massa**: Definir agente
- **Adicionar Tags**: Categorizar
- **Mudar Prioridade**: Ajustar urgência

---

## Capítulo 4: Configuração de Canais

### 4.1 WhatsApp Business API

#### Pré-requisitos
- Conta Meta Business verificada
- Número de telefone dedicado
- Conta WhatsApp Business API

#### Configuração

1. **Acesse Canais → WhatsApp**
2. **Preencha as Credenciais**:
   ```
   - Phone Number ID: obtido no Meta Business Suite
   - Access Token: token de acesso permanente
   - Business Account ID: ID da conta Business
   - Webhook Verify Token: token personalizado
   ```

3. **Configure o Webhook no Meta**:
   ```
   URL: https://seu-dominio.com/api/waba-webhook
   Verify Token: [seu token]
   ```

4. **Eventos a Selecionar**:
   - messages
   - message_status

#### Templates de Mensagem
- Acesse **WhatsApp Templates** para gerenciar templates
- Templates precisam de aprovação da Meta
- Use para iniciar conversas fora da janela de 24h

### 4.2 Telegram

#### Criando o Bot

1. Converse com [@BotFather](https://t.me/BotFather)
2. Execute `/newbot`
3. Defina nome e username
4. Copie o token

#### Configuração no OmniFlow

1. **Acesse Canais → Telegram**
2. **Preencha**:
   ```
   - Bot Token: token do BotFather
   - Nome do Bot: identificação interna
   ```

3. **Webhook automático**: O sistema configura automaticamente

#### Funcionalidades
- Receber mensagens de texto
- Receber e enviar imagens
- Receber e enviar documentos
- Status online do contato

### 4.3 Email (SMTP)

#### Configuração

1. **Acesse Canais → Email**
2. **Configure o SMTP**:
   ```
   - Host SMTP: smtp.gmail.com (exemplo)
   - Porta: 587 (TLS) ou 465 (SSL)
   - Usuário: seu-email@dominio.com
   - Senha: senha de aplicativo
   - From Name: Nome de Exibição
   ```

3. **Testar Conexão**: Envie um email de teste

#### Dicas
- Gmail: Use "Senha de Aplicativo" (não a senha normal)
- Office 365: Verifique se SMTP está habilitado
- Custom: Consulte seu provedor

### 4.4 Instagram Direct

#### Pré-requisitos
- Conta Instagram Business/Creator
- Página do Facebook vinculada
- App Meta configurado

#### Configuração

1. **Acesse Canais → Instagram**
2. **Conecte via OAuth**
3. **Permissões necessárias**:
   - instagram_manage_messages
   - pages_read_engagement

### 4.5 Facebook Messenger

#### Configuração

1. **Acesse Canais → Facebook**
2. **Preencha**:
   ```
   - Page ID: ID da página
   - Page Access Token: token de acesso
   - App Secret: para validação de webhook
   ```

3. **Configure Webhook no Meta**:
   ```
   URL: https://seu-dominio.com/api/facebook-webhook
   ```

### 4.6 WebChat (Widget)

#### Configuração

1. **Acesse Canais → WebChat**
2. **Personalize**:
   - Cores do widget
   - Mensagem de boas-vindas
   - Posição na tela
   - Avatar do bot

3. **Copie o Código**:
   ```html
   <script src="https://seu-omniflow.com/webchat.js"></script>
   <script>
     OmniflowChat.init({
       tenantId: 'seu-tenant-id',
       channelId: 'seu-channel-id'
     });
   </script>
   ```

4. **Cole no seu site** antes de `</body>`

### 4.7 Horário de Funcionamento

Configure quando cada canal está disponível:

1. **Acesse a configuração do canal**
2. **Clique em "Horário de Funcionamento"**
3. **Configure**:
   ```
   Segunda a Sexta: 08:00 - 18:00
   Sábado: 09:00 - 13:00
   Domingo: Fechado
   ```

4. **Mensagem fora do horário**: Personalize a resposta automática

### 4.8 Menu Interativo

Crie menus para roteamento automático:

1. **Acesse Canais → [Canal] → Menu**
2. **Crie opções**:
   ```
   1 - Vendas → Fila: Vendas
   2 - Suporte → Fila: Suporte
   3 - Financeiro → Fila: Financeiro
   4 - Falar com Humano → Agente Disponível
   ```

3. **Configure ação para cada opção**

---

## Capítulo 5: CRM e Contatos

### 5.1 Lista de Contatos

#### Visualização
- Nome e avatar
- Telefone/Email
- Tags
- Último contato
- Canal de origem

#### Ações
- **Novo Contato**: Cadastro manual
- **Importar**: CSV/Excel
- **Exportar**: Download da base

### 5.2 Detalhes do Contato

#### Informações
- Nome completo
- Telefone
- Email
- Endereço
- Tags/Categorias
- Campos customizados

#### Histórico
- Todos os tickets do contato
- Timeline de interações
- Notas da equipe

### 5.3 Tags e Segmentação

#### Criando Tags

1. **Acesse Contatos → Tags**
2. **Clique em "Nova Tag"**
3. **Configure**:
   - Nome da tag
   - Cor

#### Aplicando Tags

1. Selecione um ou mais contatos
2. Clique em "Adicionar Tag"
3. Selecione as tags

#### Filtrando por Tags

1. Use o filtro na lista de contatos
2. Selecione as tags desejadas
3. A lista é atualizada em tempo real

### 5.4 Notas de Contato

Adicione informações importantes sobre o contato:

1. Acesse o perfil do contato
2. Clique em "Nova Nota"
3. Digite sua observação
4. Visível para toda a equipe

### 5.5 CRM Kanban

Gerencie leads e oportunidades:

#### Colunas Padrão
- Novo Lead
- Em Negociação
- Proposta Enviada
- Fechado/Ganho
- Fechado/Perdido

#### Usando o Kanban
1. Arraste cards entre colunas
2. Clique para ver detalhes
3. Adicione valor estimado
4. Defina data de previsão

---

## Capítulo 6: Sistema de Pagamentos e Faturas

### 6.1 Visão Geral

O OmniFlow possui um sistema completo de cobrança:

- **Planos**: Defina diferentes níveis de serviço
- **Assinaturas**: Gerencie recorrência
- **Faturas**: Gere e acompanhe cobranças
- **Gateways**: Múltiplas formas de pagamento

### 6.2 Configurando Gateways

#### Stripe (Internacional)

1. **Acesse Pagamentos → Gateways**
2. **Selecione Stripe**
3. **Configure**:
   ```
   - Publishable Key: pk_live_xxx
   - Secret Key: sk_live_xxx
   - Webhook Secret: whsec_xxx
   ```

4. **Configure Webhook no Stripe**:
   ```
   URL: https://seu-omniflow.com/api/stripe-webhook
   Eventos: checkout.session.completed, invoice.paid, customer.subscription.*
   ```

#### Mercado Pago (Brasil)

1. **Acesse Pagamentos → Gateways**
2. **Selecione Mercado Pago**
3. **Configure**:
   ```
   - Access Token: APP_USR-xxx
   - Public Key: APP_USR-xxx
   ```

4. **Webhook**:
   ```
   URL: https://seu-omniflow.com/api/mercadopago-webhook
   ```

#### Asaas (Brasil)

1. **Acesse Pagamentos → Gateways**
2. **Selecione Asaas**
3. **Configure**:
   ```
   - API Key: $aact_xxx
   - Ambiente: Produção ou Sandbox
   ```

4. **Webhook**:
   ```
   URL: https://seu-omniflow.com/api/asaas-webhook
   ```

#### PayPal

1. **Acesse Pagamentos → Gateways**
2. **Selecione PayPal**
3. **Configure**:
   ```
   - Client ID: xxx
   - Client Secret: xxx
   - Ambiente: Live ou Sandbox
   ```

#### Pagamento Manual (PIX/Transferência)

1. **Acesse Pagamentos → Pagamento Manual**
2. **Configure**:
   - Chave PIX
   - Dados bancários
   - Instruções para o cliente

### 6.3 Gerenciando Planos

#### Criar Plano

1. **Acesse Pagamentos → Planos**
2. **Clique em "Novo Plano"**
3. **Configure**:
   ```
   - Nome: Plano Básico
   - Preço: R$ 99,00
   - Período: Mensal/Anual
   - Recursos:
     • 3 Agentes
     • 2 Canais
     • 1.000 Mensagens/mês
   ```

#### Recursos do Plano

| Recurso | Descrição |
|---------|-----------|
| Limite de Agentes | Quantos usuários podem atender |
| Limite de Canais | Quantos canais ativos |
| Limite de Mensagens | Volume mensal |
| Acesso a IA | Funcionalidades de IA |
| Marca Branca | Customização completa |

### 6.4 Faturas

#### Gerando Faturas

1. **Acesse Faturas**
2. **Clique em "Nova Fatura"**
3. **Preencha**:
   - Cliente/Tenant
   - Valor
   - Descrição
   - Vencimento

#### Status de Faturas

| Status | Descrição |
|--------|-----------|
| **Pendente** | Aguardando pagamento |
| **Pago** | Pagamento confirmado |
| **Vencido** | Prazo expirado |
| **Cancelado** | Fatura cancelada |

#### Ações

- **Enviar Lembrete**: Notificar cliente
- **Marcar como Pago**: Baixa manual
- **Cancelar**: Anular fatura
- **Ver Comprovante**: Se pagamento manual

### 6.5 Assinaturas

#### Ciclo de Vida

```
Criação → Período Trial → Ativa → Renovação Automática
                              ↓
                         Cancelamento → Expirada
```

#### Gerenciando Assinaturas

1. **Acesse Pagamentos → Assinaturas**
2. **Visualize**:
   - Status atual
   - Próxima cobrança
   - Histórico de pagamentos

3. **Ações**:
   - Upgrade/Downgrade de plano
   - Cancelar assinatura
   - Pausar cobrança

---

## Capítulo 7: Personalização (Branding)

### 7.1 Marca Branca

O OmniFlow permite personalização completa:

#### Elementos Customizáveis
- Logo
- Favicon
- Cores (primária, secundária, accent)
- Nome da aplicação
- Domínio personalizado

### 7.2 Configurando sua Marca

1. **Acesse Configurações → Branding**

2. **Upload de Logo**:
   - Formato: PNG, SVG, JPEG
   - Tamanho recomendado: 200x60px
   - Fundo transparente (preferível)

3. **Cores**:
   ```
   Cor Primária: #3B82F6 (azul)
   Cor Secundária: #10B981 (verde)
   Cor de Destaque: #F59E0B (laranja)
   ```

4. **Favicon**:
   - Formato: ICO, PNG
   - Tamanho: 32x32px ou 64x64px

### 7.3 Landing Page

Personalize sua página de vendas:

1. **Acesse Landing Page Editor**

2. **Seções Editáveis**:
   - Hero (título, subtítulo, CTA)
   - Features (recursos)
   - Preços (planos)
   - Testimonials
   - Footer

3. **SEO**:
   - Meta título
   - Meta descrição
   - Open Graph image

### 7.4 Domínio Personalizado

#### Configurando Domínio Próprio

1. **No seu provedor DNS**, crie:
   ```
   Tipo: CNAME
   Nome: app (ou @)
   Valor: seu-app.lovable.app
   ```

2. **No OmniFlow**:
   - Acesse Configurações → Domínios
   - Adicione seu domínio
   - Aguarde verificação DNS

3. **SSL Automático**: Certificado gerado automaticamente

---

## Capítulo 8: Relatórios e Analytics

### 8.1 Dashboard de Analytics

Acesse métricas avançadas em **Analytics Avançados**:

#### Métricas Disponíveis

| Categoria | Métricas |
|-----------|----------|
| **Volume** | Total de tickets, por canal, por período |
| **Performance** | Tempo médio de resposta, tempo de resolução |
| **Qualidade** | CSAT, NPS, taxa de resolução |
| **Agentes** | Tickets por agente, performance individual |

### 8.2 Relatórios de Agentes

Acompanhe a performance da equipe:

- Tickets atendidos
- Tempo médio de resposta
- Avaliações recebidas
- Horários de pico

### 8.3 Exportação de Relatórios

1. **Acesse Relatórios → Exportar**
2. **Selecione**:
   - Tipo de relatório
   - Período
   - Formato (PDF, Excel, CSV)
3. **Clique em Exportar**

### 8.4 Relatórios Financeiros

Para Super Admins:

- Receita mensal
- MRR (Monthly Recurring Revenue)
- Churn rate
- LTV (Lifetime Value)
- Faturas pendentes vs pagas

---

## Capítulo 9: Administração (Super Admin)

### 9.1 Painel Super Admin

Acesso exclusivo para administradores globais:

#### Menu Administrativo

```
🏢 Tenants          - Gerenciar empresas
👥 Usuários         - Todos os usuários
💳 Planos           - Configurar planos
🔌 Canais Globais   - Canais compartilhados
📊 Relatórios       - Analytics globais
⚙️ Configurações    - Config. do sistema
```

### 9.2 Gerenciamento de Tenants

#### Criar Novo Tenant

1. **Acesse Tenants → Novo**
2. **Preencha**:
   ```
   - Nome da Empresa
   - Domínio/Subdomínio
   - Plano inicial
   - Email do Admin
   ```

3. **O admin receberá email com instruções**

#### Ações em Tenants

| Ação | Descrição |
|------|-----------|
| **Editar** | Modificar dados |
| **Suspender** | Bloquear acesso temporário |
| **Deletar** | Remover permanentemente |
| **Impersonar** | Acessar como se fosse o admin |

### 9.3 Gerenciamento de Usuários

#### Criar Usuário

1. **Acesse Usuários → Novo**
2. **Preencha dados e selecione tenant**
3. **Defina papel (role)**

#### Permissões

Configure permissões granulares:

- Ver tickets
- Editar tickets
- Deletar tickets
- Gerenciar usuários
- Acessar relatórios
- Configurar canais

### 9.4 Configurações do Sistema

#### IA Global

- Habilitar/desabilitar IA
- Configurar providers
- Definir limites de uso

#### Segurança

- Políticas de senha
- 2FA obrigatório
- Tempo de sessão

#### Integrações

- N8N webhook URL
- Configurações de API

### 9.5 Logs de Auditoria

Acompanhe todas as ações do sistema:

- Login/Logout
- Criação de registros
- Modificações
- Exclusões
- Ações administrativas

---

## Capítulo 10: FAQ e Troubleshooting

### 10.1 Perguntas Frequentes

#### Geral

**P: Como resetar minha senha?**
R: Na tela de login, clique em "Esqueci minha senha" e siga as instruções enviadas por email.

**P: Posso usar o OmniFlow no celular?**
R: Sim! A interface é responsiva e funciona em dispositivos móveis.

**P: Quantos agentes posso ter?**
R: Depende do seu plano. Verifique em Configurações → Plano.

#### Tickets

**P: Por que não recebo novos tickets?**
R: Verifique:
1. Canal está ativo
2. Webhook configurado corretamente
3. Você está na fila correta
4. Não há filtros ativos

**P: Como transferir um ticket?**
R: Abra o ticket → Clique em Transferir → Selecione agente ou fila.

#### Canais

**P: WhatsApp não conecta. O que fazer?**
R: Verifique:
1. Token não expirou
2. Phone Number ID correto
3. Webhook URL acessível (HTTPS)
4. Eventos configurados no Meta

**P: Email não envia. Como resolver?**
R: Verifique:
1. Credenciais SMTP corretas
2. Porta correta (587 TLS ou 465 SSL)
3. "Senha de aplicativo" se Gmail
4. Firewall não bloqueando

### 10.2 Troubleshooting

#### Erro: "Sessão Expirada"
```
Solução:
1. Faça logout
2. Limpe cookies do navegador
3. Faça login novamente
```

#### Erro: "Não autorizado"
```
Solução:
1. Verifique suas permissões
2. Contate o administrador
3. Se persistir, faça logout/login
```

#### Erro: "Falha ao carregar dados"
```
Solução:
1. Recarregue a página (F5)
2. Verifique conexão com internet
3. Tente em aba anônima
4. Contate o suporte
```

#### WebChat não aparece no site
```
Solução:
1. Verifique se o script está antes de </body>
2. Confirme tenant_id e channel_id
3. Abra console do navegador (F12)
4. Verifique erros de JavaScript
```

#### Webhook não recebe mensagens
```
Solução:
1. URL deve ser HTTPS válido
2. Certificado SSL válido
3. Servidor respondendo (200 OK)
4. Firewall liberando porta 443
```

### 10.3 Contato e Suporte

- **Documentação**: Links no GitHub
- **Issues**: Reporte bugs no repositório
- **Email**: suporte@seu-dominio.com

---

## Apêndice A: Glossário

| Termo | Definição |
|-------|-----------|
| **Tenant** | Empresa/cliente que usa a plataforma |
| **Ticket** | Atendimento/conversa com cliente |
| **Canal** | Meio de comunicação (WhatsApp, Email, etc.) |
| **Fila** | Grupo de agentes que recebe tickets |
| **SLA** | Acordo de nível de serviço (tempo de resposta) |
| **Webhook** | URL que recebe notificações automáticas |
| **CSAT** | Customer Satisfaction Score |
| **RLS** | Row Level Security (isolamento de dados) |

---

## Apêndice B: Atalhos de Teclado Completos

| Atalho | Ação | Onde |
|--------|------|------|
| `Ctrl/⌘ + K` | Command Palette | Global |
| `Ctrl/⌘ + /` | Ajuda de atalhos | Global |
| `Ctrl/⌘ + N` | Novo ticket | Tickets |
| `Ctrl/⌘ + B` | Toggle sidebar | Global |
| `Ctrl/⌘ + Enter` | Enviar mensagem | Ticket Detail |
| `Ctrl/⌘ + Shift + P` | Nota privada | Ticket Detail |
| `Escape` | Fechar modal | Global |
| `↑` / `↓` | Navegar lista | Listas |
| `Enter` | Selecionar item | Listas |

---

## Apêndice C: Requisitos do Sistema

### Navegadores Suportados

| Navegador | Versão Mínima |
|-----------|---------------|
| Chrome | 90+ |
| Firefox | 88+ |
| Safari | 14+ |
| Edge | 90+ |

### Requisitos de Rede

- Conexão estável com internet
- HTTPS para webhooks
- Portas 80/443 liberadas
- WebSocket suportado

---

**Última Atualização**: Dezembro 2025  
**Versão do Manual**: 1.0.0  
**Versão do OmniFlow**: 1.0.0
