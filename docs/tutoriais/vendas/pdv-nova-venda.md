---
titulo: Fazer uma venda no PDV
resumo: Abrir uma venda, buscar produtos, dar desconto, escolher o cliente, receber e imprimir o comprovante.
categoria: Vendas e CRM
ordem: 10
telas: /service-orders
perfil: todos
video: vendas/pdv-nova-venda
---
## Para que serve

O PDV (ponto de venda) é o caixa da loja. Nele você registra a venda, recebe em uma ou mais formas de pagamento, imprime o comprovante e, com a nota fiscal ativa, emite a NFC-e.

## Onde fica

Menu **Vendas e CRM › PDV (caixa) e OS**. No alto aparece o selo verde **Caixa aberto** com o horário de abertura. Sem caixa aberto não dá para vender. Cada cartão da lista é uma venda ou ordem de serviço deste caixa, com situação, cliente, hora e valor.

![Tela do PDV](midia/vendas/pdv-nova-venda-1.jpg)

## Passo a passo

1. Clique em **Nova venda** (atalho **Alt + N**).
2. No campo de busca, digite o nome ou o código (SKU) do produto, ou passe o leitor de código de barras. No Chrome e no Edge, o botão de **câmera** dentro do campo usa a câmera do celular ou do computador como leitor.

![Buscar produto](midia/vendas/pdv-nova-venda-2.jpg)

3. Aperte **Enter** para escolher o produto. Ele aparece no **item em foco**, onde você confere preço, quantidade e desconto do item.
4. Aperte **Enter** de novo (ou clique em **Adicionar**). O produto vai para a lista da direita.

![Produto na venda](midia/vendas/pdv-nova-venda-3.jpg)

5. Repita para os outros produtos. Na lista dá para mudar quantidade, preço e desconto de cada item, e a lixeira tira o item. Cada linha mostra o subtotal do item, e embaixo aparecem o subtotal da venda e o total.
   - **Item avulso** abre uma linha nova: ao digitar, ela lista os produtos do estoque (com código, estoque e preço). Escolha um para vender o produto com o preço e a baixa de estoque dele. Para vender algo sem cadastro, deixe o texto e digite o preço. Linha avulsa deixada em branco não entra na venda.
   - Valores aceitam vírgula (ex.: 10,50).
6. **Desconto na venda** vale para o total. O botão **R$** troca o desconto para porcentagem.
7. Na aba **Cliente**, escolha quem está comprando. A aba mostra o crédito na loja (devolução e cashback), o limite do crediário e as parcelas vencidas. **Novo** cadastra o cliente na hora.
8. Aperte **F2**, clique em **Finalizar (F2)** ou na aba **Pagamento**. O pagamento abre na própria tela, com os itens à vista ao lado.

![Finalizar a venda](midia/vendas/pdv-nova-venda-4.jpg)

## Receber o pagamento

- Clique na forma de pagamento: Pix, cartão de crédito ou débito, dinheiro, carnê, boleto, transferência, crédito parcelado ou crédito interno. Sem valor digitado, a forma fica com o que falta pagar.
- **Várias formas na mesma venda:** digite o valor no campo **Valor** e clique na forma (ex.: R$ 50 no Pix); depois clique na outra forma, que fica com o resto. Ao mudar o valor de uma forma, a última se ajusta sozinha para fechar o total. A tela mostra **Pago**, **Falta** e o **troco**, e só deixa fechar quando o total está coberto.
- Em **PIX (Manual)**, clique em **Mostrar QR Code do Pix**. O QR já traz o valor: o cliente lê com o app do banco e só confirma. Vire a tela para ele ou clique em **Imprimir**, e confira o Pix no celular da loja antes de fechar. A chave fica em **Configurações do caixa › Pix do caixa**.

![QR Code do Pix](midia/vendas/pdv-nova-venda-5.jpg)

- Em **Dinheiro**, informe em **Recebido** quanto o cliente entregou. O troco aparece embaixo.

![Pagamento em dinheiro](midia/vendas/pdv-nova-venda-6.jpg)

- Em **Ao fechar a venda**, deixe **Imprimir comprovante** marcado para o comprovante abrir sozinho. A **forma de pagamento padrão** já entra marcada nas próximas vendas.
- Clique em **Fechar venda (F2)**, embaixo do total (ou aperte **F2** de novo).

![Comprovante](midia/vendas/pdv-nova-venda-7.jpg)

O comprovante não fiscal sai para a impressora de bobina (80 mm). Com a emissão fiscal ativa em Configurações › Fiscal, a NFC-e e o DANFE saem daqui também.

## Dicas

- No celular e no tablet, a tela da venda rola inteira e o total com o botão de fechar fica preso embaixo.

- Com uma maquininha ativa, o cartão só entra na venda depois de aprovado nela.
- Se a internet cair, o caixa continua vendendo em dinheiro, cartão na maquininha e Pix conferido. As vendas são enviadas quando a conexão volta.
- O PIX (Manual) não confirma sozinho. Para confirmação automática, use **PIX (Gateway)** com um meio de pagamento ligado em Configurações › Pagamentos.
- Promoções do produto (oferta, atacarejo, leve X pague Y) entram sozinhas na venda.
