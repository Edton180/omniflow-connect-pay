# 🔌 OmniFlow v8.7.0 - API Reference

Documentação completa das APIs e Edge Functions do sistema OmniFlow.

---

## 📑 Índice

1. [Visão Geral](#-visão-geral)
2. [Autenticação](#-autenticação-1)
3. [Edge Functions](#-edge-functions)
4. [Webhooks de Canais](#-webhooks-de-canais)
5. [Webhooks de Pagamento](#-webhooks-de-pagamento)
6. [Funções de IA](#-funções-de-ia)
7. [Funções de Broadcast](#-funções-de-broadcast)
8. [Funções Administrativas](#-funções-administrativas)
9. [Códigos de Erro](#-códigos-de-erro)
10. [Rate Limiting](#-rate-limiting)

---

## 🌐 Visão Geral

### Base URL

```
https://[PROJECT_ID].supabase.co/functions/v1/
```

Para o projeto OmniFlow:
```
https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/
```

### Headers Padrão

```http
Content-Type: application/json
Authorization: Bearer <SUPABASE_ANON_KEY>
```

### Formato de Resposta

**Sucesso (2xx):**
```json
{
  "success": true,
  "data": { },
  "message": "Operação realizada com sucesso"
}
```

**Erro (4xx/5xx):**
```json
{
  "success": false,
  "error": "Descrição do erro",
  "code": "ERROR_CODE"
}
```

---

## 🔐 Autenticação

### Tipos de Autenticação

| Tipo | Uso | Header |
|------|-----|--------|
| **Anon Key** | Operações públicas | `Authorization: Bearer <ANON_KEY>` |
| **User JWT** | Operações autenticadas | `Authorization: Bearer <USER_JWT>` |
| **Service Role** | Operações administrativas | Apenas server-side |

### Obter Token de Usuário

```typescript
import { supabase } from '@/integrations/supabase/client';

// Login
const { data, error } = await supabase.auth.signInWithPassword({
  email: 'usuario@exemplo.com',
  password: 'senha123'
});

// Token JWT
const token = data.session?.access_token;
```

---

## 📦 Edge Functions

### Lista Completa de Funções

| Função | Método | Descrição | Autenticação |
|--------|--------|-----------|--------------|
| `signup-user` | POST | Registro de novos usuários | Público |
| `create-user` | POST | Criação de usuário por admin | Autenticado |
| `create-tenant` | POST | Criação de tenant | Super Admin |
| `delete-all-users` | DELETE | Deletar todos usuários (dev) | Super Admin |
| `waba-webhook` | POST/GET | Webhook WhatsApp Business | Público |
| `send-waba-message` | POST | Enviar mensagem WABA | Autenticado |
| `manage-waba-templates` | POST | Gerenciar templates WABA | Tenant Admin |
| `telegram-webhook` | POST | Webhook Telegram | Público |
| `send-telegram-message` | POST | Enviar mensagem Telegram | Autenticado |
| `send-telegram-media` | POST | Enviar mídia Telegram | Autenticado |
| `delete-telegram-message` | POST | Deletar mensagem Telegram | Autenticado |
| `telegram-auto-webhook` | POST | Auto-configurar webhook | Tenant Admin |
| `telegram-check-online` | POST | Verificar status online | Autenticado |
| `facebook-webhook` | POST/GET | Webhook Facebook | Público |
| `send-facebook-message` | POST | Enviar mensagem Facebook | Autenticado |
| `send-instagram-message` | POST | Enviar DM Instagram | Autenticado |
| `evolution-webhook` | POST | Webhook Evolution API | Público |
| `send-evolution-message` | POST | Enviar via Evolution | Autenticado |
| `webchat-webhook` | POST | Webhook WebChat | Público |
| `ai-chatbot` | POST | Chatbot com IA | Autenticado |
| `ai-suggestions` | POST | Sugestões de resposta | Autenticado |
| `test-ai-provider` | POST | Testar provedor de IA | Tenant Admin |
| `stripe-webhook` | POST | Webhook Stripe | Público |
| `mercadopago-webhook` | POST | Webhook Mercado Pago | Público |
| `asaas-webhook` | POST | Webhook Asaas | Público |
| `paypal-webhook` | POST | Webhook PayPal | Público |
| `manual-payment-webhook` | POST | Webhook pagamento manual | Público |
| `init-checkout` | POST | Iniciar checkout | Autenticado |
| `process-invoice-payment` | POST | Processar pagamento | Super Admin |
| `test-gateway` | POST | Testar gateway | Super Admin |
| `generate-invoice` | POST | Gerar fatura | Tenant Admin |
| `send-invoice-notification` | POST | Notificar fatura | Autenticado |
| `check-expired-subscriptions` | POST | Verificar expiração | Cron |
| `execute-broadcast` | POST | Executar broadcast | Tenant Admin |
| `send-auto-message` | POST | Mensagem automática | Interno |
| `send-evaluation` | POST | Enviar avaliação CSAT | Interno |
| `n8n-webhook` | POST | Webhook n8n | Autenticado |
| `get-system-secrets` | GET | Obter secrets | Super Admin |
| `save-system-secrets` | POST | Salvar secrets | Super Admin |
| `manage-twilio-templates` | POST | Gerenciar templates Twilio | Tenant Admin |
| `send-twilio-message` | POST | Enviar via Twilio | Autenticado |
| `twilio-webhook` | POST | Webhook Twilio | Público |
| `update-contacts-online-status` | POST | Atualizar status online | Cron |

---

## 📱 Webhooks de Canais

### POST `/waba-webhook` - WhatsApp Business API

**Verificação (GET):**
```
GET /waba-webhook?hub.mode=subscribe&hub.verify_token=<token>&hub.challenge=<challenge>
```

**Webhook Payload:**
```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "WABA_ID",
    "changes": [{
      "value": {
        "messaging_product": "whatsapp",
        "metadata": {
          "display_phone_number": "5511999999999",
          "phone_number_id": "PHONE_NUMBER_ID"
        },
        "messages": [{
          "from": "5511888888888",
          "id": "wamid.xxx",
          "timestamp": "1234567890",
          "type": "text",
          "text": { "body": "Olá!" }
        }]
      }
    }]
  }]
}
```

**Tipos de Mensagem Suportados:**
- `text` - Mensagem de texto
- `image` - Imagem
- `audio` - Áudio
- `video` - Vídeo
- `document` - Documento
- `location` - Localização
- `interactive` - Botões/Listas
- `reaction` - Reações

---

### POST `/send-waba-message` - Enviar Mensagem WhatsApp

**Autenticação:** Bearer Token

**Enviar Texto:**
```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/send-waba-message' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "channel_id": "uuid-do-canal",
    "to": "5511999999999",
    "type": "text",
    "content": "Olá! Como posso ajudar?"
  }'
```

**Enviar Mídia:**
```json
{
  "channel_id": "uuid-do-canal",
  "to": "5511999999999",
  "type": "image",
  "media_url": "https://exemplo.com/imagem.jpg",
  "caption": "Legenda opcional"
}
```

**Enviar Template:**
```json
{
  "channel_id": "uuid-do-canal",
  "to": "5511999999999",
  "type": "template",
  "template_name": "nome_do_template",
  "template_language": "pt_BR",
  "template_params": ["param1", "param2"]
}
```

**Enviar Botões Interativos:**
```json
{
  "channel_id": "uuid-do-canal",
  "to": "5511999999999",
  "type": "interactive",
  "interactive": {
    "type": "button",
    "body": {
      "text": "Escolha uma opção:"
    },
    "action": {
      "buttons": [
        { "type": "reply", "reply": { "id": "opt1", "title": "Opção 1" } },
        { "type": "reply", "reply": { "id": "opt2", "title": "Opção 2" } }
      ]
    }
  }
}
```

---

### POST `/telegram-webhook` - Webhook Telegram

**Payload:**
```json
{
  "update_id": 123456789,
  "message": {
    "message_id": 1,
    "from": {
      "id": 123456789,
      "first_name": "João",
      "username": "joao"
    },
    "chat": {
      "id": 123456789,
      "type": "private"
    },
    "date": 1234567890,
    "text": "Olá!"
  }
}
```

---

### POST `/send-telegram-message` - Enviar Mensagem Telegram

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/send-telegram-message' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "channel_id": "uuid-do-canal",
    "chat_id": "123456789",
    "text": "Mensagem de texto",
    "parse_mode": "HTML"
  }'
```

**Com Inline Keyboard:**
```json
{
  "channel_id": "uuid-do-canal",
  "chat_id": "123456789",
  "text": "Escolha uma opção:",
  "reply_markup": {
    "inline_keyboard": [
      [
        { "text": "Opção 1", "callback_data": "opt1" },
        { "text": "Opção 2", "callback_data": "opt2" }
      ]
    ]
  }
}
```

---

### POST `/send-telegram-media` - Enviar Mídia Telegram

```json
{
  "channel_id": "uuid-do-canal",
  "chat_id": "123456789",
  "type": "photo",
  "media_url": "https://exemplo.com/foto.jpg",
  "caption": "Legenda opcional"
}
```

**Tipos de Mídia:**
- `photo` - Foto
- `video` - Vídeo
- `audio` - Áudio
- `document` - Documento
- `voice` - Mensagem de voz

---

### POST `/evolution-webhook` - Webhook Evolution API

```json
{
  "event": "messages.upsert",
  "instance": "instancia123",
  "data": {
    "key": {
      "remoteJid": "5511999999999@s.whatsapp.net",
      "fromMe": false,
      "id": "message-id"
    },
    "pushName": "João",
    "message": {
      "conversation": "Olá!"
    }
  }
}
```

---

### POST `/send-evolution-message` - Enviar via Evolution

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/send-evolution-message' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "channel_id": "uuid-do-canal",
    "to": "5511999999999",
    "type": "text",
    "content": "Mensagem de texto"
  }'
```

---

## 💳 Webhooks de Pagamento

### POST `/stripe-webhook` - Webhook Stripe

**Header Obrigatório:**
```http
Stripe-Signature: t=xxx,v1=xxx,v0=xxx
```

**Eventos Processados:**

| Evento | Ação |
|--------|------|
| `checkout.session.completed` | Marca pagamento como pago |
| `invoice.paid` | Atualiza fatura |
| `invoice.payment_failed` | Marca como falha |
| `customer.subscription.created` | Cria assinatura |
| `customer.subscription.updated` | Atualiza assinatura |
| `customer.subscription.deleted` | Cancela assinatura |

---

### POST `/mercadopago-webhook` - Webhook Mercado Pago

**Eventos Processados:**

| Evento | Ação |
|--------|------|
| `payment.created` | Registra pagamento |
| `payment.approved` | Marca como pago |
| `payment.pending` | Marca como pendente |
| `payment.rejected` | Marca como rejeitado |

---

### POST `/asaas-webhook` - Webhook Asaas

**Eventos Processados:**

| Evento | Ação |
|--------|------|
| `PAYMENT_RECEIVED` | Marca como pago |
| `PAYMENT_OVERDUE` | Marca como vencido |
| `PAYMENT_CONFIRMED` | Confirma pagamento |
| `PAYMENT_DELETED` | Remove pagamento |

---

### POST `/init-checkout` - Iniciar Checkout

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/init-checkout' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "invoice_id": "uuid-da-fatura",
    "gateway": "stripe",
    "success_url": "https://app.../success",
    "cancel_url": "https://app.../cancel"
  }'
```

**Resposta:**
```json
{
  "success": true,
  "checkout_url": "https://checkout.stripe.com/c/pay/...",
  "session_id": "cs_xxx"
}
```

---

### POST `/test-gateway` - Testar Gateway

```json
{
  "gateway": "stripe",
  "config": {
    "api_key": "sk_test_..."
  }
}
```

**Resposta:**
```json
{
  "success": true,
  "message": "Gateway conectado com sucesso",
  "details": {
    "account_name": "Minha Empresa",
    "currency": "BRL"
  }
}
```

---

## 🤖 Funções de IA

### POST `/ai-chatbot` - Chatbot com IA

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/ai-chatbot' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "tenant_id": "uuid-do-tenant",
    "channel_id": "uuid-do-canal",
    "contact_id": "uuid-do-contato",
    "message": "Qual o horário de funcionamento?",
    "conversation_history": [
      { "role": "user", "content": "Olá" },
      { "role": "assistant", "content": "Olá! Como posso ajudar?" }
    ]
  }'
```

**Resposta:**
```json
{
  "success": true,
  "response": "Nosso horário de funcionamento é de segunda a sexta, das 8h às 18h.",
  "action": null,
  "confidence": 0.95,
  "source": "knowledge_base"
}
```

**Ações Possíveis:**
- `null` - Resposta normal
- `transfer_to_human` - Transferir para agente
- `create_ticket` - Criar ticket
- `end_conversation` - Encerrar conversa

---

### POST `/ai-suggestions` - Sugestões de Resposta

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/ai-suggestions' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "tenant_id": "uuid-do-tenant",
    "ticket_id": "uuid-do-ticket",
    "last_message": "Preciso de ajuda com meu pedido",
    "context": {
      "channel": "whatsapp",
      "contact_name": "João Silva"
    }
  }'
```

**Resposta:**
```json
{
  "success": true,
  "suggestions": [
    {
      "text": "Olá João! Claro, ficarei feliz em ajudar com seu pedido. Poderia me informar o número do pedido?",
      "tone": "professional"
    },
    {
      "text": "Oi João! Sem problemas, vou verificar seu pedido. Qual é o número?",
      "tone": "friendly"
    },
    {
      "text": "Prezado João, estarei auxiliando com seu pedido. Por gentileza, informe o número de protocolo.",
      "tone": "formal"
    }
  ]
}
```

---

### POST `/test-ai-provider` - Testar Provedor de IA

```json
{
  "provider": "openai",
  "api_key": "sk-...",
  "model": "gpt-4"
}
```

**Resposta:**
```json
{
  "success": true,
  "message": "Provedor conectado com sucesso",
  "available_models": ["gpt-4", "gpt-4-turbo", "gpt-3.5-turbo"]
}
```

---

## 📢 Funções de Broadcast

### POST `/execute-broadcast` - Executar Broadcast

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/execute-broadcast' \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "campaign_id": "uuid-da-campanha"
  }'
```

**Resposta:**
```json
{
  "success": true,
  "total": 150,
  "sent": 148,
  "failed": 2,
  "pending": 0
}
```

---

## 🔧 Funções Administrativas

### POST `/signup-user` - Registro de Usuário

```json
{
  "email": "usuario@exemplo.com",
  "password": "senhaSegura123",
  "full_name": "Nome Completo",
  "company_name": "Empresa Exemplo",
  "company_document": "12345678000100"
}
```

**Lógica de Roles:**
1. Primeiro usuário do sistema → `super_admin`
2. Cadastro com empresa → `tenant_admin`
3. Cadastro simples → `user`

---

### POST `/create-user` - Criar Usuário (Admin)

```json
{
  "email": "agente@empresa.com",
  "password": "senhaSegura123",
  "full_name": "Nome do Agente",
  "tenant_id": "uuid-do-tenant",
  "role": "agent"
}
```

**Roles válidas:** `user`, `agent`, `manager`, `tenant_admin`

---

### POST `/create-tenant` - Criar Tenant

```json
{
  "name": "Empresa Exemplo",
  "slug": "empresa-exemplo",
  "plan_id": "uuid-do-plano",
  "admin_email": "admin@empresa.com",
  "admin_password": "senhaAdmin123",
  "admin_name": "Nome do Admin"
}
```

---

## ❌ Códigos de Erro

| Código | Descrição | Solução |
|--------|-----------|---------|
| `UNAUTHORIZED` | Token inválido ou expirado | Renovar autenticação |
| `FORBIDDEN` | Sem permissão | Verificar role do usuário |
| `NOT_FOUND` | Recurso não encontrado | Verificar IDs |
| `VALIDATION_ERROR` | Dados inválidos | Verificar payload |
| `RATE_LIMITED` | Muitas requisições | Aguardar e tentar novamente |
| `CHANNEL_ERROR` | Erro no canal | Verificar configuração |
| `GATEWAY_ERROR` | Erro no gateway | Verificar credenciais |
| `AI_ERROR` | Erro na IA | Verificar provedor |
| `INTERNAL_ERROR` | Erro interno | Contatar suporte |

---

## ⚡ Rate Limiting

### Limites por Endpoint

| Endpoint | Limite | Janela |
|----------|--------|--------|
| **Webhooks** | 1000 req | 1 min |
| **Mensagens** | 60 req | 1 min |
| **IA** | 30 req | 1 min |
| **Admin** | 100 req | 1 min |
| **Broadcast** | 5 req | 1 min |

### Headers de Rate Limit

```http
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 45
X-RateLimit-Reset: 1640000000
```

### Resposta de Rate Limit (429)

```json
{
  "success": false,
  "error": "Rate limit exceeded",
  "code": "RATE_LIMITED",
  "retry_after": 60
}
```

---

## 🔒 Segurança

### Validação de Webhooks

**Stripe:**
```typescript
const sig = req.headers.get('stripe-signature');
const event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
```

**Mercado Pago:**
```typescript
const xSignature = req.headers.get('x-signature');
// Validar HMAC-SHA256
```

**Telegram:**
```typescript
// Token na URL já é validação
// Verificar IP de origem se necessário
```

### Boas Práticas

1. ✅ Sempre validar assinaturas de webhooks
2. ✅ Usar HTTPS em produção
3. ✅ Não expor service role key no frontend
4. ✅ Implementar idempotency para pagamentos
5. ✅ Logar eventos sem dados sensíveis

---

**Última atualização:** v8.7.0 - Janeiro 2026
