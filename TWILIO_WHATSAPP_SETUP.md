# Guia de Configuração - Twilio WhatsApp

## 📋 Índice
- [Requisitos](#requisitos)
- [Configuração no Twilio](#configuração-no-twilio)
- [Configuração no OmniFlow](#configuração-no-omniflow)
- [Content API (Templates)](#content-api-templates)
- [Webhook Configuration](#webhook-configuration)
- [Exemplos de Uso](#exemplos-de-uso)
- [Troubleshooting](#troubleshooting)

---

## Requisitos

- Conta Twilio ativa
- Número de telefone aprovado para WhatsApp (ou Sandbox para testes)
- Conta Business verificada (para produção)

## Configuração no Twilio

### 1. Criar Conta e Número

1. Acesse [twilio.com](https://www.twilio.com)
2. Crie uma conta ou faça login
3. Vá para **Messaging > Try it out > Send a WhatsApp message**
4. Para produção, solicite um número WhatsApp Business

### 2. Obter Credenciais

No Console do Twilio, copie:

| Credencial | Onde encontrar |
|------------|----------------|
| **Account SID** | Dashboard principal |
| **Auth Token** | Dashboard principal (clique para revelar) |
| **WhatsApp Number** | Messaging > Senders > WhatsApp senders |

### 3. Configurar Sandbox (Desenvolvimento)

Para testes, use o Sandbox:

1. Vá para **Messaging > Try it out > Send a WhatsApp message**
2. Siga as instruções para conectar seu celular
3. Anote o número do Sandbox: `+1 415 523 8886`

## Configuração no OmniFlow

### 1. Acesse Canais

Navegue para **Canais > Novo Canal > Twilio WhatsApp**

### 2. Preencha os Campos

| Campo | Descrição | Exemplo |
|-------|-----------|---------|
| **Nome** | Nome do canal | WhatsApp Twilio |
| **Account SID** | SID da conta | `ACxxxxxxxxxxxxxxxx` |
| **Auth Token** | Token de autenticação | `xxxxxxxxxxxxxxxx` |
| **WhatsApp Number** | Número com código | `+14155238886` |
| **Messaging Service SID** | (Opcional) | `MGxxxxxxxxxxxxxxxx` |

### 3. Salvar Canal

Após salvar, o sistema configurará automaticamente o webhook.

## Content API (Templates)

O Twilio usa a Content API para templates ricos de WhatsApp.

### Criar Template via OmniFlow

1. Vá para **WhatsApp Templates**
2. Selecione o canal Twilio
3. Clique em **Criar Template**

### Tipos de Conteúdo Suportados

| Tipo | Descrição |
|------|-----------|
| `twilio/text` | Mensagem de texto simples |
| `twilio/media` | Texto com mídia (imagem, vídeo) |
| `twilio/call-to-action` | Texto com botões de ação |
| `twilio/quick-reply` | Texto com respostas rápidas |
| `twilio/card` | Card com título, subtítulo e mídia |
| `twilio/list-picker` | Lista de opções selecionáveis |

### Exemplo: Criar Template de Boas-vindas

```json
{
  "friendly_name": "boas_vindas",
  "language": "pt-BR",
  "types": {
    "twilio/text": {
      "body": "Olá {{1}}! Bem-vindo à nossa empresa. Como podemos ajudar?"
    }
  },
  "variables": {
    "1": "Nome do cliente"
  }
}
```

### Exemplo: Template com Botões

```json
{
  "friendly_name": "menu_opcoes",
  "language": "pt-BR",
  "types": {
    "twilio/call-to-action": {
      "body": "Escolha uma opção:",
      "actions": [
        { "type": "QUICK_REPLY", "title": "Suporte" },
        { "type": "QUICK_REPLY", "title": "Vendas" },
        { "type": "URL", "title": "Acessar Site", "url": "https://exemplo.com" }
      ]
    }
  }
}
```

## Webhook Configuration

### URL do Webhook

```
https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/twilio-webhook
```

### Configurar no Twilio Console

1. Vá para **Messaging > Services** (ou configure no número)
2. Em **Webhook URL for incoming messages**, coloque a URL acima
3. Método: **POST**

### Validação de Assinatura

O OmniFlow valida automaticamente a assinatura `X-Twilio-Signature` usando HMAC-SHA1.

## Exemplos de Uso

### Enviar Mensagem de Texto

```typescript
await supabase.functions.invoke("send-twilio-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "+5511999999999",
    message: "Olá! Como posso ajudar?",
    type: "text"
  }
});
```

### Enviar Usando Template (Content SID)

```typescript
await supabase.functions.invoke("send-twilio-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "+5511999999999",
    contentSid: "HXXXXXXXXXXXXXXXXX",
    contentVariables: { "1": "João" }
  }
});
```

### Enviar Mídia

```typescript
await supabase.functions.invoke("send-twilio-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "+5511999999999",
    message: "Veja nossa promoção!",
    mediaUrl: "https://example.com/promo.jpg"
  }
});
```

## Rate Limits

| Tipo | Limite |
|------|--------|
| Mensagens Session | 1 msg/segundo por número |
| Mensagens Template | 10 msg/segundo (pode variar) |
| API Calls | 100 requests/segundo |

## Troubleshooting

### Mensagem não enviada: "Channel not found"

1. Verifique se o Account SID está correto
2. Confirme que o Auth Token não expirou

### Erro 21608: "The From phone number is not a valid phone number"

1. Use o formato E.164: `+14155238886`
2. Prefixe com `whatsapp:` se necessário: `whatsapp:+14155238886`

### Webhook não recebe eventos

1. Verifique se a URL está configurada corretamente no Twilio Console
2. Confirme que o servidor aceita requisições externas
3. Verifique os logs da edge function

### Templates não aprovados

1. Siga as diretrizes do WhatsApp para templates
2. Não use linguagem promocional em templates de utilidade
3. Inclua exemplos claros para variáveis

---

## 📚 Documentação Oficial

- [Twilio WhatsApp Docs](https://www.twilio.com/docs/whatsapp)
- [Content API](https://www.twilio.com/docs/content)
- [Template Guidelines](https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates)
- [Webhook Security](https://www.twilio.com/docs/usage/webhooks/getting-started-twilio-webhooks)
