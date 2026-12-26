# Situações do pedido e avisos automáticos

A ordem de serviço (ou o pedido) passa por cinco situações: **Aberta**, **Em andamento**, **Aguardando peças**, **Pronta** e **Entregue**.

## Avisar o cliente sozinho

Em **PDV › Configurar › Configurações do caixa › Avisos de cada situação do pedido** (só o administrador muda):

1. Ligue a chave das situações que devem avisar o cliente pelo WhatsApp. Exemplo: **Pronta** e **Entregue**.
2. Se quiser, escreva a mensagem de cada uma. Vazia, vale a mensagem padrão ("Olá, Maria! Sua ordem de serviço nº 12 está pronta.").
3. Clique em **Salvar**.

Na mensagem dá para usar:

| Campo | Vira |
|---|---|
| `{nome}` | o primeiro nome do cliente |
| `{numero}` | o número da OS ou do pedido |
| `{equipamento}` | o equipamento da OS |
| `{valor}` | o valor total (R$) |
| `{situacao}` | a situação nova |

Exemplo: `Oi {nome}! Seu {equipamento} ficou pronto. Valor: {valor}. Pode buscar das 8h às 18h.`

Quando alguém muda a situação e salva, o cliente recebe a mensagem pela conversa mais recente dele (ou pelo primeiro canal de WhatsApp ativo). Precisa de cliente com telefone na OS. Nas situações sem aviso automático, o operador ainda pode marcar **avisar o cliente** na hora.

## Fluxos, n8n e webhooks

Toda mudança de situação também gera o evento **Situação do pedido/OS mudou** (`order.status_changed`), com a situação anterior, a nova e os dados da OS. Escolha esse evento em **Config. Webhooks** ou use no n8n para disparar outras ações (tarefa para o técnico, mensagem para o gerente, planilha).

![Avisos de cada situação do pedido](../screenshots/barra-lateral/pdv-avisos-por-situacao.png)
