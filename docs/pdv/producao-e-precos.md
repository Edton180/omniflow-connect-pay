# Produção e formação de preço

Para quem fabrica o que vende (padaria, confeitaria, marmitaria, oficina de montagem) e para quem quer
calcular o preço de venda a partir do custo.

## Ficha técnica

Em **Produtos › Produção › Ficha técnica**, escolha o produto fabricado e adicione os insumos com a
quantidade usada em **uma unidade**. Exemplo: 1 bolo leva 0,5 kg de farinha e 6 ovos. A tela mostra o custo
de uma unidade pelos insumos.

- Insumo é produto comum (ou uma variação escolhida). Serviço, kit e produto com variações não entram.
- Diferente do **kit**, o produto fabricado tem estoque próprio: os insumos saem na produção, não na venda.
- Só administradores editam a ficha técnica.

## Ordem de produção

1. Em **Produtos › Produção**, clique em **Nova ordem de produção**.
2. Escolha o produto, a quantidade e a loja (se usar estoque por loja).
3. Quando a produção terminar, clique em **Concluir**.

Ao concluir:

- cada insumo sai do estoque (quantidade da ficha × quantidade produzida);
- o produto pronto entra no estoque;
- o custo médio do produto pronto é recalculado com o custo dos insumos;
- tudo aparece no histórico do produto como **Produção**.

A ordem guarda o que foi baixado e o custo por unidade. Uma ordem planejada pode ser cancelada sem mexer
no estoque.

## Formação de preço

Em **Produtos › Preços** (só administrador), informe os percentuais da empresa:

| Campo | Sobre |
|---|---|
| Frete e custos de compra | o custo |
| Impostos, taxa do cartão, comissão, despesas fixas, lucro desejado | o preço de venda |

O preço sugerido é: **custo × (1 + frete%) ÷ (1 − soma dos percentuais sobre o preço)**. A soma dos
percentuais sobre o preço precisa ficar abaixo de 100%.

No cadastro do produto, aba **Financeiro**, aparece o **Preço sugerido** com o botão **Usar este preço**.

## Reajuste de preços em lote

Na mesma aba **Preços**:

1. Escolha **como reajustar**: percentual sobre o preço atual (use número negativo para baixar) ou pela
   formação de preço (recalcula pelo custo).
2. Filtre por categoria ou fornecedor, se quiser, e escolha o arredondamento (,90 ou ,99).
3. Clique em **Ver prévia**. A lista mostra o preço atual e o novo; em vermelho, o que ficaria abaixo do
   custo.
4. Clique em **Aplicar** para gravar.

Só o preço de venda muda; o custo fica igual.

## Para integrações (API)

Função `pdv`, ações `recipe_get`, `recipe_save`, `producible`, `production_orders`, `production_create`,
`production_finish`, `production_cancel`, `pricing`, `pricing_save` e `reprice` (`apply: true` grava; sem
ele, só a prévia). Ficha técnica, formação de preço e reajuste exigem administrador.
