---
titulo: Afastamentos, acidentes e CAT
resumo: Acompanhar quem está afastado, registrar acidentes com a CAT, simular o FAP e ver os afastamentos por CNAE e CID.
categoria: Segurança do Trabalho
ordem: 22
telas: /sst/afastamentos
perfil: todos
video: seguranca-do-trabalho/afastamentos-e-acidentes
---
## Para que serve

A tela **Afastamentos e acidentes** reúne em um lugar:

- quem está afastado hoje e quem já passou dos 15 dias pagos pela empresa;
- quem volta de um afastamento longo e precisa de exame de retorno;
- os acidentes de trabalho, com a CAT em PDF e a tarefa com o prazo para emitir;
- o simulador do FAP;
- o relatório de afastamentos por CNAE e capítulo da CID.

Abra **Segurança do Trabalho › Afastamentos e acidentes**.

![Painel de afastamentos](midia/seguranca-do-trabalho/afastamentos-e-acidentes-1.jpg)

## Painel

Os quadros do topo mostram:

- quantos funcionários estão afastados hoje;
- quantos já são pagos pelo INSS (a partir do 16º dia);
- quantas CATs ainda faltam emitir;
- os dias de afastamento no ano.

Em **Afastados agora**, a coluna **Quem paga** diz até quando o salário é da empresa e desde quando é do INSS.

Em **Precisam de exame de retorno** aparece quem ficou 30 dias ou mais afastado por doença ou acidente. O botão **Agendar retorno** abre a Agenda de exames já com o funcionário e o tipo **Retorno ao trabalho**.

![Exame de retorno](midia/seguranca-do-trabalho/afastamentos-e-acidentes-2.jpg)

## Lançar um afastamento

1. Clique em **Novo afastamento**.
2. Escolha a **Empresa**, o **Funcionário** e o **Motivo**.
3. Informe o **CID** do atestado e o **Início**.
4. Deixe o **Retorno** em branco enquanto a pessoa estiver afastada. Quando ela voltar, edite e informe a data. O sistema conta os dias.
5. Em afastamento por acidente ou doença ocupacional, escolha também o **Acidente** ligado a ele.
6. Clique em **Salvar**.

![Novo afastamento](midia/seguranca-do-trabalho/afastamentos-e-acidentes-3.jpg)

A aba **Afastamentos** lista todos, com o lápis para editar e a lixeira para excluir.

### Preencher pelo atestado (IA)

No **Novo afastamento**, em **Preencher pelo atestado**, mande a foto ou o PDF do atestado: a IA lê o CID, o início, os dias, o médico e o CRM e preenche o formulário. Confira e salve. Nos **Portais**, ao aprovar um atestado mandado pelo funcionário, o botão **Ler o atestado com IA** faz o mesmo. Usa a IA que a empresa já cadastrou em **Chatbot › Provedores de IA** (não há chave separada para o SST). A janela mostra qual IA vai responder e, se a empresa ainda não tiver uma, o botão **Configurar IA** abre essa tela. Tudo é **sugestão** para conferir; nomes e CPF não vão para a IA.

## Registrar um acidente e a CAT

1. Clique em **Registrar acidente**.
2. Escolha a empresa e o funcionário. Informe a data e a hora, o tipo (típico, de trajeto ou doença do trabalho), o local, a parte do corpo, o agente causador, a natureza da lesão e o CID.
3. Marque **Houve afastamento** ou **Houve óbito**, se for o caso.
4. Clique em **Salvar**.

![Registrar acidente](midia/seguranca-do-trabalho/afastamentos-e-acidentes-4.jpg)

Ao salvar, entra em **Tarefas** a tarefa **Emitir CAT**, com prazo no primeiro dia útil seguinte ao acidente, ou no mesmo dia em caso de óbito. Depois de transmitir a CAT, edite o acidente, marque **CAT já emitida** e informe o número: a tarefa é concluída sozinha.

Na aba **Acidentes e CAT**, o botão **CAT** gera o PDF para conferência e arquivo. O envio oficial é pelo eSocial (evento S-2210).

## Simulador do FAP

Na aba **Simulador do FAP**, informe:

- o RAT do CNAE (1%, 2% ou 3%);
- a folha mensal;
- os percentis de gravidade, frequência e custo do extrato do FAP.

O simulador mostra o índice composto, o FAP, o RAT ajustado e quanto a empresa paga por mês. Ele também mostra quanto ela economiza (bônus) ou paga a mais (malus) em relação ao FAP 1,0.

![Simulador do FAP](midia/seguranca-do-trabalho/afastamentos-e-acidentes-5.jpg)

## CNAE × CID

A aba **CNAE × CID** agrupa os afastamentos pela atividade da empresa e pelo capítulo da CID. A tabela mostra quantos afastamentos são ligados ao trabalho, quantos funcionários foram afastados e o total de dias. Escolha o período no topo. O relatório ajuda a orientar o PGR e o PCMSO e a conferir o nexo técnico apontado pelo INSS.

![CNAE × CID](midia/seguranca-do-trabalho/afastamentos-e-acidentes-6.jpg)

## PPP

O PPP (Perfil Profissiográfico Previdenciário) de cada funcionário sai em **Segurança do Trabalho › Funcionários**, no botão **PPP** da linha. Ele é montado com:

- o histórico de lotação;
- os riscos de cada período (com insalubridade, EPC e EPI);
- os exames;
- as CATs emitidas;
- os responsáveis da empresa.
