---
titulo: Consignado no PDV
resumo: Mandar produtos em consignado com a revendedora, imprimir o romaneio e acertar no caixa o que foi vendido.
categoria: Vendas e CRM
ordem: 19
telas: /service-orders
perfil: todos
video: vendas/pdv-consignado
---
## Para que serve

Consignado é a mercadoria que sai com o cliente (revendedora, sacoleira, loja parceira) sem ser venda. Ela vende o que conseguir e, no dia do acerto, devolve o resto e paga o que vendeu.

## Mandar em consignado

1. No PDV, clique em **Nova venda**.
2. Escolha o **cliente** (obrigatório) e lance os produtos com as quantidades. Só produtos do cadastro: item avulso e serviço não entram.
3. No rodapé, clique em **Consignado**.
4. Escolha a **data do acerto** (padrão: 15 dias) e, se quiser, escreva observações, como a comissão combinada.
5. Clique em **Mandar em consignado**.

![Mandar em consignado](midia/vendas/pdv-consignado-2.jpg)

Os produtos **saem do estoque na hora**, dos lotes que vencem primeiro. No histórico do produto aparece "Consignado nº X". Nada entra no caixa.

## Lista de consignados

O menu **Pedidos › Consignados**, no topo do PDV, mostra tudo. Os filtros são Com o cliente, Atrasados (passou da data do acerto), Acertados, Tudo voltou e Todos.

![Lista de consignados](midia/vendas/pdv-consignado-3.jpg)

Em cada consignado:

- **Imprimir romaneio:** a lista dos produtos com preço, data do acerto e linha para o cliente assinar. Depois do acerto, mostra o que foi vendido e o que voltou.
- **Acertar no caixa:** abre os produtos na tela de venda, já com o cliente.
- **Tudo voltou:** encerra sem venda e devolve todos os produtos ao estoque.

## Acertar no caixa

1. Clique em **Acertar no caixa**.
2. **Tire ou diminua o que voltou.**
3. Finalize a venda com a forma de pagamento.

![Acerto do consignado](midia/vendas/pdv-consignado-4.jpg)

Só o que ficou na venda é cobrado e baixado; o resto volta ao estoque. O consignado fica **Acertado**, com o valor vendido. Sem caixa aberto, o acerto vai ao caixa como pré-venda.

## Permissões

Mandar, acertar e encerrar consignado pede a permissão **Criar vendas** (PDV › Permissões). Sem a permissão de alterar preço, o consignado usa o preço do cadastro.
