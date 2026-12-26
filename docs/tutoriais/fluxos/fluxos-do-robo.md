---
titulo: Montar um fluxo do robô
resumo: Crie um fluxo de boas-vindas com mensagem, menu de opções e transferência para a fila certa, escolha quando ele começa e ligue.
categoria: Fluxos e robô
ordem: 1
telas: /flows, /flows/:id
perfil: admin
video: fluxos/fluxos-do-robo
---
## Para que serve

Um fluxo é uma conversa desenhada em blocos ligados por setas: mensagem, pergunta, menu, condição, transferir para fila, IA, CRM e outros. O robô segue o desenho em cada atendimento. Fica em **Fluxos do robô** (só administrador da empresa).

## Criar o fluxo

1. Clique em **Novo fluxo** e dê um nome.
2. À esquerda ficam os blocos; no meio, o quadro; à direita, as opções do bloco escolhido.

![Editor do fluxo](midia/fluxos/fluxos-do-robo-1.jpg)

3. Todo fluxo começa no bloco **Início**. Arraste os blocos para organizar o quadro.
4. Clique em **Mensagem** para pôr o bloco no quadro e escreva o texto à direita. `{name}` vira o nome do cliente; a tela lista as outras variáveis.
5. **Ligue os blocos:** arraste da bolinha de baixo de um bloco até o bloco seguinte.

## Menu de opções e transferência

1. Clique em **Menu de opções**, escreva a pergunta e as opções. **+ Opção** acrescenta mais.
2. Em **Como mostrar as opções**, escolha texto numerado, botões ou lista. Conexão que não aceita botões recebe as opções numeradas.
3. Cada opção tem a sua saída, à direita do bloco. **Não entendeu (3x)** é a saída para quem responde outra coisa três vezes.

![Menu de opções](midia/fluxos/fluxos-do-robo-2.jpg)

4. Clique em **Transferir para fila**, escolha a fila à direita e ligue a saída da opção a esse bloco.

## Quando o fluxo começa

Clique numa área vazia do quadro. À direita aparecem as opções do fluxo:

| Gatilho | Quando começa |
|---|---|
| **Todo atendimento novo** | Primeira mensagem de um atendimento novo, dentro do horário da conexão. |
| **Quando o cliente escreve uma palavra** | A mensagem é uma das palavras informadas (ou contém a palavra, se marcar essa opção). |
| **Atendimento novo vindo de anúncio** | Conversa que começa por um anúncio do Facebook ou do Instagram. Informe os números dos anúncios ou deixe vazio para qualquer anúncio. |
| **Atendimento novo fora do horário** | Mensagem que chega fora do horário de atendimento ou num feriado. Responde no lugar do aviso padrão. |

- **Conexões:** marque em quais números o fluxo vale. Nenhuma marcada vale para todas.
- **Avisos** aponta blocos soltos ou incompletos.

![Opções do fluxo](midia/fluxos/fluxos-do-robo-3.jpg)

## Ligar

Ligue a chave **Ativo** e clique em **Salvar**. A próxima conversa nova recebe o fluxo.

![Fluxo salvo e ativo](midia/fluxos/fluxos-do-robo-4.jpg)

Entre fluxos do mesmo tipo, vale o de maior prioridade e, depois, o mais antigo. A ordem de escolha é: palavra, anúncio, todo atendimento novo.
