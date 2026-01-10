# Guia de Configuração - Evolution API v2

## 📋 Índice
- [Requisitos](#requisitos)
- [Instalação do Evolution API](#instalação-do-evolution-api)
- [Configuração no OmniFlow](#configuração-no-omniflow)
- [Configuração do Webhook](#configuração-do-webhook)
- [Exemplos de Uso](#exemplos-de-uso)
- [Troubleshooting](#troubleshooting)

---

## Requisitos

- Evolution API v2.x instalado e rodando
- Servidor com acesso público (HTTPS recomendado)
- Node.js 18+ (se instalando localmente)
- Docker (recomendado)

## Instalação do Evolution API

### Via Docker (Recomendado)

```bash
# Clone o repositório
git clone https://github.com/EvolutionAPI/evolution-api.git
cd evolution-api

# Configure as variáveis de ambiente
cp .env.example .env
nano .env

# Inicie com Docker Compose
docker-compose up -d
```

### Variáveis de Ambiente Importantes

```env
# Server
SERVER_URL=https://evolution.seudominio.com
AUTHENTICATION_API_KEY=sua_chave_segura_aqui

# Database
DATABASE_CONNECTION_URI=postgresql://user:pass@localhost:5432/evolution

# Webhook global (opcional)
WEBHOOK_GLOBAL_URL=
WEBHOOK_GLOBAL_ENABLED=false
```

## Configuração no OmniFlow

### 1. Acesse Canais

Navegue para **Canais > Novo Canal > Evolution API**

### 2. Preencha os Campos

| Campo | Descrição | Exemplo |
|-------|-----------|---------|
| **Nome** | Nome do canal | WhatsApp Principal |
| **Server URL** | URL do Evolution API | `https://evolution.seudominio.com` |
| **Instance Name** | Nome da instância | `omniflow_principal` |
| **API Key** | Chave de autenticação | `B6D711FC...` |

### 3. Salvar e Conectar

Após salvar, clique em "Conectar" para gerar o QR Code.

## Configuração do Webhook

O OmniFlow configura automaticamente o webhook ao salvar o canal. A URL será:

```
https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/evolution-webhook
```

### Eventos Suportados

- `messages.upsert` - Nova mensagem recebida
- `messages.update` - Atualização de status (enviado, entregue, lido)
- `connection.update` - Status da conexão
- `qrcode.updated` - Novo QR Code disponível

## Exemplos de Uso

### Enviar Mensagem de Texto

```typescript
await supabase.functions.invoke("send-evolution-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "5511999999999",
    message: "Olá! Como posso ajudar?",
    type: "text"
  }
});
```

### Enviar Imagem

```typescript
await supabase.functions.invoke("send-evolution-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "5511999999999",
    message: "Confira nossa promoção!",
    type: "image",
    mediaUrl: "https://example.com/promo.jpg"
  }
});
```

### Enviar Áudio (PTT)

```typescript
await supabase.functions.invoke("send-evolution-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "5511999999999",
    type: "audio",
    mediaUrl: "https://example.com/audio.mp3"
  }
});
```

### Enviar Localização

```typescript
await supabase.functions.invoke("send-evolution-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "5511999999999",
    type: "location",
    location: {
      latitude: -23.5505,
      longitude: -46.6333,
      name: "São Paulo",
      address: "Av. Paulista, 1000"
    }
  }
});
```

### Enviar Botões (Interactive)

```typescript
await supabase.functions.invoke("send-evolution-message", {
  body: {
    channelId: "uuid-do-canal",
    to: "5511999999999",
    message: "Escolha uma opção:",
    type: "buttons",
    buttons: [
      { id: "1", text: "Suporte" },
      { id: "2", text: "Vendas" },
      { id: "3", text: "Financeiro" }
    ]
  }
});
```

## Endpoints da Evolution API v2

| Endpoint | Método | Descrição |
|----------|--------|-----------|
| `/message/sendText/{instance}` | POST | Envia texto |
| `/message/sendMedia/{instance}` | POST | Envia mídia |
| `/message/sendAudio/{instance}` | POST | Envia áudio PTT |
| `/message/sendLocation/{instance}` | POST | Envia localização |
| `/message/sendContact/{instance}` | POST | Envia contato |
| `/message/sendButtons/{instance}` | POST | Envia botões |
| `/message/sendList/{instance}` | POST | Envia lista |
| `/message/sendTemplate/{instance}` | POST | Envia template |

## Troubleshooting

### Conexão não estabelece

1. Verifique se o servidor Evolution está acessível
2. Confirme a API Key
3. Verifique logs: `docker logs evolution-api`

### Webhook não recebe eventos

1. Verifique se a URL do webhook está correta
2. Confirme que o servidor aceita requisições externas
3. Verifique os logs da edge function

### QR Code não aparece

1. A instância pode já estar conectada
2. Tente desconectar e reconectar
3. Verifique o status: `GET /instance/connectionState/{instance}`

### Mensagens não são enviadas

1. Verifique se o número está no formato correto (com código do país)
2. Confirme que o WhatsApp está conectado
3. Verifique rate limits (não enviar muitas mensagens em sequência)

---

## 📚 Documentação Oficial

- [Evolution API Docs](https://doc.evolution-api.com)
- [GitHub](https://github.com/EvolutionAPI/evolution-api)
- [Comunidade Discord](https://discord.gg/evolution-api)
