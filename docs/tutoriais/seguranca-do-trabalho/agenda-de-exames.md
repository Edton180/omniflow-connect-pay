---
titulo: Agenda de exames
resumo: Agendar exames ocupacionais, convocar vários funcionários de uma vez, avisar pelo WhatsApp na véspera e acompanhar realizados e faltas.
categoria: Segurança do Trabalho
ordem: 20
telas: /sst/agenda
perfil: todos
video: seguranca-do-trabalho/agenda-de-exames
---
## Para que serve

A **Agenda de exames** organiza os exames ocupacionais em quatro colunas: **Agendados**, **Realizados**, **Faltaram** e **Cancelados**. Cada agendamento:

- entra sozinho na **Agenda** do sistema, com o funcionário como contato;
- pode mandar um **lembrete no WhatsApp** do funcionário na véspera do exame.

Abra **Segurança do Trabalho › Agenda de exames**.

![Agenda de exames](midia/seguranca-do-trabalho/agenda-de-exames-1.jpg)

O cartão de cada exame agendado mostra **Lembrete no WhatsApp** quando o aviso foi agendado. Se não foi, mostra o motivo: funcionário sem WhatsApp no cadastro, nenhum canal de WhatsApp ativo, só o WhatsApp oficial (que exige modelo aprovado para mensagem fora da conversa) ou exame em menos de 1 hora. Exame que passou do horário sem ser marcado fica em vermelho.

## Agendar um exame

1. Clique em **Agendar exame**.
2. Escolha a **Empresa**, o **Funcionário** e o **Tipo** (admissional, periódico, retorno, mudança de risco, demissional ou monitoração).
3. Informe **Data e hora**, a **Duração** e o **Local**.
4. Deixe marcado **Avisar o funcionário pelo WhatsApp na véspera**.
5. Clique em **Salvar**.

![Agendar exame](midia/seguranca-do-trabalho/agenda-de-exames-2.jpg)

O lembrete sai pelo canal da API BOB (ou outro canal de WhatsApp não oficial) ativo da empresa e aparece em **Mensagens agendadas**. O funcionário ganha um contato em **Contatos** (pelo telefone do cadastro), e a resposta dele chega no atendimento como qualquer conversa.

## No dia do exame

- **Realizado**: o exame foi feito. Depois, lance o ASO na aba **ASO** da empresa.
- **Faltou**: o funcionário não compareceu.
- **Lápis**: remarca. A Agenda e o lembrete passam para a nova data.
- **X**: cancela. O lembrete que ainda não saiu é apagado e o compromisso fica cancelado na Agenda.

![Ações do agendamento](midia/seguranca-do-trabalho/agenda-de-exames-3.jpg)

Nas colunas Realizados, Faltaram e Cancelados, **Voltar para agendados** desfaz a marcação e a lixeira exclui o agendamento (ele sai da Agenda também). O quadro mostra os últimos 30 dias e todos os agendados ainda em aberto.

## Agendar a partir dos vencimentos

Em **Segurança do Trabalho › Exames**, cada exame vencido ou que vence em 30 dias tem o botão **Agendar**, que abre o agendamento já com o funcionário escolhido.

![Agendar pelos vencimentos](midia/seguranca-do-trabalho/agenda-de-exames-4.jpg)

## Convocar vários funcionários de uma vez

Em **Segurança do Trabalho › Exames**, marque os exames vencidos ou a vencer (ou **Selecionar todos**) e clique em **Convocar selecionados**. Informe o **Dia**, o **Primeiro horário**, os **Minutos por pessoa** e o **Local**: cada funcionário ganha um agendamento, um depois do outro, com o lembrete no WhatsApp na véspera. Quem tem mais de um exame vencido recebe um horário só, com os exames na observação. Quem já tem exame agendado aparece com **já agendado** ao lado do nome.

![Convocação em massa](midia/seguranca-do-trabalho/agenda-de-exames-5.jpg)
