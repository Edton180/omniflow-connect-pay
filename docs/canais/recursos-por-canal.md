# Recursos por canal

O que o OmniFlow faz em cada API de atendimento. "Texto" quer dizer que o canal não tem o recurso
nativo e o cliente recebe o equivalente em texto (ex.: lista numerada no lugar de botões).
Fontes: documentação oficial de cada API (Evolution Go em `docs/evolution-go/oficial`, Z-API em
developer.z-api.io, Meta Cloud API/Messenger Platform, Telegram Bot API e Twilio).

## Conversa

| Recurso | Evolution Go | Z-API | WhatsApp oficial | Messenger / Instagram | Telegram | Twilio | E-mail / Chat do site |
|---|---|---|---|---|---|---|---|
| Texto, imagem, vídeo, áudio, documento | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Responder citando | ✅ | ✅ | ✅ | ✅ | ✅ | — | — |
| Reagir com emoji | ✅ | ✅ | ✅ | — (só recebe) | ✅ | — | ✅ (local) |
| Editar mensagem enviada | ✅ | ✅ | — | — | ✅ | — | ✅ (local) |
| Apagar para todos | ✅ | ✅ | — | — | ✅ | — | ✅ (local) |
| Confirmação de leitura | ✅ | ✅ | ✅ | ✅ | — | — | — |
| "Digitando…" | ✅ | ✅ | ✅ | ✅ | ✅ | — | — |
| Botões (resposta, link, ligar) | ✅ | ✅ | ✅ | ✅ | ✅ | texto | texto |
| Botão "copiar código" | ✅ | texto | texto | texto | texto | texto | texto |
| Lista de opções | ✅ | ✅ | ✅ | ✅ (respostas rápidas) | ✅ | texto | texto |
| Enquete | ✅ | ✅ | texto | texto | ✅ | texto | texto |
| Localização | ✅ | ✅ | ✅ | texto | ✅ | texto | texto |
| Cartão de contato | ✅ | ✅ | ✅ | texto | ✅ | texto | texto |
| Chave PIX (botão de pagamento) | ✅ | ✅ | texto | texto | texto | texto | texto |
| Modelos aprovados (fora das 24 h) | — | — | ✅ | — | — | ✅ (Content API) | — |
| Janela de 24 h do Meta | — | — | ✅ | ✅ (HUMAN_AGENT até 7 dias) | — | ✅ | — |
| Encaminhar mensagem | — | ✅ | — | — | — | — | — |
| Fixar mensagem | — | ✅ | — | — | ✅ | — | — |

## Contato e conversa no aparelho (menu ⚙ na conversa)

| Função | Evolution Go | Z-API | WhatsApp oficial | Messenger / Instagram | Telegram | Twilio |
|---|---|---|---|---|---|---|
| Verificar se o número tem conta | ✅ | ✅ | — | — | — | ✅ (Lookup) |
| Atualizar foto do contato | ✅ | ✅ | — | ✅ | ✅ | — |
| Dados do perfil (recado, nome verificado) | ✅ | ✅ | — | ✅ | ✅ | ✅ (país/formato) |
| Bloquear / desbloquear | ✅ | ✅ | ✅ | — | — | — |
| Arquivar, fixar, silenciar | ✅ | ✅ | — | — | — | — |
| Marcar como não lida, limpar, apagar conversa | — | ✅ | — | — | — | — |
| Etiquetas do WhatsApp Business | ✅ | ✅ | — | — | — | — |

## Conta (Canais › Configurar › Conta e API)

| Função | Evolution Go | Z-API | WhatsApp oficial | Messenger / Instagram | Telegram | Twilio |
|---|---|---|---|---|---|---|
| Ver perfil da conta | ✅ | ✅ | ✅ (qualidade e limite) | ✅ | ✅ | ✅ |
| Alterar nome, recado e foto | ✅ | ✅ | recado, descrição, e-mail, endereço, sites e foto* | — | nome e descrições | — |
| Lista de bloqueados | ✅ | — | ✅ | — | — | — |
| Grupos: listar, ver, criar, adicionar/remover, promover, renomear, link, sair | ✅ | ✅ | — | — | ver, link, sair, remover/promover | — |
| Comandos "/" do bot | — | — | ✅ | — | ✅ | — |
| Boas-vindas e sugestões de perguntas | — | — | ✅ | ✅ (saudação, Começar, perguntas, menu fixo) | — | — |

\* A foto do WhatsApp oficial usa o envio de arquivos da Meta e precisa do **ID do app** (`app_id`) no canal.

Funções que alteram a conta (perfil, grupos, comandos, automações) só ficam liberadas para
administradores da empresa e são registradas na **Auditoria** (`channel.*`).

## WhatsApp oficial: mudanças da Meta em 2026

- **Graph API v27.0** em todas as chamadas (antes v24.0). A versão pode ser trocada sem mexer no código com `META_GRAPH_VERSION=v26.0` no `.env`.
- **Cobrança por mensagem.** Desde 01/10/2026 as respostas dentro da janela de 24 h também são cobradas depois
  das 1.000 primeiras de cada número no mês; receber continua de graça. O status de cada mensagem enviada traz
  a categoria e se foi cobrada, e o OmniFlow guarda isso em `payload.meta_pricing` da mensagem.
- **Nomes de usuário (BSUID).** Quem adotou nome de usuário no WhatsApp pode chegar sem o telefone (`from` e
  `wa_id` vêm vazios). O OmniFlow cria o contato pelo BSUID (`metadata.bsuid`, ex.: `BR.1349...`), mostra o
  `@usuario` como nome e responde por `recipient` em vez de `to`. Quando o mesmo cliente aparece depois com o
  telefone, o contato é o mesmo (junta pelo BSUID). Os avisos de sistema `user_changed_number` e
  `user_changed_user_id` atualizam o contato. Modelos de autenticação e de marketing com preço máximo ainda
  exigem telefone (erro 131062, explicado na tela).
- **WhatsApp Flows.** Envio de um Flow publicado no Gerenciador do WhatsApp com `sendRich`
  (`type: flow`, `flow.id`, `flow.cta`, `flow.screen`). A resposta do cliente chega como texto no atendimento
  (um campo por linha).
- **Custos por número:** tela própria, veja [custos-whatsapp-oficial.md](custos-whatsapp-oficial.md).
- **WhatsApp Flows (formulários):** veja [whatsapp-flows.md](whatsapp-flows.md).
  A criação de Flows dentro do OmniFlow fica para a próxima etapa.

## O que as APIs oferecem e fica de fora

- **Status (stories), canais (newsletter), comunidades, catálogo/produtos e listas de transmissão:**
  não fazem parte do atendimento e não aparecem nas telas.
- **Chamadas de voz** e **Meta AI** da Z-API: fora do escopo do atendimento por texto.
- **Registro de número pelo celular (Z-API Mobile):** feito no painel do provedor.
