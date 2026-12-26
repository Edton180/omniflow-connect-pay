# Fluxos do robô

Um fluxo é uma conversa desenhada em blocos ligados por setas: mensagem, pergunta, menu, condição,
transferir para fila, IA, CRM, sequência, webhook e outros. O robô segue o desenho em cada conversa.
Fica em **Automação e IA › Fluxos do robô** (só administrador da empresa).

![Lista de fluxos](../screenshots/fluxos/lista.png)

## Quando o fluxo começa (gatilho)

Clique numa área vazia do quadro para ver as opções do fluxo, à direita.

| Gatilho | Quando começa |
|---|---|
| **Todo atendimento novo** | Primeira mensagem de um atendimento novo, dentro do horário da conexão. |
| **Quando o cliente escreve uma palavra** | A mensagem do cliente é igual a uma das palavras (separadas por vírgula). Marque **Vale também com a palavra no meio da frase** para pegar, por exemplo, "cupom" em "vocês têm cupom hoje?". Maiúsculas e acentos não contam. |
| **Atendimento novo vindo de anúncio** | Conversa que começa pelo botão "Enviar mensagem" de um anúncio do Facebook ou do Instagram. Informe os números dos anúncios (do Gerenciador de Anúncios) para um fluxo por campanha, ou deixe vazio para qualquer anúncio. |
| **Atendimento novo fora do horário** | Mensagem que chega fora do horário de atendimento da conexão (ou num feriado). O fluxo responde no lugar do aviso padrão de fora do horário: dá para colher o pedido, mandar o cardápio e dizer quando a equipe responde. |

![Gatilho de anúncio](../screenshots/fluxos/gatilho-anuncio.png)

![Fluxo fora do horário](../screenshots/fluxos/fora-do-horario.png)

Regras:

- Ordem de escolha: palavra, depois anúncio, depois "todo atendimento novo". Entre fluxos do mesmo tipo,
  vale o de maior prioridade e, depois, o mais antigo.
- **Conexões:** nenhuma marcada vale para todas.
- Fora do horário só continua o fluxo que começou fora do horário. Um fluxo comum parado numa pergunta
  espera o horário de atendimento; até lá vai o aviso padrão.
- O anúncio de origem fica gravado no atendimento (número do anúncio, título e link), na API oficial e na
  conexão por QR Code (API WhatsApp BOB e Evolution Go).
- **Número de teste** (no bloco Início): preenchido, o fluxo só roda para esse número.

## Variações da mensagem

No bloco **Mensagem**, a lista **Variações** guarda outros jeitos de dizer o mesmo texto. A cada envio sai
um texto sorteado entre a mensagem e as variações, para a conversa não parecer robô.

- **Gerar 5 com IA** escreve cinco variações a partir da mensagem, mantendo as variáveis como `{name}`.
  Usa os provedores de IA da empresa (Chatbot › Provedores de IA). Revise antes de salvar.
- Até 10 variações por bloco. Variações vazias são ignoradas.

![Variações da mensagem](../screenshots/fluxos/variacoes.png)

## Copiar e colar blocos

- Selecione um bloco (clique) ou vários (**Ctrl + clique** em cada um, ou segure **Shift** e arraste uma área no quadro).
- **Copiar** (ou Ctrl+C) guarda os blocos e as setas entre eles no navegador.
- **Colar** (ou Ctrl+V) cria cópias novas neste fluxo ou em outro, até em outra aba. Ligue os blocos
  colados ao resto do fluxo. O bloco Início não é copiado.

![Copiar e colar blocos](../screenshots/fluxos/copiar-colar.png)

## Testar antes de publicar

O botão **Testar** abre uma conversa ao lado do quadro: escreva como se fosse o cliente e veja as
respostas do robô. Usa o desenho atual, mesmo sem salvar.

- Nada é enviado ao cliente nem gravado: o teste roda num atendimento de mentira, apagado no fim.
- Ações (transferir para fila ou atendente, etiquetar, CRM, tarefa, anotação, agendar, sequência,
  encerrar) aparecem descritas com ⚙️, sem acontecer de verdade.
- O bloco **Esperar** segue direto, e o **Webhook** não é chamado (segue pela saída "Deu certo").
- Menus com **opções de outro sistema** buscam a lista de verdade, para conferir o endereço.
- Embaixo aparecem a situação (esperando resposta ou terminou) e as variáveis guardadas.
- **Recomeçar** limpa a conversa.

![Testar o fluxo](../screenshots/fluxos/testar.png)

## Menu com opções de outro sistema

No bloco **Menu de opções**, marque **Opções de outro sistema** para montar as opções na hora, a partir
de uma lista em JSON (horários livres, produtos em estoque, unidades da cidade...).

1. **Endereço** (GET): aceita variáveis, como `https://api.suaempresa.com/horarios?cidade={cidade}`.
2. **Onde está a lista** no JSON, como `data.items` (vazio quando a resposta já é a lista).
3. **Campo do texto** (o que o cliente vê) e **campo do valor** (o código no seu sistema).

O menu mostra até 30 itens. A escolha fica na variável do bloco, e o valor em `variável_valor`
(ex.: `{horario}` e `{horario_valor}`), para usar num webhook ou numa mensagem. O bloco tem três saídas:
**Escolheu uma opção**, **Sem opções** (o sistema não respondeu ou a lista veio vazia) e
**Não entendeu (3x)**. Só endereços públicos; 8 s de limite.

![Opções de outro sistema](../screenshots/fluxos/opcoes-de-outro-sistema.png)

## Modelo do WhatsApp

O bloco **Modelo do WhatsApp** envia um modelo aprovado pela Meta, que sai mesmo depois de 24 h sem
resposta do cliente (bom para fluxos que começam por agendamento ou sequência).

- Escolha a **conexão oficial**, o **modelo aprovado** e preencha as variáveis do corpo com variáveis do
  contato ou do fluxo (ex.: `{first_name}`, `{horario}`).
- **Novo modelo** cria o modelo ali mesmo (nome, categoria, texto com `{{1}}`, exemplos e rodapé) e manda
  para aprovação. Ele aparece na lista quando a Meta aprovar.
- **Texto para outras conexões:** enviado quando a conversa não é pela conexão oficial escolhida.
- Cada envio de modelo é cobrado pela Meta (veja Custos do WhatsApp oficial).

| | |
|---|---|
| ![Modelo do WhatsApp](../screenshots/fluxos/modelo-do-whatsapp.png) | ![Novo modelo](../screenshots/fluxos/novo-modelo.png) |

## Outras ações

- **Duplicar** (na lista de fluxos) cria uma cópia com os mesmos blocos e o mesmo gatilho, desligada.
- **Exportar** e **Importar** salvam e trazem o fluxo em arquivo JSON.
- **Desfazer**, **Organizar** (arruma os blocos em colunas) e **Avisos** (blocos soltos ou incompletos).
