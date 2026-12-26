# Tabelas de preço e comissão por produto

## Tabelas de preço

Uma tabela de preço dá um preço diferente para um grupo de clientes, como revenda, atacado ou funcionários. Quando o cliente da tabela é escolhido na venda, os preços entram sozinhos no caixa.

**Criar (administrador):** PDV › Configurar › Configurações do caixa › **Abrir tabelas de preço** › **Nova tabela**.

1. Dê um nome (ex.: Revenda).
2. **Ajuste no preço (%):** vale para todos os produtos. Ex.: -10 deixa tudo 10% mais barato; 5 deixa 5% mais caro. Use 0 para mudar só alguns produtos.
3. **Preço próprio por produto:** busque o produto e digite o preço dele nesta tabela. Esse preço vale no lugar do ajuste.
4. **Clientes desta tabela:** busque e adicione os clientes. Cada cliente fica em uma tabela só: pôr numa tabela tira da outra.
5. Clique em **Salvar tabela**. Para parar de usar sem apagar, desligue **Tabela ligada**.

**No caixa:** escolha o cliente na aba Cliente. Aparece a etiqueta **Tabela: nome** no topo da venda e os produtos lançados passam para o preço da tabela. Se a promoção do produto (oferta, atacarejo, leve e pague) for mais barata, vale a promoção. O operador não precisa da permissão de alterar preço para vender pelo preço da tabela.

Item com preço mudado à mão não é recalculado.

## Comissão por produto

No cadastro do produto (Produtos › editar › aba **Financeiro**), o campo **Comissão do vendedor neste produto (%)** define a comissão daquele produto. Vazio = vale a comissão do vendedor (PDV › Permissões).

No **Relatório de vendas**, a comissão de cada vendedor soma:

- a % do produto, nos produtos que têm comissão própria;
- a % do vendedor, no resto da venda.

O valor considera o desconto da venda e as devoluções.

![Tabela de preço](../screenshots/barra-lateral/pdv-tabelas-de-preco.png)
