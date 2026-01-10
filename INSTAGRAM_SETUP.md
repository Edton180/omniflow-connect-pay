# Guia de Configuração - Instagram Direct Messages

## 📋 Índice
- [Requisitos](#requisitos)
- [Configuração no Meta Business](#configuração-no-meta-business)
- [Configuração no OmniFlow](#configuração-no-omniflow)
- [Webhook Configuration](#webhook-configuration)
- [Exemplos de Uso](#exemplos-de-uso)
- [Troubleshooting](#troubleshooting)

---

## Requisitos

- Conta Instagram Comercial ou de Criador
- Página do Facebook vinculada à conta Instagram
- App no Meta for Developers com permissões apropriadas
- HTTPS válido para webhooks

## Configuração no Meta Business

### 1. Criar App no Meta for Developers

1. Acesse [developers.facebook.com](https://developers.facebook.com)
2. Vá para **My Apps > Create App**
3. Escolha **Business** como tipo
4. Nomeie seu app e crie

### 2. Adicionar Produto Instagram

1. No dashboard do app, clique em **Add Product**
2. Selecione **Instagram** e configure
3. Vá para **Instagram > Basic Display** ou **Instagram Graph API**

### 3. Obter Permissões

Solicite as seguintes permissões:
- `instagram_basic`
- `instagram_manage_messages`
- `pages_manage_metadata`
- `pages_read_engagement`

### 4. Gerar Access Token

1. Vá para **Graph API Explorer**
2. Selecione seu app
3. Gere um token com as permissões necessárias
4. Converta para Long-Lived Token (válido por 60 dias)

### 5. Obter Instagram User ID

```bash
curl -X GET "https://graph.facebook.com/v21.0/me/accounts?access_token=TOKEN"
```

Depois, para cada página:
```bash
curl -X GET "https://graph.facebook.com/v21.0/{page-id}?fields=instagram_business_account&access_token=TOKEN"
```

## Configuração no OmniFlow

### 1. Acesse Canais

Navegue para **Canais > Novo Canal > Instagram**

### 2. Preencha os Campos

| Campo | Descrição | Exemplo |
|-------|-----------|---------|
| **Nome** | Nome do canal | Instagram Principal |
| **Instagram User ID** | ID da conta Instagram | `17841400000000000` |
| **Page Access Token** | Token de acesso | `EAAxxxxxxx` |
| **App Secret** | Secret do app (validação) | `abcd1234...` |

### 3. Salvar Canal

O sistema configurará automaticamente o webhook.

## Webhook Configuration

### URL do Webhook

```
https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/facebook-webhook
```

### Configurar no Meta for Developers

1. Vá para **Instagram > Webhooks**
2. Clique em **Add Callback URL**
3. Insira a URL acima e um verify token
4. Selecione os campos:
   - `messages`
   - `messaging_postbacks`
   - `message_reactions`
   - `message_seen`

### Verificação do Webhook

O webhook deve responder ao challenge:

```
GET /facebook-webhook?hub.mode=subscribe&hub.verify_token=TOKEN&hub.challenge=CHALLENGE
Response: CHALLENGE
```

## Exemplos de Uso

### Enviar Mensagem de Texto

```typescript
await supabase.functions.invoke("send-instagram-message", {
  body: {
    channelId: "uuid-do-canal",
    recipientId: "instagram_scoped_user_id",
    message: "Olá! Como posso ajudar?",
    type: "text"
  }
});
```

### Enviar Imagem

```typescript
await supabase.functions.invoke("send-instagram-message", {
  body: {
    channelId: "uuid-do-canal",
    recipientId: "instagram_scoped_user_id",
    type: "image",
    mediaUrl: "https://example.com/image.jpg"
  }
});
```

### Enviar Reação

```typescript
await supabase.functions.invoke("send-instagram-message", {
  body: {
    channelId: "uuid-do-canal",
    recipientId: "instagram_scoped_user_id",
    type: "reaction",
    reaction: "❤️",
    messageId: "mid.xxxxx"
  }
});
```

### Enviar Template (Generic)

```typescript
await supabase.functions.invoke("send-instagram-message", {
  body: {
    channelId: "uuid-do-canal",
    recipientId: "instagram_scoped_user_id",
    type: "generic_template",
    template: {
      title: "Produto Destaque",
      subtitle: "Confira nossa oferta especial",
      image_url: "https://example.com/product.jpg",
      buttons: [
        { type: "web_url", title: "Ver Mais", url: "https://example.com/product" }
      ]
    }
  }
});
```

## Tipos de Mensagem Suportados

| Tipo | Descrição |
|------|-----------|
| `text` | Mensagem de texto simples |
| `image` | Imagem |
| `video` | Vídeo |
| `sticker` | Sticker do Instagram |
| `generic_template` | Card com imagem, título e botões |
| `reaction` | Reação a uma mensagem |

## Limites da API

| Recurso | Limite |
|---------|--------|
| Mensagens/dia por usuário | 250 (Standard) |
| Tamanho máximo de texto | 1000 caracteres |
| Imagem máxima | 8MB |
| Vídeo máximo | 25MB |

## Troubleshooting

### Erro 10: "Message failed to send"

1. Verifique se o usuário iniciou a conversa (janela de 24h)
2. Confirme que o Instagram User ID está correto
3. Verifique se o token tem as permissões necessárias

### Webhook não recebe eventos

1. Confirme que o app está em modo Live (não Development)
2. Verifique se as permissões foram aprovadas
3. Teste com o Graph API Explorer

### Token expirado

1. Tokens long-lived expiram em 60 dias
2. Configure refresh automático:

```bash
curl -X GET "https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=SHORT_LIVED_TOKEN"
```

### Mensagem não entregue

1. O usuário pode ter bloqueado a conta
2. A janela de 24h pode ter expirado
3. Verifique os logs da edge function

---

## 📚 Documentação Oficial

- [Instagram Messaging](https://developers.facebook.com/docs/instagram-api/guides/messaging)
- [Graph API Reference](https://developers.facebook.com/docs/graph-api)
- [Webhooks Guide](https://developers.facebook.com/docs/instagram-api/webhooks)
- [Permissões](https://developers.facebook.com/docs/instagram-api/getting-started)
