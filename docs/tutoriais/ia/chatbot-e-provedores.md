---
titulo: Chatbot, provedores de IA e base de conhecimento
resumo: Cadastre a chave de IA da empresa, configure o chatbot e as intenções, ligue as sugestões para o atendente e monte a base de conhecimento.
categoria: Inteligência artificial
ordem: 3
telas: /chatbot-settings
perfil: admin
video: ia/chatbot-e-provedores
---
## Provedores de IA

Todas as funções de IA (agentes, chatbot, assistente de configuração, variações de mensagem, transcrição) usam as chaves desta aba.

1. Abra **Chatbot › Provedores de IA**.
2. Cole a **API Key** de um provedor: OpenAI, Google Gemini, xAI Grok, Anthropic Claude, DeepSeek, Mistral, Cohere ou Groq.
3. Ligue **Ativar**, clique em **Testar** e depois em **Salvar**.

![Provedores de IA](midia/ia/chatbot-e-provedores-1.jpg)

Se o provedor principal falhar, o sistema tenta os outros com chave ativa.

## Configurações do chatbot

Ligue **Chatbot Ativo**, escolha a **confiança mínima**, os **canais**, o **provedor** e as mensagens de boas-vindas, de quando não entender (fallback) e de transferência. Clique em **Salvar Configurações**.

![Configurações do chatbot](midia/ia/chatbot-e-provedores-2.jpg)

## Intenções

Cada intenção diz o que fazer com um assunto: **responder** com um texto ou **transferir** para um atendente. **Importar Templates** traz intenções prontas (saudação, horário, preços, cancelamento, falar com atendente…). Marque as que servem, clique em **Importar** e ajuste os exemplos de frase e a resposta. **Nova Intenção** cria uma do zero.

![Intenções importadas](midia/ia/chatbot-e-provedores-3.jpg)

## Assistente de Mensagens

Sugestões de resposta para o atendente no atendimento, no tom escolhido, além de **melhorar texto**, **resumir conversa** e **tradução automática**.

## Base de Conhecimento

É o que a IA usa para responder. Clique em **Adicionar** para criar perguntas frequentes, documentos, exemplos e instruções, ou em **Enviar arquivo** para PDF, Word, Excel e CSV. A **categoria** permite escolher, em cada agente, que parte da base ele usa.

![Base de conhecimento](midia/ia/chatbot-e-provedores-4.jpg)

Quanto mais completa a base, melhores as respostas dos agentes e do chatbot.
