---
titulo: Exames, PCMSO e ASO
resumo: Montar o catálogo de exames, o PCMSO de cada empresa, acompanhar os vencimentos e emitir o ASO em PDF.
categoria: Segurança do Trabalho
ordem: 19
telas: /sst/exames, /sst/empresas/:id
perfil: todos
video: seguranca-do-trabalho/pcmso-e-aso
---
## Para que serve

A parte de medicina do trabalho tem três peças:

- **Exames**: o catálogo de exames da clínica e a lista de exames vencidos ou que vencem nos próximos 30 dias, de todas as empresas atendidas.
- **PCMSO**: na ficha de cada empresa, que exames cada cargo ou GHE faz, em que tipo de ASO e de quanto em quanto tempo.
- **ASO**: o atestado de saúde ocupacional de cada funcionário, que depois de emitido fica travado e vira PDF.

Abra **Segurança do Trabalho › Exames**.

![Exames vencidos e a vencer](midia/seguranca-do-trabalho/pcmso-e-aso-1.jpg)

## Catálogo de exames

Clique em **Adicionar exames comuns** para trazer de uma vez exame clínico, audiometria, acuidade visual, espirometria, raio-X de tórax, hemograma, glicemia, eletrocardiograma e eletroencefalograma. Para outro exame, clique em **Novo exame**, dê o nome, o tipo (clínico ou complementar) e o código do eSocial. Só o administrador da conta mexe no catálogo. Um exame já usado em um PCMSO não pode ser excluído: desmarque **Ativo**.

## PCMSO da empresa

Abra **Segurança do Trabalho › Empresas atendidas**, clique na empresa e na aba **PCMSO**.

![Aba PCMSO](midia/seguranca-do-trabalho/pcmso-e-aso-2.jpg)

1. Clique em **Adicionar exame**.
2. Escolha o **Exame**.
3. Escolha o **Cargo** e o **GHE** em que ele vale. Deixe **Todos** para valer para a empresa toda.
4. Em **Periódico a cada (meses)** informe a periodicidade. Deixe vazio se o exame não é periódico.
5. Marque em que ASO ele entra: **Admissional**, **Retorno ao trabalho**, **Mudança de risco**, **Demissional**.
6. Clique em **Salvar**.

![Adicionar exame ao PCMSO](midia/seguranca-do-trabalho/pcmso-e-aso-3.jpg)

Embaixo, **Situação dos exames periódicos** mostra cada funcionário com os exames que ele deve fazer: em dia (verde), vencendo em 30 dias (amarelo), vencido (vermelho) ou pendente (nunca feito). O vencimento de cada exame é calculado sozinho pela menor periodicidade das regras que valem para o funcionário.

## Relatório analítico

**Relatório analítico**, na aba PCMSO, imprime o relatório anual da NR-7 da empresa. Escolha o ano e o sistema monta, com o que já está cadastrado:

1. o resumo do ano, com a comparação com o ano anterior;
2. os ASO emitidos por tipo e resultado (apto, apto com restrição e inapto);
3. cada exame com o total de realizados e de alterados, e a porcentagem do ano anterior;
4. os resultados por setor, com o exame que mais alterou;
5. os acidentes, as CAT e os afastamentos do ano.

O espaço **Análise e conclusões do médico** fica em branco para o médico do PCMSO escrever e assinar.

## IA no PCMSO

Na aba **PCMSO**, dois botões adiantam o trabalho:

- **Sugerir exames do cargo**: escolha o cargo; a IA lê os riscos do inventário e sugere os exames pela NR-7, com periodicidade e motivo. Marque os que quer e clique em **Incluir no PCMSO do cargo**.
- **Rascunho do PCMSO**: a IA escreve o texto do programa a partir dos riscos e das regras de exame. Use **Copiar** para levar ao documento.

Usa a IA que a empresa já cadastrou em **Chatbot › Provedores de IA** (não há chave separada para o SST). A janela mostra qual IA vai responder e, se a empresa ainda não tiver uma, o botão **Configurar IA** abre essa tela. Tudo é **sugestão** para conferir; nomes e CPF não vão para a IA.

## ASO

Na aba **ASO** ficam os atestados da empresa, com o tipo, a data, o resultado e se já foram emitidos.

![Aba ASO](midia/seguranca-do-trabalho/pcmso-e-aso-4.jpg)

1. Clique em **Novo ASO**.
2. Escolha o **Funcionário** e o **Tipo** (admissional, periódico, retorno ao trabalho, mudança de risco, demissional ou monitoração pontual). Os exames que o PCMSO pede aparecem sozinhos.
3. Informe a **data** e o **resultado** de cada exame. Use **Adicionar outro exame** para incluir um exame fora do PCMSO, ou o **X** para tirar um.
4. Escolha o **Médico examinador** (vem o médico coordenador do PCMSO da empresa) e o **Resultado**: apto, apto com restrição ou inapto. Anote as restrições, se houver.
5. Clique em **Salvar**. O ASO fica como rascunho e ainda pode ser editado ou excluído.

![Novo ASO](midia/seguranca-do-trabalho/pcmso-e-aso-5.jpg)

Para emitir, clique em **Emitir**. É preciso ter médico e resultado. O ASO emitido guarda a empresa, o funcionário, os riscos a que ele está exposto, os exames e o médico como estavam naquele dia, e não pode mais ser alterado nem excluído. Clique em **PDF** para imprimir com os campos de assinatura do médico e do funcionário.

![ASO emitido](midia/seguranca-do-trabalho/pcmso-e-aso-6.jpg)
