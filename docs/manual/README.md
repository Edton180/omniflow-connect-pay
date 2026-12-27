# Manual do sistema

OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.

Este manual percorre a barra lateral do sistema, item por item, na ordem em que aparece. Cada item tem
uma captura de tela, para que serve, como usar e quem vê; telas com abas mostram também cada aba. As
capturas foram refeitas em 12/12/2026 na versão 12.33.0, com o banco de demonstração (empresa fictícia
"Bella Moda Atacado", clientes e atendentes inventados). A [galeria de telas](galeria.md) reúne todas as
capturas numa página só.

Cada pessoa só vê na barra lateral o que o perfil dela permite: **atendente**, **administrador da
empresa** ou **administrador do sistema** (super admin). O super admin vê tudo e escolhe a empresa no
seletor do topo das telas.

## Sumário

- **Atendimento:** [Painel](#painel) · [Atendimentos](#atendimentos) · [Chamadas](#chamadas) · [Contatos](#contatos) ·
  [Filas](#filas) · [Canais](#canais) · [Chat interno](#chat-interno)
- **Vendas e CRM:** [CRM / Kanban](#crm--kanban) · [Funil de vendas](#funil-de-vendas) ·
  [Produtos](#produtos) · [Ordens de serviço e PDV](#ordens-de-serviço-e-pdv) ·
  [Financeiro](#financeiro)
- **Ferramentas:** [Disparo em massa](#disparo-em-massa) · [Mensagens agendadas](#mensagens-agendadas) ·
  [Modelos do WhatsApp](#modelos-do-whatsapp) · [Custos do WhatsApp oficial](#custos-do-whatsapp-oficial) ·
  [WhatsApp Flows](#whatsapp-flows) · [Tarefas](#tarefas) · [Agenda](#agenda) · [Avaliações](#avaliações) ·
  [Central de suporte](#central-de-suporte)
- **Empresa:** [Configurações da empresa](#configurações-da-empresa) ·
  [Faturas da empresa](#faturas-da-empresa) · [Chatbot com IA](#chatbot-com-ia) · [Agentes de IA](#agentes-de-ia) · [Assistente de configuração](#assistente-de-configuracao) · [Revenda: parceiros e clientes](#revenda-parceiros-e-clientes) · [Central de ajuda](#central-de-ajuda)
- **Integrações:** [N8N](#n8n) · [Typebot](#typebot) · [API e tokens](#api-e-tokens) ·
  [Webhooks](#webhooks) · [Chat do site](#chat-do-site)
- **Relatórios:** [Análises e relatórios](#análises-e-relatórios) ·
  [Relatórios financeiros e fiscais](#relatórios-financeiros-e-fiscais)
- **Administração do sistema:** [Empresas, usuários e visões gerais](#empresas-usuários-e-visões-gerais) ·
  [Pagamentos e faturas](#pagamentos-e-faturas) · [Marca branca, página inicial e temas](#marca-branca-página-inicial-e-temas) ·
  [Evolution Go](#evolution-go) · [API WhatsApp BOB](#api-whatsapp-bob) ·
  [Saúde do sistema](#saúde-do-sistema) · [Atualização do sistema](#atualização-do-sistema) · [Domínios e SSL](#domínios-e-ssl) ·
  [Auditoria](#auditoria) · [Backup](#backup)
- [Privacidade (LGPD e GDPR)](#privacidade-lgpd-e-gdpr) · [Meu perfil](#meu-perfil) · [Tema escuro, celular e tablet](#tema-escuro-celular-e-tablet) ·
  [Capturas de tela](#capturas-de-tela)

---

## Atendimento

### Painel

![Painel](../screenshots/barra-lateral/dashboard.png)

**Para que serve:** resumo do sistema logo depois do login.

- Empresas, usuários, tickets, receita, mensagens da semana, canais ativos, faturas, contatos, produtos
  e ordens de serviço.
- Gráficos de receita e tickets dos últimos 7 dias e canais por tipo.
- Informações do sistema: banco, fila de envios, armazenamento, domínio, HTTPS e versão.

As abas do painel trazem a visão **Visual**, **Financeiro**, **Relatórios**, **Integrações** e **Sistema e IA**:

| | |
|---|---|
| ![Visual](../screenshots/abas/dashboard--visual.png) | ![Financeiro](../screenshots/abas/dashboard--financeiro.png) |
| ![Relatórios](../screenshots/abas/dashboard--relatorios.png) | ![Integrações](../screenshots/abas/dashboard--integracoes.png) |
| ![Sistema e IA](../screenshots/abas/dashboard--sistema-ia.png) |  |

**Quem vê:** todos. O atendente vê os números da própria empresa.

### Atendimentos

![Atendimentos](../screenshots/barra-lateral/atendimentos.png)

**Para que serve:** a caixa de entrada com as conversas de todos os canais, com o chat e o quadro de
tickets (lista e kanban) na mesma tela.

| Chat | Quadro de tickets |
|---|---|
| ![Chat](../screenshots/05-tickets-chat.png) | ![Kanban](../screenshots/07-kanban.png) |

- **Chat:** conversas à esquerda (filtro por fila e status) e a conversa aberta à direita. Envie texto,
  emoji, arquivos e áudio gravado; marque **nota interna** para escrever só para a equipe; mude o
  **status**, **encaminhe** para outro atendente ou fila e adicione **tags** ao contato.
- **Recursos:** botões, lista, enquete, localização, contato e chave PIX. O botão **⚙** traz as
  funções do canal sobre o contato: verificar número, atualizar foto, dados do perfil, etiquetas do
  WhatsApp Business, bloquear, arquivar, fixar, silenciar, marcar como não lida, limpar e apagar a
  conversa no aparelho.
- **Figurinhas:** no botão de emoji, a aba **Figurinhas** envia uma imagem (WEBP, PNG, JPG ou GIF
  até 2 MB) como figurinha ou reenvia uma que já passou pela conversa. Sai como figurinha de verdade
  na Evolution Go, Z-API, WhatsApp oficial e Telegram; no Messenger e no Instagram vai como imagem.
- **Responder, reagir, editar e apagar:** no menu **⋮** de cada mensagem. **Apagar para mim** tira a
  mensagem só do OmniFlow (o cliente continua vendo); **Apagar para todos** apaga também no WhatsApp,
  Telegram ou Messenger, quando a API do canal permite.
- **Tempo de segurança:** com ele ligado em Configurações da empresa, a mensagem do atendente espera
  alguns segundos antes de sair, com contador e botão **Cancelar envio**. **Juntar mensagens seguidas**
  manda os textos desse intervalo numa mensagem só.
- **Encaminhar mensagem:** no menu **⋮** da mensagem, **Encaminhar** manda a mensagem para outra
  conversa. Os áudios tocam em 1x, 1,5x ou 2x.
- **Transcrever áudio:** o botão **Transcrever** embaixo do áudio mostra o texto do que o cliente
  falou. Com **Transcrever áudios recebidos** ligado, isso acontece sozinho. Usa a chave da OpenAI ou da
  Groq cadastrada em IA.
- **Enviar e encerrar:** o botão laranja com olho riscado, ao lado de Enviar, manda a mensagem e
  encerra o atendimento na hora, sem despedida e sem pesquisa de satisfação (motivo "Atendimento
  oculto"). A conversa só volta para a fila se o cliente responder.
- **Nota em atendimento encerrado:** com o cadeado (nota interna) ligado, dá para anotar também em
  conversas já encerradas. Uma nota não faz o atendente assumir a conversa.

![Enviar e encerrar](../screenshots/atendimento/enviar-e-encerrar.png)
- **Quadro de tickets:** o botão discreto **▦** no topo da tela (ao lado do tema) troca o chat pelo
  quadro; o mesmo botão volta para o chat. A chave **Lista / Kanban** escolhe a visão, e o sistema lembra
  a última usada. Busca e filtro de fila valem para as duas.
  - **Kanban:** colunas por status (Abertos, Pendentes, Fechados e Em atendimento, quando houver);
    arraste o cartão para mudar o status.
  - **Lista:** abas por status com contagem e colunas de contato, última mensagem, status, canal, fila,
    responsável e atualização.
  - Clique no ticket para abrir a conversa no chat. O menu **⋮** de cada ticket traz **Abrir conversa**,
    **Encaminhar**, **Detalhes do ticket**, **Mover para** outro status (no celular, no lugar de arrastar)
    e **Excluir**. **Novo ticket** cria a conversa e abre direto no chat.

![Lista de tickets](../screenshots/04-tickets-lista.png)

Na conversa aberta ficam a ficha do contato, as tarefas e o histórico:

![Conversa aberta](../screenshots/06-conversa.png)

**Quem vê:** todos. O atendente vê os tickets das filas em que está. A tela do atendente:

![Atendimentos vistos pelo atendente](../screenshots/15-atendente.png)

### Chamadas

![Chamadas](../screenshots/barra-lateral/chamadas.png)

**Para que serve:** ligações de voz e vídeo do WhatsApp pelo navegador, nos canais da API WhatsApp BOB, e
ligações de voz pelo **WhatsApp oficial** (API da Meta).

- **Fazer uma ligação:** escolha o canal e o contato e ligue por voz ou vídeo. Se nenhum canal aparecer,
  ligue as chamadas em **Canais › API WhatsApp BOB › Conectar › Chamadas de voz e vídeo**.
- **Histórico:** chamadas atendidas, perdidas e recusadas, com filtro.
- A chamada recebida toca para todos os atendentes da empresa; o primeiro que atender leva. Durante a
  chamada dá para ligar a câmera, **Transferir** para outro atendente e **Desligar**.
- **Gravar e transcrever (API WhatsApp BOB):** em **Canais › API WhatsApp BOB › Conectar › Chamadas de voz
  e vídeo**, ligue **Gravar as ligações**. Cada ligação atendida fica com o áudio no **Histórico**. Com
  **Transcrever as ligações gravadas** ligado (precisa de uma chave da OpenAI ou da Groq em Configurações ›
  IA), a conversa aparece separada entre cliente e atendente. Avise o cliente que a ligação é gravada. O
  vídeo nunca é gravado.

- **Menu de voz (API WhatsApp BOB):** no mesmo lugar, escolha um **Menu de voz** (ou **Gerenciar menus**, até
  10). A ligação recebida é atendida com a **saudação** enquanto a equipe não atende; passado o **tempo de
  espera**, fora do horário do canal ou sem ninguém on-line, toca o aviso de **indisponível**, desliga e manda a
  **mensagem na conversa** (coloque ali as opções, porque o WhatsApp não tem teclas nas ligações). O áudio é
  criado com IA a partir do texto (chave da OpenAI) ou enviado em arquivo. O primeiro atendente que atender
  entra na hora e a saudação para.

| Gravar e transcrever (BOB) | Gravação e transcrição no histórico |
|---|---|
| ![Gravação BOB](../screenshots/chamadas/bob-gravacao.png) | ![Histórico BOB](../screenshots/chamadas/bob-gravacao-historico.png) |

| Menu de voz |
|---|
| ![Menu de voz](../screenshots/chamadas/menu-de-voz.png) |

**Ligações pelo WhatsApp oficial**

- **Ligar no canal:** em **Canais › Configurar › Conta e API › Ligações pelo WhatsApp oficial**, ligue as
  ligações do número. No app da Meta, assine também o campo `calls` do webhook.
- **Gravar e transcrever:** com **Gravar as ligações** ligado, a Meta avisa o cliente no começo da ligação
  e manda a gravação e a transcrição depois que ela termina. No **Histórico**, o botão de gravação abre o
  áudio e a conversa transcrita (atendente e cliente).
- **Esconder o botão de ligar** do cliente e **só aceitar ligações no horário** da aba Horários.
- **Permissão do cliente:** para ligar, o cliente precisa deixar. No atendimento, clique no telefone ›
  **Pedir permissão para ligar**; ele recebe “Podemos te ligar?” e a resposta aparece na conversa. O
  WhatsApp limita os pedidos a 1 por dia e 2 por semana.
- As ligações são só de voz e ficam com quem atendeu (a Meta não deixa transferir o áudio).

| Configuração do canal | Pedir permissão | Gravação e transcrição |
|---|---|---|
| ![Configuração](../screenshots/chamadas/oficial-configuracao.png) | ![Permissão](../screenshots/chamadas/oficial-permissao.png) | ![Gravação](../screenshots/chamadas/oficial-gravacao.png) |

| Tocando | Em andamento | Na conversa |
|---|---|---|
| ![Tocando](../screenshots/barra-lateral/chamada-tocando.png) | ![Em andamento](../screenshots/barra-lateral/chamada-em-andamento.png) | ![Na conversa](../screenshots/barra-lateral/chamada-na-conversa.png) |

Guia completo em [docs/whatsapp-bob](../whatsapp-bob/README.md#chamadas-de-voz-e-vídeo-bob-24).

**Quem vê:** todos.

### Contatos

![Contatos](../screenshots/barra-lateral/contatos.png)

**Para que serve:** a agenda de clientes da empresa.

- Busca, tags, importação por planilha (CSV) e exportação.
- **Importar → Sincronizar** traz a agenda dos números de WhatsApp conectados (Evolution Go e Z-API):
  cria os contatos novos e preenche o nome de quem estava só com o número, sem duplicar. Telegram,
  Instagram, Facebook e WhatsApp oficial não liberam a agenda pela API; nesses canais o contato entra
  sozinho na primeira mensagem.
- **Nova conversa** abre um ticket com o contato pelo canal escolhido.
- A ficha mostra telefone, e-mail, tags, notas e o histórico de atendimentos.
- **Duplicados** acha contatos com o mesmo telefone (com ou sem o nono dígito) ou o mesmo e-mail. Em cada
  grupo, escolha qual fica e clique em **Juntar**: conversas, negócios do CRM, tarefas, agendamentos,
  sequências, vendas e etiquetas do outro passam para ele, e o duplicado é apagado.

![Contatos duplicados](../screenshots/crm/duplicados.png)

**Carteira de clientes** (Configurações › Atendimento › Carteira de clientes): o dono do contato recebe
primeiro os atendimentos novos dele, quando está online na fila.

- **Única** (pré-venda): um dono por contato. **Múltipla** (pós-venda): um dono por fila, cada equipe com o seu.
- **Carteirização automática:** quem assumir o atendimento, ou quem ganhar o negócio no CRM, vira dono. Só
  preenche carteira vazia ou vencida.
- **Prazo:** de 1 a 12 meses (ou sem prazo). No fim, o contato volta a ficar sem dono.
- **Atendente só vê os contatos da carteira dele:** contatos de outro dono somem da lista do atendente; ele
  continua vendo os sem dono, os dos atendimentos dele e os que esperam na fila.
- Administrador e supervisor trocam o dono no painel do contato, na conversa (na múltipla, fila por fila).

![Carteira de clientes nas configurações](../screenshots/crm/carteira.png)

![Dono do contato por fila, no painel da conversa](../screenshots/crm/carteira-contato.png)

**Quem vê:** todos da empresa (com a carteira restrita, o atendente vê só os dele, os sem dono e os da fila).

### Filas

<a id="departamentos"></a>

![Filas](../screenshots/barra-lateral/filas.png)

**Para que serve:** separar os atendimentos por assunto (Vendas, Suporte, Financeiro).

- Cada fila tem cor, tempo de resposta esperado (SLA), mensagem de boas-vindas e atendentes.
- Os tickets novos de um canal entram na fila ligada a ele e são distribuídos entre os atendentes da
  fila, um de cada vez.
- A fila também é o "setor" ou "departamento" da empresa: a antiga tela Departamentos fazia a mesma coisa e
  foi juntada aqui (os departamentos que existiam viraram filas, com a mesma equipe).

**Quem vê:** administrador da empresa e supervisores.

### Canais

![Canais](../screenshots/barra-lateral/canais.png)

**Para que serve:** conectar os canais de atendimento da empresa.

| Canal | Como conecta |
|---|---|
| WhatsApp (Evolution Go) | QR Code ou código de pareamento, direto na tela |
| WhatsApp oficial (Cloud API) | ID do número e token da Meta; o endereço do webhook aparece no canal |
| Z-API, Twilio | Dados de acesso do provedor; o webhook é cadastrado sozinho |
| Telegram | Token do @BotFather; o webhook é cadastrado sozinho |
| Facebook Messenger e Instagram Direct | ID da página e token de acesso da página |
| E-mail | IMAP para receber e SMTP para enviar |
| Chat do site | Código para colar no site (veja [Chat do site](#chat-do-site)) |

- Em cada canal: **Testar conexão**, horário de atendimento, menu de opções (URA), fila de entrada e
  chatbot.
- **Mensagens do atendimento** (em Configurar › Comportamento): avisos automáticos ao cliente quando um
  atendente assume a conversa, quando ela é transferida para outro atendente ou fila, com a posição na
  fila de espera ao abrir a conversa e na despedida ao encerrar. Marcas: `{nome}`, `{atendente}`, `{fila}`,
  `{posicao}` e `{protocolo}`; em branco, nada é enviado. **Encerrar sozinho** fecha a conversa aberta sem
  nenhuma mensagem há o tempo escolhido (rotina a cada 5 minutos), com uma mensagem própria. A **resposta
  padrão** (e a de arquivos) vai quando o robô não entende e ainda não há atendente, no máximo uma a cada
  30 minutos. A mensagem de **aniversário** sai a partir das 9h no dia marcado no cadastro do contato, uma vez por
  ano. **Exigir etiqueta para encerrar** impede o atendente de encerrar sem etiquetar o contato.
- **Conta e API** (em Configurar): perfil da conta (nome, recado, foto), verificar números, lista de
  bloqueados, etiquetas do WhatsApp Business, grupos (criar, adicionar e remover participantes,
  promover, link de convite, sair), comandos do bot do Telegram, saudação e menu fixo do Messenger e
  automações do WhatsApp oficial. Só aparece o que a API do canal oferece; veja a
  [tabela de recursos por canal](../canais/recursos-por-canal.md).

**Quem vê:** administrador da empresa.

### Chat interno

![Chat interno](../screenshots/barra-lateral/chat-interno.png)

**Para que serve:** conversa entre a equipe, sem sair do sistema. A aba **Equipes** reúne grupos de
conversa e **Config** define quem pode criar grupos e mandar arquivos.

| | |
|---|---|
| ![Equipes](../screenshots/abas/chat-interno--equipes.png) | ![Configuração](../screenshots/abas/chat-interno--config.png) |

**Quem vê:** todos da empresa.

---

## Vendas e CRM

### CRM / Kanban

![CRM](../screenshots/barra-lateral/crm-kanban.png)

**Para que serve:** acompanhar os leads em colunas (Novo lead, Em negociação, Proposta enviada,
Fechado). Arraste o cartão para mudar de etapa; cada cartão tem valor, contato e anotações.

**Quem vê:** administrador da empresa.

**Origem:** o card mostra de onde o lead veio (anúncio do Meta, Google Ads, site). No card, **Origem › Informar /
Alterar / Remover** deixa a equipe informar à mão (indicação, evento, outra campanha). O filtro **Todas as origens**
mostra só os cards do Meta Ads, do Google Ads, de outras origens ou sem origem.

| | |
|---|---|
| ![Filtro por origem](../screenshots/anuncios/crm-origem.png) | ![Origem no card](../screenshots/anuncios/crm-origem-card.png) |

**Painéis:** no seletor ao lado de **Painéis** você troca de painel. Em **Painéis** crie quantos quiser:

- **Vendas**: tem valor, ganho e perda. Escolha a **perda automática** (7 a 90 dias parado) ou deixe sem.
- **Gestão**: para processos sem valor (pós-venda, entregas, suporte, implantação).
- **Duplicar** copia as etapas; a lixeira guarda o painel por 30 dias, com **Restaurar**.

![Painéis do CRM](../screenshots/crm/paineis.png)

**Ganhar e perder:** passe o mouse no card e use o troféu (ganhou, com confete) ou o polegar para baixo
(perdeu). Ao perder, escolha o motivo (cadastre os seus, como Preço ou Sem resposta) e escreva uma
observação. **Reabrir** volta o card para em aberto. As abas **Em aberto, Ganhos, Perdidos e Todos** filtram
o quadro, e os números do topo contam só o que foi ganho de fato.

![Ganho com comemoração](../screenshots/crm/ganho.png)

![Perder com motivo](../screenshots/crm/perder.png)

**Editar as colunas pelo quadro:** cada etapa tem o menu **⋮** no topo da coluna, com **Renomear** (ou clique
duas vezes no nome), **Cor**, **Automações** e **Excluir etapa**. No fim do quadro, **Nova etapa** cria uma
coluna. Ao excluir uma etapa com cards, escolha para qual etapa eles vão: nenhum card é apagado (os da lixeira
vão junto). O botão **Etapas** também permite renomear, criar e excluir da mesma forma.

| ![Menu da etapa](../screenshots/crm/editar-menu-da-etapa.png) | ![Renomear a etapa](../screenshots/crm/editar-renomear.png) |
|---|---|
| ![Nova etapa](../screenshots/crm/editar-nova-etapa.png) | ![Excluir a etapa movendo os cards](../screenshots/crm/editar-excluir-etapa.png) |

**Editar as abas:** o botão ao lado das abas abre **Abas do painel**. Renomeie **Em aberto, Ganhos, Perdidos e
Todos**, esconda as que não usa (o olho) e mude a ordem com as setas. **Nova aba** cria uma aba com o nome que
quiser (ex.: Pedidos) e mostra só as etapas marcadas nela. **Voltar ao padrão** desfaz tudo. Cada painel tem
as próprias abas, e esconder ou excluir uma aba nunca apaga cards.

| ![Abas do painel](../screenshots/crm/editar-abas.png) | ![Aba nova no quadro](../screenshots/crm/editar-aba-nova.png) |
|---|---|

![Cards ganhos e perdidos](../screenshots/crm/quadro.png)

**Lixeira:** o X do card manda para a lixeira (botão com a lixeira no topo). O card fica lá 30 dias e
pode ser restaurado; depois some de vez.

![Lixeira do CRM](../screenshots/crm/lixeira.png)

**Quadro, Lista e Calendário:** troque o modo de ver nos botões ao lado da busca (o sistema lembra a
escolha). Na **Lista** você muda a etapa, o valor, o prazo e os campos personalizados direto na linha.
No **Calendário** cada card aparece no dia do prazo.

![CRM em lista](../screenshots/crm/lista.png)

![Calendário do CRM](../screenshots/crm/calendario.png)

**Prazo e atrasos:** preencha o **Prazo** no card. Quando vence e o card ainda está em aberto, ele fica
vermelho e o botão **N atrasados** mostra só esses.

![Prazos e atrasos no quadro](../screenshots/crm/prazos.png)

**Campos personalizados:** em **Campos**, crie informações a mais para os cards (texto, número, data,
lista de opções ou sim/não), só para o painel aberto ou para todos.

![Campos personalizados](../screenshots/crm/campos.png)

**Relatório de vendas:** no botão **Relatório** (painéis de vendas) veja ganhos e perdidos no período,
taxa de ganho, ticket médio, tempo médio até fechar, os motivos de perda e o que está em aberto por etapa.

![Relatório de vendas](../screenshots/crm/relatorio.png)

**Automações por etapa:** em **Etapas**, clique em **Automações** ao lado da etapa. Escolha o que acontece
quando um card entra nela: mandar mensagem ao cliente (aceita {{primeiro_nome}}), inscrever numa sequência,
criar tarefa (com prazo em dias) ou pôr etiqueta no contato. Em **Follow-up automático**, defina depois de
quantos dias parado (sem o cliente responder) o sistema manda uma mensagem de retorno. As mensagens saem
pelo canal da última conversa do contato e aparecem em **Mensagens agendadas**; se o card sai da etapa, o
cliente sai das sequências dela.

![Automações da etapa](../screenshots/crm/automacoes.png)

![Mensagem da automação em Mensagens agendadas](../screenshots/crm/automacao-agendada.png)

### Funil de vendas

![Funil de vendas](../screenshots/08-funil-de-vendas.png)

**Para que serve:** oportunidades com valor, probabilidade e previsão de fechamento por etapa, com o
total de cada coluna.

### Produtos

![Produtos](../screenshots/barra-lateral/produtos.png)

**Para que serve:** catálogo com preço, custo, margem, estoque mínimo, lote e validade, código de barras e
dados fiscais (NCM, CFOP, CST), e o controle de estoque:

- **Entrada de nota (XML)**: envie o XML da nota do fornecedor; o estoque entra, o **custo médio** é
  recalculado, o fornecedor fica no produto e a mesma nota não entra duas vezes.
- **Inventário**: conte a prateleira e acerte o saldo de vários produtos de uma vez, vendo a diferença em
  reais.
- **Repor e validade**: o que está no estoque mínimo, com sugestão de compra e lista de compras em planilha,
  e o que vence nos próximos 30 dias.
- **Pedidos de compra**: monte o pedido ao fornecedor (ou gere pela reposição), envie pelo WhatsApp e
  confira o recebimento, que pode ser em partes e já dá entrada no estoque.
- **Etiquetas**: imprima etiquetas com nome, preço e código de barras em etiqueta térmica ou folha A4.
- **Lotes e validade**: vários lotes por produto (vêm do XML da nota); a venda baixa o que vence primeiro.
- **Kit** e **variações** (tamanho, cor): no menu ⋮ do produto. O kit baixa os componentes; cada variação tem
  código, preço e estoque próprios.
- **Reservas**: separe produto para um cliente até uma data; no PDV, as reservas do cliente entram na venda
  com um clique.
- **Devolução de compra**: devolva mercadoria ao fornecedor pela nota de compra, com espelho para a NF-e de
  devolução.
- **Planilha** (administrador): importe produtos ou o saldo de estoque de um .xlsx ou .csv, com prévia linha
  a linha e planilha com os erros. Clientes entram por **Contatos › Planilha de clientes**.
- **Produção**: ficha técnica (os insumos de uma unidade) e ordem de produção, que baixa os insumos e dá
  entrada no produto pronto com o custo calculado.
- **Preços** (administrador): formação de preço da empresa (frete, impostos, taxa do cartão, comissão,
  despesas e lucro), que mostra o preço sugerido no cadastro, e reajuste em lote com prévia.
- **Ajustar** (em cada produto): entrada, saída ou acerto, com o histórico de movimentações. O saldo não se
  edita direto no cadastro, para o histórico explicar cada número.

As abas do catálogo:

| | |
|---|---|
| ![Lojas](../screenshots/abas/produtos--lojas.png) | ![Repor e validade](../screenshots/abas/produtos--repor-e-validade.png) |
| ![Pedidos de compra](../screenshots/abas/produtos--pedidos-de-compra.png) | ![Reservas](../screenshots/abas/produtos--reservas.png) |
| ![Devolução de compra](../screenshots/abas/produtos--devolucao-de-compra.png) | ![Estoque por loja](../screenshots/abas/produtos--estoque-por-loja.png) |

Detalhes em [Estoque do PDV](../pdv/estoque.md).

### Ordens de serviço e PDV

| Vendas e ordens do caixa | Venda aberta, com a nota |
|---|---|
| ![Vendas do caixa](../screenshots/barra-lateral/pdv-vendas-do-caixa.png) | ![Venda com nota](../screenshots/barra-lateral/pdv-venda-com-nota.png) |

**Para que serve:** ponto de venda com lojas, abertura e fechamento de caixa, sangria e suprimento,
venda com leitor de código de barras, pagamento dividido e comprovante (não fiscal), além das ordens de
serviço.

**Tela de venda.** À esquerda fica a busca (descrição, SKU ou código de barras; o leitor também funciona) e o
**item em foco**, onde você confere preço, quantidade e desconto (em R$ ou %) antes de clicar em **Adicionar
(Enter)**. Marque a estrela para o produto ir aos **Favoritos**, que entram na venda com um clique. À direita
ficam os itens, o desconto da venda e o total. A aba **Cliente** mostra o crédito na loja (devolução e
cashback), o limite do crediário e as parcelas vencidas. Promoções do produto (oferta, atacarejo, leve X pague
Y) entram sozinhas, a etiqueta da balança é lida pelo leitor, **F6** põe a venda em espera e **F7** retoma.
O botão **Relatório** mostra vendas por período, comissão e curva ABC; **Configurações do caixa** configura o
cashback, a etiqueta, o Pix do caixa (QR Code com o valor da venda e QR fixo do balcão) e as teclas de atalho.
O botão de câmera na busca de produto lê o código de barras pelo celular. **Pré-venda** deixa o vendedor montar a
venda sem caixa aberto e mandar ao caixa, e o desconto acima do limite do operador pode ser aprovado pelo gerente
(botão **Descontos para aprovar**). Detalhes em
[Promoções e fidelidade do PDV](../pdv/promocoes-e-fidelidade.md), [Caixa mais rápido](../pdv/caixa-rapido.md), [Orçamentos](../pdv/orcamentos.md), [Tabelas de preço](../pdv/tabelas-de-preco.md), [Situações do pedido e avisos automáticos](../pdv/situacoes-do-pedido.md), [Consignado](../pdv/consignado.md), [Separação de pedidos](../pdv/separacao.md), [Produção e formação de preço](../pdv/producao-e-precos.md) e [Financeiro](../pdv/financeiro.md).
Para restaurante e bar, o botão **Mesas** abre **Mesas e comandas** e a tela da **Cozinha** (também no menu
Vendas). Detalhes em [Mesas, comandas e cozinha](../pdv/mesas-e-comandas.md).
Em **Mesas**, o botão **Cardápio QR** liga o cardápio digital e imprime o QR Code de cada mesa: o cliente
pede pelo celular e o garçom confirma. Detalhes em [Cardápio digital](../pdv/cardapio-digital.md).
Para entregas, a tela **Delivery e retirada** (menu Vendas) acompanha cada pedido e avisa o cliente pelo
WhatsApp a cada etapa. Detalhes em [Delivery e retirada](../pdv/delivery.md).
Se a internet cair, o caixa continua vendendo em dinheiro, cartão na maquininha e Pix conferido; as vendas
ficam guardadas e são enviadas quando a conexão volta. Detalhes em [Caixa sem internet](../pdv/caixa-sem-internet.md).

| Tela de venda | Finalizar venda |
|---|---|
| ![Tela de venda](../screenshots/barra-lateral/pdv-tela-de-venda.png) | ![Finalizar venda](../screenshots/barra-lateral/pdv-finalizar-venda.png) |

**Teclas de atalho.** Aperte **F1** na tela de venda para ver a lista:

![Teclas de atalho do PDV](../screenshots/barra-lateral/pdv-atalhos.png)


| Tecla | O que faz | Tecla | O que faz |
|---|---|---|---|
| F1 | Ajuda com as teclas | F6 | Na venda: pôr em espera. Fora: sangria |
| F2 | Finalizar / confirmar pagamento | F7 | Na venda: vendas em espera. Fora: suprimento |
| F3 | Cliente | F8 | Ir para o pagamento |
| F4 | Desconto na venda | F9 | Tirar o último item |
| F5 ou Alt+P | Buscar produto | F10 | Detalhes da venda |
| Alt+N | Nova venda | Esc | Fechar a janela |

**Finalizar (F2)** abre a aba **Pagamento** na própria tela da venda, com os itens ao lado. Para dividir em
várias formas, digite o **Valor** e clique na forma; sem valor, a forma fica com o que falta, e ao mudar um valor
a última forma se ajusta sozinha. Em **Ao fechar a venda** marque **Imprimir comprovante** e **Gerar NFC-e**; a
**forma de pagamento padrão** entra sozinha. **Fechar venda (F2)**, embaixo do total, grava.

**Item avulso** abre uma linha nova que procura no estoque enquanto você digita: escolha o produto ou deixe o
texto e o preço para vender algo sem cadastro.

**Ao fechar a venda (F2)** o sistema grava a venda e mostra o total e o troco. Dali você imprime o
**comprovante não fiscal** (bobina de 80 mm), o **recibo com assinatura** ou, com a emissão fiscal ativa em
**Configurações › Fiscal**, emite a **NFC-e** e imprime o **DANFE**. **Nova venda** já abre a próxima venda.
Com **Imprimir comprovante** marcado ao fechar a venda, o comprovante abre sozinho a cada venda, como na
captura abaixo.

![Comprovante não fiscal](../screenshots/barra-lateral/pdv-comprovante.png)

**Devolução e troca** (menu **Caixa** ou botão **Devolução** dentro da venda): busque a venda pelo número,
escolha os itens e as quantidades e como devolver o valor: **crédito na loja** (para a troca; use a forma
**Crédito de devolução** na venda nova) ou **dinheiro do caixa**. O estoque volta sozinho. Se a venda tinha
NFC-e, emita a nota de devolução no seu emissor.

**Menu Caixa:** resumo, sangria, suprimento, reimprimir a última venda, devolução e troca, imprimir parcial,
caixas das lojas, histórico e fechar caixa. Os outros botões ficam agrupados em **Pedidos** (orçamentos,
consignados, separação, mesas, delivery e cozinha), **Relatórios** (vendas, conciliação da maquininha) e
**Configurar** (configurações do caixa, maquininhas, permissões e atalhos). No **fechamento**, informe o valor conferido de cada forma (gaveta, cartões, Pix);
o sistema mostra a diferença e imprime o relatório. No **Histórico**, imprima o relatório de qualquer caixa e,
como administrador, **reabra** um caixa para corrigir lançamentos.

| Menu Caixa | Devolução e troca |
|---|---|
| ![Menu Caixa](../screenshots/barra-lateral/pdv-acoes-do-caixa.png) | ![Devolução e troca](../screenshots/barra-lateral/pdv-devolucao-troca.png) |

| Resumo do caixa | Caixas das lojas |
|---|---|
| ![Resumo do caixa](../screenshots/barra-lateral/pdv-resumo-do-caixa.png) | ![Caixas das lojas](../screenshots/barra-lateral/pdv-caixas-das-lojas.png) |

| Fechamento por forma de pagamento | Relatório do caixa |
|---|---|
| ![Fechamento](../screenshots/barra-lateral/pdv-fechamento-caixa.png) | ![Relatório](../screenshots/barra-lateral/pdv-relatorio-caixa.png) |

#### Maquininha de cartão (TEF)

**Maquininhas** (botão no alto do PDV) é onde cada caixa cadastra a sua. Escolha a **marca** e o **caminho**
que ela usa: *na nuvem* (o sistema manda a cobrança pela internet e a maquininha apita sozinha), *na própria
maquininha* (o PDV abre o aplicativo de pagamento dela) ou *pinpad com agente no caixa*. A tela mostra, marca
por marca, o que a API daquela adquirente permite e o que não permite. Existe também a **maquininha
simulada**, sem hardware, para demonstrar, treinar e testar: nenhum dinheiro se move e tudo que sai dela fica
marcado como simulado.

| Maquininhas cadastradas | Cadastro da maquininha |
|---|---|
| ![Maquininhas](../screenshots/barra-lateral/pdv-maquininhas.png) | ![Nova maquininha](../screenshots/barra-lateral/pdv-nova-maquininha.png) |

Com uma maquininha ativa, **o cartão só entra na venda depois de aprovado nela**: o caixa lança o valor, segue
na maquininha e a venda recebe o **NSU, a autorização, a bandeira, os últimos quatro dígitos e as parcelas**,
que vão para o comprovante e para a nota. Se a maquininha não responder, o sistema **desfaz** a cobrança
sozinha, para o cliente não ser cobrado por uma venda que não fechou. Estorno é feito dentro da **devolução**,
e o **CNPJ da credenciadora**, cadastrado na maquininha, é o que vai na NFC-e.

![Pagamento na maquininha](../screenshots/barra-lateral/pdv-pagamento-maquininha.png)

#### Conciliação do cartão

**Conciliação** mostra, por dia, o que passou na maquininha, o que a adquirente liquidou, as **taxas**, o
**líquido a receber**, a **data do crédito** e as divergências. **Buscar liquidação na adquirente** atualiza o
que a API da marca informa. Transação recusada aparece na lista, para o caixa entender o que aconteceu, e não
entra no total aprovado.

![Conciliação](../screenshots/barra-lateral/pdv-conciliacao.png)

#### Nota fiscal da venda

Com a emissão fiscal configurada em **Configurações › Fiscal**, cada venda ganha o painel da nota. Quando o
provedor emite mais de um documento, o caixa escolhe o **modelo**:

- **NFC-e** — cupom da venda no balcão; CPF/CNPJ é opcional.
- **NF-e** — nota de mercadoria; exige o destinatário com endereço completo, que fica guardado no cadastro do
  cliente para a próxima nota.
- **NFS-e** — nota de serviço; pessoa física precisa só de CPF e nome.

O que falta para a nota sair é dito campo por campo, antes do envio. A nota autorizada mostra número, série e
chave, imprime o **DANFE**, pode ser **cancelada** dentro do prazo da SEFAZ e, se for NF-e, recebe **carta
de correção**. Números que pularam na sequência são **inutilizados** em Configurações › Fiscal. Se a internet cair, a venda fecha
do mesmo jeito e a nota fica pendente, com reenvio automático; com provedor que faz **contingência offline**, o
cupom sai na hora para entregar ao cliente e é transmitido quando a SEFAZ volta. Detalhes em
[Nota fiscal do PDV](../pdv/nota-fiscal.md).

A empresa também pode emitir **direto na SEFAZ, sem provedor**: escolhe "SEFAZ direto" em Configurações › Fiscal,
envia o **certificado digital A1** (guardado criptografado) e testa a conexão com a SEFAZ do estado. O sistema monta,
assina e transmite a NFC-e e a NF-e pelos web services oficiais e gratuitos, gera o DANFE com a logo da nota e faz
cancelamento, carta de correção, inutilização e contingência offline da NFC-e. A **NFS-e** sai pelo emissor nacional
do governo (Sefin Nacional), com o mesmo certificado: basta o código de tributação nacional do serviço e, se o
município pedir, a inscrição municipal.

Com a calculadora da Receita ligada no servidor, a venda e a ordem de serviço mostram abaixo do total os
**impostos da reforma (CBS e IBS)** estimados item por item. Para isso a empresa informa em Configurações ›
Fiscal o regime tributário e o código IBGE do município, e cada produto recebe a **classificação tributária**
(com busca nas tabelas oficiais). Detalhes em [Reforma tributária](../pdv/reforma-tributaria.md).

| Escolha do modelo | Nota autorizada |
|---|---|
| ![Nota fiscal](../screenshots/barra-lateral/pdv-nota-fiscal.png) | ![Nota autorizada](../screenshots/barra-lateral/pdv-nota-autorizada.png) |

### Financeiro

![Financeiro](../screenshots/barra-lateral/financeiro.png)

**Para que serve:** contas a pagar (com parcelas), contas a receber dos clientes, caixa e bancos (saldos, extrato, transferências e taxa da maquininha), multa e juros no atraso, ficha financeira do cliente, contas fixas do mês, categorias de receita e despesa e o aviso de vencimento no WhatsApp do dono. Passo a passo em [Financeiro](../pdv/financeiro.md).

| Caixa e bancos | Contas fixas | Ajustes |
|---|---|---|
| ![Caixa e bancos](../screenshots/abas/financeiro--caixa-e-bancos.png) | ![Contas fixas](../screenshots/abas/financeiro--contas-fixas.png) | ![Ajustes](../screenshots/abas/financeiro--ajustes.png) |

As **ordens de serviço** (botão **Nova OS** no PDV) seguem o mesmo caixa:

![Ordens de serviço](../screenshots/barra-lateral/ordens-de-servico.png)

---

## Ferramentas

### Disparo em massa

![Disparo em massa](../screenshots/barra-lateral/disparo-em-massa.png)

**Para que serve:** enviar uma mensagem para muitos contatos.

- Filtre os contatos por canal e tag, escolha o canal de envio, escreva a mensagem (com
  `{{nome}}`, `{{primeiro_nome}}`, `{{telefone}}` e `{{email}}`) e anexe imagem ou arquivo.
- **Agendar** marca dia e hora; **Intervalo entre mensagens** define a pausa entre os envios (com uma
  pequena variação, para reduzir o risco de bloqueio do número).
- **Público:** escolha **Contatos** (lista com filtros) ou **Planilha** (.xlsx ou .csv, até 50 mil linhas).
  Na planilha, diga qual coluna é o **Telefone** e qual é o **Nome**; as outras viram variáveis da mensagem
  (a coluna "Número do pedido" vira `{{numero_do_pedido}}`). Quem ainda não é contato é cadastrado; quem pediu
  para não receber divulgação fica de fora. Use **Baixar planilha modelo** para começar.
- **Dias e horários de envio:** marque os dias da semana e a faixa de horário (ex.: seg. a sex., das 9h às
  18h). Fora da faixa a campanha espera e continua sozinha. O **Prazo final** encerra a campanha: quem não
  recebeu até lá fica sem receber.
- **Rascunho** guarda a campanha para disparar depois pelo Histórico (botão **Disparar**).
- O envio é feito pelo servidor: continua com a página fechada. No **Histórico**, acompanhe enviados e
  falhas e use **Pausar**, **Continuar**, **Cancelar** e **Arquivar** (campanhas arquivadas ficam no botão
  **Arquivadas**).
- **Detalhes** mostra o funil (enviadas, entregues, lidas e respondidas), cada envio com a situação e o motivo
  das falhas, com busca, filtro e **Exportar** em planilha. Entregue e lida vêm do recibo do canal; respondida
  conta quem escreveu até 3 dias depois do envio.

| | |
|---|---|
| ![Público por planilha](../screenshots/disparos/publico-por-planilha.png) | ![Funil da campanha](../screenshots/disparos/funil.png) |

**Quem vê e aprovação:** o botão **Permissões** (para quem tem gestão completa) define o nível de cada
usuário: **Gestão completa** (cria, dispara, aprova, pausa, cancela, exporta e arquiva qualquer campanha),
**Criador de campanhas** (cria e cuida só das próprias) ou **Sem acesso**. Administradores sempre têm gestão
completa. Com **Aprovar antes de enviar** ligado, as campanhas de quem é criador ficam **Aguardando
aprovação** até um gestor **Aprovar** ou **Recusar** (com o motivo, que aparece para quem criou).

| | |
|---|---|
| ![Aprovação no histórico](../screenshots/abas/disparo-em-massa--historico.png) | ![Permissões dos disparos](../screenshots/disparos/permissoes.png) |

**Modelos** (aba de Disparo em massa): textos prontos com título, atalho, variáveis ({{nome}},
{{primeiro_nome}} ou colunas da planilha) e mídia opcional. Em cada modelo você marca **onde pode ser usado**
(Atendimento, Campanhas, Sequências, Agendadas; nenhum marcado vale em todo lugar) e, para o atendimento,
**em quais filas** ele aparece. O botão **Usar modelo** aparece ao compor a campanha, nas etapas das
sequências e ao agendar uma mensagem; no atendimento, o botão de modelos ao lado da mensagem mostra só os
modelos da fila da conversa e já troca o nome do cliente. A mídia vai junto no atendimento e nas campanhas.
Em **Permissões**, cada usuário pode ter **Modelos: todos** (cria e altera qualquer um), **Modelos: os seus**
(cria e altera só os próprios) ou **Modelos: só usar**.

| | |
|---|---|
| ![Modelos de mensagem](../screenshots/modelos/lista.png) | ![Editar modelo](../screenshots/modelos/editar.png) |
| ![Usar modelo na campanha](../screenshots/modelos/usar-na-campanha.png) | ![Modelos no atendimento](../screenshots/modelos/no-atendimento.png) |

**Sequências** (aba de Disparo em massa): mensagens em etapas para cada contato, como pós-venda, retorno
de orçamento ou boas-vindas.

- **Nova sequência:** nome, canal que envia, horário (ex.: das 8h às 18h) e dias da semana. Cada etapa
  tem um intervalo (minutos, horas ou dias) e uma mensagem ou um fluxo do robô. A primeira etapa sai
  depois do intervalo dela, contado da inscrição; as outras, depois da anterior. Fora do horário ou num
  dia não marcado, a etapa espera o próximo horário permitido.
- **WhatsApp oficial:** mensagem livre só vai para quem escreveu nas últimas 24 horas. Para os demais,
  escolha em cada etapa um **modelo aprovado** (com as variáveis, que aceitam `{{primeiro_nome}}` etc.);
  sem modelo, a etapa falha para esse contato, com o motivo em **Inscritos**, e não conta como enviada.
- **Parar quando o cliente responder** (ligado por padrão): a resposta do cliente tira ele da sequência.
  **No fim da última etapa:** encerrar ou recomeçar (no mínimo um dia depois).
- **Inscrever contatos:** escolha os contatos ou uma etiqueta. Também dá para inscrever pelo bloco
  **Inscrever em sequência** do fluxo do robô e pela API (`POST /api/v1/sequencias/{id}/inscrever`).
  Quem já está em andamento continua de onde parou; quem concluiu ou respondeu volta ao começo.
- Cada sequência mostra quantos estão em andamento, concluíram, responderam ou falharam e quantas
  mensagens cada etapa já enviou. **Inscritos** mostra em que etapa cada contato está e quando sai a
  próxima, com o botão **Tirar**. A chave ao lado do nome pausa a sequência sem perder a vez de ninguém.

| | |
|---|---|
| ![Sequências](../screenshots/disparos/sequencias.png) | ![Etapas da sequência](../screenshots/disparos/sequencia-etapas.png) |
| ![Inscrever por etiqueta](../screenshots/disparos/sequencia-inscrever.png) | ![Inscritos](../screenshots/disparos/sequencia-inscritos.png) |

**Quem vê:** administrador da empresa.

### Mensagens agendadas

![Mensagens agendadas](../screenshots/barra-lateral/mensagens-agendadas.png)

**Para que serve:** agendar uma mensagem para um contato (lembrete de horário, cobrança, retorno).
Escolha o contato, o canal, a data e a hora. O servidor envia no horário e a conversa aparece em
Atendimentos. As abas mostram as próximas, as enviadas, as que falharam (com o motivo) e as canceladas.

- **Agendar pela conversa** (menu ⋮ › **Agendar mensagem**) ou **pelo card do CRM** (botão de relógio ao
  passar o mouse), com atalhos de data: em 1 hora, amanhã às 9h, em 3 dias, próxima segunda, em 30 dias.
- Em vez de texto, agende um **fluxo do robô**: no horário, o fluxo começa na conversa do contato.
- O card do CRM mostra o agendamento: azul (agendada), laranja (falhou) ou cinza (enviada).
- No painel: busca, filtro por canal, **Cancelar selecionadas** e **Reagendar**.

| | |
|---|---|
| ![Agendar pela conversa](../screenshots/agendadas/conversa.png) | ![Indicador no CRM](../screenshots/agendadas/crm.png) |
| ![Painel](../screenshots/agendadas/painel.png) |  |

| | |
|---|---|
| ![Todas](../screenshots/abas/mensagens-agendadas--todas.png) | ![Enviadas](../screenshots/abas/mensagens-agendadas--enviadas.png) |
| ![Falhas](../screenshots/abas/mensagens-agendadas--falhas.png) |  |

**Quem vê:** todos da empresa.

### Modelos do WhatsApp

![Modelos](../screenshots/barra-lateral/templates-whatsapp.png)

**Para que serve:** criar e consultar os modelos aprovados pela Meta (WhatsApp oficial) e pela Twilio,
usados para iniciar conversas fora da janela de 24 horas.

### Custos do WhatsApp oficial

![Custos do WhatsApp oficial](../screenshots/barra-lateral/custos-do-whatsapp.png)

**Para que serve:** quanto a Meta cobra por número do WhatsApp oficial no mês, antes da fatura chegar.

- **Respostas grátis no mês:** quantas das 1.000 respostas de atendimento (janela de 24 h) já foram usadas.
- **Mensagens cobradas** e **Gasto do mês**, estimados pela tabela de preços do número. O botão
  **Buscar custo real na Meta** troca a estimativa pelo valor informado pela Meta (o sistema também busca
  sozinho a cada 3 horas).
- **Limite de gastos** do mês, com aviso por e-mail em 80% e 100% e a opção de pausar os disparos com
  modelo quando o limite é atingido.
- **Por categoria:** atendimento, marketing, utilidade e autenticação, com preço e valor estimado.

Os outros canais não têm cobrança por mensagem. Guia completo em
[custos do WhatsApp oficial](../canais/custos-whatsapp-oficial.md).

**Quem vê:** administrador da empresa.

### WhatsApp Flows

![WhatsApp Flows](../screenshots/barra-lateral/whatsapp-flows.png)

**Para que serve:** formulários que o cliente preenche dentro do WhatsApp oficial (agendamento,
cadastro, pesquisa, orçamento).

- **Novo Flow:** monte as telas e os campos (texto, lista, opções, data, aceite) com a prévia do celular
  ao lado. O sistema gera o Flow, envia para a Meta e mostra os avisos de validação.
- **Situação:** um Flow em **Rascunho** já pode ser enviado para teste; para os clientes, **publique**.
  Um Flow publicado não pode ser editado: use **Duplicar**.
- **Respostas:** o número na coluna abre o que cada cliente preencheu. As respostas também chegam na
  conversa.
- **Enviar:** no atendimento (botão Flow) ou no chatbot, dentro da janela de 24 h. Para disparos e para
  quem está fora da janela, o ícone de megafone cria um modelo com o botão do Flow.
- **Importar da Meta** traz os Flows criados direto no gerenciador da Meta.

Guia completo em [WhatsApp Flows](../canais/whatsapp-flows.md).

**Quem vê:** administrador da empresa.

### Tarefas

![Tarefas](../screenshots/barra-lateral/tarefas.png)

**Para que serve:** retornos e pendências da equipe ("ligar para o cliente amanhã às 10h").

- **Nova tarefa:** título, descrição, prazo, prioridade (baixa, média, alta), responsável e contato.
- **Abas:** Abertas, Atrasadas (com o número de atrasadas) e Concluídas. As abertas aparecem agrupadas
  em Atrasadas, Hoje, Próximas e Sem prazo.
- **Filtro:** Minhas tarefas, Todas ou de um atendente (Todas e por atendente só para administradores
  e supervisores). A busca procura no título, na descrição e no contato.
- **Concluir:** clique no círculo ao lado da tarefa; clicar de novo reabre.
- **Lembrete:** na hora do prazo o responsável recebe um aviso no canto da tela (e uma notificação do
  navegador, se tiver permitido), com o botão **Ver**. Mudar o prazo faz o lembrete valer de novo.
- **Na conversa:** o cartão **Tarefas** na lateral do atendimento mostra as tarefas abertas do contato
  e cria uma nova já ligada à conversa e ao contato ("Retornar para ...").
- **No CRM:** ao abrir um lead, o bloco **Lembretes** mostra e cria as tarefas do lead e do contato; o
  cartão do funil mostra quantos lembretes há e o próximo prazo (em vermelho quando atrasado).

| | |
|---|---|
| ![Atrasadas](../screenshots/abas/tarefas--atrasadas.png) | ![Concluídas](../screenshots/abas/tarefas--concluidas.png) |

### Agenda

![Agenda](../screenshots/barra-lateral/agenda.png)

**Para que serve:** compromissos com contatos e atendentes, por dia, semana ou mês.

### Avaliações

![Avaliações](../screenshots/barra-lateral/avaliacoes.png)

**Para que serve:** a nota que o cliente dá ao fim do atendimento (CSAT) e o ranking dos atendentes.

- **Ranking de agentes:** média, distribuição das notas e top 5.
- **Relatório de CSAT:** % de clientes satisfeitos no período (7, 30, 90 dias ou 12 meses), média de 0 a 5,
  respostas, taxa de resposta (pesquisas respondidas ÷ enviadas), CSAT de cada um dos últimos 12 meses,
  tabelas por equipe, por atendente e por canal, e os últimos comentários.
  Satisfeito = nota máxima nas carinhas, 4 ou 5 nos estilos de cinco níveis, 9 ou 10 na nota de 0 a 10.
- **Painel:** notas por dia e as avaliações recentes com o comentário do cliente (era o "Dashboard de Avaliações").

![Relatório de CSAT](../screenshots/avaliacoes/csat-relatorio.png)

![CSAT por equipe, atendente e canal](../screenshots/avaliacoes/csat-relatorio-equipes.png)

![Painel de avaliações](../screenshots/abas/avaliacoes--painel.png)

**Pesquisa de satisfação (Configurações da empresa › Avaliações):**

- **Estilo da nota:** carinhas (Ruim, Regular, Ótimo), emojis (5 níveis), estrelas (1 a 5) ou nota de 0 a 10.
  No WhatsApp oficial a pergunta vai com botões (3 níveis) ou lista (5 níveis); nos outros canais, com opções numeradas.
  O cliente responde tocando na opção ou mandando o número.
- **Quando enviar:** sempre que o atendimento é encerrado, ou **somente se um atendente respondeu o cliente**
  (não pesquisa quem só falou com o chatbot ou com a IA).
- **Pedir comentário depois da nota:** o cliente escreve o motivo (ou responde "não"); o comentário vai para o relatório.
- **Pesquisas por canal e equipe:** até 20 pesquisas próprias, cada uma com canais, equipes, estilo, pergunta e
  agradecimento. Vale a mais específica (canal e equipe marcados, depois só um deles); sem nenhuma, vale a configuração geral.

| | |
|---|---|
| ![Configuração da pesquisa](../screenshots/avaliacoes/csat-config.png) | ![Pesquisa por equipe](../screenshots/avaliacoes/csat-pesquisa.png) |

### Central de suporte

![Central de suporte](../screenshots/barra-lateral/central-de-suporte.png)

**Para que serve:** a empresa fala com o administrador do sistema; tutoriais e perguntas frequentes.

- **Tutoriais do sistema:** cada tela tem um tutorial em texto, com imagens, e o mesmo tutorial em
  vídeo gravado no próprio sistema, com legendas em português. Busque pelo nome da função ou filtre
  por categoria. Cada pessoa vê só os tutoriais das telas a que tem acesso.
- **Botão "?" na barra de cima:** abre o tutorial da tela em que você está, sem sair dela.
- **Vídeos e links:** materiais extras cadastrados pelo administrador do sistema.

Os tutoriais ficam em `docs/tutoriais/` e vêm com toda instalação. Para quem mantém o sistema: o CI
falha se uma tela nova ficar sem tutorial (`node docs/ferramentas/verificar-tutoriais.cjs`), e os
vídeos são regravados com `BANCO_DEMO=1 node docs/ferramentas/gravar-tutoriais.cjs` (nunca em
produção: recria o banco de demonstração). Cada tutorial tem os botões **Baixar vídeo** e **Baixar
legenda**; para publicar no YouTube com a legenda na imagem, use
`node docs/ferramentas/videos-youtube.cjs <pasta>`.

### Central de ajuda

![Central de ajuda](../screenshots/empresa/central-de-ajuda.png)

**Para que serve:** perguntas frequentes e tutoriais da empresa para os clientes dela, numa página
pública. Menu **Administração › Central de ajuda** (administrador da empresa).

- **Página pública:** ative a chave, defina o título e use **Copiar** ou **Abrir** para pegar o
  endereço (`/ajuda/<empresa>`). Desativada, a página responde "não encontrada".
- **Artigos:** título, endereço (gerado do título), categoria, ordem, resumo e texto. O texto aceita
  formatação simples: `## Título`, `**negrito**`, `*itálico*`, listas com `-` ou `1.`, links
  `[texto](https://...)`, imagens `![](https://...)` e citações com `>`. A aba **Visualizar** mostra
  como vai ficar. Código HTML é exibido como texto, nunca executado.
- **Publicado:** só artigos publicados aparecem na página pública; rascunhos ficam só aqui.
- **Na página pública:** busca, artigos agrupados por categoria, artigos relacionados, contagem de
  visualizações e o botão para falar no WhatsApp da empresa (quando cadastrado).

![Central de ajuda pública](../screenshots/publico/central-de-ajuda.png)

---

## Empresa

### Configurações da empresa

![Configurações da empresa](../screenshots/empresa/configuracoes-da-empresa.png)

**Para que serve:** dados da empresa, assinatura do atendente nas mensagens, usuários, avaliações,
fiscal e pagamentos do PDV. Logotipo, cores e domínio ficam em **Marca Branca** (o botão leva até lá) e
as faturas no menu **Faturas**.

| | |
|---|---|
| ![Usuários](../screenshots/abas/configuracoes-da-empresa--usuarios.png) | ![Avaliações](../screenshots/abas/configuracoes-da-empresa--avaliacoes.png) |
| ![Fiscal](../screenshots/abas/configuracoes-da-empresa--fiscal.png) | ![Pagamentos do PDV](../screenshots/abas/configuracoes-da-empresa--pagamentos-pdv.png) |

Na aba geral ficam também o **tempo de segurança no envio**, **juntar mensagens seguidas** e
**transcrever áudios recebidos**:

![Tempo de segurança e transcrição](../screenshots/atendimento/tempo-de-seguranca-e-transcricao.png)

**Quem vê:** administrador da empresa.

### Faturas da empresa

![Faturas da empresa](../screenshots/empresa/faturas-da-empresa.png)

**Para que serve:** as faturas do plano da empresa, com pagamento por Pix, boleto ou cartão, ou envio de
comprovante quando o pagamento é manual.

**Pix Automático:** com o Asaas ativo, o administrador ativa no quadro **Pix Automático**: paga a
fatura aberta por um QR Code e autoriza no app do banco. As próximas renovações são pagas sozinhas.
Dá para cancelar no mesmo quadro. Detalhes em [Pix Automático](../pagamentos/pix-automatico.md).

### Assinatura vencida

| Administrador da empresa | Funcionário |
|---|---|
| ![Assinatura vencida, admin](../screenshots/empresa/assinatura-vencida-admin.png) | ![Assinatura vencida, funcionário](../screenshots/empresa/assinatura-vencida-funcionario.png) |

**Como funciona:**

- Alguns dias antes do vencimento (5, por padrão) o sistema gera sozinho a fatura de renovação do plano.
- Passado o vencimento (mais a tolerância, se houver) sem pagamento, o administrador e os funcionários
  da empresa deixam de acessar as telas. Ao entrar, veem só a tela de pagamento.
- **Os canais não são desconectados.** WhatsApp, Instagram, Telegram e os demais continuam recebendo
  mensagens, que ficam gravadas. Ao pagar, tudo volta como estava, sem ler QR Code de novo.
- O administrador paga ali mesmo (Pix, boleto, cartão ou comprovante). Sem plano definido, ele escolhe
  o plano e a fatura é gerada na hora. O funcionário vê um aviso para falar com o administrador.
- O comprovante enviado aparece como "em análise" até o Super Admin aprovar. O pagamento confirmado
  libera o acesso de toda a equipe na hora.
- Os prazos ficam em **Configurações do sistema > Geral > Sistema**.

### Chatbot com IA

![Chatbot com IA](../screenshots/barra-lateral/chatbot-com-ia.png)

**Para que serve:** o robô que responde antes do atendente.

- Provedor e modelo de IA (OpenAI, Gemini, Claude, Grok, DeepSeek, Mistral, Cohere, Groq) com a chave
  da própria empresa; se um falhar, o próximo com chave responde.
- Intenções, base de conhecimento (perguntas e documentos) e quando transferir para um atendente.
- **Base de conhecimento › Enviar arquivo:** PDF, Word (.docx), TXT, Excel (.xlsx) e CSV, até 8 MB, com
  categoria. Texto vira consulta da IA; planilhas viram **tabelas** (a primeira linha são os títulos) e a IA
  recebe só os trechos e as linhas ligados ao que o cliente escreveu. PDF escaneado (só imagem) não tem texto:
  copie o conteúdo num documento.

| | |
|---|---|
| ![Provedores de IA](../screenshots/abas/chatbot-com-ia--provedores-de-ia.png) | ![Intenções](../screenshots/abas/chatbot-com-ia--intencoes.png) |
| ![Base de conhecimento](../screenshots/abas/chatbot-com-ia--base-de-conhecimento.png) | ![Assistente de mensagens](../screenshots/abas/chatbot-com-ia--assistente-de-mensagens.png) |

---

### Agentes de IA

![Agentes de IA](../screenshots/barra-lateral/agentes-de-ia.png)

**Para que serve:** robôs que conversam com o cliente pelos canais, usando a base de conhecimento, e
passam a conversa para um atendente quando preciso.

- **Novo agente:** nome, instruções (o que a empresa faz e como falar), canais, fila de passagem e o
  máximo de respostas por conversa. O chat **Testar conversa** ao lado simula o cliente sem enviar nada.
- **Quando responde:** num canal sem menu, o primeiro agente ativo do canal responde os atendimentos sem
  atendente. Num canal com menu, responde depois que o cliente escolhe a opção **Encaminhar para o chatbot**.
- **Quando passa para um atendente:** o cliente pede (palavras como "atendente"), a IA não sabe
  responder, o limite de respostas acaba ou o provedor de IA falha. No atendimento, o botão de IA devolve
  a conversa para o agente.
- O aviso **Nenhuma chave de IA** aparece enquanto a empresa não cadastrar a chave de um provedor em
  **Chatbot › Provedores de IA**.
- **Equipe de agentes:** no **Papel**, escolha **Supervisor** e marque os agentes da equipe. O supervisor
  entende o que o cliente quer e passa para o agente certo, pela **Descrição** de cada um. Sem certeza, ele
  faz uma pergunta ao cliente.
- **Tom e tamanho da resposta:** simpático, formal ou direto; resposta curta, média ou completa.
  **Quebrar textos longos** manda um parágrafo por mensagem.
- **Habilidades:** pôr e tirar etiquetas, transferir para uma fila, passar para outro agente, concluir o
  atendimento, criar e mover card no CRM, alterar e ler os dados do contato, inscrever em sequência. Em cada
  uma dá para escrever **quando usar** e escolher as filas, etapas ou sequências liberadas. Também:
  **iniciar fluxo do robô**, **chamar API** (consulta um sistema da empresa e responde com o resultado) e
  **consultar servidor MCP**.
- **Follow-up quando o cliente some:** a IA retoma a conversa depois do tempo escolhido, até o número de
  tentativas, e depois manda a mensagem final (pode concluir o atendimento).
- **Modo silencioso:** o agente só usa as habilidades (por exemplo, etiquetar o interesse do cliente) e não
  responde. O atendimento segue normal.
- **Categorias da base:** em "Usar a base de conhecimento", marque as categorias que o agente usa (nenhuma
  marcada = toda a base).
- **Histórico da IA:** tudo o que os agentes fizeram (respostas, habilidades, passagens, ações bloqueadas
  e erros), com link para a conversa.

| | |
|---|---|
| ![Habilidades do agente](../screenshots/ia/habilidades.png) | ![Supervisor e equipe](../screenshots/ia/supervisor.png) |
| ![Equipe de agentes](../screenshots/ia/equipe.png) | ![Histórico da IA](../screenshots/ia/historico.png) |
| ![Follow-up](../screenshots/ia/follow-up.png) | ![Chamar API e servidor MCP](../screenshots/ia/api-mcp.png) |

Guia completo em [agentes de IA](../ia/agentes-de-ia.md).

**Quem vê:** administrador da empresa e super admin.

---

### Fluxos do robô

![Fluxos do robô](../screenshots/fluxos/variacoes.png)

**Para que serve:** desenhar a conversa do robô em blocos (mensagem, pergunta, menu, condição, fila, IA,
CRM, sequência, webhook...).

- **Gatilhos:** todo atendimento novo, palavra (inteira ou no meio da frase), atendimento vindo de anúncio
  do Facebook ou do Instagram (todos ou só os anúncios escolhidos) e atendimento fora do horário, que
  substitui o aviso padrão da conexão.
- **Variações da mensagem:** cada envio sorteia um texto entre a mensagem e as variações; o botão
  **Gerar 5 com IA** escreve as variações.
- **Copiar e colar blocos** entre fluxos (Ctrl+C e Ctrl+V), duplicar, exportar e importar.
- **Testar:** conversa com o fluxo como se fosse o cliente, sem enviar nem gravar nada.
- **Menu com opções de outro sistema** (lista em JSON) e bloco **Modelo do WhatsApp**, com
  **Novo modelo** para criar e mandar para aprovação sem sair do fluxo.
- Guia completo: [docs/fluxos/fluxos-do-robo.md](../fluxos/fluxos-do-robo.md).

**Quem vê:** administrador da empresa e super admin.

---

### Assistente de configuração

**Para que serve:** configurar o sistema conversando. Escreva o que quer, por exemplo "monte o atendimento
da minha loja de roupas com filas, etapas do CRM e respostas rápidas". A IA da empresa monta um plano.

- **Plano:** cada ação aparece com uma caixa de marcar. Desmarque o que não quiser e clique em
  **Aplicar selecionadas**. Nada muda antes disso.
- **O que ele cria:** filas, etapas e negócios do CRM, respostas rápidas, base de conhecimento, intenções e
  mensagens do chatbot, agentes de IA (criados desligados), campos e contatos, produtos e tarefas. Ele também
  encontra contatos e negócios.
- **Não apaga nada** e não repete o que já existe. Cada aplicação fica nos Logs de auditoria.
- Usa a chave de IA da empresa (**Chatbot › Provedores de IA**), de qualquer provedor cadastrado.

Guia completo em [assistente de configuração](../ia/assistente-de-configuracao.md).

**Quem vê:** administrador da empresa e super admin.

---

### Revenda: parceiros e clientes

**Para que serve:** uma empresa **parceira** revende o sistema com a marca dela. O super admin cuida dos
parceiros em **Empresas e revenda › Revenda**: **Nova empresa parceira** (empresa, limite de clientes e taxa da
plataforma), editar, desligar e **Abrir painel**, que mostra os clientes, planos, faturas e a carteira do
parceiro, com o ajuste manual de saldo.

![Revenda no super admin](../screenshots/barra-lateral/revenda.png)

O administrador do parceiro ganha **Revenda › Meus clientes**:

- **Novo cliente:** cria a empresa-cliente e o responsável dela, já com a marca do parceiro.
- **Entrar:** abre o sistema dentro do cliente. A faixa amarela no topo tem **Voltar para minha empresa**.
- **Suspender / Reativar:** bloqueia ou libera o uso do cliente.
- **Aplicar minha marca:** copia logo, cores e tela de login do parceiro para um cliente ou para todos.
- **Planos e preços:** o parceiro cria os planos que vende. No botão **Plano** do cliente ele escolhe o plano
  e os dias de teste grátis.
- **Faturas:** saem sozinhas, e o cliente paga pelo gateway do parceiro (cadastrado em Configurações ›
  Pagamentos PDV) ou pela divisão automática no gateway da plataforma. O botão **Recebi** dá baixa manual.
- **Carteira:** quando o parceiro usa o próprio gateway, a taxa da plataforma sai de um saldo pré-pago,
  recarregado por Pix, boleto ou cartão.

Guia completo em [revenda](../revenda/parceiros-e-clientes.md).

**Quem vê:** administrador de uma empresa parceira. O super admin liga o parceiro.

## Integrações

### N8N

![N8N](../screenshots/barra-lateral/integracao-n8n.png)

**Para que serve:** enviar eventos (mensagem recebida, ticket criado...) para fluxos do N8N e receber
ações dele. A aba **Documentação** traz os eventos e exemplos.

![Documentação do N8N](../screenshots/abas/integracao-n8n--documentacao.png)

### Typebot

![Typebot](../screenshots/barra-lateral/typebot.png)

**Para que serve:** usar um fluxo do Typebot como chatbot de um canal.

| | |
|---|---|
| ![Canais](../screenshots/abas/typebot--canais.png) | ![Aparência](../screenshots/abas/typebot--aparencia.png) |
| ![Embed](../screenshots/abas/typebot--embed.png) | ![Documentação](../screenshots/abas/typebot--documentacao.png) |

### API e tokens

![API e tokens](../screenshots/barra-lateral/api-e-tokens.png)

**Para que serve:** integrar o OmniFlow com o site, o ERP, o N8N ou o Make.

- **Criar token:** dê um nome; o token aparece uma única vez. **Revogar** desliga na hora.
- Endereço: `https://SEU-DOMINIO/api/v1`, com o cabeçalho `Authorization: Bearer SEU_TOKEN`.
- **Testar a API:** cole um token, confira os canais e envie uma mensagem de teste; a tela mostra o código
  HTTP, o tempo e a resposta, e o botão **Ver status do envio** consulta `/mensagens/{id}`.

| Método | Endereço | O que faz |
|---|---|---|
| GET | `/canais` | Canais da empresa |
| POST | `/mensagens` | Envia mensagem: `to` (telefone com DDI ou e-mail), `message`, `media_url`, `media_type`, `channel_id`, `name` |
| GET | `/mensagens/{id}` | Status do envio (`sending`, `sent`, `failed`) |
| GET | `/contatos?busca=&pagina=` | Lista e busca contatos |
| POST | `/contatos` | Cria ou atualiza contato: `name`, `phone` ou `email`, `tags` |
| GET | `/tickets?status=open` | Lista tickets |
| PATCH | `/tickets/{id}` | Muda o status, ex.: `{"status": "closed"}` |
| GET | `/sequencias` | Lista as sequências (Disparos › Sequências) |
| POST | `/sequencias/{id}/inscrever` | Inscreve um contato: `{"contact_id": "..."}` ou `{"to": "5511999999999", "name": "Maria"}` (cria o contato se não existir) |
| POST | `/login-link` | Login integrado: `{"email": "...", "redirect": "/tickets"}` devolve um link de uso único, válido por 2 minutos, para a pessoa entrar sem senha (só com token que tenha **Login integrado** ligado) |
| POST | `/empresas` | Só para revenda: cria um cliente com `name`, `admin_name`, `admin_email`, `admin_password`, `whatsapp`, `plan_id` e `trial_days` |

```bash
curl -X POST https://SEU-DOMINIO/api/v1/mensagens \
  -H "Authorization: Bearer SEU_TOKEN" -H "Content-Type: application/json" \
  -d '{"to": "5511999998888", "message": "Olá! Seu pedido saiu para entrega."}'
```

Limite de 120 chamadas por minuto por token. Erros voltam com `error` e o código HTTP 401, 404 ou 422.

![Token com IPs e login integrado](../screenshots/integracoes/token-lista.png)

- **IPs autorizados:** um IP ou faixa (ex.: `200.150.20.0/24`) por linha. O token só funciona a partir
  desses endereços; de outro IP a API responde 403. Vazio aceita qualquer IP. **Ajustar** muda os IPs
  e o login integrado de um token que já existe.
- **Login integrado:** o seu sistema chama `POST /login-link` e manda a pessoa para o link devolvido; ela
  entra no OmniFlow já na tela escolhida. O link vale uma vez só, por 2 minutos. Não vale para o
  administrador do sistema nem para quem usa verificação em duas etapas.

#### Ações e menus personalizados

| Cadastro | Na conversa | No menu lateral |
|---|---|---|
| ![Ações e menus](../screenshots/integracoes/acoes-lista.png) | ![Ação aberta na conversa](../screenshots/integracoes/conversa-acao-painel.png) | ![Item no menu](../screenshots/integracoes/menu-acao.png) |

Botões que abrem uma tela do sistema da empresa (ERP, loja, financeiro) sem sair do OmniFlow.

- **Nova ação:** nome do botão, endereço, onde aparece (**Na conversa**, no botão de raio **Ações** do
  topo da conversa, ou **No menu lateral**, no grupo **Seus sistemas**), como abre (dentro do OmniFlow ou
  em nova aba) e quem vê (administrador, supervisor, atendente; vazio = todos). Até 30 ações.
- O endereço abre com `?omniflow_token=...` no fim: um JWT (HS256) assinado com o **segredo da
  assinatura**, válido por 5 minutos, com a empresa, a pessoa, o atendimento e o contato da conversa.
  O seu sistema confere a assinatura com o segredo e já abre o cliente certo.
- **Gerar outro** troca o segredo; o anterior para de valer na hora.

**Quem vê:** administrador da empresa.

### Webhooks

| Painel | Configuração |
|---|---|
| ![Webhooks](../screenshots/barra-lateral/webhooks-dashboard.png) | ![Configurar webhooks](../screenshots/barra-lateral/config-webhooks.png) |

**Para que serve:** o registro de tudo que os canais e os meios de pagamento enviaram ao sistema, com
reprocessamento, e os endereços para cadastrar em cada provedor.

**Configurar webhooks** (Integrações › Configurar webhooks, também para o administrador da empresa):
o OmniFlow avisa o seu sistema quando algo acontece. Além de conversa aberta/encerrada e mensagem, há
os eventos **card criado**, **card mudou de etapa**, **card ganho/perdido**, **nota interna**,
**etiquetas do contato alteradas** e **modelo de mensagem criado**. Em **Filtros**, marque canais e
filas para receber só o que interessa; eventos sem canal (ex.: card do CRM) passam sempre.

### Chat do site

![Chat do site](../screenshots/barra-lateral/webchat-setup.png)

**Para que serve:** o balão de conversa para o site da empresa. Escolha cor, posição, mensagens e o
formulário inicial (títulos e texto, nome sempre, e-mail e WhatsApp como não pedir, opcional ou
obrigatório) e copie o código para o site. As conversas chegam em Atendimentos.

---

## Relatórios

### Análises e relatórios

<a id="analytics"></a><a id="relatórios-de-agentes"></a><a id="exportar-relatórios"></a>

![Análises e relatórios](../screenshots/barra-lateral/analises-e-relatorios.png)

**Para que serve:** uma tela só, com abas, para o que antes ficava em três itens do menu.

- **Volume, Canais e Horários:** volume por canal, fila, hora e dia, tempo de resposta e evolução no
  período (dependem do módulo Analytics do plano).
- **Agentes:** tickets atendidos, fechados, tempo médio de resolução e satisfação por atendente
  (era "Relatórios de agentes").
- **Desempenho:** tempo até a primeira resposta do atendente e duração dos atendimentos pela **mediana**
  (metade foi mais rápida que o número; um atendimento esquecido aberto não distorce, como acontece com a média),
  **capacidade** (novos x encerrados por dia: o saldo positivo mostra que a fila está crescendo), CSAT e
  **qualidade por equipe e por atendente** (atendimentos, encerrados, medianas e CSAT).
- **WhatsApp oficial:** mensagens contadas pela Meta, quantas foram cobradas e o custo estimado
  (pelos preços de Canais › Custos do WhatsApp), por **categoria**, **número**, **equipe** e **autor**
  (o atendente que mandou, ou "Automático" para disparos, chatbot e IA).
- **Anúncios:** de onde vieram as conversas e os cards do CRM (anúncio do Meta, Google Ads, site, indicação),
  por **campanha** e por **anúncio**, com **investimento**, cliques, **custo por conversa**, **custo por card (CPL)**,
  vendas (valor dos cards ganhos) e **retorno (ROAS)**. Filtre por plataforma. Em **Contas de anúncio**, o
  administrador conecta o **Meta Ads** (ID da conta act_… e token com ads_read) e o **Google Ads** (ID do cliente,
  token de desenvolvedor e OAuth); o investimento dos últimos 30 dias é trazido na hora e a cada 3 horas. Os tokens
  ficam criptografados e não voltam para a tela. Sem conta conectada, o relatório mostra as conversas e os cards por
  anúncio, sem o investimento.
- **Exportar:** baixar tickets, mensagens, contatos e avaliações em PDF, CSV ou Excel (era "Exportar relatórios").
- **Ações em massa (só administrador):** na aba Exportar, filtre por situação, fila, conexão e
  período. **Contar atendimentos** mostra quantos são, **Exportar mensagens (.zip)** baixa um arquivo de
  texto por atendimento (até 500) e **Encerrar atendimentos** fecha todos de uma vez (até 5.000), sem
  despedida e sem pesquisa. Para encerrar, o sistema manda um código de 6 dígitos ao e-mail do
  administrador (vale 10 minutos).

![Ações em massa](../screenshots/atendimento/acoes-em-massa.png)

| | |
|---|---|
| ![Canais](../screenshots/abas/analises-e-relatorios--canais.png) | ![Horários](../screenshots/abas/analises-e-relatorios--horarios.png) |
| ![Agentes](../screenshots/abas/analises-e-relatorios--agentes.png) | ![Exportar](../screenshots/abas/analises-e-relatorios--exportar.png) |
| ![Desempenho](../screenshots/relatorios/desempenho.png) | ![Qualidade por equipe e atendente](../screenshots/relatorios/desempenho-qualidade.png) |
| ![Consumo do WhatsApp oficial](../screenshots/relatorios/consumo-oficial.png) | ![Contatos únicos por mês (super admin)](../screenshots/relatorios/contatos-unicos.png) |
| ![Anúncios: campanhas](../screenshots/anuncios/anuncios.png) | ![Anúncios: por anúncio](../screenshots/anuncios/anuncios-por-anuncio.png) |
| ![Contas de anúncio](../screenshots/anuncios/contas-de-anuncio.png) | ![Conectar o Google Ads](../screenshots/anuncios/conectar-google.png) |

**Origem do anúncio:** quem chega pelo clique de um anúncio do Facebook/Instagram para o WhatsApp, ou pelo chat
do site com UTM (utm_source, utm_campaign, gclid, fbclid…), fica com a **origem** guardada na conversa, no contato
(a primeira origem) e no card do CRM. Uma conversa nova do mesmo contato em até 30 dias herda a origem. Na conversa,
o painel do contato mostra a linha **Origem** (passe o mouse para ver plataforma, campanha e anúncio).

![Origem na conversa](../screenshots/anuncios/conversa-origem.png)

O CSAT do alto da tela usa o mesmo cálculo do **Relatório de CSAT** (% de clientes satisfeitos).
No painel do **super admin**, a aba **Relatórios** mostra os **contatos únicos por mês** de cada empresa
(contatos diferentes atendidos no mês, nos últimos 6 meses).

### Relatórios financeiros e fiscais

| Financeiro | Fiscal |
|---|---|
| ![Receita por mês e gateway](../screenshots/abas/receita--por-mes-e-gateway.png) | ![Relatórios fiscais](../screenshots/barra-lateral/relatorios-fiscais.png) |

---

## Administração do sistema

Itens do super admin. Logo abaixo do Painel ficam os grupos da plataforma: **Empresas e revenda**
(empresas, Revenda, usuários), **Visão de todas as empresas** (tickets, canais, CRM, produtos e ordens de
serviço de todos os clientes), **Cobrança da plataforma** (receita, faturas, comprovantes, gateways),
**Aparência e site** (Marca Branca, temas, página inicial) e **Servidor** (Configurações do sistema, API
WhatsApp BOB, Evolution Go, domínios, saúde, backup, atualização, auditoria). Depois vêm os mesmos grupos que
o administrador de uma empresa vê, para a empresa do próprio super admin: lá, **Administração ›
Configurações da empresa** leva ao atendimento, perfis de acesso, feriados, Sua marca e fiscal. Cada tela
aparece uma vez só no menu. A busca da barra de cima (Ctrl+K) acha qualquer tela do menu pelo nome.

### Empresas, usuários e visões gerais

| | |
|---|---|
| ![Empresas](../screenshots/barra-lateral/todas-empresas.png) | ![Usuários](../screenshots/barra-lateral/todos-usuarios.png) |
| ![Todos os canais](../screenshots/barra-lateral/todos-canais.png) | ![Todos os tickets](../screenshots/barra-lateral/todos-tickets.png) |
| ![Todos os leads](../screenshots/barra-lateral/todos-leads-crm.png) | ![Todas as ordens de serviço](../screenshots/barra-lateral/todas-ordens-de-servico.png) |

- **Empresas:** criar, editar, plano, vencimento, limite de usuários, módulos e bloqueio. Ao abrir uma
  empresa aparecem os usuários dela e **Funcionalidades desta empresa**, para ligar ou desligar módulos só
  para ela, por cima do plano.
- **Boas-vindas:** ao criar a empresa, o administrador dela recebe as credenciais de acesso por WhatsApp (pelo
  número do super admin, pela API WhatsApp BOB) e por e-mail. Os textos, o canal que envia e o liga/desliga ficam
  em Configurações › Boas-vindas; as marcas `{nome}`, `{empresa}`, `{email}`, `{senha}`, `{link}`, `{vencimento}` e
  `{sistema}` são trocadas pelos dados da empresa. Sem canal de WhatsApp vai só o e-mail, e sem SMTP vai só o
  WhatsApp; nada disso impede o cadastro.
- **Usuários:** criar, mudar perfil e empresa, desativar.
- As visões gerais mostram canais, tickets, leads, ordens e produtos de todas as empresas.

### Pagamentos e faturas

| | |
|---|---|
| ![Pagamentos](../screenshots/barra-lateral/pagamentos.png) | ![Faturas](../screenshots/barra-lateral/todas-faturas.png) |
| ![Comprovantes](../screenshots/barra-lateral/comprovantes.png) | ![Receita](../screenshots/barra-lateral/receita.png) |

- **Pagamentos:** os gateways (Asaas, Mercado Pago, Stripe, PayPal, PagBank, Efí, Pagar.me, Cakto,
  Cryptomus ou manual) com as chaves criptografadas no banco.
- **Faturas e comprovantes:** cobranças das empresas; o comprovante do pagamento manual é aprovado
  aqui e a assinatura renova sozinha.
- **Receita e Faturamento:** totais, últimos 7 dias, **receita por mês e por gateway** (com período e
  exportação em CSV, era "Relatórios Financeiros") e pagamentos recentes.

| | |
|---|---|
| ![Planos](../screenshots/abas/pagamentos--planos.png) | ![Cobranças](../screenshots/abas/pagamentos--cobrancas.png) |
| ![Pagamentos recentes](../screenshots/abas/receita--pagamentos-recentes.png) |  |

### Configurações do sistema

![Configurações do sistema](../screenshots/barra-lateral/configuracoes-do-sistema.png)

- **Geral:** modo manutenção, dias de teste das empresas novas, dias antes do vencimento para gerar a
  fatura de renovação e tolerância após o vencimento.
- **Autenticação:** cadastro pelo site, confirmação de e-mail e tempo de sessão.
- **E-mail (SMTP):** servidor de e-mail usado no "Esqueceu a senha?", nos avisos de cobrança e nos
  convites. Escolha o provedor (Gmail, Outlook, Hostinger, Zoho, SendGrid, Amazon SES, Brevo, cPanel),
  preencha usuário e senha, salve e use **Enviar teste**. A senha fica criptografada.
- As chaves dos gateways de pagamento ficam em **Pagamentos › Gateways** (a antiga aba "Integrações"
  daqui guardava chaves que o sistema não usava e foi retirada).
- Tudo é gravado no servidor e vale para todas as empresas.

### Marca branca, página inicial e temas

| | |
|---|---|
| ![Marca branca](../screenshots/barra-lateral/marca-branca.png) | ![Página inicial](../screenshots/barra-lateral/landing-page.png) |
| ![Temas](../screenshots/barra-lateral/temas-globais.png) | ![Página inicial pública](../screenshots/02-pagina-inicial.png) |

**Marca branca** troca nome, logo, cores, fonte, favicon, tela de login, e-mails e domínio de cada empresa:

| | |
|---|---|
| ![Cores](../screenshots/abas/marca-branca--cores.png) | ![Fonte](../screenshots/abas/marca-branca--fonte.png) |
| ![Favicon](../screenshots/abas/marca-branca--favicon.png) | ![Login](../screenshots/abas/marca-branca--login.png) |
| ![E-mail](../screenshots/abas/marca-branca--e-mail.png) | ![Domínio](../screenshots/abas/marca-branca--dominio.png) |
| ![Página inicial](../screenshots/abas/marca-branca--landing.png) |  |

O **Editor da página inicial** monta a página pública do sistema por blocos:

| | |
|---|---|
| ![Banners](../screenshots/abas/landing-page--banners.png) | ![Recursos](../screenshots/abas/landing-page--recursos.png) |
| ![Benefícios](../screenshots/abas/landing-page--beneficios.png) | ![Depoimentos](../screenshots/abas/landing-page--depoimentos.png) |
| ![Chamada para ação](../screenshots/abas/landing-page--cta.png) | ![Links](../screenshots/abas/landing-page--links.png) |
| ![Suporte](../screenshots/abas/landing-page--suporte.png) | ![Estilo](../screenshots/abas/landing-page--estilo.png) |
| ![SEO](../screenshots/abas/landing-page--seo.png) |  |

### Evolution Go

![Evolution Go](../screenshots/barra-lateral/evolution-go.png)

**Para que serve:** o servidor de WhatsApp instalado junto: estado, licença, instâncias e manutenção.
Guia completo em [docs/evolution-go](../evolution-go/README.md).

- **Abrir painel da Evolution Go:** abre o Manager da Evolution Go já logado, numa aba nova, sem digitar
  URL nem chave. A chave global fica no servidor e nunca vai para o navegador.
- **Atualizar a Evolution Go:** escolha a versão testada com o OmniFlow ou a última oficial. Quem
  executa é o agente de atualização do servidor (veja abaixo); a tela mostra o andamento.
- Cada empresa pode ter vários números: em **Canais → Novo canal → WhatsApp (Evolution Go)**.

### API WhatsApp BOB

![API WhatsApp BOB](../screenshots/barra-lateral/api-whatsapp-bob.png)

**Para que serve:** a API de WhatsApp própria (livre, sem licença), que roda ao lado da Evolution Go.

- **Serviço, Painel da BOB e Canal padrão:** se a API está no ar, o painel web da BOB (instâncias, QR Code,
  webhooks e eventos) e o canal criado para a empresa.
- Se a BOB ainda não estiver instalada, a tela mostra o comando para instalar no servidor
  (`sudo bash scripts/whatsapp-bob.sh instalar`). Hospedagens compartilhadas não rodam Docker: nelas use um
  servidor próprio da BOB na tela de canais.
- **Atualizar a API WhatsApp BOB:** puxa o código mais novo do repositório oficial, faz backup antes e volta
  sozinha para a versão anterior se a nova não subir. Os números continuam conectados.
- Se o banco da BOB recusar a senha depois de uma reinstalação, `sudo bash scripts/whatsapp-bob.sh sincronizar-senha`
  iguala a senha ao `.env` sem apagar nada (o instalador já faz isso sozinho).

| Canal da BOB | Conectar o número |
|---|---|
| ![Canal da BOB](../screenshots/barra-lateral/whatsapp-bob.png) | ![Conectar](../screenshots/barra-lateral/whatsapp-bob-conectar.png) |

Guia completo em [docs/whatsapp-bob](../whatsapp-bob/README.md).

### Saúde do sistema

![Saúde do sistema](../screenshots/barra-lateral/saude-do-sistema.png)

**Para que serve:** recursos do servidor, guardião do disco, retenção dos dados e afinação para o hardware.

- **Disco, memória, CPU e fila de envios**, com a barra vermelha quando passa do limite.
- **Banco e arquivos:** tamanho do banco, as maiores tabelas e o espaço das mídias, logs e backups.
- **Afinação para o hardware:** valores recomendados de PHP, banco e fila para a memória e os núcleos do
  servidor, e o botão **Aplicar afinação** (com a opção de reajustar sozinho depois de um upgrade da VPS).
- **Retenção dos dados:** por quantos dias guardar mídias, mensagens e registros. O padrão é guardar tudo.

Guia completo em [saúde e retenção](../sistema/saude-e-retencao.md). No servidor, o comando
`bash instalar.sh --diagnostico` confere a instalação inteira (veja o
[guia do diagnóstico](../instalacao/diagnostico.md)).

### Sugestões e status

| Sugestões das empresas | Página pública de status |
|---|---|
| ![Sugestões](../screenshots/extras/admin-sugestoes.png) | ![Status](../screenshots/extras/status.png) |

**Para que serve:** ler e responder o que as empresas mandam pelo botão **Sugerir melhoria** e publicar
avisos na página pública **/status**.

- **Sugestões:** cada uma vem com a empresa, a pessoa, a data e a tela em que ela estava. Troque a situação
  (Recebida, Em análise, Planejada, Feita, Não vamos fazer) e escreva uma resposta; a pessoa vê em
  Sugerir melhoria › Minhas sugestões.
- **Página de status:** situação de cada módulo (painel, canais de WhatsApp, disparos, IA, pagamentos, API).
  O banco, as rotinas agendadas e a fila de envios são conferidos sozinhos; os avisos de instabilidade e
  manutenção são publicados aqui e ficam no histórico de 30 dias depois de **Resolvido**.

### Atualização do sistema

![Atualização do sistema](../screenshots/barra-lateral/atualizacao.png)

**Para que serve:** atualizar o sistema pelo último código do GitHub, com backup antes e volta automática
se algo falhar. O `.env`, as conversas, os arquivos enviados e as sessões do WhatsApp não são tocados.

Os botões **Atualizar agora** (sistema) e **Atualizar a Evolution Go** funcionam em qualquer forma de
instalação. Em VPS e Docker, quem aplica é o agente `scripts/atualizador.sh`, que o instalador deixa
rodando a cada minuto. Se a tela disser que o agente não respondeu, rode uma vez no servidor:

```bash
sudo bash scripts/atualizador.sh --instalar-cron
```

Pelo terminal, o mesmo resultado sai de `sudo bash /opt/omniflow/instalar.sh --atualizar`, que encontra a
instalação sozinho. Veja o [guia de atualização](../instalacao/atualizacao.md).

### Domínios e SSL

![Domínios e SSL](../screenshots/barra-lateral/dominios-e-ssl.png)

**Para que serve:** o domínio do sistema e o da Evolution Go, com HTTPS automático (VPS).

O card **Certificado HTTPS** mostra cada domínio com a data de vencimento, quantos dias faltam e quem
emitiu. A renovação é automática: no Docker o Caddy renova sozinho; no modo direto o agente do servidor
roda o certbot duas vezes por dia e recarrega o Nginx. O sistema confere a validade às 7h e às 19h e, se
faltarem 14 dias ou menos (ou o certificado estiver inválido), avisa os super administradores por e-mail
(com o e-mail do sistema configurado). **Conferir agora** refaz a conferência e **Renovar agora** pede ao
servidor para renovar na hora (o Let's Encrypt só renova a partir de 30 dias antes de vencer). Instalou
com o domínio antes de o DNS propagar? Assim que ele apontar para o servidor, o certificado é emitido
sozinho na conferência seguinte. Na hospedagem (cPanel) quem renova é o AutoSSL da hospedagem.

### Privacidade (LGPD e GDPR)

![Privacidade](../screenshots/barra-lateral/privacidade.png)

**Para que serve:** cumprir a LGPD e o GDPR: encarregado de dados, pedidos dos titulares (acesso,
portabilidade, correção, exclusão e descadastro, com o prazo de 15 dias), consentimento e a busca de tudo o
que o sistema guarda de uma pessoa, com exportação e anonimização.

| | |
|---|---|
| ![Dados de uma pessoa](../screenshots/abas/privacidade--dados-de-uma-pessoa.png) | ![Consentimento](../screenshots/abas/privacidade--consentimento.png) |
| ![Configuração](../screenshots/abas/privacidade--configuracao.png) |  |

**Quem vê:** administrador da empresa e super admin.

### Auditoria

![Auditoria](../screenshots/barra-lateral/logs-de-auditoria.png)

**Para que serve:** quem criou, alterou ou apagou cada registro, com data e valores.

### Backup

![Backup](../screenshots/barra-lateral/backup-restore.png)

**Para que serve:** backups do banco (todo dia às 2h) e dos arquivos (domingo às 3h), com download,
restauração e exclusão. Pelo terminal: `php artisan omniflow:backup --arquivos` e
`php artisan omniflow:restaurar`.

---

## Meu perfil

![Meu perfil](../screenshots/09-perfil.png)

Nome, foto, telefone, senha e idioma (27 idiomas).

| Menu da conta | Sugerir melhoria |
|---|---|
| ![Menu da conta](../screenshots/extras/menu-conta.png) | ![Sugerir melhoria](../screenshots/extras/sugerir.png) |

- **Trocar de empresa:** quem faz parte de mais de uma empresa escolhe a empresa ativa no menu da conta; as
  conversas, os contatos e os relatórios passam a ser os dela. Para pôr alguém que já tem conta na sua
  empresa, cadastre em Usuários com o mesmo e-mail: a pessoa continua com a senha que já usa.
- **Sugerir melhoria:** manda uma ideia, um problema ou um elogio para a equipe do sistema, com a tela em
  que a pessoa está. A aba **Minhas sugestões** mostra a situação e a resposta.

## Tema escuro, celular e tablet

![Tema escuro](../screenshots/12-tema-escuro.png)

- O texto de botões e selos se ajusta à cor do tema: sobre cores claras fica escuro, sobre cores
  escuras fica branco. Assim nenhum botão some, nem no modo claro nem no escuro.
- No celular, **Atendimentos** mostra a lista; ao tocar numa conversa ela abre em tela cheia, com a
  seta para voltar à lista. Os botões dos cabeçalhos descem para a linha de baixo quando não cabem.
- Em TVs e monitores grandes o texto fica maior para leitura à distância.

<img src="../screenshots/13-celular.png" alt="Celular" width="300"> <img src="../screenshots/14-tablet.png" alt="Tablet" width="420">

## Telas de acesso

| Login | Cadastro |
|---|---|
| ![Login](../screenshots/01-login.png) | ![Cadastro](../screenshots/03-cadastro.png) |

## Páginas públicas

| Gerador de link do WhatsApp | Status do sistema |
|---|---|
| ![Gerador de link](../screenshots/extras/gerador.png) | ![Status](../screenshots/extras/status.png) |

- **/gerador-de-link-whatsapp:** qualquer pessoa cria grátis o link wa.me com mensagem pronta e baixa o QR
  Code. A página entra no Google (sitemap, perguntas frequentes) e convida a criar uma conta.
- **/status:** situação de cada módulo em tempo real e os avisos dos últimos 30 dias.

---

## Capturas de tela

As capturas deste manual são feitas pelo script [`docs/ferramentas/capturar-telas.cjs`](../ferramentas/capturar-telas.cjs),
com o banco de demonstração (use um banco separado):

```bash
php artisan migrate:fresh --seed
php artisan db:seed --class=DemoSeeder
npm run build && php -S 127.0.0.1:8000 -t public server.php
node docs/ferramentas/capturar-telas.cjs
```

O script lê a barra lateral da própria tela; um item novo ganha captura em
`docs/screenshots/barra-lateral/` sem mudar o script. Cada aba das telas vai para `docs/screenshots/abas/`
(`<tela>--<aba>.png`), o PDV é percorrido do começo ao fim (venda, pagamento, comprovante, caixa,
maquininhas e conciliação) e, no fim, a [galeria](galeria.md) é refeita com todas as capturas. Ao
acrescentar um item, inclua uma seção neste manual.

Algumas capturas precisam de um telefone de verdade e foram feitas à mão: chamadas tocando e em andamento,
conexão do número na API WhatsApp BOB, pagamento na maquininha física e nota autorizada pela SEFAZ.
