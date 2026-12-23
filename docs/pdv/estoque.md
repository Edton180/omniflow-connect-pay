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

## Conferência por bipagem

Na **Entrada de nota (XML)** e no **Receber** do pedido de compra há o botão **Conferir por bipagem**.

1. Bipe cada peça com o leitor de código de barras (ele digita o código e aperta Enter) ou pelo botão da
   **câmera**. Para somar várias de uma vez, digite `3*código`.
2. O sistema reconhece o produto pelo código de barras, GTIN, SKU ou código do fornecedor e mostra quantas
   já foram bipadas de quantas eram esperadas. A coluna **Bipado** fica verde quando bate, laranja quando
   falta e vermelha quando passa. Código que não está na nota ou no pedido aparece como "fora da lista".
3. **Dar entrada só no que foi conferido** (nota) ou **Usar as quantidades conferidas** (pedido) troca as
   quantidades pelas bipadas. Item com zero não entra.
4. Ao dar entrada, a conferência fica guardada na própria entrada (esperado, bipado, quem conferiu e quando),
   e o texto com as diferenças é copiado para mandar ao fornecedor no WhatsApp.

## Inventário (balanço)

**Produtos › Inventário**. Serve para conferir o estoque físico, de tempos em tempos ou na virada do ano.

1. Escolha onde foi contado (estoque geral ou uma loja).
2. Busque o produto pelo nome, SKU ou bipe o código de barras, e digite **quanto tem na prateleira**.
   A diferença aparece na hora, em vermelho (faltou) ou verde (sobrou).
3. **Acertar estoque**. Produto deixado em branco não é mexido.

O resultado mostra quantos produtos foram contados, quantos tinham diferença e o **valor da diferença a preço
de custo**. Cada produto com diferença vira uma movimentação "Inventário", e o balanço fica guardado em
**stock_counts**.

## Importar por planilha

Em **Produtos › Planilha** (só administrador), escolha **Importar produtos** ou **Importar saldo de
estoque**. Clientes ficam em **Contatos › Planilha de clientes**. Aceita .xlsx e .csv (separado por `;` ou
`,`), até 5.000 linhas por arquivo.

1. Clique em **Baixar modelo** para ver os nomes das colunas (ou use a sua planilha: a tela reconhece
   nomes comuns como Código, Preço, Custo, Quantidade, CPF, WhatsApp).
2. Escolha a planilha. A prévia mostra, linha a linha, o que fica **Novo**, o que **Atualiza** (e quais
   campos mudam), o que já está **Igual** e o que tem **Erro**.
3. Se houver erros, clique em **Baixar planilha com os erros**, corrija e mande de novo.
4. Clique em **Importar**. As linhas com erro ficam de fora; as outras são gravadas de uma vez.

Como cada uma funciona:

- **Produtos:** acha pelo código, código de barras, GTIN ou código interno; sem código, pelo nome.
  Célula vazia não apaga nada. Produto novo entra com estoque zero.
- **Saldo de estoque:** a quantidade da planilha vira o saldo do produto (ou da loja, com a coluna Loja).
  A diferença fica no histórico como **Importação (planilha)**. Kit, serviço e produto com variações não
  têm saldo próprio.
- **Clientes:** acha pelo CPF/CNPJ, WhatsApp ou e-mail. Guarda CPF/CNPJ e endereço (que vão para a NF-e),
  nascimento, limite de crédito e etiquetas (somadas às que já existem).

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
4. **Receber**: quando a mercadoria chega, confira item por item (ou por bipagem, veja acima). Pode receber só uma parte (o pedido fica
   *Parcial*) e o resto depois. Cada recebimento entra no estoque como uma entrada de nota, com custo médio,
   número e chave da nota (opcionais).

O número do pedido segue a sequência da empresa. Só o rascunho pode ser editado; um pedido recebido não pode
ser cancelado.

## Etiquetas com código de barras

**Produtos › Etiquetas** (ou o ícone de etiqueta em cada produto) imprime etiquetas com nome, preço e código
de barras (Code 128, lido por qualquer leitor). O código usado é o código de barras do produto, ou o GTIN, o
SKU ou o código interno, nessa ordem. Formatos: 50×30 mm, 40×25 mm, 60×40 mm, 33×22 mm (3 por linha) e folha
A4 com 30 etiquetas (Pimaco 6180). A impressora térmica deve estar configurada com o mesmo tamanho de etiqueta.

## Lotes e validade

Um produto pode ter **vários lotes**, cada um com número, validade e saldo (remédio, alimento, cosmético).

- **Entrada**: pela **Entrada de nota (XML)** os lotes vêm sozinhos do grupo de rastreabilidade da NF-e
  (número do lote, quantidade, fabricação e validade). No botão **Ajustar** do produto também dá para lançar
  uma entrada informando o lote e a validade.
- **Venda**: o sistema baixa do **lote que vence primeiro**. Na devolução ou no cancelamento da venda, a
  quantidade volta para os mesmos lotes de onde saiu.
- **Saída manual** (perda, avaria): escolha o lote em **Ajustar**; sem lote, sai do que vence primeiro.
- A tela **Ajustar** mostra os lotes com saldo e quantos dias faltam para vencer; **Repor e validade** lista
  cada lote que vence nos próximos 30 dias. O lote e a validade do cadastro mostram sempre o próximo a vencer.

Quem não usa lote não precisa fazer nada: sem lote cadastrado, o estoque funciona como antes.

## Kit

Kit é um produto formado por outros (cesta, combo, presente). No menu **⋮** do produto, escolha
**Transformar em kit** e diga quais produtos e quantas unidades de cada entram nele. O kit não tem estoque
próprio: ao vender, o estoque sai de cada componente, e o cartão do kit mostra **quantos dá para montar**.
A tela mostra também o custo do kit e o desconto em relação à soma dos itens. Para desfazer, tire todos os
componentes e salve.

## Variações (tamanho, cor)

No menu **⋮** do produto, **Variações**: escreva as características e os valores (ex.: Tamanho `P, M, G` e Cor
`Azul, Preto`) e clique em **Criar variações**. Cada combinação vira um produto com **SKU, código de barras,
preço e estoque próprios**, copiando os dados do principal (o SKU ganha o final `-M-AZUL`). O principal fica
só como agrupador: não é vendido nem tem estoque, e o PDV mostra as variações. Dá para acrescentar valores
depois (ex.: `GG`); só as combinações novas são criadas.

## Reservas

Aba **Reservas**: separe uma quantidade para um cliente até uma data (ex.: combinou pelo WhatsApp e paga na
retirada). O saldo não muda, mas o **disponível** cai, e o sistema não deixa reservar mais do que está
disponível. No PDV, ao escolher o cliente, aparece **Reservado para este cliente** com o botão **Adicionar à
venda**; ao fechar a venda, a reserva fica como *Vendida*. Passada a data, a reserva **vence sozinha**.

## Devolução de compra

Aba **Devolução de compra**: mercadoria que volta para o fornecedor (defeito, avaria, pedido errado). Escolha
a nota de compra (o sistema não deixa devolver mais do que entrou por ela) ou devolva sem nota, informe as
quantidades e o motivo. O estoque sai pelo custo da compra e a devolução fica numerada. O **espelho** impresso
traz o que o emissor fiscal pede para a **NF-e de devolução**: finalidade 4, CFOP 5.202 (mesmo estado) ou 6.202
(outro estado) e a chave da nota de compra referenciada.

## Para quem integra (função `pdv`)

- `import_sheet` (administrador): `kind` = `products`, `stock` ou `customers`; `rows` = lista de linhas
  com os nomes dos campos (`_line` = número da linha na planilha). Sem `apply`, devolve a prévia; com
  `apply: true`, grava. A resposta traz `created`, `updated`, `unchanged`, `errors` e `lines`.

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
| `product_batches` | Lotes do produto (`product_id`, `open` para só os com saldo) |
| `kit_get` / `kit_save` | Composição do kit (`kit_id`; `items[]` com `product_id` e `quantity`; lista vazia desfaz) |
| `variations` / `variations_generate` | Variações do produto (`parent_id`; `options` como `{"Tamanho": ["P","M"]}`) |
| `reservations` | Reservas (`status`: active, converted, expired, cancelled ou all; `contact_id`, `product_id`) |
| `reservation_create` / `reservation_cancel` | Reserva `product_id`, `quantity`, `contact_id`, `expires_at`, `notes` / cancela (`id`) |
| `stock_overview` | Reservado por produto, kits que dá para montar e lotes com saldo |
| `supplier_return` / `supplier_returns` | Devolução de compra (`stock_entry_id` opcional, `items[]`, `reason`) / lista |

`purchase_entry` e `purchase_order_receive` aceitam `conference` (`[{product_id, name, code, expected, counted}]`),
guardada em `stock_entries.conference` com as divergências; `purchase_entry` aceita `batch`, `expiry_date` e `manufactured_at` em cada item; `adjust_stock` aceita `batch` e
`expiry_date`; `save_sale` aceita `reservation_ids` (reservas do cliente que entraram na venda).

## O que ainda não entrou

Ideias que podem vir depois:

- **Emitir a NF-e de devolução de compra** direto pelo sistema (hoje sai o espelho com os dados para o emissor).
- **Manifestação do destinatário (MD-e)**: buscar na Sefaz as notas emitidas contra o CNPJ da empresa.
- **Lote por loja** (hoje o saldo do lote é da empresa toda) e **etiqueta com lote e validade**.
