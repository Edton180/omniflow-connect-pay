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

Menu **Vendas e CRM › Ordens de Serviço**. No alto aparece o selo verde **Caixa Aberto** com o horário de abertura. Sem caixa aberto não dá para vender. Cada cartão da lista é uma venda ou ordem de serviço deste caixa, com situação, cliente, hora e valor.

![Tela do PDV](midia/vendas/pdv-nova-venda-1.jpg)

## Passo a passo

1. Clique em **Nova Venda** (atalho **Alt + N**).
2. No campo de busca, digite o nome ou o código (SKU) do produto, ou passe o leitor de código de barras. No Chrome e no Edge, o botão de **câmera** dentro do campo usa a câmera do celular ou do computador como leitor.

![Buscar produto](midia/vendas/pdv-nova-venda-2.jpg)

3. Aperte **Enter** para escolher o produto. Ele aparece no **item em foco**, onde você confere preço, quantidade e desconto do item.
4. Aperte **Enter** de novo (ou clique em **Adicionar**). O produto vai para a lista da direita.

![Produto na venda](midia/vendas/pdv-nova-venda-3.jpg)

5. Repita para os outros produtos. Na lista dá para mudar quantidade, preço e desconto de cada item, e a lixeira tira o item.
6. **Desconto na venda** vale para o total. O botão **R$** troca o desconto para porcentagem.
7. Na aba **Cliente**, escolha quem está comprando. A aba mostra o crédito na loja (devolução e cashback), o limite do crediário e as parcelas vencidas. **Novo** cadastra o cliente na hora.
8. Aperte **F2** ou clique em **Finalizar (F2)**.

![Finalizar a venda](midia/vendas/pdv-nova-venda-4.jpg)

## Receber o pagamento

- Clique na forma de pagamento: Pix, cartão de crédito ou débito, dinheiro, carnê, boleto, transferência, crédito parcelado ou crédito interno. Para dividir, escolha mais de uma e ajuste o valor de cada uma.
- Em **PIX (Manual)**, clique em **Mostrar QR Code do Pix**. O QR já traz o valor: o cliente lê com o app do banco e só confirma. Vire a tela para ele ou clique em **Imprimir**, e confira o Pix no celular da loja antes de fechar. A chave fica em **Configurações do caixa › Pix do caixa**.

![QR Code do Pix](midia/vendas/pdv-nova-venda-5.jpg)

- Em **Dinheiro**, informe em **Recebido** quanto o cliente entregou. O troco aparece embaixo.

![Pagamento em dinheiro](midia/vendas/pdv-nova-venda-6.jpg)

- Em **Ao fechar a venda**, deixe **Imprimir comprovante** marcado para o comprovante abrir sozinho. A **forma de pagamento padrão** já entra marcada nas próximas vendas.
- Clique em **Fechar venda (F2)**.

![Comprovante](midia/vendas/pdv-nova-venda-7.jpg)

O comprovante não fiscal sai para a impressora de bobina (80 mm). Com a emissão fiscal ativa em Configurações › Fiscal, a NFC-e e o DANFE saem daqui também.

## Dicas

- Com uma maquininha ativa, o cartão só entra na venda depois de aprovado nela.
- Se a internet cair, o caixa continua vendendo em dinheiro, cartão na maquininha e Pix conferido. As vendas são enviadas quando a conexão volta.
- O PIX (Manual) não confirma sozinho. Para confirmação automática, use **PIX (Gateway)** com um meio de pagamento ligado em Configurações › Pagamentos.
- Promoções do produto (oferta, atacarejo, leve X pague Y) entram sozinhas na venda.
