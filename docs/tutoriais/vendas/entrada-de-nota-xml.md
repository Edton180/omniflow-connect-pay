---
titulo: Entrada de nota fiscal (XML)
resumo: Lance no estoque toda a mercadoria de uma NF-e de compra enviando o XML do fornecedor.
categoria: Vendas e CRM
ordem: 22
telas: /products
perfil: admin
video: vendas/entrada-de-nota-xml
---
## Para que serve

Quando a mercadoria chega com nota fiscal, você não precisa lançar item por item. Envie o XML da NF-e e o sistema faz a entrada de tudo.

## Como fazer

1. Em **Produtos**, clique em **Entrada de nota (XML)**.
2. Envie o arquivo XML que o fornecedor mandou.

![Envio do XML](midia/vendas/entrada-de-nota-xml-1.jpg)

3. Confira os itens. Cada um é ligado ao produto já cadastrado pelo código de barras ou pelo código do fornecedor. Item que não existe vira produto novo, ou você escolhe o produto certo na lista.
4. **Novo preço de venda** é opcional. Em branco, o preço fica como está.

![Itens da nota](midia/vendas/entrada-de-nota-xml-2.jpg)

5. Para conferir a mercadoria peça por peça, clique em **Conferir por bipagem** e bipe cada item com o leitor ou a câmera (`3*código` soma 3). Verde é que bate, laranja é que falta e vermelho é que sobrou. **Dar entrada só no que foi conferido** troca as quantidades da nota pelas bipadas.
6. Clique em **Dar entrada no estoque**. Se houve diferença, o texto para o fornecedor já fica copiado.

![Entrada feita](midia/vendas/entrada-de-nota-xml-3.jpg)

## Bom saber

- O custo médio dos produtos é recalculado.
- A mesma nota não entra duas vezes.
- A conferência (esperado, bipado e quem conferiu) fica guardada na entrada.
