---
titulo: Sequências de mensagens
resumo: Crie uma série de mensagens com dias ou horas entre elas para acompanhar o cliente depois da compra, do orçamento ou do primeiro contato.
categoria: Ferramentas
ordem: 2
telas: /broadcast
perfil: admin
video: ferramentas/sequencias
---

Uma **sequência** manda várias mensagens para o mesmo contato, uma depois da outra, com um tempo de espera entre elas. Ela serve para o pós-venda, para o retorno de um orçamento ou para dar boas-vindas a um cliente novo. Fica em **Disparo em Massa › Sequências**.

![Sequências](midia/ferramentas/sequencias-1.jpg)

## Criar uma sequência

1. Clique em **Nova sequência**.
2. Dê um **Nome** (por exemplo, "Pós-venda") e escolha o **Canal que envia**.
3. Em **Envia das ... até as ...** e **Dias**, diga quando a sequência pode mandar mensagens. Fora desse horário, a etapa espera a próxima janela.
4. Deixe ligado **Parar quando o cliente responder** para tirar o contato da sequência assim que ele escrever.
5. Em **No fim da última etapa**, escolha **Encerrar** ou **Recomeçar** (no mínimo 1 dia depois).

## Etapas

Cada etapa tem um intervalo (minutos, horas ou dias depois da etapa anterior) e o que enviar:

- **Mensagem**: um texto com as variáveis `{{nome}}` e `{{primeiro_nome}}`. Em canais oficiais da Meta, escolha um modelo aprovado para quem não escreveu nas últimas 24 horas.
- **Fluxo do robô**: a etapa inicia um fluxo, com perguntas e botões.

Clique em **Adicionar etapa** para a próxima mensagem. **Tirar etapa** remove uma etapa. Ao terminar, clique em **Salvar**.

![Etapas da sequência](midia/ferramentas/sequencias-2.jpg)

## Inscrever contatos

Clique em **Inscrever contatos** e escolha os contatos um a um ou **Por etiqueta**. Quem já está em andamento continua de onde parou. Quem concluiu, respondeu ou foi tirado volta para a primeira etapa.

![Inscrever contatos](midia/ferramentas/sequencias-3.jpg)

Os contatos também entram pela etapa de um fluxo do robô e pelas automações das etapas do CRM. Em **Inscritos**, veja onde cada contato está e quando sai a próxima etapa. **Tirar** remove o contato da sequência.
