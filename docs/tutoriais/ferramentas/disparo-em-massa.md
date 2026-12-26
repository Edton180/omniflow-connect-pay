---
titulo: Disparo em massa
resumo: Mande a mesma mensagem para muitos contatos, com filtro por canal e etiqueta, agendamento e intervalo entre os envios.
categoria: Ferramentas
ordem: 1
telas: /broadcast
perfil: admin
video: ferramentas/disparo-em-massa
---

O **Disparo em Massa** envia uma mensagem para vários contatos de uma vez. O servidor manda uma mensagem de cada vez, com um intervalo entre elas, e continua enviando mesmo com o sistema fechado. Fica no menu, em Ferramentas.

![Disparo em massa](midia/ferramentas/disparo-em-massa-1.jpg)

## Escolher os contatos

1. Em **Selecionar Contatos**, filtre a lista por canal (WhatsApp, Instagram, e-mail e outros) ou por **etiqueta**. A busca acha pelo nome, telefone ou e-mail.
2. Marque os contatos um a um ou clique em **Selecionar todos**. Só entram os contatos que aparecem na lista filtrada.
3. O total escolhido aparece abaixo do título, por exemplo "6 de 16 contatos selecionados".

## Escrever a mensagem

1. Dê um **Nome da Campanha**. Ele serve para achar o disparo no histórico.
2. Escolha o **Canal de Envio**.
3. Escreva a **Mensagem**. As variáveis `{{nome}}` e `{{primeiro_nome}}` são trocadas pelos dados de cada contato.
4. Se quiser, anexe uma **Imagem** ou um **Arquivo**.
5. Em **Agendar (opcional)**, escolha o dia e a hora para o disparo começar sozinho. Sem data, ele começa na hora.
6. Em **Intervalo entre mensagens**, mantenha 5 segundos (recomendado) ou aumente. Intervalos maiores reduzem o risco de bloqueio do número.
7. Clique em **Enviar para N contatos** (ou **Agendar para N contatos**, quando há data).

![Mensagem do disparo](midia/ferramentas/disparo-em-massa-2.jpg)

Em canais oficiais da Meta, fora da janela de 24 horas, use um **Modelo aprovado** (veja os modelos do WhatsApp em Integrações).

## Acompanhar no histórico

A aba **Histórico** lista as campanhas com a situação (rascunho, aguardando aprovação, agendada, enviando, pausada, concluída ou cancelada), quantos receberam e quantos falharam. Uma campanha em andamento pode ser **pausada** e retomada. **Cancelar** para os envios que ainda não saíram.

![Histórico de campanhas](midia/ferramentas/disparo-em-massa-3.jpg)

Para usar uma planilha como público, limitar dias e horários ou guardar rascunho, veja [Disparo por planilha, horários e rascunho](#ferramentas/disparo-planilha-e-horarios). Para aprovação e funil, veja [Permissões, aprovação e funil das campanhas](#ferramentas/disparo-aprovacao-e-funil). Para textos prontos, veja [Modelos de mensagem](#ferramentas/modelos-de-mensagem).

Para mandar várias mensagens espaçadas para o mesmo cliente, use as [Sequências](#ferramentas/sequencias).
