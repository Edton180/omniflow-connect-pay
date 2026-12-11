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

## Para quem integra (função `pdv`)

| Ação | O que faz |
| --- | --- |
| `purchase_entry` | Entrada de nota: `items[]` com `product_id` ou `name`/`barcode`, `quantity`, `unit_cost`, `sale_price` (opcional); `supplier_name`, `supplier_document`, `nf_key`, `nf_number`, `store_id` |
| `stock_entries` | Últimas entradas de nota |
| `inventory_count` | Balanço: `counts[]` com `product_id` e `counted`; `store_id` opcional |
| `restock_report` | Repor e validade: `expiry_days` (padrão 30) |
| `adjust_stock` | Entrada, saída ou acerto de um produto |
| `transfer_stock` | Transferência entre lojas |

## O que ainda não entrou

Ideias vistas em ERPs e PDVs de mercado que podem vir depois:

- **Pedido de compra** ao fornecedor (gerado da lista de compras) e conferência do recebimento.
- **Reserva de estoque** para pedido em aberto (vendas do WhatsApp/catálogo ainda não pagas).
- **Lotes múltiplos** por produto (hoje é um lote e uma validade por cadastro).
- **Etiquetas** com código de barras para imprimir.
- **Produto com variação** (tamanho/cor) e **kit** (composição que baixa vários itens).
