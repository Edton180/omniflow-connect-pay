---
titulo: Tabelas de preço e comissão por produto
resumo: Preço diferente para revenda, atacado ou funcionários, aplicado sozinho no caixa, e comissão própria por produto.
categoria: Vendas e CRM
ordem: 19
telas: /service-orders, /products
perfil: admin
video: vendas/pdv-tabelas-de-preco
---
## Para que serve

Uma tabela de preço dá um preço diferente para um grupo de clientes, como revenda, atacado ou funcionários. Quando o cliente da tabela é escolhido na venda, os preços entram sozinhos no caixa.

## Criar uma tabela

Só o administrador cria.

1. No PDV, abra **Configurar › Configurações do caixa** › **Abrir tabelas de preço** › **Nova tabela**.
2. Dê um nome (ex.: Revenda).
3. **Ajuste no preço (%):** vale para todos os produtos. -10 deixa tudo 10% mais barato; 5 deixa 5% mais caro. Use 0 para mudar só alguns produtos.
4. **Preço próprio por produto:** busque o produto e digite o preço dele nesta tabela. Esse preço vale no lugar do ajuste.
5. **Clientes desta tabela:** busque e adicione os clientes. Cada cliente fica em uma tabela só: pôr numa tabela tira da outra.
6. Clique em **Salvar tabela**.

Para parar de usar sem apagar, desligue **Tabela ligada**.

![Nova tabela de preço](midia/vendas/pdv-tabelas-de-preco-1.jpg)

![Preço próprio e clientes da tabela](midia/vendas/pdv-tabelas-de-preco-2.jpg)

## No caixa

Escolha o cliente na aba **Cliente**. A etiqueta **Tabela: nome** aparece no topo da venda e os produtos entram com o preço da tabela, também os que já estavam na lista.

![Venda com a tabela Revenda](midia/vendas/pdv-tabelas-de-preco-3.jpg)

- Se a promoção do produto (oferta, atacarejo, leve e pague) for mais barata, vale a promoção.
- O operador não precisa da permissão de alterar preço para vender pelo preço da tabela.
- Item com preço mudado à mão não é recalculado.

## Comissão por produto

No cadastro do produto (**Produtos** › editar › aba **Financeiro**), o campo **Comissão do vendedor neste produto (%)** define a comissão daquele produto. Vazio, vale a comissão do vendedor (PDV › Permissões).

No **Relatório de vendas**, a comissão soma a % do produto nos produtos com comissão própria e a % do vendedor no resto. O valor considera o desconto da venda e as devoluções.
