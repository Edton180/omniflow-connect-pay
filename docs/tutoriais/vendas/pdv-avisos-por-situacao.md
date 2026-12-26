---
titulo: Avisos automáticos por situação do pedido
resumo: Avisar o cliente no WhatsApp sozinho quando a ordem de serviço ou o pedido muda de situação.
categoria: Vendas e CRM
ordem: 19
telas: /service-orders
perfil: admin
video: vendas/pdv-avisos-por-situacao
---
## Para que serve

A ordem de serviço (ou o pedido) passa por cinco situações: **Aberta**, **Em andamento**, **Aguardando peças**, **Pronta** e **Entregue**. Você escolhe em quais o cliente recebe uma mensagem no WhatsApp sozinho.

## Ligar os avisos

Só o administrador muda.

1. No PDV, abra **Configurar › Configurações do caixa**.
2. Desça até **Avisos de cada situação do pedido**.
3. Ligue a chave das situações que devem avisar o cliente, como **Pronta** e **Entregue**.
4. Se quiser, escreva a mensagem de cada uma. Vazia, vale a mensagem padrão ("Olá, Maria! Sua ordem de serviço nº 12 está pronta.").
5. Clique em **Salvar**.

![Avisos de cada situação do pedido](midia/vendas/pdv-avisos-por-situacao-1.jpg)

Na mensagem dá para usar:

| Campo | Vira |
|---|---|
| `{nome}` | o primeiro nome do cliente |
| `{numero}` | o número da OS ou do pedido |
| `{equipamento}` | o equipamento da OS |
| `{valor}` | o valor total (R$) |
| `{situacao}` | a situação nova |

![Mensagem da situação Pronta](midia/vendas/pdv-avisos-por-situacao-2.jpg)

## Como o aviso sai

Quando alguém muda a situação e salva, o cliente recebe a mensagem pela conversa mais recente dele (ou pelo primeiro canal de WhatsApp ativo). A OS precisa ter cliente com telefone. Nas situações sem aviso automático, o operador ainda pode marcar **avisar o cliente** na hora.

Toda mudança de situação também gera o evento **Situação do pedido/OS mudou** (`order.status_changed`). Use esse evento em **Config. Webhooks** ou no n8n para outras ações, como criar uma tarefa para o técnico.
