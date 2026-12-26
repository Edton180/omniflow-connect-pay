# Separação de pedidos

Para a loja que monta o pedido antes de entregar (retirada, entrega, atacado): a venda vai para uma fila,
quem separa bipa cada item e o cliente pode ser avisado no WhatsApp quando tudo está pronto.

## Mandar uma venda para separação

Abra a venda (ou a OS) no PDV e clique em **Separar**. Só os produtos entram na lista; serviço não se separa.
O botão mostra **Na fila de separação** enquanto o pedido espera e **Separado · separar de novo** depois de
concluído (separar de novo põe o pedido de volta na fila, do zero).

## Separar

1. No PDV, abra **Pedidos › Separação de pedidos**. A aba **Para separar** lista os pedidos na ordem em que chegaram, com a
   situação: *A separar* ou *Separando* (alguém já abriu).
2. Abra o pedido. **Imprimir lista** gera a lista com caixinhas para quem prefere o papel.
3. Bipe cada peça com o leitor ou a câmera (`3*código` soma 3). A coluna **Bipado** fica verde quando bate,
   laranja quando falta e vermelha quando passa. Código que não é do pedido aparece como "fora da lista".
4. **Concluir separação** só libera quando tudo foi bipado. Se faltou produto, use **Concluir com N em falta**:
   o que faltou fica registrado no pedido.
5. Com **Avisar o cliente no WhatsApp** marcado, o cliente recebe "Seu pedido nº X foi separado e está
   pronto" pelo canal da última conversa (ou o primeiro canal ativo). Se faltou item, a mensagem avisa.
6. **Tirar da fila** remove o pedido da separação sem concluir.

A aba **Separados (2 dias)** mostra quem separou, quando e se ficou item em falta.

## Para quem integra (função `pdv`)

| Ação | O que faz |
|---|---|
| `picking_list` | Fila (`pending` e `picking`); com `done: true`, os separados nos últimos 2 dias. Cada pedido traz `items` com `barcode`, `gtin` e `sku` |
| `picking_request` | Põe a venda `id` na fila (ou de volta, se já estava separada) |
| `picking_start` | Marca `picking` e quem abriu |
| `picking_finish` | `counts` = `{item_id: quantidade}`; `partial` conclui com falta; `notify` avisa o cliente |
| `picking_cancel` | Tira da fila |

Os campos ficam em `service_orders`: `picking_status`, `picking_requested_at`, `picked_at`, `picked_by` e
`picking` (o que foi bipado e quantos itens faltaram).
