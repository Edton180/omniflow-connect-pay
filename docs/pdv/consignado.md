# Consignado no PDV

Consignado é a mercadoria que sai com o cliente (revendedora, sacoleira, loja parceira) sem ser venda. Ela vende o que conseguir e, no dia do acerto, devolve o resto e paga o que vendeu.

## Mandar em consignado

1. No PDV, clique em **Nova venda**.
2. Escolha o **cliente** (obrigatório) e lance os produtos com as quantidades. Só produtos do cadastro (sem item avulso nem serviço): se tiver item avulso na tela, o sistema avisa e nada é gravado.
3. No rodapé, clique em **Consignado**.
4. Escolha a **data do acerto** (padrão: 15 dias) e, se quiser, escreva observações (comissão combinada, condição de troca).
5. Clique em **Mandar em consignado**.

Os produtos **saem do estoque na hora**, dos lotes que vencem primeiro (o que voltar retorna aos mesmos lotes) (no histórico do produto aparece "Consignado nº X · nome do cliente"). Nada entra no caixa.

## Lista de consignados

Menu **Pedidos › Consignados** no topo do PDV. Filtros: Com o cliente, Atrasados (passou da data do acerto), Acertados, Tudo voltou e Todos. A busca acha por cliente ou número.

Em cada consignado:

- **Imprimir romaneio:** a lista dos produtos com preço, data do acerto e linha para o cliente assinar. Depois do acerto, mostra quanto foi vendido e quanto voltou.
- **Acertar no caixa:** abre os produtos na tela de venda, com o cliente. **Diminua ou tire o que voltou** e finalize a venda com a forma de pagamento. Só o que ficou na venda é cobrado e baixado do estoque; o resto volta ao estoque. O consignado fica **Acertado**, com o valor vendido.
- **Tudo voltou:** encerra sem venda e devolve todos os produtos ao estoque.

O acerto é sempre no nome do cliente do consignado e na loja de onde ele saiu (a tela já abre assim). Sem caixa aberto, o acerto vai para o caixa como pré-venda.

## Permissões

Mandar, acertar e encerrar consignado pede a permissão **Criar vendas** (PDV › Permissões). Sem a permissão de alterar preço, o consignado usa o preço do cadastro.

![Mandar em consignado](../screenshots/barra-lateral/pdv-mandar-consignado.png)

![Lista de consignados](../screenshots/barra-lateral/pdv-consignados.png)
