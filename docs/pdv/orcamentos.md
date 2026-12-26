# Orçamentos no PDV

O orçamento é a venda montada na tela e guardada para o cliente aprovar. Não mexe no estoque nem no caixa. Quando o cliente aprova, o orçamento é aberto no caixa e, ao finalizar, vira venda.

## Fazer um orçamento

1. No PDV, clique em **Nova venda** (com caixa aberto) ou em **Pré-venda** (sem caixa aberto, até pelo celular).
2. Lance os produtos, o cliente e o desconto, como numa venda.
3. No rodapé, clique em **Orçamento**.
4. Diga por quantos dias o orçamento vale (padrão: 7) e, se quiser, escreva observações para o cliente (prazo de entrega, forma de pagamento).
5. Clique em **Salvar orçamento**. Ele ganha um número (nº 1, nº 2...) e vai para a lista de Orçamentos.

## Lista de orçamentos

Menu **Pedidos › Orçamentos** no topo do PDV. Filtros: Abertos, Enviados, Aprovados, Vencidos, Faturados em parte e Viraram venda. A busca acha por cliente, título ou número.

Em cada orçamento:

- **WhatsApp:** manda ao cliente os itens, o total, a validade e as observações. Precisa do cliente escolhido no orçamento e de um canal de WhatsApp ativo. O orçamento passa para **Enviado**.
- **Imprimir / PDF:** abre o orçamento pronto para imprimir. Para salvar em PDF, escolha "Salvar como PDF" na janela de impressão.
- **Aprovado** e **Recusado:** marque a resposta do cliente.
- **Abrir na venda:** leva o orçamento para a tela de venda. Ali você pode:
  - **Finalizar** (com caixa aberto): a venda é gravada e o orçamento vira **Virou venda**;
  - **Enviar ao caixa** (sem caixa aberto): vai como pré-venda e, quando o caixa fechar a venda, o orçamento vira venda do mesmo jeito;
  - mudar itens ou preços e clicar em **Orçamento** de novo: isso cria a **versão seguinte** (v2, v3...) com o mesmo número. A versão anterior sai da lista.
- **Faturar em partes:** abra na venda e tire (ou diminua) o que o cliente vai levar depois. Ao finalizar, o orçamento fica **Faturado em parte** com só o que falta, e o valor dele passa a ser o restante. O desconto geral do orçamento é um só: o que já foi dado numa venda sai do que fica para a próxima. A venda precisa levar ao menos um item do orçamento. Abra de novo quando for entregar o resto: quando tudo for vendido, ele vira **Virou venda**. A lista mostra quantas vendas o orçamento já gerou. Um orçamento faturado em parte só pode ser cancelado (o que já foi vendido continua vendido).
- **Cancelar:** só quem fez o orçamento, o administrador ou quem pode cancelar vendas.

Depois da data de validade, o orçamento aparece como **Vencido**. Ainda dá para abrir e revisar: a nova versão ganha validade nova.

## Permissões

Fazer, enviar e marcar orçamentos pede a permissão **Criar vendas** (PDV › Permissões).

![Orçamento salvo a partir da venda](../screenshots/barra-lateral/pdv-salvar-orcamento.png)

![Lista de orçamentos](../screenshots/barra-lateral/pdv-orcamentos.png)
