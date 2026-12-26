---
titulo: Assistente de configuração
resumo: Peça em português o que quer configurar. A IA monta um plano com filas, CRM, respostas rápidas, base de conhecimento, agentes e mais, e você confere antes de aplicar.
categoria: Inteligência artificial
ordem: 3
telas: /ai-setup
perfil: admin
video: ia/assistente-de-configuracao
---
## Para que serve

O administrador escreve o que quer ("monte o atendimento da minha loja de roupas") e a IA da própria empresa monta um plano. **Nada muda antes de conferir e clicar em Aplicar.** Também abre pelo **Ctrl+K**.

Ele usa a chave cadastrada em **Chatbot › Provedores de IA**. Sem nenhuma chave, a tela avisa e não chama a IA.

![Assistente de configuração](midia/ia/assistente-de-configuracao-1.jpg)

## Como usar

1. Escreva o pedido ou clique num dos exemplos.
2. Envie. A resposta traz o plano: cada ação com uma caixa de marcar.
3. Desmarque o que não quiser e clique em **Aplicar**.

![Pedido ao assistente](midia/ia/assistente-de-configuracao-2.jpg)

## O que ele faz

| Pedido | O que cria ou ajusta |
|---|---|
| Filas | Fila com descrição, cor e prazo de atendimento |
| CRM | Etapas do funil e negócios |
| Respostas rápidas | Atalho (ex.: `/pix`) e texto |
| Base de conhecimento | Pergunta e resposta, documento, instrução ou exemplo |
| Chatbot | Intenções, boas-vindas, transferência, mensagem quando não entende |
| Agentes de IA | Agente com instruções e fila de passagem (criado desligado: teste e ligue) |
| Contatos | Campos personalizados e contatos |
| Produtos e tarefas | Produto ou serviço com preço; tarefa com prazo e prioridade |
| Consultas | Encontra contatos e negócios (só mostra) |

## Segurança

- Só cria e ajusta: nenhuma ação apaga dados.
- O que já existe com o mesmo nome é pulado. Aplicar o mesmo plano duas vezes não duplica.
- Cada aplicação fica registrada nos **Logs de auditoria**.
