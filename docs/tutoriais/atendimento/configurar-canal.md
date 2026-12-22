---
titulo: Configurar um canal
resumo: Saudação, respostas automáticas, mensagens do atendimento, encerrar sozinho, horários, menus e conta do canal.
categoria: Atendimento
ordem: 110
telas: /channels/:id/config
perfil: admin
video: atendimento/configurar-canal
---
## Para que serve

Cada canal tem o próprio comportamento: o que responde sozinho, em que horário atende e o que o provedor permite fazer com a conta.

## Onde fica

Em **Canais**, clique em **Configurações** no cartão do canal.

## Aba Comportamento

![Comportamento](midia/atendimento/configurar-canal-1.jpg)

- **Mensagem de Saudação:** enviada quando o cliente começa uma conversa.
- **Mensagem de Timeout** e **Tempo de Timeout:** o que dizer quando o cliente para de responder ao robô, e depois de quantos segundos (30 a 300).
- **Mensagem Fora de Horário:** enviada fora dos horários da aba Horários.
- **Respostas automáticas ligadas:** desligado, o canal não responde nada sozinho (sem saudação, menu, robô de IA, resposta padrão, posição na fila nem aviso de fora do horário). As mensagens de quando um atendente assume, transfere ou encerra continuam valendo.
- Clique em **Salvar Configurações**.

### Mensagens do atendimento

Avisos automáticos ao cliente. Em branco, nada é enviado. Use as marcas `{nome}`, `{atendente}`, `{fila}`, `{posicao}` e `{protocolo}`.

![Mensagens do atendimento](midia/atendimento/configurar-canal-2.jpg)

- **Ao assumir a conversa**, **Ao transferir**, **Posição na fila** e **Despedida ao encerrar**.
- **Encerrar sozinho:** fecha a conversa sem mensagens há o tempo escolhido, com uma mensagem própria.
- **Resposta padrão:** quando o robô não entende e ainda não há atendente (no máximo uma a cada 30 minutos).
- **Aniversário:** mensagem enviada a partir das 9h no aniversário do contato, uma vez por ano.
- **Exigir etiqueta para encerrar:** o atendente só encerra depois de etiquetar o contato.

## Aba Horários

Dias e horas em que o canal atende. Fora deles vai a mensagem de fora do horário.

![Horários](midia/atendimento/configurar-canal-3.jpg)

## Aba Menus e Roteamento

Os menus de opções ("digite 1 para vendas...") agora são feitos em **Fluxos do robô**. O botão da aba leva direto para lá.

![Menus](midia/atendimento/configurar-canal-4.jpg)

## Aba Conta e API

Recursos que o provedor do canal oferece: perfil da conta (nome, recado e foto), verificar números, lista de bloqueados, etiquetas do WhatsApp Business, grupos (criar, adicionar e remover participantes, link de convite), comandos do bot do Telegram e saudação do Messenger. Só aparece o que o canal permite.

![Conta e API](midia/atendimento/configurar-canal-5.jpg)
