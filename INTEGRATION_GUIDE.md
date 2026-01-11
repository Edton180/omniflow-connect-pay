# Guia Completo de Integração - OmniFlow v8.6.0

## 📋 Índice
- [APIs de Mensageria](#apis-de-mensageria)
  - [WhatsApp Business API (WABA)](#whatsapp-business-api-waba-oficial)
  - [Evolution API v2](#evolution-api-v2)
  - [Twilio WhatsApp](#twilio-whatsapp)
  - [Facebook Messenger & Instagram](#facebook-messenger--instagram)
  - [Instagram Direct API v21.0](#instagram-direct-api-v210)
  - [Telegram Bot API v7.2](#telegram-bot-api-v72)
- [APIs de Pagamento](#apis-de-pagamento)
- [Troubleshooting](#troubleshooting)
- [Checklist de Verificação](#checklist-de-verificação)

---

## 🔌 APIs de Mensageria (Canais)

### WhatsApp Business API (WABA) Oficial

**Documentação**: [Meta for Developers - WhatsApp](https://developers.facebook.com/docs/whatsapp)

**Configuração**:
1. **Token de Acesso**: Obtenha no Meta Business Manager
2. **Phone Number ID**: ID do número de telefone configurado
3. **Webhook URL**: Configure nas Edge Functions do projeto

**Verificação do Webhook**:
```bash
# Meta envia GET request para verificar
GET /waba-webhook?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=CHALLENGE

# Sua aplicação deve retornar o challenge
Response: CHALLENGE (plain text)
```

**Eventos Recebidos** (POST):
- `messages` - Mensagem recebida
- `messages.status` - Status de envio (sent, delivered, read)

**Tipos de Mensagem Suportados**:
- Text
- Image, Video, Audio, Document
- Location
- Contact
- Interactive (buttons, lists)
- Template (mensagens pré-aprovadas)

**Problemas Comuns**:
- ❌ URL não acessível publicamente
- ❌ Webhook não responde em < 5 segundos
- ❌ Token de verificação incorreto
- ❌ Certificado SSL inválido

---

### Evolution API v2

**Documentação**: [Evolution API Docs](https://doc.evolution-api.com)

**Configuração no OmniFlow**:
1. **Server URL**: URL do servidor Evolution (ex: `https://evolution.seudominio.com`)
2. **Instance Name**: Nome da instância criada
3. **API Key**: Token de autenticação da instância

**Endpoints Principais**:

```bash
# Enviar mensagem de texto
POST /message/sendText/{instance}
{
  "number": "5511999999999",
  "text": "Olá!",
  "linkPreview": true
}

# Enviar mídia
POST /message/sendMedia/{instance}
{
  "number": "5511999999999",
  "mediatype": "image",
  "media": "https://example.com/image.jpg",
  "caption": "Descrição da imagem"
}

# Enviar áudio
POST /message/sendAudio/{instance}
{
  "number": "5511999999999",
  "audio": "https://example.com/audio.mp3"
}

# Enviar localização
POST /message/sendLocation/{instance}
{
  "number": "5511999999999",
  "name": "Local",
  "address": "Endereço completo",
  "latitude": -23.5505,
  "longitude": -46.6333
}

# Enviar contato
POST /message/sendContact/{instance}
{
  "number": "5511999999999",
  "contact": [{
    "fullName": "Nome Completo",
    "wuid": "5511988887777@s.whatsapp.net",
    "phoneNumber": "+5511988887777"
  }]
}

# Enviar botões
POST /message/sendButtons/{instance}
{
  "number": "5511999999999",
  "title": "Escolha uma opção",
  "description": "Clique no botão desejado",
  "footer": "Rodapé",
  "buttons": [
    {"buttonId": "1", "buttonText": {"displayText": "Opção 1"}},
    {"buttonId": "2", "buttonText": {"displayText": "Opção 2"}}
  ]
}

# Enviar lista
POST /message/sendList/{instance}
{
  "number": "5511999999999",
  "title": "Menu Principal",
  "description": "Selecione uma opção",
  "buttonText": "Ver opções",
  "sections": [{
    "title": "Seção 1",
    "rows": [
      {"rowId": "1", "title": "Item 1", "description": "Descrição"}
    ]
  }]
}
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/evolution-webhook

# Eventos suportados:
- MESSAGES_UPSERT (nova mensagem)
- MESSAGES_UPDATE (status atualizado)
- CONNECTION_UPDATE (status da conexão)
- QRCODE_UPDATED (QR Code atualizado)
```

**Exemplo de Webhook Payload**:
```json
{
  "event": "MESSAGES_UPSERT",
  "instance": "minha-instancia",
  "data": {
    "key": {
      "remoteJid": "5511999999999@s.whatsapp.net",
      "fromMe": false,
      "id": "ABCDEF123456"
    },
    "message": {
      "conversation": "Olá, preciso de ajuda!"
    },
    "pushName": "João Silva"
  }
}
```

**Problemas Comuns**:
- ❌ API Key incorreta ou expirada
- ❌ Instância desconectada (precisa escanear QR Code)
- ❌ Server URL com barra no final (remover trailing slash)
- ❌ Número em formato incorreto (usar apenas números, sem +)

---

### Twilio WhatsApp

**Documentação**: [Twilio WhatsApp API](https://www.twilio.com/docs/whatsapp)

**Configuração no OmniFlow**:
1. **Account SID**: Encontrado no console Twilio
2. **Auth Token**: Token de autenticação
3. **WhatsApp Number**: Número Twilio no formato `whatsapp:+14155238886`
4. **Messaging Service SID** (opcional): Para pool de números

**Envio de Mensagens**:
```bash
# Enviar mensagem de texto
POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json

# Form data:
From=whatsapp:+14155238886
To=whatsapp:+5511999999999
Body=Olá, esta é uma mensagem de teste!
```

**Content API (Templates Ricos)**:
```bash
# Criar template de conteúdo
POST https://content.twilio.com/v1/Content
{
  "friendly_name": "template_confirmacao",
  "language": "pt-BR",
  "types": {
    "twilio/quick-reply": {
      "body": "Confirma o agendamento para {{1}} às {{2}}?",
      "actions": [
        {"title": "Confirmar", "id": "confirm"},
        {"title": "Cancelar", "id": "cancel"}
      ]
    }
  }
}

# Enviar usando Content SID
POST /2010-04-01/Accounts/{AccountSid}/Messages.json
ContentSid=HXXXXXXXXXXX
ContentVariables={"1": "15/01", "2": "14:00"}
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/twilio-webhook

# No console Twilio:
# Messaging > Settings > WhatsApp Sandbox Settings
# Configure a URL de webhook para mensagens recebidas
```

**Validação de Assinatura** (HMAC-SHA1):
```typescript
const signature = req.headers['x-twilio-signature'];
const url = 'https://seu-projeto.supabase.co/functions/v1/twilio-webhook';
const params = await req.formData();

// Ordenar parâmetros e concatenar
const sortedParams = Object.keys(params).sort()
  .map(key => key + params[key]).join('');

const expectedSignature = crypto
  .createHmac('sha1', TWILIO_AUTH_TOKEN)
  .update(url + sortedParams)
  .digest('base64');
```

**Status Callbacks**:
```json
{
  "MessageSid": "SM1234567890",
  "MessageStatus": "delivered",
  "To": "whatsapp:+5511999999999",
  "From": "whatsapp:+14155238886",
  "ErrorCode": null
}
```

**Problemas Comuns**:
- ❌ Account SID ou Auth Token incorretos
- ❌ Número não aprovado no WhatsApp Business
- ❌ Template não aprovado para mensagens fora da janela de 24h
- ❌ Sandbox expirado (renovar a cada 24h para testes)

---

### Facebook Messenger & Instagram

**Documentação**: 
- [Messenger API](https://developers.facebook.com/docs/messenger-platform)
- [Instagram API](https://developers.facebook.com/docs/instagram-api)

**Configuração**:
1. **Page Access Token**: Token da página com permissão `pages_messaging`
2. **App Secret**: Para validar assinatura do webhook
3. **Webhook URL**: Configure nas Edge Functions do projeto

**Validação de Assinatura**:
```javascript
const signature = req.headers['x-hub-signature-256'];
const expectedSignature = crypto
  .createHmac('sha256', APP_SECRET)
  .update(rawBody)
  .digest('hex');

if (signature !== `sha256=${expectedSignature}`) {
  throw new Error('Invalid signature');
}
```

**Eventos Importantes**:
- `messages` - Mensagem recebida
- `messaging_postbacks` - Botão clicado
- `message_reads` - Mensagem lida

**Problemas Comuns**:
- ❌ Assinatura inválida (secret errado)
- ❌ Permissões da página incorretas
- ❌ Token expirado ou sem renovação

---

### Instagram Direct API v21.0

**Documentação**: [Instagram Messaging API](https://developers.facebook.com/docs/instagram-messaging)

**Pré-requisitos**:
1. Conta Instagram Business ou Creator
2. Conta vinculada a uma Página do Facebook
3. App Facebook com produto Instagram Graph API
4. Permissão `instagram_manage_messages`

**Configuração no OmniFlow**:
1. **Page Access Token**: Token com permissões de Instagram
2. **Instagram User ID**: ID da conta Instagram Business
3. **App Secret**: Para validar webhooks

**Envio de Mensagens**:
```bash
# Enviar mensagem de texto
POST https://graph.facebook.com/v21.0/{ig-user-id}/messages
{
  "recipient": {"id": "IGSID_DO_USUARIO"},
  "message": {"text": "Olá! Como posso ajudar?"}
}

# Enviar imagem
POST https://graph.facebook.com/v21.0/{ig-user-id}/messages
{
  "recipient": {"id": "IGSID_DO_USUARIO"},
  "message": {
    "attachment": {
      "type": "image",
      "payload": {"url": "https://example.com/image.jpg"}
    }
  }
}

# Enviar template genérico (cards)
POST https://graph.facebook.com/v21.0/{ig-user-id}/messages
{
  "recipient": {"id": "IGSID_DO_USUARIO"},
  "message": {
    "attachment": {
      "type": "template",
      "payload": {
        "template_type": "generic",
        "elements": [{
          "title": "Produto Incrível",
          "subtitle": "Descrição do produto",
          "image_url": "https://example.com/product.jpg",
          "buttons": [
            {"type": "web_url", "url": "https://loja.com", "title": "Ver"}
          ]
        }]
      }
    }
  }
}

# Enviar reação
POST https://graph.facebook.com/v21.0/{ig-user-id}/messages
{
  "recipient": {"id": "IGSID_DO_USUARIO"},
  "sender_action": "react",
  "payload": {
    "message_id": "MESSAGE_ID",
    "reaction": "love"
  }
}
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/instagram-webhook

# Eventos para assinar:
- messages (mensagens recebidas)
- messaging_postbacks (cliques em botões)
- message_reactions (reações)
```

**Estrutura de Webhook**:
```json
{
  "object": "instagram",
  "entry": [{
    "id": "IG_USER_ID",
    "time": 1234567890,
    "messaging": [{
      "sender": {"id": "SENDER_IGSID"},
      "recipient": {"id": "IG_USER_ID"},
      "timestamp": 1234567890,
      "message": {
        "mid": "MESSAGE_ID",
        "text": "Mensagem do usuário"
      }
    }]
  }]
}
```

**Limitações**:
- Mensagens só podem ser enviadas dentro de janela de 24h
- Máximo de 250 mensagens/segundo por app
- Não suporta templates pré-aprovados como WhatsApp

**Problemas Comuns**:
- ❌ Conta não é Business/Creator
- ❌ Falta vinculação com Página Facebook
- ❌ Permissões insuficientes no app
- ❌ Token expirado

---

### Telegram Bot API v7.2

**Documentação**: [Telegram Bot API](https://core.telegram.org/bots/api)

**Configuração**:
1. **Bot Token**: Obtenha com [@BotFather](https://t.me/botfather)
2. **Webhook URL**: Configure via `setWebhook`

```bash
# Configurar webhook
POST https://api.telegram.org/bot<TOKEN>/setWebhook
{
  "url": "https://seu-projeto.supabase.co/functions/v1/telegram-webhook",
  "allowed_updates": ["message", "callback_query", "edited_message"],
  "drop_pending_updates": true,
  "secret_token": "SEU_SECRET_TOKEN"
}

# Verificar webhook
GET https://api.telegram.org/bot<TOKEN>/getWebhookInfo
```

**Novidades da API v7.2**:

```bash
# Reply Parameters (novo formato)
POST /sendMessage
{
  "chat_id": 123456789,
  "text": "Resposta",
  "reply_parameters": {
    "message_id": 100,
    "chat_id": 123456789,
    "allow_sending_without_reply": true
  }
}

# Link Preview Options
POST /sendMessage
{
  "chat_id": 123456789,
  "text": "Confira: https://example.com",
  "link_preview_options": {
    "is_disabled": false,
    "url": "https://example.com",
    "prefer_small_media": true,
    "show_above_text": false
  }
}

# Business Connection (Telegram Business)
POST /sendMessage
{
  "business_connection_id": "BUSINESS_ID",
  "chat_id": 123456789,
  "text": "Mensagem via Telegram Business"
}
```

**Estrutura de Mensagem**:
```json
{
  "update_id": 123456789,
  "message": {
    "message_id": 1,
    "from": {
      "id": 987654321,
      "first_name": "João",
      "username": "joao123"
    },
    "chat": {
      "id": 987654321,
      "type": "private"
    },
    "text": "Olá!"
  }
}
```

**Envio de Mídia**:
```bash
# Enviar foto
POST /sendPhoto
{
  "chat_id": 123456789,
  "photo": "https://example.com/photo.jpg",
  "caption": "Legenda da foto"
}

# Enviar documento
POST /sendDocument
{
  "chat_id": 123456789,
  "document": "https://example.com/file.pdf",
  "caption": "Documento importante"
}

# Enviar sticker
POST /sendSticker
{
  "chat_id": 123456789,
  "sticker": "CAACAgIAAxkBAAI..."
}
```

**Problemas Comuns**:
- ❌ Webhook não configurado (usando polling)
- ❌ URL não é HTTPS
- ❌ Certificate chain inválido
- ❌ Timeout ao responder (> 60s)
- ❌ Bot não adicionado ao chat/grupo

---

## 💳 APIs de Pagamento

### Stripe

**Documentação**: [Stripe Docs](https://stripe.com/docs)

**Secrets Necessários**:
```bash
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/stripe-webhook

# Eventos para assinar:
- checkout.session.completed
- invoice.payment_succeeded
- invoice.payment_failed
- customer.subscription.created
- customer.subscription.updated
- customer.subscription.deleted
```

**Validação de Webhook**:
```typescript
const signature = req.headers['stripe-signature'];
const event = stripe.webhooks.constructEvent(
  rawBody,
  signature,
  STRIPE_WEBHOOK_SECRET
);
```

**Fluxo de Assinatura**:
1. Cliente → Cria Checkout Session
2. Stripe → Processa pagamento
3. Webhook → `checkout.session.completed`
4. Backend → Ativa assinatura
5. Webhook → `invoice.payment_succeeded` (mensalmente)

---

### Mercado Pago

**Documentação**: [Mercado Pago Developers](https://www.mercadopago.com.br/developers)

**Secrets Necessários**:
```bash
MERCADOPAGO_ACCESS_TOKEN=APP_USR-...
MERCADOPAGO_WEBHOOK_SECRET=your_secret
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/mercadopago-webhook

# Eventos:
- payment
```

**Validação HMAC**:
```typescript
const manifest = `id:${id};request-id:${requestId};ts:${timestamp};`;
const data = manifest + JSON.stringify(payload);
const signature = crypto
  .createHmac('sha256', WEBHOOK_SECRET)
  .update(data)
  .digest('hex');
```

**Metadata para Rastreio**:
```json
{
  "external_reference": "{\"tenant_id\":\"xxx\",\"invoice_id\":\"yyy\"}"
}
```

---

### ASAAS

**Documentação**: [ASAAS API](https://docs.asaas.com)

**Secrets Necessários**:
```bash
ASAAS_API_KEY=$aact_...
ASAAS_WEBHOOK_TOKEN=unique_token_here
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/asaas-webhook

# Eventos:
- PAYMENT_RECEIVED
- PAYMENT_CONFIRMED
- PAYMENT_OVERDUE
- PAYMENT_DELETED
```

**Validação**:
```typescript
const token = req.headers['asaas-access-token'];
if (token !== ASAAS_WEBHOOK_TOKEN) {
  throw new Error('Invalid token');
}
```

**Criar Assinatura**:
```bash
POST https://api.asaas.com/v3/subscriptions
{
  "customer": "cus_xxx",
  "billingType": "CREDIT_CARD",
  "cycle": "MONTHLY",
  "value": 99.90,
  "externalReference": "{\"tenant_id\":\"xxx\"}"
}
```

---

### InfinitePay

**Documentação**: [InfinitePay Docs](https://developers.infinitepay.io)

**Secrets Necessários**:
```bash
INFINITEPAY_API_KEY=...
INFINITEPAY_WEBHOOK_SECRET=...
```

**Webhook Configuration**:
```bash
# URL do Webhook
https://seu-projeto.supabase.co/functions/v1/infinitepay-webhook

# Eventos:
- charge.paid
- charge.approved
- charge.failed
- charge.cancelled
```

**Validação**:
```typescript
const signature = req.headers['x-signature'];
const expectedSignature = crypto
  .createHmac('sha256', WEBHOOK_SECRET)
  .update(rawBody)
  .digest('hex');
```

---

## 🔍 Troubleshooting

### Checklist de Verificação

#### Webhooks Não Funcionam

**1. URL Acessível?**
```bash
# Testar URL externamente
curl -X POST https://seu-projeto.supabase.co/functions/v1/telegram-webhook \
  -H "Content-Type: application/json" \
  -d '{"test": true}'

# Deve retornar 200 OK ou 204 No Content
```

**2. HTTPS Válido?**
```bash
# Verificar certificado SSL
openssl s_client -connect seu-projeto.supabase.co:443 -servername seu-projeto.supabase.co

# Verificar cadeia completa
curl -vI https://seu-projeto.supabase.co/functions/v1/telegram-webhook
```

**3. Tempo de Resposta < 5s?**
```typescript
// ✅ CORRETO: Retornar rapidamente
export default async (req: Request) => {
  const data = await req.json();
  
  // Processar de forma assíncrona
  processWebhookAsync(data); // Não await!
  
  // Retornar imediatamente
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};
```

**4. Logs Disponíveis?**
- Acesse Lovable → Backend → Edge Functions
- Selecione a function (ex: `telegram-webhook`)
- Veja logs em tempo real

---

#### Mensagens Não Chegam

**1. Canal Conectado?**
```sql
-- Verificar status dos canais
SELECT id, name, type, status, config 
FROM channels 
WHERE tenant_id = 'YOUR_TENANT_ID';

-- Status deve ser 'active'
```

**2. Webhook Configurado?**
```bash
# Telegram
curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo

# Evolution API
curl https://evolution.seudominio.com/instance/connectionState/minha-instancia \
  -H "apikey: SUA_API_KEY"
```

**3. Contato Criado?**
```sql
-- Verificar se contato foi criado
SELECT * FROM contacts 
WHERE phone = '+5511999999999' 
OR metadata->>'telegram_chat_id' = '123456789';
```

**4. Ticket Criado?**
```sql
-- Verificar tickets recentes
SELECT t.*, c.name, c.phone 
FROM tickets t
JOIN contacts c ON t.contact_id = c.id
ORDER BY t.created_at DESC
LIMIT 10;
```

---

#### Pagamentos Não Processam

**1. Webhook Recebendo Eventos?**
```sql
-- Verificar logs da edge function
-- Lovable → Backend → Edge Functions → stripe-webhook
```

**2. Assinatura Válida?**
```bash
# Stripe
curl https://api.stripe.com/v1/subscriptions/sub_xxx \
  -u sk_live_...:

# Mercado Pago
curl https://api.mercadopago.com/preapproval/PLAN_ID \
  -H "Authorization: Bearer APP_USR-..."
```

**3. Invoice Criada?**
```sql
-- Verificar faturas
SELECT * FROM invoices 
WHERE tenant_id = 'YOUR_TENANT_ID' 
ORDER BY created_at DESC;
```

**4. Metadata Correta?**
```json
// Ao criar pagamento, incluir:
{
  "metadata": {
    "tenant_id": "uuid-here",
    "invoice_id": "uuid-here",
    "subscription_id": "uuid-here"
  }
}
```

---

#### Assinaturas Não Renovam

**1. Edge Function de Expiração Ativa?**
```sql
-- Verificar se check-expired-subscriptions está sendo chamada
-- Lovable → Backend → Edge Functions → check-expired-subscriptions
```

**2. Fatura Gerada Automaticamente?**
```sql
-- Verificar se função está rodando
SELECT * FROM invoices 
WHERE created_at > NOW() - INTERVAL '24 hours'
AND metadata->>'auto_generated' = 'true';
```

**3. Gateway Configurado?**
```sql
-- Verificar se tenant tem gateway ativo
SELECT * FROM payment_gateways 
WHERE tenant_id IS NULL  -- Gateways globais
AND is_active = true;
```

**4. Edge Function Rodando?**
```bash
# Verificar logs
# Lovable → Backend → Edge Functions → check-expired-subscriptions
```

---

## ✅ Checklist Final

### Para Cada Canal

- [ ] Token/API Key configurado corretamente
- [ ] Webhook URL configurada na plataforma
- [ ] Webhook retorna 200 OK em < 5s
- [ ] HTTPS válido e acessível
- [ ] Logs mostram eventos sendo recebidos
- [ ] Contatos sendo criados automaticamente
- [ ] Tickets sendo criados automaticamente
- [ ] Mensagens aparecendo no sistema

### Para Cada Gateway de Pagamento

- [ ] API Key e Webhook Secret configurados
- [ ] Webhook URL registrada no gateway
- [ ] Validação de assinatura funcionando
- [ ] Logs mostram eventos sendo recebidos
- [ ] Invoices sendo criadas
- [ ] Pagamentos sendo registrados
- [ ] Assinaturas sendo ativadas/renovadas
- [ ] Status do tenant sendo atualizado

### Geral

- [ ] Todos os secrets configurados
- [ ] Edge function para expiração ativa
- [ ] RLS policies permitem operações
- [ ] Logs não mostram erros 500
- [ ] Testes manuais passando

---

## 🆘 Suporte

### Documentação Oficial

- **Stripe**: https://stripe.com/docs/webhooks
- **Mercado Pago**: https://www.mercadopago.com.br/developers/pt/docs/webhooks
- **ASAAS**: https://docs.asaas.com/reference/webhooks
- **Telegram**: https://core.telegram.org/bots/webhooks
- **WhatsApp**: https://developers.facebook.com/docs/whatsapp/webhooks
- **Instagram**: https://developers.facebook.com/docs/instagram-messaging
- **Evolution API**: https://doc.evolution-api.com
- **Twilio**: https://www.twilio.com/docs/whatsapp

### Logs e Debug

```bash
# Ver logs em tempo real
# Lovable → Backend → Edge Functions → [nome-da-function]

# Testar webhook localmente com ngrok
ngrok http 54321
# Usar URL gerada nos webhooks para teste
```

### Testador de Mensagens

Use o componente **MessageTester** no OmniFlow para testar envio manual:
1. Acesse Canais → Selecione o canal
2. Clique em "Testar Mensagem"
3. Insira número/ID e mensagem
4. Verifique resposta e logs
