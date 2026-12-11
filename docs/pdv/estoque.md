<!-- OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados. -->

# Estoque do PDV

O estoque fica em **Produtos**. Toda mudança de saldo vira uma **movimentação** com data, tipo, quantidade,
saldo depois e quem fez. É por isso que o saldo **não se edita direto** no cadastro do produto: quem quer mudar
o saldo usa um dos caminhos abaixo, e o histórico explica de onde veio cada número.

| Tipo no histórico | De onde vem |
| --- | --- |
| **Compra (nota)** | Entrada de nota de compra (XML do fornecedor) |
| **Entrada** / **Saída** | Botão **Ajustar** do produto (compra sem nota, perda, uso interno, saldo inicial) |
| **Acerto (contagem)** | Botão **Ajustar** › "Acerto: saldo contado", produto por produto |
| **Inventário** | Botão **Inventário** (balanço de vários produtos de uma vez) |
| **Venda** / **Devolução** | PDV: venda baixa, cancelamento e devolução devolvem |
| **Transferência** | Estoque por Loja › transferir entre lojas (o total não muda) |

O saldo aceita **três casas decimais** (quilo, metro, litro), para venda fracionada.

## Cadastro do produto

- **Saldo inicial**: no produto novo, a quantidade digitada entra como uma movimentação "Saldo inicial".
- **Estoque mínimo**: quando o saldo chega nele, o produto aparece em **Repor e validade** e ganha o alerta
  laranja no catálogo.
- **Lote e validade**: aparecem em **Repor e validade** 30 dias antes de vencer (e como "Vencido" depois).
- **Fornecedor** e **código no fornecedor**: preenchidos sozinhos pela entrada de nota.
- **Custo**: atualizado sozinho pela entrada de nota, pelo **custo médio** (abaixo).

## Entrada de nota de compra (XML)

**Produtos › Entrada de nota (XML)**. Envie o XML da NF-e que o fornecedor mandou.

1. A tela lê a nota e mostra o fornecedor, o número e os itens.
2. Cada item já vem ligado ao produto do sistema quando o **código de barras** (ou o código do fornecedor /
   SKU) bate. Os outros ficam como **"Cadastrar produto novo"**; dá para trocar para um produto existente.
3. Escolha a **loja** onde a mercadoria entra (ou o estoque geral) e, se quiser, o **novo preço de venda** de
   cada item.
4. **Dar entrada no estoque** grava tudo de uma vez.

O que o sistema faz numa transação só (ou tudo, ou nada):

- soma a quantidade no estoque (geral e da loja escolhida);
- recalcula o **custo médio ponderado**:
  `(saldo antes × custo antes + quantidade comprada × custo da nota) ÷ (saldo antes + quantidade comprada)`.
  Saldo negativo conta como zero. Exemplo: 10 un. a R$ 10 + 10 un. a R$ 14 = custo médio R$ 12;
- guarda o fornecedor e o código dele no produto;
- registra a nota em **stock_entries**, com a chave de 44 números. **A mesma nota não entra duas vezes**:
  a segunda tentativa é recusada com a mensagem "Esta nota já teve entrada no estoque".

Produto de **serviço** não tem estoque e é recusado na entrada.

## Inventário (balanço)

**Produtos › Inventário**. Serve para conferir o estoque físico, de tempos em tempos ou na virada do ano.

1. Escolha onde foi contado (estoque geral ou uma loja).
2. Busque o produto pelo nome, SKU ou bipe o código de barras, e digite **quanto tem na prateleira**.
   A diferença aparece na hora, em vermelho (faltou) ou verde (sobrou).
3. **Acertar estoque**. Produto deixado em branco não é mexido.

O resultado mostra quantos produtos foram contados, quantos tinham diferença e o **valor da diferença a preço
de custo**. Cada produto com diferença vira uma movimentação "Inventário", e o balanço fica guardado em
**stock_counts**.

## Repor e validade

**Produtos › Repor e validade** mostra:

- **Repor estoque**: produtos no estoque mínimo ou abaixo dele (e qualquer um com saldo negativo), com quanto
  vendeu nos últimos 30 dias e a **sugestão de compra**: o que falta para chegar ao **dobro do mínimo**, ou ao
  que vendeu em 30 dias se for maior. O botão **Lista de compras** baixa a planilha (CSV) com fornecedor,
  quantidade e custo estimado.
- **Validade nos próximos 30 dias**: produtos com saldo e validade vencendo, com o lote.

## Pedidos de compra

**Produtos › Pedidos de compra** é o pedido que a loja manda ao fornecedor antes de a mercadoria chegar.

1. **Novo pedido** (ou **Gerar pela reposição**, que cria um rascunho por fornecedor com a sugestão de compra
   da tela Repor e validade).
2. Preencha fornecedor, previsão de entrega, loja de destino e os itens com quantidade e custo.
3. **Enviar**: o pedido passa a *Enviado* e o texto fica copiado para colar no WhatsApp do fornecedor. Também
   dá para **imprimir**.
4. **Receber**: quando a mercadoria chega, confira item por item. Pode receber só uma parte (o pedido fica
   *Parcial*) e o resto depois. Cada recebimento entra no estoque como uma entrada de nota, com custo médio,
   número e chave da nota (opcionais).

O número do pedido segue a sequência da empresa. Só o rascunho pode ser editado; um pedido recebido não pode
ser cancelado.

## Etiquetas com código de barras

**Produtos › Etiquetas** (ou o ícone de etiqueta em cada produto) imprime etiquetas com nome, preço e código
de barras (Code 128, lido por qualquer leitor). O código usado é o código de barras do produto, ou o GTIN, o
SKU ou o código interno, nessa ordem. Formatos: 50×30 mm, 40×25 mm, 60×40 mm, 33×22 mm (3 por linha) e folha
A4 com 30 etiquetas (Pimaco 6180). A impressora térmica deve estar configurada com o mesmo tamanho de etiqueta.

## Para quem integra (função `pdv`)

| Ação | O que faz |
| --- | --- |
| `purchase_entry` | Entrada de nota: `items[]` com `product_id` ou `name`/`barcode`, `quantity`, `unit_cost`, `sale_price` (opcional); `supplier_name`, `supplier_document`, `nf_key`, `nf_number`, `store_id` |
| `stock_entries` | Últimas entradas de nota |
| `inventory_count` | Balanço: `counts[]` com `product_id` e `counted`; `store_id` opcional |
| `restock_report` | Repor e validade: `expiry_days` (padrão 30) |
| `adjust_stock` | Entrada, saída ou acerto de um produto |
| `transfer_stock` | Transferência entre lojas |
| `purchase_orders` | Lista de pedidos de compra (`status` opcional) |
| `purchase_order_get` | Um pedido (`id`) |
| `purchase_order_save` | Cria ou edita o rascunho: `supplier_name`, `items[]` (`product_id`, `quantity`, `unit_cost`), `store_id`, `expected_at`, `notes` |
| `purchase_order_send` / `purchase_order_cancel` | Marca como enviado / cancela (`id`) |
| `purchase_order_receive` | Recebe: `id`, `items[]` (`product_id`, `quantity`, `unit_cost`; vazio recebe o que falta), `nf_key`, `nf_number` |
| `purchase_orders_from_restock` | Gera rascunhos pela reposição (`product_ids` opcional) |

## O que ainda não entrou

Ideias vistas em ERPs e PDVs de mercado que podem vir depois:

- **Reserva de estoque** para pedido em aberto (vendas do WhatsApp/catálogo ainda não pagas).
- **Lotes múltiplos** por produto (hoje é um lote e uma validade por cadastro).
- **Produto com variação** (tamanho/cor) e **kit** (composição que baixa vários itens).
