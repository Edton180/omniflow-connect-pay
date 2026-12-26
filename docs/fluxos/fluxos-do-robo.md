# Fluxos do robô

Um fluxo é uma conversa desenhada em blocos ligados por setas: mensagem, pergunta, menu, condição,
transferir para fila, IA, CRM, sequência, webhook e outros. O robô segue o desenho em cada conversa.
Fica em **Atendimento › Fluxos do robô** (só administrador da empresa).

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

## Outras ações

- **Duplicar** (na lista de fluxos) cria uma cópia com os mesmos blocos e o mesmo gatilho, desligada.
- **Exportar** e **Importar** salvam e trazem o fluxo em arquivo JSON.
- **Desfazer**, **Organizar** (arruma os blocos em colunas) e **Avisos** (blocos soltos ou incompletos).
