---
titulo: Contas a pagar, contas fixas e categorias
resumo: Despesas com parcelas, pagar saindo de uma conta, contas que se repetem todo mês e categorias de receita e despesa.
categoria: Vendas e CRM
ordem: 42
telas: /financeiro
perfil: admin
video: vendas/financeiro-contas-a-pagar
---
## Para que serve

O menu **Financeiro** (só para o administrador) junta o que entra e o que sai do dinheiro da empresa. A aba **A pagar** lista boletos, notas de fornecedor, impostos e outras despesas.

No topo ficam quatro totais: o total vencido, o que vence hoje, o que vence nos próximos 7 dias e o que já foi pago no mês. Conta vencida fica em vermelho.

![Contas a pagar](midia/vendas/financeiro-contas-a-pagar-1.jpg)

Filtre pela situação (Em aberto, Vencidas, Pagas, Canceladas, Todas) ou pela categoria. A busca acha a conta pelo nome, pelo fornecedor ou pelo documento.

## Nova conta a pagar

1. Clique em **Nova conta a pagar**.
2. Preencha **O que é**, o **fornecedor** (opcional), o **valor total** e o **1º vencimento**.
3. Escolha a **categoria** de despesa.
4. Para dividir, informe as **parcelas**. O sistema cria uma conta por mês, no mesmo dia. Os centavos que sobram vão na última parcela.
5. Se quiser, guarde o **documento** (número da nota, linha do boleto ou Pix copia e cola) e uma observação.
6. Clique em **Salvar**.

![Nova conta a pagar](midia/vendas/financeiro-contas-a-pagar-2.jpg)

## Pagar uma conta

Clique em **Pagar** na conta. Confira o valor pago (com juros ou desconto, se houver), a data, a forma de pagamento e **de qual conta saiu** o dinheiro. A conta padrão já vem escolhida, e a saída entra no extrato dela. Escolha "Não lançar no extrato" se não quiser.

Clique em **Confirmar pagamento**.

![Pagar conta](midia/vendas/financeiro-contas-a-pagar-3.jpg)

Outros botões da conta:

- **Editar:** só para conta em aberto.
- **Cancelar:** a conta sai das abertas, mas fica no histórico.
- **Desfazer pagamento / Reabrir:** a conta volta a ficar em aberto. Se o pagamento tinha saído de uma conta, o lançamento sai do extrato.

## Contas fixas

A aba **Contas fixas** guarda o que se repete todo mês, como aluguel, internet e salário. Em **Nova conta fixa**, informe o que é, o valor, o **dia do vencimento** e a categoria. O sistema lança sozinho a conta de cada mês em A pagar.

![Contas fixas](midia/vendas/financeiro-contas-a-pagar-4.jpg)

- Se o dia já passou no mês do cadastro, a primeira conta sai no mês seguinte.
- No dia 31, a conta cai no último dia dos meses mais curtos.
- A chave desliga a conta fixa sem apagar. Mudar ou apagar vale só para os próximos meses.

## Categorias

A aba **Categorias** separa **Receitas** (o que entra) e **Despesas** (o que sai). O sistema já traz as mais comuns. Para criar outra, escreva o nome e clique em **Pôr**.

Uma categoria que já tem lançamentos não é apagada: ela é desativada e pode ser reativada.

![Categorias](midia/vendas/financeiro-contas-a-pagar-5.jpg)

## Centros de custo

Abaixo das categorias fica o quadro **Centros de custo**, para separar os resultados por área do negócio (por exemplo, **Loja** e **Segurança do Trabalho**). Escreva o nome e clique em **Pôr**. Depois de criar o primeiro, aparece o campo **Centro de custo** em Nova conta a pagar, nos lançamentos de caixa, nas contas fixas e em cada conta a receber. O DRE pode então ser filtrado por centro de custo.

Um centro de custo que já tem lançamentos não é apagado: ele é desativado.
