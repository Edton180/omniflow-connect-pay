# 🔌 OmniFlow - API Reference

Documentação completa das APIs e Edge Functions do sistema OmniFlow.

---

## 📑 Índice

1. [Visão Geral](#-visão-geral)
2. [Autenticação](#-autenticação)
3. [Webhooks de Canais](#-webhooks-de-canais)
4. [Webhooks de Pagamento](#-webhooks-de-pagamento)
5. [Funções de IA](#-funções-de-ia)
6. [Funções Administrativas](#-funções-administrativas)
7. [Funções de Notificação](#-funções-de-notificação)
8. [Funções de Broadcast](#-funções-de-broadcast)
9. [Funções Utilitárias](#-funções-utilitárias)

---

## 🌐 Visão Geral

### Base URL
```
https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/
```

### Autenticação
A maioria das Edge Functions requer autenticação via Bearer Token:

```http
Authorization: Bearer <SUPABASE_ANON_KEY>
```

Funções de webhook (Stripe, Mercado Pago, etc.) são públicas mas validam assinatura.

### Headers Padrão
```http
Content-Type: application/json
Authorization: Bearer <token>
```

### Resposta Padrão
```json
{
  "success": true,
  "data": {},
  "message": "Operação realizada com sucesso"
}
```

### Resposta de Erro
```json
{
  "success": false,
  "error": "Descrição do erro",
  "code": "ERROR_CODE"
}
```

---

## 🔐 Autenticação

### POST `/create-user`
Cria um novo usuário no sistema.

**Permissão**: Super Admin, Tenant Admin

**Request Body**:
```json
{
  "email": "usuario@exemplo.com",
  "password": "senhaSegura123",
  "full_name": "Nome Completo",
  "tenant_id": "uuid-do-tenant",
  "role": "agent"
}
```

**Roles válidas**: `user`, `agent`, `manager`, `tenant_admin`

**Response**:
```json
{
  "success": true,
  "user": {
    "id": "uuid-do-usuario",
    "email": "usuario@exemplo.com"
  }
}
```

### POST `/create-tenant`
Cria um novo tenant (empresa).

**Permissão**: Super Admin

**Request Body**:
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

**Response**:
```json
{
  "success": true,
  "tenant": {
    "id": "uuid-do-tenant",
    "name": "Empresa Exemplo",
    "slug": "empresa-exemplo"
  },
  "admin": {
    "id": "uuid-do-admin",
    "email": "admin@empresa.com"
  }
}
```

### DELETE `/delete-all-users`
Remove todos os usuários (CUIDADO - apenas para desenvolvimento).

**Permissão**: Super Admin

**Response**:
```json
{
  "success": true,
  "deleted_count": 10
}
```

---

## 📱 Webhooks de Canais

### POST `/waba-webhook`
Recebe mensagens do WhatsApp Business API.

**Permissão**: Pública (validação por token do Meta)

**Query Params** (Verificação):
```
GET /waba-webhook?hub.mode=subscribe&hub.verify_token=<token>&hub.challenge=<challenge>
```

**Webhook Payload**:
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

**Tipos de mensagem suportados**:
- `text`: Mensagem de texto
- `image`: Imagem
- `audio`: Áudio
- `video`: Vídeo
- `document`: Documento
- `location`: Localização
- `interactive`: Botões/Listas

### POST `/send-waba-message`
Envia mensagem via WhatsApp Business API.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "to": "5511999999999",
  "type": "text",
  "content": "Mensagem de texto"
}
```

**Envio de Mídia**:
```json
{
  "channel_id": "uuid-do-canal",
  "to": "5511999999999",
  "type": "image",
  "media_url": "https://exemplo.com/imagem.jpg",
  "caption": "Legenda opcional"
}
```

**Envio de Template**:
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

### POST `/manage-waba-templates`
Gerencia templates do WhatsApp.

**Permissão**: Tenant Admin

**Listar Templates**:
```json
{
  "action": "list",
  "channel_id": "uuid-do-canal"
}
```

**Criar Template**:
```json
{
  "action": "create",
  "channel_id": "uuid-do-canal",
  "template": {
    "name": "meu_template",
    "language": "pt_BR",
    "category": "MARKETING",
    "components": [
      {
        "type": "HEADER",
        "format": "TEXT",
        "text": "Olá {{1}}"
      },
      {
        "type": "BODY",
        "text": "Sua mensagem aqui"
      }
    ]
  }
}
```

### POST `/telegram-webhook`
Recebe mensagens do Telegram Bot.

**Permissão**: Pública (validação por bot token na URL)

**Webhook Payload**:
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

### POST `/send-telegram-message`
Envia mensagem via Telegram.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "chat_id": "123456789",
  "text": "Mensagem de texto",
  "parse_mode": "HTML"
}
```

### POST `/send-telegram-media`
Envia mídia via Telegram.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "chat_id": "123456789",
  "type": "photo",
  "media_url": "https://exemplo.com/foto.jpg",
  "caption": "Legenda opcional"
}
```

**Tipos**: `photo`, `video`, `audio`, `document`, `voice`

### POST `/delete-telegram-message`
Deleta mensagem no Telegram.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "chat_id": "123456789",
  "message_id": 123
}
```

### POST `/telegram-auto-webhook`
Configura webhook do Telegram automaticamente.

**Permissão**: Tenant Admin

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal"
}
```

### POST `/telegram-check-online`
Verifica se usuário está online no Telegram.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "chat_id": "123456789"
}
```

### POST `/facebook-webhook`
Recebe mensagens do Facebook Messenger.

**Permissão**: Pública (validação por token do Meta)

### POST `/send-facebook-message`
Envia mensagem via Facebook Messenger.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "recipient_id": "PSID",
  "message": {
    "text": "Mensagem de texto"
  }
}
```

### POST `/webchat-webhook`
Recebe mensagens do widget de WebChat.

**Permissão**: Pública (validação por token do widget)

---

## 💳 Webhooks de Pagamento

### POST `/stripe-webhook`
Recebe eventos do Stripe.

**Permissão**: Pública (validação por assinatura Stripe)

**Headers Requeridos**:
```http
Stripe-Signature: <assinatura>
```

**Eventos Processados**:
- `checkout.session.completed`
- `invoice.paid`
- `invoice.payment_failed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

### POST `/mercadopago-webhook`
Recebe eventos do Mercado Pago.

**Permissão**: Pública

**Eventos Processados**:
- `payment.created`
- `payment.approved`
- `payment.pending`
- `payment.rejected`

### POST `/asaas-webhook`
Recebe eventos do Asaas.

**Permissão**: Pública

**Eventos Processados**:
- `PAYMENT_RECEIVED`
- `PAYMENT_OVERDUE`
- `PAYMENT_CONFIRMED`
- `PAYMENT_DELETED`

### POST `/paypal-webhook`
Recebe eventos do PayPal.

**Permissão**: Pública (validação por assinatura PayPal)

**Eventos Processados**:
- `CHECKOUT.ORDER.COMPLETED`
- `PAYMENT.CAPTURE.COMPLETED`
- `BILLING.SUBSCRIPTION.ACTIVATED`
- `BILLING.SUBSCRIPTION.CANCELLED`

### POST `/manual-payment-webhook`
Processa pagamentos manuais (PIX/Boleto).

**Permissão**: Pública (com token da fatura)

**Request Body**:
```json
{
  "invoice_id": "uuid-da-fatura",
  "proof_url": "https://storage.../comprovante.pdf"
}
```

### POST `/init-checkout`
Inicia sessão de checkout com gateway.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "invoice_id": "uuid-da-fatura",
  "gateway": "stripe",
  "success_url": "https://app.../success",
  "cancel_url": "https://app.../cancel"
}
```

**Response**:
```json
{
  "success": true,
  "checkout_url": "https://checkout.stripe.com/...",
  "session_id": "cs_xxx"
}
```

### POST `/process-invoice-payment`
Processa pagamento de fatura manualmente.

**Permissão**: Super Admin

**Request Body**:
```json
{
  "invoice_id": "uuid-da-fatura",
  "payment_id": "uuid-do-pagamento",
  "gateway": "manual"
}
```

### POST `/test-gateway`
Testa conexão com gateway de pagamento.

**Permissão**: Super Admin

**Request Body**:
```json
{
  "gateway": "stripe",
  "credentials": {
    "secret_key": "sk_test_..."
  }
}
```

---

## 🤖 Funções de IA

### POST `/ai-suggestions`
Gera sugestões de resposta com IA.

**Permissão**: Autenticado

**Request Body**:
```json
{
  "ticket_id": "uuid-do-ticket",
  "message": "Mensagem do cliente",
  "context": "Contexto adicional opcional",
  "count": 3
}
```

**Response**:
```json
{
  "success": true,
  "suggestions": [
    "Sugestão 1...",
    "Sugestão 2...",
    "Sugestão 3..."
  ]
}
```

### POST `/ai-chatbot`
Processa mensagem com chatbot de IA.

**Permissão**: Autenticado (ou público para WebChat)

**Request Body**:
```json
{
  "tenant_id": "uuid-do-tenant",
  "channel_id": "uuid-do-canal",
  "message": "Pergunta do usuário",
  "contact_id": "uuid-do-contato",
  "session_id": "uuid-da-sessao"
}
```

**Response**:
```json
{
  "success": true,
  "response": "Resposta do chatbot",
  "intent": "intent_detectada",
  "confidence": 0.95,
  "should_transfer": false
}
```

### POST `/test-ai-provider`
Testa conexão com provedor de IA.

**Permissão**: Super Admin, Tenant Admin

**Request Body**:
```json
{
  "provider": "openai",
  "api_key": "sk-...",
  "model": "gpt-4"
}
```

---

## 🔧 Funções Administrativas

### POST `/check-expired-subscriptions`
Verifica e atualiza assinaturas expiradas.

**Permissão**: Cron/Sistema

**Response**:
```json
{
  "success": true,
  "expired_count": 5,
  "invoices_generated": 5
}
```

### POST `/generate-invoice`
Gera fatura manualmente.

**Permissão**: Super Admin

**Request Body**:
```json
{
  "tenant_id": "uuid-do-tenant",
  "amount": 99.90,
  "description": "Plano Mensal",
  "due_date": "2024-12-31"
}
```

### GET `/get-system-secrets`
Obtém secrets do sistema.

**Permissão**: Super Admin

**Response**:
```json
{
  "success": true,
  "secrets": {
    "STRIPE_SECRET_KEY": "sk_...***",
    "MERCADOPAGO_ACCESS_TOKEN": "APP_...***"
  }
}
```

### POST `/save-system-secrets`
Salva secrets do sistema.

**Permissão**: Super Admin

**Request Body**:
```json
{
  "secrets": {
    "STRIPE_SECRET_KEY": "sk_live_xxx",
    "STRIPE_WEBHOOK_SECRET": "whsec_xxx"
  }
}
```

### POST `/update-contacts-online-status`
Atualiza status online dos contatos via Telegram.

**Permissão**: Cron/Sistema

---

## 📣 Funções de Notificação

### POST `/send-invoice-notification`
Envia notificação de fatura.

**Permissão**: Sistema

**Request Body**:
```json
{
  "invoice_id": "uuid-da-fatura",
  "type": "due_soon"
}
```

**Tipos**: `created`, `due_soon`, `overdue`, `paid`

### POST `/send-evaluation`
Envia pesquisa de satisfação.

**Permissão**: Sistema

**Request Body**:
```json
{
  "ticket_id": "uuid-do-ticket",
  "channel_id": "uuid-do-canal",
  "contact_id": "uuid-do-contato"
}
```

### POST `/send-auto-message`
Envia mensagem automática.

**Permissão**: Sistema

**Request Body**:
```json
{
  "channel_id": "uuid-do-canal",
  "contact_id": "uuid-do-contato",
  "message_type": "welcome",
  "message": "Mensagem personalizada"
}
```

---

## 📢 Funções de Broadcast

### POST `/execute-broadcast`
Executa campanha de broadcast.

**Permissão**: Tenant Admin, Manager

**Request Body**:
```json
{
  "campaign_id": "uuid-da-campanha"
}
```

**Response**:
```json
{
  "success": true,
  "total_recipients": 100,
  "sent": 95,
  "failed": 5,
  "errors": [
    { "contact_id": "xxx", "error": "Número inválido" }
  ]
}
```

---

## 🛠️ Funções Utilitárias

### POST `/n8n-webhook`
Recebe webhooks do n8n para automações.

**Permissão**: Pública (com token)

**Headers**:
```http
X-N8N-Token: <token-configurado>
```

**Request Body**: Qualquer JSON

---

## 📊 Códigos de Erro

| Código | Descrição |
|--------|-----------|
| `AUTH_REQUIRED` | Autenticação necessária |
| `PERMISSION_DENIED` | Sem permissão para esta ação |
| `NOT_FOUND` | Recurso não encontrado |
| `VALIDATION_ERROR` | Dados de entrada inválidos |
| `RATE_LIMITED` | Muitas requisições |
| `GATEWAY_ERROR` | Erro no gateway de pagamento |
| `CHANNEL_ERROR` | Erro no canal de comunicação |
| `AI_ERROR` | Erro no provedor de IA |
| `INTERNAL_ERROR` | Erro interno do servidor |

---

## 🔒 Rate Limiting

| Endpoint | Limite |
|----------|--------|
| Webhooks públicos | 100 req/min |
| AI Suggestions | 30 req/min |
| Send Message | 60 req/min |
| Broadcast | 5 req/min |
| Admin APIs | 30 req/min |

---

## 📝 Exemplos de Integração

### cURL - Enviar Mensagem WhatsApp
```bash
curl -X POST \
  'https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/send-waba-message' \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "channel_id": "uuid-do-canal",
    "to": "5511999999999",
    "type": "text",
    "content": "Olá! Como posso ajudar?"
  }'
```

### JavaScript - Sugestões de IA
```javascript
const { data, error } = await supabase.functions.invoke('ai-suggestions', {
  body: {
    ticket_id: 'uuid-do-ticket',
    message: 'Preciso de ajuda com meu pedido',
    count: 3
  }
});

if (data?.suggestions) {
  console.log('Sugestões:', data.suggestions);
}
```

### Python - Webhook Handler
```python
from flask import Flask, request, jsonify
import hmac
import hashlib

app = Flask(__name__)

@app.route('/n8n-webhook', methods=['POST'])
def handle_webhook():
    token = request.headers.get('X-N8N-Token')
    if token != 'seu-token-secreto':
        return jsonify({'error': 'Unauthorized'}), 401
    
    data = request.json
    # Processar dados...
    
    return jsonify({'success': True})
```

---

**Última atualização**: Dezembro 2024
