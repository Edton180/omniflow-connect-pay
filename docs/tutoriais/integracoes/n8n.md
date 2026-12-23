---
titulo: Integração com o N8N
resumo: Mande os eventos do sistema para um workflow do N8N e receba ações de volta, com gatilhos e canais escolhidos.
categoria: Integrações
ordem: 5
telas: /n8n-integration
perfil: admin
video: integracoes/n8n
---

O **N8N** é uma ferramenta de automação. Com a integração, o sistema avisa o seu workflow a cada evento (um ticket novo, uma mensagem, uma fatura paga) e o N8N pode mandar ações de volta, como enviar uma mensagem.

![Integração N8N](midia/integracoes/n8n-1.jpg)

## Configurar

1. Em **Webhook para N8N**, copie o endereço do sistema. Use-o no N8N para mandar ações de volta.
2. Em **Webhook do N8N**, cole a **URL do Webhook N8N** do seu workflow e, se usar, a **API Key**.
3. Ligue **Integração Ativa**.
4. Em **Triggers (Gatilhos)**, escolha os eventos: novo ticket, nova mensagem, mudança de status, ticket fechado, ticket atribuído, avaliação recebida, novo contato, fatura paga e transferência de fila.
5. Em **Canais Vinculados**, escolha de quais canais os eventos saem.
6. Clique em **Salvar Configuração**. **Testar Conexão** manda um evento de teste para o seu webhook.

![Gatilhos](midia/integracoes/n8n-2.jpg)

## Documentação

A aba **Documentação** explica como receber os eventos, como enviar ações para o sistema, a lista de eventos e um exemplo de cada um.

![Documentação](midia/integracoes/n8n-3.jpg)

Para outros programas, use a [API e tokens](#integracoes/api-e-tokens).
