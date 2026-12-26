---
titulo: eSocial (SST)
resumo: Gerar, conferir e enviar ao eSocial a CAT (S-2210), o ASO (S-2220), o exame toxicológico (S-2221) e as condições ambientais (S-2240), com recibo, retificação, exclusão, link para o contador e assinatura digital de arquivos.
categoria: Segurança do Trabalho
ordem: 28
telas: /sst/esocial
perfil: admin
video: seguranca-do-trabalho/esocial
---
## Para que serve

Os eventos de Saúde e Segurança do Trabalho do eSocial saem do que já está no sistema:

| Evento | De onde vem | Prazo |
| --- | --- | --- |
| **S-2210** CAT | Acidente com a CAT emitida | 1º dia útil após o acidente; óbito, imediatamente |
| **S-2220** Monitoramento da saúde | ASO emitido, com os exames e o médico | Até o dia 15 do mês seguinte ao ASO |
| **S-2221** Exame toxicológico | Laudo do laboratório (motoristas com CNH C, D ou E) | Até o dia 15 do mês seguinte ao exame |
| **S-2240** Condições ambientais | Setor, cargo, riscos do inventário, EPI entregue e responsável pelos registros | Até o dia 15 do mês seguinte à admissão ou à mudança |
| **S-3000** Exclusão | Evento aceito que precisa ser apagado | Quando precisar |

Os XML seguem o leiaute **S-1.3** e são conferidos com os esquemas oficiais antes do envio. Só administradores e gerentes usam a tela.

Abra **Segurança do Trabalho › eSocial (SST)**.

![eSocial (SST)](midia/seguranca-do-trabalho/esocial-1.jpg)

## Certificado e ambiente

1. Clique em **Certificado** e envie o arquivo **A1** (.pfx ou .p12) com a senha. Pode ser o e-CNPJ da empresa ou o do escritório, com procuração eletrônica no eCAC. O arquivo e a senha ficam guardados criptografados.
2. Em **Ambiente**, comece por **Produção restrita (testes)**: os envios não valem oficialmente. Quando tudo estiver certo, troque para **Produção (oficial)**.

Sem certificado, os eventos podem ser gerados e baixados em XML para o contador transmitir.

![Certificado](midia/seguranca-do-trabalho/esocial-2.jpg)

## Pendências

A aba **Pendências** mostra o que falta mandar:

- **ASO emitidos**: clique em **Gerar** ou em **Gerar todos**;
- **Condições ambientais**: funcionários que ainda não tiveram o S-2240 e os que mudaram de setor, cargo, riscos ou EPI depois do último envio;
- **CATs emitidas**: clique em **Preencher** (veja abaixo).

Para o S-2240, o sistema usa os riscos do inventário que têm o **código do eSocial** (tabela 24), com a medição, a técnica e o limite. O EPI vai com o **CA** das entregas que o funcionário ainda tem. Funcionário sem agente nocivo vai com o código **09.01.001** (ausência de agente nocivo).

![Gerar os eventos](midia/seguranca-do-trabalho/esocial-3.jpg)

## A CAT

Data, hora, tipo, CID e descrição vêm do acidente. Em **Preencher**, informe:

- os códigos das **tabelas do eSocial**: situação geradora, agente causador, parte do corpo atingida e natureza da lesão (o link para as tabelas oficiais fica no topo da janela);
- as **horas trabalhadas** antes do acidente;
- o **local** (CEP preenche o código IBGE do município);
- o **atendimento**: data, hora, dias de tratamento, internação e o médico com o número do conselho.

Clique em **Gerar CAT**.

![CAT](midia/seguranca-do-trabalho/esocial-4.jpg)

## Fila, envio e recibo

Na aba **Fila e recibos**:

- **Pronto para enviar**: marque os eventos (ou nenhum, para todos) e clique em **Enviar prontos**. O sistema assina cada XML e envia em lotes de até 50;
- **Falta informação**: clique em **Ver mensagens**, corrija no cadastro indicado (matrícula, CPF, código do exame, responsável pelos registros...) e clique em **Refazer**;
- **Aguardando o eSocial**: o retorno é consultado sozinho a cada 10 minutos, ou em **Consultar retorno**;
- **Aceito**: aparece o **número do recibo**;
- **Recusado**: veja a mensagem do eSocial, corrija e refaça.

![Fila](midia/seguranca-do-trabalho/esocial-5.jpg)

Num evento aceito:

- **Retificar** gera o mesmo evento com os dados atuais e o recibo do original;
- **Excluir** gera o **S-3000** que apaga o evento no eSocial.

O botão de download baixa o XML (assinado, quando há certificado).

## Contador

Na aba **Contador**, clique em **Criar link** na empresa: o link é copiado. O contador abre sem senha e vê os eventos enviados, com situação e recibo, e baixa os XML. O link aparece só na hora em que é criado; se perder, clique em **Novo link** (o anterior deixa de valer). **Desativar** derruba o link. **ZIP** baixa todos os XML do período.

![Contador](midia/seguranca-do-trabalho/esocial-6.jpg)

![Painel do contador](midia/seguranca-do-trabalho/esocial-7.jpg)

## Assinar arquivo

Na aba **Assinar arquivo**, escolha o PDF do laudo, do PGR ou do PCMSO. O sistema devolve a **assinatura digital** (.p7s) com o certificado ICP-Brasil. Guarde e envie o .p7s junto com o PDF. A conferência pode ser feita no validador oficial do ITI.

## Dicas

- Cadastre a **matrícula** do eSocial de cada funcionário. Sem vínculo de emprego (estagiário, autônomo), informe a **categoria**.
- No cadastro de **exames**, preencha o código da **tabela 27** de cada exame.
- Na **empresa**, escolha o **responsável pelos registros ambientais**, com CPF e conselho, e o **médico do PCMSO**.
- Na **unidade**, informe o **CNPJ** do estabelecimento onde o funcionário trabalha.
