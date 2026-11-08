# Agentes de IA e configuração global de IA

## Agentes de IA (Chatbot › Agentes de IA)

Um agente de IA conversa com o cliente pelos canais (WhatsApp oficial, Evolution Go, API WhatsApp BOB,
Telegram, Instagram, Messenger, webchat, e-mail...). Ele lê o histórico do atendimento (as últimas 20
mensagens), usa a base de conhecimento da empresa e chama um atendente quando precisa.

### Criar um agente

1. Clique em **Novo agente**.
2. Dê um nome (é como o agente se apresenta) e escreva as **instruções**: o que a empresa faz, o que o
   agente deve resolver e como falar. Exemplo: "Você atende a Pizzaria Bella. Ajude com cardápio, horários
   e pedidos. Para pedidos, pergunte sabor, tamanho e endereço."
3. Escolha os **canais** (nenhum marcado = todos), a **fila** para onde a conversa vai quando passar para um
   atendente e o **máximo de respostas** por conversa.
4. Use o chat **Testar conversa** ao lado: escreva como se fosse o cliente. Nada é enviado de verdade.
5. Salve. O agente começa a responder nos canais escolhidos.

### Quando o agente responde

- **Canal sem menu:** o primeiro agente ativo do canal responde as mensagens dos atendimentos sem atendente.
- **Canal com menu:** o agente responde depois que o cliente escolhe uma opção com a ação
  **Encaminhar para o chatbot** (em Canais › Configurar › Menus). Na opção dá para escolher qual agente.
- Atendimentos que já têm atendente, que foram para uma fila pelo menu ou que estão fora do horário de
  atendimento não recebem resposta da IA.

### Quando passa para um atendente

- O cliente escreve uma das **palavras de atendimento humano** ("atendente", "humano", "falar com alguém"...).
- A IA decide que não sabe responder ou que o assunto precisa de uma pessoa.
- O agente chegou ao **máximo de respostas** da conversa.
- O provedor de IA falhou ou o limite mensal da IA do sistema acabou.

O cliente recebe a mensagem de passagem, o atendimento vai para a fila escolhida e a IA para de responder
naquele atendimento. No atendimento, o botão de IA permite **devolver para a IA** (o contador de respostas
recomeça).

### Dicas

- Quanto mais completa a **base de conhecimento** (Chatbot › Base de conhecimento: perguntas frequentes,
  documentos, políticas, exemplos), melhores as respostas.
- O agente foi instruído a não inventar preços, prazos nem políticas: o que não estiver na base vai para um
  atendente.
- Criatividade baixa (0,2 a 0,4) deixa as respostas mais previsíveis.

## Configuração global de IA (Super admin › IA global)

- **Geral, Modelos, Canais × IA, Personalidade, Limites:** modelo padrão, modelo de reserva, modelo por tipo
  de canal, personalidade comum a todas as empresas e limites de tokens e temperatura.
- **Chaves do sistema:** chaves de API dos provedores (OpenAI, Gemini, Claude, Grok, DeepSeek, Mistral, Cohere,
  Groq) que as empresas **sem chave própria** podem usar.
  - Ligue **Liberar as chaves do sistema** e defina o **limite de respostas por empresa no mês** (0 = sem
    limite). Cada empresa pode ter um limite próprio na tabela de uso.
  - As chaves ficam criptografadas e nunca aparecem para as empresas (a tela mostra só os 4 últimos
    caracteres).
  - A chave própria da empresa (Chatbot › Provedores de IA) sempre tem prioridade e não conta no limite.
  - O uso conta as respostas da IA (agentes, chatbot e sugestões do atendimento) feitas com as chaves do
    sistema. A empresa vê o próprio uso na tela de Agentes de IA.

## Detalhes técnicos

- Funções: `ai-agents` (`list`, `save`, `delete`, `test`) e `ai-shared` (`status`, `save`, só super admin).
- Tabela `ai_agents`; `ticket_ai_sessions` ganhou `agent_id` e `ai_replies`; `ai_usage_logs` ganhou
  `tenant_id` e `shared_key`.
- Segredos `global_ai_keys` (chaves) e `global_ai_shared` (liberação e limites) em `system_secrets`.
- Ordem das chaves: modelo escolhido, provedor preferido, modelo de reserva e os demais provedores com chave;
  as chaves do sistema só entram para provedores sem chave da empresa.
