---
titulo: Webhooks de saída
resumo: Avise o seu ERP, o N8N ou outro sistema na hora em que chega uma mensagem, um card muda de etapa, uma venda é finalizada e mais.
categoria: Integrações
ordem: 10
telas: /webhook-config
perfil: admin
video: integracoes/webhooks
---

Um webhook de saída avisa outro sistema automaticamente quando algo acontece no Omniflow. Use para atualizar o ERP quando uma venda fecha, criar um pedido quando um card é ganho ou disparar uma automação no N8N ou no Make.

Abra **Integrações › Webhooks de saída**.

![Webhooks de saída](midia/integracoes/webhooks-1.jpg)

## Criar um webhook

1. Clique em **Novo webhook**.

   ![Novo webhook](midia/integracoes/webhooks-2.jpg)

2. Dê um **Nome** e informe o **Endereço (URL)** que vai receber os avisos.
3. O **Token de assinatura** já vem gerado. **Gerar** cria outro.
4. Marque os **Eventos** que interessam. Há eventos de atendimento (novo ticket, mensagem recebida, status mudou, encerrado, atribuído, transferido, nota interna, avaliação recebida), de contatos (novo contato, etiquetas mudaram), do CRM (card criado, mudou de etapa, ganho, perdido), do PDV (venda finalizada, devolução ou troca, situação do pedido), de tarefas, de faturas e de modelos de mensagem.
5. Para receber só parte das conversas, marque **Só destes canais** e **Só destas filas**. Sem nenhum marcado, chegam todos. Eventos sem canal (vendas e cards) chegam sempre.
6. Clique em **Salvar**.

![Eventos](midia/integracoes/webhooks-3.jpg)

![Filtro por canal e fila](midia/integracoes/webhooks-4.jpg)

## Acompanhar

Cada webhook mostra os eventos escolhidos e o resultado do último envio. **Testar** manda um aviso de teste na hora. O botão do canto liga e desliga o webhook sem apagar; **Editar** muda os eventos e os filtros.

![Webhook salvo](midia/integracoes/webhooks-5.jpg)

## Como o seu sistema recebe

Para cada evento, o Omniflow faz um `POST` no endereço com o JSON `{ event, tenant_id, occurred_at, data }`.

- O cabeçalho `X-OmniFlow-Event` traz o nome do evento.
- O cabeçalho `X-OmniFlow-Signature` traz `sha256=` seguido do HMAC-SHA256 do corpo, calculado com o token de assinatura. Calcule o mesmo no seu sistema e compare para ter certeza de que o aviso veio do Omniflow.
- Responda com HTTP 2xx em até 10 segundos.

Para o Omniflow receber dados de fora (e não só avisar), use [API e tokens](#integracoes/api-e-tokens).
