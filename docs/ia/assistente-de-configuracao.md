# Assistente de configuração (IA)

**Onde fica:** Automação e IA › **Assistente de configuração** (endereço `/ai-setup`). Também abre pelo
**Ctrl+K**. Usam o administrador da empresa e o super admin (que escolhe a empresa no seletor).

O administrador escreve em português o que quer ("monte o atendimento da minha loja de roupas"), e a IA
**da própria empresa** monta um plano. **Nada muda antes de conferir e clicar em Aplicar.**

## Qual IA ele usa

A mesma das outras funções de IA: a chave cadastrada pela empresa em **Chatbot › Provedores de IA**
(OpenAI, Gemini, Claude, Grok, DeepSeek, Mistral, Cohere ou Groq). O modelo padrão vem de
**Chatbot › Configurações**. Se o provedor principal falhar, o sistema tenta os outros provedores com chave
ativa. Cada chamada fica registrada em `ai_usage_logs`. Sem nenhuma chave, a tela avisa e não chama a IA.

## O que ele faz

| Pedido | O que cria ou ajusta |
|---|---|
| Filas | Fila (setor) com descrição, cor e prazo de atendimento |
| CRM | Etapas no fim do funil e negócios (ligados ao contato pelo telefone, quando ele existe) |
| Respostas rápidas | Atalho (ex.: `/pix`) e texto |
| Base de conhecimento | Pergunta e resposta, documento, instrução ou exemplo |
| Chatbot | Intenções (responder ou transferir), boas-vindas, transferência, mensagem quando não entende, personalidade, ligar ou desligar |
| Agentes de IA | Agente com instruções e fila de passagem. **Ele é criado desligado**: teste em Agentes de IA e ligue |
| Contatos | Campos personalizados e contatos (com etiquetas) |
| Produtos e tarefas | Produto ou serviço com preço, e tarefa com prazo e prioridade |
| Consultas | Encontra contatos e negócios do CRM pelo nome, telefone ou e-mail (só mostra, não altera) |

Para dúvidas ("como conecto o WhatsApp?"), ele responde sem propor ações.

## Segurança

- **Só cria e ajusta:** nenhuma ação apaga dados.
- **Plano conferido:** cada ação aparece com uma caixa de marcar. Só as marcadas são aplicadas.
- **Validação dupla:** a IA não grava nada direto. Ao aplicar, o servidor confere cada ação de novo (tipo
  conhecido, campos obrigatórios e limites de tamanho) e grava com as permissões de quem clicou.
- **Sem repetição:** o que já existe (fila, etapa, atalho, campo, produto ou agente com o mesmo nome; contato
  com o mesmo telefone) é pulado e aparece como "já existia". Aplicar o mesmo plano duas vezes não duplica.
- **Auditoria:** cada aplicação grava em Logs de auditoria a ação `AI_SETUP`, com o pedido e o resultado de
  cada item. As tabelas auditadas (filas, contatos, chatbot, produtos, negócios...) também guardam o histórico
  normal.
- No máximo 40 ações por vez. A IA recebe só um resumo da configuração (nomes de filas, etapas, agentes,
  atalhos...), e **nunca** recebe dados de clientes. A exceção são as consultas, que rodam no servidor.

## Detalhes técnicos

- Função `ai-setup`: `plan` (`message`, `history`) devolve `reply`, `actions`, `lookups` e `rejected`.
  `apply` (`actions`, `request`) devolve `results` com `done`, `skipped` ou `error` para cada ação.
- Serviço `App\Services\AI\SetupAssistant`. Lista de ações em `SetupAssistant::ACTIONS`: para criar uma ação
  nova, acrescente a entrada, a validação em `normalize()` e a execução em `execute()`.
- Testes em `tests/Feature/AI/SetupAssistantTest.php`.
