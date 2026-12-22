# Promoções, balança, venda em espera, crediário, cashback e relatório do PDV

Rodada 4 do PDV (versão 12.39.0). Funções vistas em GestãoClick, TOTVS Varejo Supermercados, Bling,
MarketUP, Olist, Conta Azul, vhsys, Kyte, Linx e scripts de PDV do CodeCanyon (Modern POS, Geo POS,
Samurai POS), somadas ao que o PDV já fazia. Nada do que existia foi tirado.

## Promoções do produto

Em **Produtos › editar › Preço**, quadro **Promoções no PDV** (deixe vazio o que não usar):

| Campo | O que faz |
|---|---|
| Preço de oferta, de / até | Preço menor no período. Sem datas, vale sempre. |
| Preço de atacado, a partir de | Atacarejo: a partir dessa quantidade, o item sai pelo preço de atacado. Vale sempre. |
| Leve / Pague | Leve 3 pague 2: a cada 3 unidades, 1 sai de graça (vira desconto do item). Usa as datas da oferta. |

O caixa usa o menor preço sozinho e refaz a conta quando a quantidade muda. A busca e o item em foco
mostram a promoção em laranja. Se o operador mexer no preço ou no desconto do item, a promoção deixa de
recalcular aquele item.

O servidor confere de novo (`app/Services/Pdv/PriceRules.php`, mesma regra de `src/lib/priceRules.ts`):
o operador sem permissão de **Alterar Preço** pode vender pelo preço da promoção, e o desconto do leve-pague
não conta como desconto dele.

## Etiqueta da balança

A balança imprime um código de 13 números que começa com **2**: `2` + código do produto + preço total
(ou peso) + dígito verificador. Em **PDV › Configurações do caixa**, escolha neste computador:

- **Números do código do produto** (4, 5 ou 6, conforme a configuração da balança);
- **A etiqueta traz** o preço total (R$) ou o peso (kg).

O código da balança deve ser igual ao **Código interno** do produto (ou SKU/código de barras só com números;
zeros à esquerda não importam). Passe o leitor ou digite o código na busca e aperte Enter. Com preço na
etiqueta, a quantidade é o preço dividido pelo preço do quilo. Etiqueta com dígito verificador errado é
ignorada.

## Venda em espera

O cliente foi buscar um produto? **F6** (ou o selo **F6 espera** no topo da venda) põe a venda de lado e
abre uma venda nova. **F7** lista as vendas em espera para retomar ou descartar. Ao retomar, a venda que
estiver na tela vai para a espera. As vendas em espera ficam neste computador, separadas por caixa, e não
baixam estoque até serem finalizadas. Fora da venda, F6 e F7 continuam sendo sangria e suprimento.

## Crediário: limite de crédito do cliente

Em **Contatos › editar**, campo **Limite de crédito no PDV (R$)**. Vazio = sem limite. O servidor não deixa a
venda no carnê, boleto ou crédito interno passar do limite (parcelas em aberto + esta venda). Na aba
**Cliente** da venda aparecem o limite, o que está em aberto, o disponível e as parcelas vencidas; no
pagamento, um aviso vermelho mostra quando o valor a prazo passa do disponível.

## Limite de desconto e comissão do operador

Em **PDV › engrenagem (Permissões do PDV)**, duas colunas novas:

- **Desconto máx. (%)**: quanto o operador pode dar de desconto, em % da venda (itens + venda). Vazio = sem
  limite. Acima disso, só o gerente/administrador. A promoção do produto não conta.
- **Comissão (%)**: comissão do vendedor sobre as vendas dele, usada no relatório.

## Cashback

Em **PDV › Configurações do caixa** (só o administrador muda): % de cashback, compra mínima e aviso pelo
WhatsApp. Na venda concluída com cliente, a % volta como crédito na loja (`customer_credits`,
`kind = cashback`), usado na próxima compra pela forma **Crédito de devolução**. A parte paga com crédito não
gera cashback. Cancelar a venda tira o cashback dela; na devolução sai o cashback da parte devolvida. Com o
aviso ligado, o cliente recebe pelo WhatsApp quanto ganhou e o saldo.

## Comprovante pelo WhatsApp

Na tela de venda finalizada, **Enviar comprovante pelo WhatsApp** manda ao cliente os itens, o total, as
formas de pagamento, as parcelas, o link da nota (quando autorizada) e o crédito na loja. Usa a conversa mais
recente do cliente ou o primeiro canal de WhatsApp ativo da empresa.

## Relatório de vendas

**PDV › Relatório** (permissão **Ver Relatórios**): período e loja, com vendas, faturamento, devoluções,
líquido, ticket médio, vendedores com comissão e a **curva ABC** dos produtos (A = 80% do faturamento,
B = os 15% seguintes, C = o resto), com lucro quando o produto tem custo. Exporta planilha (CSV).
Vendedor = quem foi indicado na venda ou, se ninguém, quem lançou.

## Ações do servidor (`pdv`)

`customer_status`, `settings`, `settings_save` (administrador), `send_receipt`, `sales_report`.
Testes em `tests/Feature/Pdv/PromotionsLoyaltyTest.php`.
