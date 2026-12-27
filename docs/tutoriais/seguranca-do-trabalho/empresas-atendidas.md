---
titulo: Painel e empresas atendidas
resumo: Liberar o módulo, ler o painel de pendências, cadastrar as empresas atendidas (grupo e terceirizadas) com setores, cargos, GHE e unidades, e ver o dimensionamento do SESMT e da CIPA.
categoria: Segurança do Trabalho
ordem: 10
telas: /sst, /sst/empresas, /sst/empresas/:id
perfil: todos
video: seguranca-do-trabalho/empresas-atendidas
---
## Para que serve

O módulo **Segurança do Trabalho** é para clínicas, consultorias e empresas que cuidam da saúde e segurança dos trabalhadores dos seus clientes. Nesta primeira etapa ele organiza os cadastros que todo o resto usa: empresas atendidas, a estrutura de cada uma (unidades, setores, cargos e GHE), os funcionários e os profissionais responsáveis.

## Como liberar

O módulo é **opcional** e vem desligado. O super admin liga no cadastro do plano, em **Módulos Habilitados** (marque **Segurança do Trabalho**), ou só para uma empresa, nas liberações de funções da empresa. Depois disso o menu ganha a seção **Segurança do Trabalho**.

![Menu Segurança do Trabalho](midia/seguranca-do-trabalho/empresas-atendidas-1.jpg)

## Painel SST

No alto, **Hoje na clínica** mostra os agendados do dia, quem está na fila, em atendimento e já atendido, com atalhos para a **Sala de atendimento** e a **Agenda de exames**. **Saúde da carteira** dá a porcentagem de exames em dia, os vencidos, os que vencem em 30 dias e as vacinas atrasadas; **Acesso rápido** leva a cada área do SST.

Abaixo, o painel mostra quantas empresas, funcionários ativos, afastados e profissionais você tem e, em **Pendências de cadastro**, o que falta para os próximos passos: empresa sem funcionários, sem médico coordenador do PCMSO ou sem responsável pelos registros ambientais, funcionário sem setor, cargo ou admissão e cargo sem CBO. Clique numa pendência para ir ao cadastro.

![Painel e pendências](midia/seguranca-do-trabalho/empresas-atendidas-2.jpg)

O quadro **Programas e laudos a vencer ou em revisão** lista os documentos emitidos que já venceram ou vencem em até 60 dias e os que esperam o revisor. Um documento já renovado e emitido em nova versão sai da lista. Clique na linha para abrir a empresa.

## Cadastrar uma empresa

1. Abra **Empresas atendidas**. Busque por nome, CNPJ, cidade ou grupo, use as abas **Ativas** e **Inativas** e, se houver grupos, o filtro **Todos os grupos**.

![Empresas atendidas](midia/seguranca-do-trabalho/empresas-atendidas-3.jpg)

2. Clique em **Nova empresa**.
3. Preencha **Razão social** e o documento. Escolha o tipo (CNPJ, CPF, CAEPF ou CNO). O número é conferido e não pode repetir outra empresa sua.

![Nova empresa](midia/seguranca-do-trabalho/empresas-atendidas-4.jpg)

4. **Grupo econômico** junta empresas do mesmo dono (digite o nome do grupo; os que já existem aparecem como sugestão). Em **Terceirizada, presta serviço para** escolha a empresa contratante quando esta empresa for uma prestadora de serviço de outra cliente sua. A ficha da contratante lista as terceirizadas que a atendem.
5. **CNAE principal** e **Grau de risco (NR-4)** ajudam a dimensionar o atendimento. Ao digitar o **CEP**, o endereço é preenchido sozinho.
6. Escolha o **Médico coordenador do PCMSO** e o **Responsável pelos registros ambientais** entre os profissionais cadastrados (veja o tutorial Profissionais).

![Responsáveis da empresa](midia/seguranca-do-trabalho/empresas-atendidas-5.jpg)

7. Clique em **Salvar**. A ficha da empresa abre em seguida.

## Ficha da empresa

Clique numa empresa para ver os dados e as abas:

- **Funcionários:** os trabalhadores desta empresa (veja o tutorial Funcionários).
- **Setores:** as áreas da empresa, cada uma ligada a uma unidade. O número mostra quantos funcionários estão nela.
- **Cargos:** com o código **CBO** e a **descrição das atividades**, usados depois no PCMSO e nos laudos.
- **GHE:** grupos de trabalhadores com a mesma exposição a riscos.
- **Unidades:** filiais ou obras, cada uma com o próprio CNPJ ou CNO.
- **SESMT e CIPA:** o dimensionamento pela NR-4 e pela NR-5, calculado pelo grau de risco e pelos funcionários que não estão desligados.

![Abas da ficha](midia/seguranca-do-trabalho/empresas-atendidas-6.jpg)

![Cargos com CBO](midia/seguranca-do-trabalho/empresas-atendidas-7.jpg)

Em cada aba, **Novo** cadastra, o **lápis** edita e a **lixeira** exclui. Um cadastro em uso (por exemplo, um setor com funcionários) não pode ser excluído, para não perder o histórico: edite e desmarque **Ativo**. **Editar dados** altera a empresa.

## Dimensionamento do SESMT e da CIPA

A aba **SESMT e CIPA** mostra, para a empresa toda e para cada unidade com funcionários:

- **SESMT (NR-4):** quantos técnicos e engenheiros de segurança, profissionais de enfermagem e médicos do trabalho a empresa precisa ter, e quais podem ser em tempo parcial (mínimo de 3 horas).
- **CIPA (NR-5):** quantos efetivos e suplentes os empregados elegem (a empresa indica o mesmo número) ou, abaixo do mínimo, que basta nomear um representante.

As normas contam por estabelecimento: se cada unidade é um estabelecimento separado, vale a conta da unidade. Sem grau de risco informado, a aba pede para preenchê-lo em **Editar dados**. É uma conta de referência: casos especiais, como SESMT compartilhado, seguem o texto oficial da norma.

![Dimensionamento do SESMT e da CIPA](midia/seguranca-do-trabalho/empresas-atendidas-8.jpg)
