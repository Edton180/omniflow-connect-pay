---
titulo: Conciliação bancária com extrato OFX
resumo: Importe o extrato do banco e confira, linha a linha, se o que está no sistema bate com o banco.
categoria: Vendas e CRM
ordem: 44
telas: /financeiro
perfil: admin
video: vendas/financeiro-conciliacao
---
## Importar o extrato

1. No internet banking, exporte o extrato da conta no formato **OFX** (quase todos os bancos oferecem).
2. Em **Financeiro**, abra a aba **Conciliação**.
3. Escolha a conta (cadastrada em **Caixa e bancos**) e clique em **Importar extrato (OFX)**.

Linhas com o **mesmo valor e a mesma data** de um lançamento da conta são conciliadas sozinhas. As outras ficam **Pendentes**.

Importar o mesmo período de novo não repete linhas. Se importou o arquivo errado, use **Apagar as linhas pendentes**: só as não conciliadas saem.

![Linhas pendentes](midia/vendas/financeiro-conciliacao-1.jpg)

## Conciliar cada linha

Cada linha pendente mostra o que dá para fazer:

- **Lançamento sugerido**: um lançamento do sistema com o mesmo valor, até 5 dias de diferença. Um clique liga os dois.
- **Pagar: …**: uma conta a pagar em aberto com o mesmo valor. O clique dá baixa na conta com a data do banco e já concilia.
- **Lançar**: cria um lançamento a partir da linha (rendimento, tarifa, Pix recebido), com a categoria escolhida ao lado.
- **Ignorar**: para o que não interessa conferir.

![Pagar e conciliar](midia/vendas/financeiro-conciliacao-2.jpg)

## Conferir o que foi feito

No filtro ao lado da conta, escolha **Conciliadas** ou **Ignoradas**. Cada linha conciliada diz a que lançamento foi ligada. **Desfazer** volta a linha para pendente. Se o lançamento foi criado pela conciliação, ele é apagado; se foi a baixa de uma conta a pagar, a conta volta a ficar em aberto.

Embaixo da lista aparecem os **lançamentos no sistema e não achados no extrato** do período: pode ser um erro de digitação, um lançamento na conta errada ou algo que o banco ainda não compensou.

![Conciliadas](midia/vendas/financeiro-conciliacao-3.jpg)
