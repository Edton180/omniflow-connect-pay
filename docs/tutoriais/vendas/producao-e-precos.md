---
titulo: Produção e formação de preço
resumo: Ficha técnica, ordem de produção que baixa os insumos, preço sugerido pelo custo e reajuste de preços em lote.
categoria: Vendas e CRM
ordem: 26
telas: /products
perfil: admin
video: vendas/producao-e-precos
---
## Para que serve

Para quem fabrica o que vende (padaria, confeitaria, marmitaria, montagem) e para quem quer calcular o preço de venda a partir do custo. Tudo fica em **Produtos**, nas abas **Produção** e **Preços**.

![Aba Produção](midia/vendas/producao-e-precos-1.jpg)

## Ficha técnica

1. Em **Produção**, clique em **Ficha técnica**.
2. Escolha o **produto fabricado**.
3. Em **+ Adicionar insumo**, ponha cada insumo com a quantidade usada em **uma unidade**. Exemplo: um pão de queijo leva 0,03 kg de polvilho.
4. Clique em **Salvar ficha técnica**.

A tela mostra o custo de uma unidade pelos insumos.

![Ficha técnica](midia/vendas/producao-e-precos-2.jpg)

- Insumo é um produto comum. Serviço, kit e produto com variações não entram.
- Diferente do kit, o produto fabricado tem estoque próprio: os insumos saem na produção, não na venda.
- Só administradores editam a ficha técnica.

## Ordem de produção

1. Clique em **Nova ordem de produção**.
2. Escolha o produto, a quantidade e a loja (se usar estoque por loja).
3. Clique em **Criar ordem**. Ela fica **Planejada** e pode ser cancelada sem mexer no estoque.
4. Quando a produção terminar, clique em **Concluir**.

![Nova ordem de produção](midia/vendas/producao-e-precos-3.jpg)

Ao concluir, cada insumo sai do estoque, o produto pronto entra no estoque e o custo médio dele é recalculado. Tudo aparece no histórico do produto como **Produção**.

## Formação de preço

Na aba **Preços** (só administrador), informe os percentuais da empresa:

- **Frete e custos de compra:** sobre o custo.
- **Impostos, taxa do cartão, comissão, despesas fixas e lucro desejado:** sobre o preço de venda.

Clique em **Salvar formação de preço**. O preço sugerido é: custo × (1 + frete%) ÷ (1 − soma dos percentuais sobre o preço). A soma precisa ficar abaixo de 100%.

![Formação de preço](midia/vendas/producao-e-precos-5.jpg)

No cadastro do produto, aba **Financeiro**, aparece o **Preço sugerido** com o botão **Usar este preço**.

## Reajuste de preços em lote

1. Escolha **como reajustar**: percentual sobre o preço atual (use número negativo para baixar) ou pela formação de preço.
2. Filtre por categoria ou fornecedor, se quiser, e escolha o arredondamento (,90 ou ,99).
3. Clique em **Ver prévia**. A lista mostra o preço atual e o novo; em vermelho, o que ficaria abaixo do custo.
4. Clique em **Aplicar** para gravar.

![Prévia do reajuste](midia/vendas/producao-e-precos-6.jpg)

Só o preço de venda muda; o custo fica igual.
