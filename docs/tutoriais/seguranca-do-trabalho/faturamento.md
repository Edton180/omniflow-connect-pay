---
titulo: Faturamento, contratos e propostas
resumo: Contratos com mensalidade, valor por vida e tabela de preços; pré-faturamento do mês lançado em Contas a receber com centro de custo; e propostas mandadas por link no WhatsApp que viram contrato quando aceitas.
categoria: Segurança do Trabalho
ordem: 31
telas: /sst/faturamento
perfil: admin
video: seguranca-do-trabalho/faturamento
---
## Para que serve

Em **Segurança do Trabalho › Faturamento SST** você cobra as empresas atendidas sem planilha: o sistema monta a fatura do mês a partir do contrato e do que foi feito (exames, programas e laudos emitidos, treinamentos concluídos) e lança em **Contas a receber**. Só administradores e gerentes veem esta tela.

![Pré-faturamento](midia/seguranca-do-trabalho/faturamento-1.jpg)

## Pré-faturamento do mês

1. Escolha o **Mês**. Cada contrato ativo aparece com a **prévia** do que seria cobrado.
2. Clique em **Montar rascunhos** (ou em **Montar rascunho** num contrato só). A fatura fica como **Rascunho**.
3. Em **Ajustar**, mude a quantidade e o valor, tire linhas ou ponha um **serviço avulso** (por exemplo, uma visita técnica extra). Mude o vencimento se precisar.
4. Clique em **Lançar** para criar a conta a receber, ou em **Lançar e avisar no WhatsApp** para também mandar o resumo da fatura ao contato da empresa.

| Linha da fatura | De onde vem |
| --- | --- |
| **Mensalidade** | Valor fixo do contrato |
| **Vidas** | Funcionários ativos no mês (admitidos até o fim do mês e não desligados antes do começo) × valor por vida, respeitando o **mínimo de vidas** |
| **Exames** | Exames feitos no mês que estão na tabela de preços do contrato |
| **Programas e laudos** | PGR, PCMSO, LTCAT e outros **emitidos** no mês, pelo preço do tipo de documento |
| **Treinamentos** | Turmas **concluídas** no mês, por participante da empresa; depois de lançadas, não entram de novo |

Montar o rascunho de novo recalcula as linhas automáticas e mantém as avulsas. Uma fatura já lançada não muda: para corrigir, ajuste a conta em Contas a receber. **Descartar** apaga só o rascunho.

![Ajustar a fatura](midia/seguranca-do-trabalho/faturamento-2.jpg)

## Nota fiscal de serviço (NFS-e)

Depois de **Lançar**, o cartão da empresa mostra **Emitir NFS-e**. O sistema monta a nota com os mesmos itens do
faturamento, tendo a empresa atendida como tomadora, e envia pela configuração fiscal da sua empresa
(**Configurações › Fiscal**). Quando a nota é autorizada, aparece o selo verde com o número e o botão **Ver NFS-e**.
Se o provedor recusar, o selo fica amarelo com o motivo e o botão vira **Tentar a NFS-e de novo**, sem duplicar a nota.

## Contratos

Na aba **Contratos**, clique em **Novo contrato** e informe:

- a **empresa** atendida e o nome do contrato;
- a **mensalidade**, o **valor por vida** e o **mínimo de vidas**;
- o **início** e, se houver, o **fim** da vigência;
- o **dia da fatura** e em quantos dias ela **vence**;
- a **categoria** de receita e o **centro de custo** usados na conta a receber;
- a **tabela de preços**: exames, treinamentos, programas ou laudos e outros serviços.

Um contrato que já tem faturas não é apagado: ele é **encerrado** e o histórico fica.

![Contrato](midia/seguranca-do-trabalho/faturamento-3.jpg)

## Centro de custo e DRE

Crie os centros de custo em **Financeiro › Categorias** (por exemplo, **Segurança do Trabalho**). Ponha o centro de custo no contrato e também nas contas a pagar da área (aluguel da clínica, salários da equipe técnica). Em **Financeiro › DRE e fluxo de caixa**, o filtro **Centro de custo** mostra o resultado só da Segurança do Trabalho.

## Propostas pelo WhatsApp

1. Na aba **Propostas**, clique em **Nova proposta**. Escolha uma empresa já cadastrada ou preencha os dados do **cliente novo** (nome, CNPJ ou CPF, contato e WhatsApp).
2. Informe as **vidas**, a **mensalidade**, o **valor por vida**, os **serviços cobrados à parte** e a validade.
3. Clique em **Salvar e gerar link** e copie o link, ou use o botão de envio da lista para mandar a proposta pelo WhatsApp.

A lista mostra quando a proposta foi **aberta**, **aceita** ou **recusada** (com o nome de quem respondeu e o motivo). Gerar um link novo desativa o anterior. Depois da validade, o link mostra que a proposta venceu.

![Propostas](midia/seguranca-do-trabalho/faturamento-4.jpg)

## O que o cliente vê

O cliente abre o link no celular, sem senha, vê a mensalidade, o valor por vida, o total mensal estimado e os serviços cobrados à parte, e clica em **Aceitar proposta** ou **Recusar**, dizendo o nome.

Quando aceita:

- a empresa é cadastrada em **Empresas atendidas** (se ainda não existia);
- o **contrato** é criado com os valores e a tabela de preços da proposta;
- você recebe uma **tarefa** para começar o atendimento.

![Proposta aberta pelo cliente](midia/seguranca-do-trabalho/faturamento-5.jpg)
