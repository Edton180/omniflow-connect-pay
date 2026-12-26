---
titulo: Blocos e ações do editor de fluxos
resumo: Variações da mensagem, pergunta com validação, condição, horário, copiar e colar, organizar, número de teste, gatilho por palavra, exportar e importar.
categoria: Fluxos e robô
ordem: 2
telas: /flows, /flows/:id
perfil: admin
video: fluxos/fluxos-blocos-e-acoes
---
## A lista de fluxos

A lista mostra cada fluxo, se está **Ativo** ou em **Rascunho**, o gatilho, as conexões e quantas conversas passaram por ele.

- **Duplicar** cria uma cópia com os mesmos blocos e o mesmo gatilho, desligada.
- A lixeira apaga o fluxo.

![Lista de fluxos](midia/fluxos/fluxos-blocos-e-acoes-1.jpg)

## Variações da mensagem

No bloco **Mensagem**, **+ Variação** guarda outros jeitos de dizer o mesmo texto. A cada envio sai um texto sorteado, para a conversa não parecer robô. Até 10 por bloco.

**Gerar 5 com IA** escreve cinco variações a partir da mensagem, usando o provedor de IA da empresa (Chatbot › Provedores de IA). Revise antes de salvar.

![Variações da mensagem](midia/fluxos/fluxos-blocos-e-acoes-2.jpg)

## Pergunta

- **Guardar a resposta como:** o nome da variável (ex.: `email`), usada depois como `{email}`.
- **Salvar também no contato:** nome, e-mail, telefone ou um campo personalizado.
- **Validar a resposta:** e-mail, telefone, CPF, CNPJ ou número. Resposta inválida pede de novo; na terceira, chama um atendente.

![Pergunta com validação](midia/fluxos/fluxos-blocos-e-acoes-3.jpg)

## Outros blocos

| Grupo | Blocos |
|---|---|
| Mensagens | Mensagem, arquivo ou mídia, formulário do WhatsApp, localização, cartão de contato, cobrança Pix |
| Perguntas | Pergunta, menu de opções |
| Lógica | Condição (se), horário, ir para outro fluxo, esperar |
| Atendimento | Transferir para fila, atendente ou IA, desligar robô, pesquisa de satisfação, criar tarefa, etiquetar, encerrar |
| Integrações | Webhook (n8n, Make…), pergunta à IA, oportunidade no CRM, anotação no contato, inscrever em sequência, agendar mensagem |

**Condição (se)** separa o caminho em Sim e Não: variável igual, diferente, contém, preenchida, vazia, ou se o contato tem uma etiqueta. **Horário** separa dentro e fora dos dias e horas escolhidos.

## Copiar, colar e organizar

- Selecione um bloco (clique) ou vários (**Ctrl + clique**, ou segure **Shift** e arraste uma área).
- **Copiar** (Ctrl+C) e **Colar** (Ctrl+V) criam cópias neste fluxo ou em outro. O bloco Início não é copiado.
- **Organizar** arruma os blocos em colunas. **Desfazer** volta a última mudança.

![Organizar](midia/fluxos/fluxos-blocos-e-acoes-4.jpg)

## Testar e escolher o gatilho

- No bloco **Início**, **Número de teste** faz o fluxo rodar só para esse número.
- Para começar por palavra, escolha **Quando o cliente escreve uma palavra** e informe as palavras separadas por vírgula. Marque **Vale também com a palavra no meio da frase** para pegar "cupom" em "vocês têm cupom hoje?". Maiúsculas e acentos não contam.

![Gatilho por palavra](midia/fluxos/fluxos-blocos-e-acoes-5.jpg)

## Exportar e importar

**Exportar** baixa o fluxo em arquivo JSON. **Importar** traz o arquivo de volta, até em outra empresa. Clique em **Salvar** para gravar as mudanças.
