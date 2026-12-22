# Financeiro

O menu **Financeiro** (só para o administrador da empresa) junta o que entra e o que sai do dinheiro da empresa. Ele fica no lugar do antigo item "Contas a Receber". As abas são estas:

- **A pagar:** boletos, notas de fornecedor, impostos e outras despesas.
- **A receber:** as parcelas do crediário e do carnê, como antes. Veja o tutorial "Contas a receber".
- **Contas fixas:** as contas que se repetem todo mês, como aluguel, internet e salário.
- **Categorias:** os grupos de receita (o que entra) e de despesa (o que sai).
- **Aviso no WhatsApp:** o aviso diário das contas que vencem.

O endereço antigo `/accounts-receivable` continua funcionando e abre a aba A receber.

![Financeiro, aba A pagar](../screenshots/barra-lateral/financeiro.png)

## Contas a pagar

1. Em **A pagar**, clique em **Nova conta a pagar**.
2. Preencha **O que é**, o **fornecedor** (opcional), o **valor total** e o **1º vencimento**.
3. Escolha a **categoria** de despesa.
4. Para dividir, ponha o número de **parcelas**. O sistema cria uma parcela por mês com o mesmo dia de vencimento. Num mês sem esse dia, a parcela cai no último dia do mês. Os centavos que sobram vão na última parcela.
5. Se quiser, guarde o **documento** (número da nota, linha do boleto ou Pix copia e cola) e uma observação.

![Nova conta a pagar em 4 parcelas](../screenshots/abas/financeiro--nova-conta-a-pagar.png)

No topo aparecem quatro totais: o total vencido (com a quantidade de contas), o que vence hoje, o que vence nos próximos 7 dias e o que já foi pago no mês. Você pode filtrar por situação (Em aberto, Vencidas, Pagas, Canceladas, Todas) e por categoria. A busca acha a conta pelo nome, pelo fornecedor ou pelo documento. Conta vencida fica em vermelho.

Em cada conta:

- **Pagar:** informe o valor pago (com juros ou desconto, se houver), a data e a forma de pagamento.
- **Editar:** só para conta em aberto.
- **Cancelar:** a conta sai da lista de abertas, mas fica no histórico.
- **Desfazer pagamento / Reabrir:** a conta paga ou cancelada volta a ficar em aberto.

## Contas fixas

Use esta aba para o que se repete todo mês. Cadastre o que é, o valor, o **dia do vencimento** e a categoria. O sistema lança sozinho a conta de cada mês em A pagar, marcada como "Conta fixa".

![Contas fixas](../screenshots/abas/financeiro--contas-fixas.png)

- Se o dia do vencimento já passou no mês em que você cadastrou, a primeira conta é lançada no mês seguinte. Assim não aparece atrasada uma conta que talvez você já pagou.
- No dia 31, a conta cai no último dia dos meses mais curtos.
- A chave desliga a conta fixa sem apagar. Apagar ou mudar uma conta fixa vale só para os próximos meses: as contas já lançadas continuam em A pagar.

## Categorias

Na primeira vez em que você abre o Financeiro, o sistema já cria estas categorias:

- **Receitas:** Vendas, Serviços e Outras receitas.
- **Despesas:** Fornecedores, Aluguel, Água e energia, Internet e telefone, Salários, Impostos e Outras despesas.

Você pode pôr categorias novas. Uma categoria que já tem lançamentos não é apagada: ela é **desativada**, some das opções e pode ser reativada. Na aba A receber, cada parcela tem um campo para escolher a categoria de receita.

![Categorias](../screenshots/abas/financeiro--categorias.png)

## Aviso de vencimento no WhatsApp

Todo dia, a partir das 8h (horário de Brasília), o sistema manda uma mensagem no WhatsApp dos **administradores da empresa**. O número usado é o telefone do perfil de cada um. A mensagem lista:

- as contas vencidas e o total delas;
- as que vencem hoje;
- as que vencem nos próximos dias (você escolhe quantos dias, de 0 a 15; o padrão é 1).

São no máximo 10 contas na lista, com o total no fim e o link do Financeiro. O aviso sai uma vez por dia, e só quando há conta para avisar. A mensagem vai pelo canal de WhatsApp conectado da empresa. Na aba **Aviso no WhatsApp** você liga ou desliga o aviso e vê como a mensagem fica hoje.

![Aviso no WhatsApp](../screenshots/abas/financeiro--aviso-no-whatsapp.png)

Para o servidor, a rotina é o comando `php artisan finance:daily`, que o agendador roda de hora em hora entre 8h e 21h. Ele também lança as contas fixas do mês.
