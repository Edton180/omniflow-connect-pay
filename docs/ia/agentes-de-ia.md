# Agentes de IA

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
- O provedor de IA falhou ou a empresa não tem chave de IA cadastrada (Chatbot › Provedores de IA).

O cliente recebe a mensagem de passagem, o atendimento vai para a fila escolhida e a IA para de responder
naquele atendimento. No atendimento, o botão de IA permite **devolver para a IA** (o contador de respostas
recomeça).

### Equipe de agentes (supervisor)

1. Crie os agentes atendentes, cada um com uma **Descrição** clara do que resolve (ex.: "Pedidos, cardápio
   e orçamentos").
2. Crie um agente com o **Papel Supervisor** e marque a **equipe**. No canal, o supervisor tem a vez sobre
   os outros agentes ativos.
3. Na primeira mensagem, o supervisor lê a conversa e passa para o agente certo, que responde na hora.
   Daquele ponto em diante, o agente escolhido continua a conversa. Se o assunto não estiver claro, o
   supervisor faz uma pergunta curta ao cliente.

![Supervisor e equipe](../screenshots/ia/supervisor.png)

### Habilidades

Marque o que o agente pode fazer além de responder. Cada habilidade aceita um **Quando usar** (ex.: "quando o
cliente pedir orçamento") e, quando faz sentido, a lista do que está liberado:

| Habilidade | O que faz |
|---|---|
| Pôr e tirar etiquetas | Muda as etiquetas do contato. |
| Transferir para uma fila | Passa a conversa para os atendentes de uma das filas marcadas e a IA para de responder. |
| Passar para outro agente de IA | Outro agente marcado continua a conversa a partir da próxima mensagem. |
| Concluir o atendimento | Encerra o atendimento quando o assunto foi resolvido, com o motivo. |
| Criar e mover card no CRM | Cria o card do cliente ou move o card aberto para uma das etapas marcadas, com valor. |
| Alterar dados do contato | Grava nome, e-mail e campos personalizados que o cliente informar. |
| Ler os dados do contato | O agente vê nome, telefone, e-mail, etiquetas, campos, aniversário e o negócio no CRM. |
| Inscrever em sequência | Coloca o cliente numa das sequências marcadas (Disparo em massa › Sequências). |
| Iniciar fluxo do robô | Começa um dos fluxos marcados (Fluxos do robô) na conversa e a IA para de responder. |
| Chamar API | Consulta um sistema da empresa (pedido, estoque, agenda). A IA recebe a resposta e responde o cliente com ela. |
| Consultar servidor MCP | Usa as ferramentas de um servidor MCP da empresa. A IA recebe o resultado e responde com ele. |

O servidor confere cada ação: o que não estiver liberado é **bloqueado** e fica no histórico. No **Testar
conversa**, as ações aparecem como "Usaria: ..." e não são executadas.

![Habilidades do agente](../screenshots/ia/habilidades.png)

### Chamar API e servidor MCP

- **Chamar API:** cadastre até 10 APIs, cada uma com um **nome**, o método (**GET** ou **POST**), o endereço
  (https://...), um cabeçalho opcional com a chave (ex.: `Authorization`) e uma **descrição** do que ela faz e
  dos dados que pede (ex.: "situação do pedido pelo número (numero)"). No GET, os dados vão no endereço
  (`?numero=123`). No POST, vão em JSON: `{"params": {...}, "ticket_id": "...", "contact": {"id", "name", "phone"}}`.
- **Servidor MCP:** informe o endereço do servidor (HTTP) e o token, se houver. O agente lê a lista de ferramentas
  do servidor e escolhe a que precisa.
- A IA faz a consulta, recebe a resposta e só então responde o cliente (uma consulta por mensagem do cliente).
  Se a consulta falhar, a IA avisa que não conseguiu consultar agora.
- Só endereços públicos são aceitos (nada de rede interna), e a chave da API e o token só aparecem para o
  administrador.

![Chamar API e servidor MCP](../screenshots/ia/api-mcp.png)

### Follow-up quando o cliente some

Ligue **Follow-up quando o cliente some** e escolha quanto **esperar** (5 a 1.440 minutos) e quantas
**tentativas** (1 a 5). Quando o cliente para de responder, a IA manda uma mensagem curta retomando a
conversa de onde parou. Depois da última tentativa vai a **mensagem final** e, se marcado, o atendimento é
**concluído**. Se o cliente responder, um atendente assumir ou a conversa for para um atendente, o follow-up
para.

![Follow-up](../screenshots/ia/follow-up.png)

### Tom, tamanho e quebra de textos

- **Tom:** simpático, formal ou direto.
- **Tamanho da resposta:** curta (até duas frases), média (um parágrafo) ou completa.
- **Quebrar textos longos:** cada parágrafo vai numa mensagem separada (até 5).

### Modo silencioso

O agente lê a conversa, usa as habilidades (por exemplo, etiquetar o produto citado ou mover o card no CRM)
e **não responde**. O atendimento segue o caminho normal (saudação, fila, atendente).

### Histórico da IA

O botão **Histórico da IA** mostra as últimas 200 ações dos agentes: respostas, passagens do supervisor,
habilidades usadas, ações bloqueadas, passagens para humano e erros, com o link **abrir conversa**. Dá para
filtrar por agente.

![Histórico da IA](../screenshots/ia/historico.png)

### Base de conhecimento com arquivos e tabelas

Em **Chatbot › Base de conhecimento › Enviar arquivo**, envie PDF, Word (.docx), TXT, Excel (.xlsx) ou CSV
(até 8 MB) e escolha uma **categoria**.

- **PDF, Word e TXT** viram texto. Na conversa, a IA recebe os trechos mais ligados ao que o cliente
  escreveu (até 4). O PDF é lido no navegador; PDF escaneado (só imagem) não tem texto.
- **Excel e CSV** viram **tabelas**: a primeira linha são os títulos das colunas (até 5.000 linhas; no Excel
  vale a primeira planilha). A IA recebe só as linhas que combinam com a conversa (até 15 por tabela), por
  exemplo o preço e o estoque do produto que o cliente citou.
- No agente, em **Usar a base de conhecimento**, marque as **categorias** que ele usa. Assim o agente de
  vendas usa a tabela de preços e o de suporte usa o manual. Nenhuma marcada = toda a base.

![Enviar arquivo](../screenshots/ia/enviar-arquivo.png)

![Arquivos e tabelas na base](../screenshots/ia/base-arquivos.png)

### Dicas

- Quanto mais completa a **base de conhecimento** (Chatbot › Base de conhecimento: perguntas frequentes,
  documentos, políticas, exemplos), melhores as respostas.
- O agente foi instruído a não inventar preços, prazos nem políticas: o que não estiver na base vai para um
  atendente.
- Criatividade baixa (0,2 a 0,4) deixa as respostas mais previsíveis.

## Chaves de IA

Cada empresa usa a própria chave de API, cadastrada em **Chatbot › Provedores de IA** (OpenAI, Gemini, Claude,
Grok, DeepSeek, Mistral, Cohere ou Groq). O modelo padrão e a personalidade ficam em **Chatbot › Configurações**
e cada agente pode escolher o próprio modelo. A antiga tela **IA global** do super admin (modelos globais e
chaves do sistema compartilhadas) foi removida na versão 12.16.0.

## Modelos disponíveis (dezembro de 2026)

| Provedor | Rápido e econômico | Equilíbrio | Mais avançado |
|---|---|---|---|
| OpenAI | GPT-6 Luna (padrão do sistema) | GPT-6.2 Sol | GPT-6.3 Astra |
| Google Gemini | Gemini 3.5 Flash-Lite | Gemini 4 Hydrogen | Gemini 4 Carbon |
| Anthropic Claude | Claude Haiku 5.5 | Claude Sonnet 5.5 | Claude Opus 5.5 |
| xAI Grok | | Grok 4.3 | Grok 4.7 |
| DeepSeek | DeepSeek V4.1 Flash | | DeepSeek V4 Pro |
| Mistral | Mistral Small | Mistral Medium | Mistral Large |
| Cohere | Command R7B | Command A | Command A+ |
| Groq | GPT-OSS 20B | GPT-OSS 120B | |

A lista fica em `src/lib/aiModels.ts`, e o modelo padrão de cada provedor fica em `AiProviders::DEFAULT_MODELS`
e no motor em Go (`infra/omniflow-engine/internal/ai/proxy.go`). Quando um provedor desliga um modelo, o
sistema troca sozinho para o padrão daquele provedor. Para atualizar a lista, troque os três lugares e
acrescente uma migração que passe os modelos antigos para os novos (exemplo: `000052_update_retired_ai_models`).

## Como o sistema chama cada provedor

Toda IA do sistema (agentes, chatbot, sugestões no atendimento, resumos e o assistente de configuração) passa
por `AiProviders` no servidor e pelo motor em Go. Não há outra chamada de IA espalhada, e a API WhatsApp BOB
não usa IA.

| Provedor | Endpoint | Observação (dez/2026) |
|---|---|---|
| OpenAI | `/v1/chat/completions` | GPT-6 raciocina: envia `max_completion_tokens` e não envia `temperature` |
| Anthropic | `/v1/messages` | Cabeçalho `anthropic-version: 2026-10-21` (essa versão recusa `temperature`, que não é enviada) |
| Google | `v1beta/models/{modelo}:generateContent` | `v1beta` segue ativa e é a versão padrão dos SDKs do Google |
| Cohere | `/v2/chat` | |
| xAI, DeepSeek, Mistral, Groq | `/v1/chat/completions` (compatível com OpenAI) | `max_tokens` e `temperature` |

Ao mudar uma versão de API, troque `AiProviders` e `infra/omniflow-engine/internal/ai/proxy.go` juntos. Os
testes `tests/Feature/AI/AiProviderRequestsTest.php` e `proxy_test.go` conferem o formato.

## Detalhes técnicos

- Função `ai-agents` (`list`, `save`, `delete`, `test`).
- Tabela `ai_agents`; `ticket_ai_sessions` tem `agent_id` e `ai_replies`; `ai_usage_logs` registra o uso por
  empresa (`tenant_id`).
- Ordem das chaves: modelo escolhido, provedor preferido e os demais provedores com chave ativa da empresa.

Para criar agentes, filas, base de conhecimento e o resto da configuração conversando, veja o
[assistente de configuração](assistente-de-configuracao.md).
