# Financeiro

O menu **Financeiro** (só para o administrador da empresa) junta o que entra e o que sai do dinheiro da empresa. Ele fica no lugar do antigo item "Contas a Receber". As abas são estas:

- **Resumo** (abre primeiro): o painel do dono, com as vendas de hoje e do mês, o que vence hoje, o saldo e o estoque baixo.
- **A pagar:** boletos, notas de fornecedor, impostos e outras despesas.
- **A receber:** as parcelas do crediário e do carnê, como antes. Veja o tutorial "Contas a receber".
- **Caixa e bancos:** a gaveta do caixa e as contas do banco, com saldo, extrato e transferências.
- **Conciliação:** o extrato do banco (arquivo OFX) conferido com os lançamentos do sistema.
- **DRE e fluxo de caixa:** o resultado do mês e a previsão do saldo.
- **Contas fixas:** as contas que se repetem todo mês, como aluguel, internet e salário.
- **Categorias:** os grupos de receita (o que entra) e de despesa (o que sai).
- **Ajustes:** o aviso diário das contas que vencem, o assistente do dono no WhatsApp e a multa e os juros das parcelas atrasadas.

O endereço antigo `/accounts-receivable` continua funcionando e abre a aba A receber.

![Financeiro, aba A pagar](../screenshots/barra-lateral/financeiro.png)

## Resumo (painel do dono)

A primeira aba mostra o negócio numa tela só, e se atualiza sozinha a cada 2 minutos:

- **Vendas hoje** (quantidade, total e ticket médio) e **vendas no mês**, com a comparação com o mês
  passado até o mesmo dia (ex.: dia 1 a 22 contra dia 1 a 22);
- **saldo nas contas** do Caixa e bancos;
- **a receber** e **a pagar hoje**, com o que já está vencido;
- **orçamentos em aberto** e **pedidos para separar**;
- gráfico das vendas dos últimos 30 dias, **formas de pagamento** do mês, os 5 **mais vendidos** e os
  produtos com **estoque baixo** (abaixo do mínimo do cadastro).

## Contas a pagar

1. Em **A pagar**, clique em **Nova conta a pagar**.
2. Preencha **O que é**, o **fornecedor** (opcional), o **valor total** e o **1º vencimento**.
3. Escolha a **categoria** de despesa.
4. Para dividir, ponha o número de **parcelas**. O sistema cria uma parcela por mês com o mesmo dia de vencimento. Num mês sem esse dia, a parcela cai no último dia do mês. Os centavos que sobram vão na última parcela.
5. Se quiser, guarde o **documento** (número da nota, linha do boleto ou Pix copia e cola) e uma observação.

![Nova conta a pagar em 4 parcelas](../screenshots/abas/financeiro--nova-conta-a-pagar.png)

No topo aparecem quatro totais: o total vencido (com a quantidade de contas), o que vence hoje, o que vence nos próximos 7 dias e o que já foi pago no mês. Você pode filtrar por situação (Em aberto, Vencidas, Pagas, Canceladas, Todas) e por categoria. A busca acha a conta pelo nome, pelo fornecedor ou pelo documento. Conta vencida fica em vermelho.

Em cada conta:

- **Pagar:** informe o valor pago (com juros ou desconto, se houver), a data, a forma de pagamento e **de qual conta saiu** o dinheiro. A conta padrão já vem escolhida. Com uma conta escolhida, a saída aparece no extrato dela. Escolha "Não lançar no extrato" se não quiser.
- **Editar:** só para conta em aberto.
- **Cancelar:** a conta sai da lista de abertas, mas fica no histórico.
- **Desfazer pagamento / Reabrir:** a conta paga ou cancelada volta a ficar em aberto. Se o pagamento tinha saído de uma conta, o lançamento sai do extrato.

## Caixa e bancos

Cadastre em **Nova conta** cada lugar onde a empresa guarda dinheiro: a gaveta do caixa, as contas do banco ou outra carteira. Informe o nome, o tipo e o **saldo inicial** (quanto tinha no dia em que você começou a usar). A primeira conta criada vira a **padrão**, que é a sugerida ao pagar uma conta. Você pode trocar a padrão ao editar outra conta.

Cada conta mostra o **saldo**: o saldo inicial, mais as entradas, menos as saídas. Clique na conta para ver o **extrato** do período, com o saldo antes do período, o saldo depois de cada lançamento e o saldo no fim.

- **Lançamento:** entrada ou saída fora das vendas e das contas a pagar, como um aporte do sócio ou a tarifa do banco. Escolha a conta, o valor, a data e a categoria.
- **Transferir:** passa dinheiro de uma conta para outra, como o depósito do dinheiro da gaveta no banco. Sai de uma conta e entra na outra no mesmo dia.
- **Apagar:** só lançamentos manuais e transferências. Apagar uma transferência apaga as duas pontas. O pagamento de uma conta se desfaz em A pagar, e o fechamento do caixa se desfaz reabrindo o caixa no PDV.
- Uma conta que já tem lançamentos não é apagada: ela é **desativada**, e o extrato continua guardado.

### Fechamento do caixa do PDV

No quadro **Fechamento do caixa do PDV**, escolha para onde vão as vendas quando o operador fecha o caixa:

- **Dinheiro vai para:** normalmente a gaveta. Entra o dinheiro das vendas menos as devoluções pagas em dinheiro.
- **Pix, cartões e transferências vão para:** normalmente o banco. Entram Pix, cartão de crédito (à vista e parcelado) e de débito e transferência. Boleto, crediário e carnê não entram aqui: viram contas a receber e só contam quando o cliente paga. Devoluções em dinheiro saem da conta da gaveta e estornos aprovados no cartão saem da conta do banco, cada um num lançamento próprio. A taxa da maquininha é descontada em seguida (veja abaixo).

Crediário, carnê e crédito da loja não entram, porque o dinheiro ainda não chegou. Se o caixa for reaberto, os lançamentos saem, e entram de novo, sem repetir, quando ele for fechado outra vez. Se as duas opções ficarem em "Não lançar", nada muda no fechamento.

![Caixa e bancos](../screenshots/abas/financeiro--caixa-e-bancos.png)

### Taxas da maquininha

No quadro **Taxas da maquininha** (em Caixa e bancos), clique em **Pôr taxa** e preencha uma linha para cada taxa:

- a forma (crédito ou débito);
- a bandeira (ou "Todas");
- a faixa de parcelas (ex.: de 2 até 6);
- a taxa em %;
- e, se houver, um valor fixo por venda.

Depois clique em **Salvar taxas**.

No fechamento do caixa, o sistema calcula a taxa de cada pagamento no cartão e lança a soma como uma saída à parte na conta do banco ("Taxa da maquininha"). A linha de uma bandeira vale mais que a de "Todas". A bandeira só é conhecida nas vendas passadas na maquininha integrada; nas outras, vale a linha de "Todas". Pagamento sem linha que sirva não tem taxa. Reabrir o caixa tira também a taxa.

![Taxas da maquininha](../screenshots/abas/financeiro--taxas-da-maquininha.png)

## Conciliação bancária

Serve para conferir se o que está no sistema bate com o que o banco mostra.

1. No internet banking, exporte o extrato da conta no formato **OFX** (todo banco tem; às vezes aparece
   como "Money" ou "Quicken").
2. Em **Financeiro › Conciliação**, escolha a conta e clique em **Importar extrato (OFX)**.
3. Cada linha do banco aparece como **pendente**, com o que dá para fazer:
   - **lançamento sugerido** (mesmo valor, até 5 dias de diferença): um clique liga os dois;
   - **Pagar: conta a pagar** em aberto com o mesmo valor: dá baixa na conta com a data do banco;
   - **Lançar**: cria o lançamento a partir da linha (tarifa, rendimento, Pix recebido), com categoria;
   - **Ignorar**: para o que não interessa.
4. Linha do banco com o mesmo valor e a mesma data de um só lançamento já é conciliada sozinha.

Importar o mesmo período de novo não repete as linhas. **Desfazer** volta a linha para pendente; se o
lançamento foi criado na conciliação, ele é apagado (e a conta a pagar volta a ficar em aberto).

Embaixo aparecem os **lançamentos do sistema que não estão no extrato** no mesmo período: pode ser um
lançamento errado, em outra conta, ou que o banco ainda não compensou.

Importou o arquivo errado? **Apagar as linhas pendentes** tira só as que ainda não foram conciliadas.

## DRE e fluxo de caixa

**DRE** (demonstrativo de resultado), mês a mês e com a coluna Total, por competência:

- **Receita bruta** das vendas concluídas no mês, menos **descontos** e **devoluções** = **receita líquida**;
- menos o **custo dos produtos vendidos** (o custo da entrada; sem ele, o custo do cadastro) = **lucro bruto**;
- menos a **taxa da maquininha** (lançada no fechamento do caixa);
- mais **outras receitas** (lançamentos de entrada à mão ou da conciliação e contas a receber avulsas);
- menos as **despesas** por categoria (contas a pagar pelo vencimento e saídas lançadas à mão);
- = **resultado do período** e a margem sobre a receita líquida. O botão **Excel** baixa a tabela.

**Fluxo de caixa**: o saldo de hoje das contas, mais o que está a receber, menos as contas a pagar e as
contas fixas que ainda não viraram conta, dia a dia, nos próximos 30, 60, 90 ou 180 dias. O gráfico mostra
o saldo previsto e um aviso diz o dia em que ele ficaria negativo. Clique num dia para ver o que entra e o
que sai. Ao lado, o realizado dos últimos meses (o que entrou e saiu das contas, sem as transferências).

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

## Multa e juros no atraso

Em **Ajustes › Multa e juros no atraso**, informe a **multa** (em %, cobrada uma vez) e os **juros ao mês** (em %, contados por dia de atraso). Por exemplo, com multa de 2% e juros de 1% ao mês, uma parcela de R$ 100,00 com 30 dias de atraso fica em R$ 103,00. O sistema aceita até 10% em cada campo. Para venda ao consumidor, a lei limita a multa a 2%.

O valor atualizado aparece:

- em **A receber**, embaixo do valor de cada parcela vencida ("Com multa e juros");
- na **ficha financeira do cliente**.

O valor da parcela gravado não muda. Na hora de receber, cobre o valor atualizado se quiser.

## Ficha financeira do cliente

A ficha junta num lugar só tudo o que o cliente deve e já pagou:

- o total em aberto e as vencidas, com multa e juros, e o maior atraso em dias;
- o limite do crediário e quanto ainda está disponível;
- o crédito na loja (devoluções e cashback);
- as parcelas em aberto, as últimas pagas e as últimas 20 compras.

Para abrir a ficha:

- **Contatos:** no cadastro do cliente, botão **Ficha financeira** (abaixo do limite de crédito).
- **PDV:** ao escolher o cliente na venda, link **Ver ficha financeira**.
- **Financeiro › A receber:** clique no nome do cliente.

No PDV e nos Contatos, qualquer usuário da empresa vê a ficha. O Financeiro continua só para o administrador.

![Ficha financeira](../screenshots/abas/financeiro--ficha-do-cliente.png)

## Aviso de vencimento no WhatsApp

Todo dia, a partir das 8h (horário de Brasília), o sistema manda uma mensagem no WhatsApp dos **administradores da empresa**. O número usado é o telefone do perfil de cada um. A mensagem lista:

- as contas vencidas e o total delas;
- as que vencem hoje;
- as que vencem nos próximos dias (você escolhe quantos dias, de 0 a 15; o padrão é 1).

São no máximo 10 contas na lista, com o total no fim e o link do Financeiro. O aviso sai uma vez por dia, e só quando há conta para avisar. A mensagem vai pelo canal de WhatsApp conectado da empresa. Na aba **Ajustes** você liga ou desliga o aviso e vê como a mensagem fica hoje.

![Ajustes](../screenshots/abas/financeiro--ajustes.png)

Para o servidor, a rotina é o comando `php artisan finance:daily`, que o agendador roda de hora em hora entre 8h e 21h. Ele também lança as contas fixas do mês.

## Assistente do dono no WhatsApp

Do telefone do seu perfil (o mesmo do aviso de vencimento), mande para o WhatsApp da empresa uma
mensagem que comece com **#**:

| Mensagem | Resposta |
|---|---|
| `#resumo` | vendas de hoje e do mês, saldo e contas do dia |
| `#hoje` | vendas de hoje, com ticket médio |
| `#mes` | vendas do mês por forma de pagamento, comparadas com o mês passado |
| `#saldo` | saldo de cada conta do Caixa e bancos |
| `#contas` | a pagar e a receber hoje, e o que está vencido |
| `#top` | os 5 produtos mais vendidos do mês |
| `#estoque` | produtos abaixo do estoque mínimo |
| `#ajuda` | a lista acima |

A resposta sai pelo mesmo número e a mensagem **não abre atendimento**. Só responde aos administradores
da empresa (pelo telefone do perfil); de qualquer outro número, a mensagem segue o caminho normal.

Na aba **Ajustes** dá para desligar o assistente e ligar o **resumo do dia**, que chega todo dia no
horário escolhido (das 8h às 20h).

