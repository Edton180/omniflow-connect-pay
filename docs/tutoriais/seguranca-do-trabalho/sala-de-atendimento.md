---
titulo: Sala de atendimento e prontuário
resumo: Receber o funcionário, chamar pela senha no painel da TV, preencher a ficha clínica, os sinais vitais e os exames do dia (audiometria, acuidade e espirometria) e ver o prontuário completo.
categoria: Segurança do Trabalho
ordem: 21
telas: /sst/atendimento, /sst/painel-chamada
perfil: todos
video: seguranca-do-trabalho/sala-de-atendimento
---
## Para que serve

A **Sala de atendimento** organiza o dia da clínica: quem chegou, quem foi chamado, quem está em consulta e quem já terminou. Cada chegada ganha uma **senha** (001, 002...), que aparece no **painel de chamada** da TV da recepção. No atendimento, o médico preenche a **ficha clínica**, os **sinais vitais** e o resultado dos **exames do dia**, e tudo fica no **prontuário** do funcionário.

Abra **Segurança do Trabalho › Sala de atendimento**.

![Sala de atendimento](midia/seguranca-do-trabalho/sala-de-atendimento-1.jpg)

No alto ficam o **Dia**, a **Sala para chamar** (Consultório 1, Audiometria... crie quantas precisar em **Nova sala**) e quatro números: quantos aguardam, quantos estão em atendimento, quantos terminaram e a espera média até a chamada.

## Registrar a chegada

- Quem tem exame marcado para hoje na **Agenda de exames** aparece no quadro **Agendados para hoje**. Clique em **Chegou** e a pessoa entra na fila com a senha seguinte.
- Quem chegou sem agendamento: clique em **Chegada sem agendamento**, escolha a **Empresa**, o **Funcionário** e o **Tipo de exame** e clique em **Registrar chegada**.

![Chegada sem agendamento](midia/seguranca-do-trabalho/sala-de-atendimento-2.jpg)

O mesmo agendamento não entra duas vezes na fila. Quando o atendimento termina, o agendamento passa sozinho para **Realizado** na Agenda de exames; quando a pessoa falta, para **Faltou**.

## Chamar e atender

1. Escolha a **Sala para chamar** e clique em **Chamar** no cartão. A senha e o nome aparecem na TV com um aviso sonoro. **Chamar de novo** repete a chamada.
2. Clique em **Atender** para abrir a consulta. Se ninguém aparecer, **Faltou** tira a pessoa da fila (e **Voltar à fila** desfaz).

![Chamar pela senha](midia/seguranca-do-trabalho/sala-de-atendimento-3.jpg)

## A consulta

A consulta tem três abas:

- **Ficha clínica**: a anamnese e o exame físico, com o **Médico examinador** (já vem escolhido quando o médico está ligado ao seu login) e a **Conclusão e orientações**.
- **Sinais vitais**: pressão, frequência cardíaca, saturação, temperatura, peso e altura. O **IMC** é calculado na hora, com a classificação.
- **Exames do dia**: os exames que o PCMSO pede para o cargo, o GHE e o tipo de exame. Cada exame tem resultado e observações, e alguns têm campos próprios:
  - **Audiometria**: digite os limiares de cada orelha (de 250 a 8000 Hz) e veja o **audiograma** na hora, com a orelha direita em vermelho e a esquerda em azul. Acima de 25 dB o resultado vira **Alterado** sozinho.
  - **Acuidade visual**: tabela de Snellen para cada olho, com e sem correção, e visão de cores.
  - **Espirometria**: CVF e VEF1, com a relação VEF1/CVF calculada.
  - **Ler laudo** (aparece quando a IA do SST está ligada): mande a foto ou o PDF do laudo do laboratório ou do aparelho. A IA preenche resultado, medidas e observações; confira antes de salvar.

![Ficha clínica](midia/seguranca-do-trabalho/sala-de-atendimento-4.jpg)

![Sinais vitais](midia/seguranca-do-trabalho/sala-de-atendimento-5.jpg)

No rodapé da consulta:

- **Guia de encaminhamento** imprime a guia com os dados da empresa, do funcionário e a lista de exames a fazer.
- **Prontuário** abre o histórico do funcionário.
- **Emitir ASO** leva para a aba ASO da empresa.
- **Salvar** guarda sem terminar; **Concluir atendimento** fecha a consulta e marca o agendamento como realizado.

## Prontuário do funcionário

O **Prontuário** junta em uma linha do tempo as consultas (com a ficha e os sinais vitais), os exames, os ASO, os afastamentos e os acidentes. Quando há audiometrias, ele mostra lado a lado o **audiograma de referência** (o primeiro) e o **mais recente**, para comparar. O botão **Prontuário** também está na lista de funcionários da empresa.

![Prontuário](midia/seguranca-do-trabalho/sala-de-atendimento-6.jpg)

## Fichas clínicas

Na aba **Fichas clínicas** ficam os modelos de anamnese. **Criar a ficha padrão de anamnese** traz uma ficha pronta (queixa, antecedentes, hábitos, histórico ocupacional e exame físico). **Nova ficha** monta uma do zero, com seções e perguntas de texto, texto longo, sim ou não, número ou lista de opções. As setas mudam a ordem.

![Fichas clínicas](midia/seguranca-do-trabalho/sala-de-atendimento-7.jpg)

## Painel de chamada

**Abrir painel de chamada** abre em outra aba a tela para a TV da recepção: a senha chamada em destaque, o primeiro nome com a inicial do sobrenome (para preservar a privacidade), a sala e as últimas chamadas. Deixe a aba em tela cheia (F11) e clique uma vez nela para liberar o som do aviso.

![Painel de chamada](midia/seguranca-do-trabalho/sala-de-atendimento-8.jpg)
