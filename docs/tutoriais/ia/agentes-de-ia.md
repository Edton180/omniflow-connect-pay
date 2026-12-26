---
titulo: Agentes de IA
resumo: Crie um agente que conversa com o cliente, usa a base de conhecimento, ganha habilidades (etiquetas, CRM, API) e passa para um atendente quando precisa.
categoria: Inteligência artificial
ordem: 1
telas: /ai-agents
perfil: admin
video: ia/agentes-de-ia
---
## Para que serve

Um agente de IA conversa com o cliente pelos canais, lê o histórico do atendimento, usa a base de conhecimento da empresa e chama um atendente quando precisa. Ele usa a chave de IA cadastrada em **Chatbot › Provedores de IA**.

![Agentes de IA](midia/ia/agentes-de-ia-1.jpg)

## Criar um agente

1. Clique em **Novo agente**.
2. Dê um **nome** (é como o agente se apresenta) e escreva as **instruções**: o que a empresa faz, o que resolver e como falar.
3. **Papel:** Atendente responde; Supervisor lê a conversa e passa para o agente certo da equipe. Escolha também o **tom** e o **tamanho da resposta**.
4. **Descrição:** o que este agente resolve. O supervisor usa esse texto para escolher quem atende.

![Novo agente](midia/ia/agentes-de-ia-2.jpg)

- **Quebrar textos longos** manda a resposta em partes, como uma pessoa.
- **Modo silencioso** só sugere a resposta ao atendente, sem responder ao cliente.
- **Follow-up quando o cliente some** retoma a conversa depois de um tempo e pode concluir o atendimento.

## Habilidades

Marque o que o agente pode fazer além de responder: pôr e tirar etiquetas, transferir para uma fila, passar para outro agente, concluir o atendimento, criar e mover card no CRM (escolha as etapas liberadas), alterar e ler os dados do contato, inscrever em sequência, iniciar fluxo do robô, **chamar API** e **consultar servidor MCP** (para consultar sistemas da empresa, como a situação de um pedido). Cada habilidade aceita um **Quando usar**.

![Habilidades](midia/ia/agentes-de-ia-3.jpg)

## Canais e passagem para atendente

- **Canais:** onde o agente responde. Nenhum marcado = todos.
- **Passar para a fila** e **Máximo de respostas por conversa**.
- **Palavras que chamam um atendente:** quem escrever uma delas vai direto para uma pessoa, com a **mensagem de passagem**.
- **Usar a base de conhecimento** e **Criatividade** (mais baixo = respostas mais previsíveis).

![Canais e passagem](midia/ia/agentes-de-ia-4.jpg)

O agente também passa para um atendente quando não sabe responder, quando chega ao máximo de respostas ou quando o provedor de IA falha.

## Testar e salvar

Ao lado, **Testar conversa**: escreva como se fosse o cliente. Nada é enviado de verdade. Clique em **Salvar agente**. A chave na lista liga e desliga o agente.

![Agente salvo](midia/ia/agentes-de-ia-5.jpg)

**Histórico da IA** mostra o que os agentes responderam, as habilidades usadas e as passagens para atendente.
