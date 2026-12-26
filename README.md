# OmniFlow

Sistema de atendimento omnicanal para empresas: WhatsApp, Telegram, Instagram, Facebook, e-mail e chat do
site numa única caixa de entrada, com filas, chatbot com IA, CRM, PDV, faturas e pagamentos, para várias
empresas no mesmo servidor (multiempresa).

> Propriedade de **Edton Braz**, todos os direitos reservados. Veja [LICENSE](LICENSE) e
> [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

![Painel](docs/screenshots/barra-lateral/dashboard.png)

## Índice

- [O que o sistema faz](#o-que-o-sistema-faz)
- [Telas](#telas)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Documentação](#documentação)
- [Segurança](#segurança)
- [Desenvolvimento](#desenvolvimento)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Licença e autoria](#licença-e-autoria)

## O que o sistema faz

**Atendimento**
- Caixa de entrada única com tickets, filas por departamento, transferência entre atendentes e filas,
  etiquetas, notas internas, respostas rápidas e quadro Kanban.
- Canais: WhatsApp pela **Evolution Go** (instalada junto, com QR Code ou código de pareamento) e pela
  **API WhatsApp BOB** (livre, com motor e painel próprios), WhatsApp
  Business API oficial (Cloud API), Z-API, Twilio, Telegram, Instagram Direct, Facebook
  Messenger, e-mail (IMAP/SMTP) e chat do site (widget `webchat.js`).
- Envio e recebimento de texto, imagem, áudio, vídeo e documentos; modelos de mensagem do WhatsApp (WABA e
  Twilio); disparos em massa enviados pelo servidor, com agendamento, intervalo entre mensagens,
  pausa e cancelamento; mensagens agendadas para um contato.
- **Chamadas de voz e vídeo do WhatsApp pelo navegador** (canais da API WhatsApp BOB): toca para todos os
  atendentes, o primeiro que atender leva, com microfone, câmera, transferência entre atendentes e histórico.
  O áudio e o vídeo não são gravados.
- Avaliação do atendimento (CSAT), ranking de atendentes e mensagens automáticas por horário e evento.
- Chat interno entre a equipe e central de suporte com o administrador do sistema.

**Inteligência Artificial**
- Chatbot por empresa com intenções, base de conhecimento (perguntas frequentes e documentos) e transferência
  para atendente.
- Sugestões de resposta, melhoria de texto, resumo e tradução para o atendente.
- Oito provedores, cada empresa usando a própria chave de API: OpenAI, Google Gemini, Anthropic Claude, xAI
  Grok, DeepSeek, Mistral, Cohere e Groq. Modelo por canal e reserva automática: se um provedor falhar, o
  próximo com chave ativa responde.
- Integrações com N8N e Typebot e API externa (REST) com tokens por empresa para enviar mensagens,
  cadastrar contatos e consultar tickets.

**Vendas e financeiro**
- CRM com funil de vendas, contatos, agenda de compromissos e ordens de serviço.
- PDV com abertura e fechamento de caixa, sangria e suprimento, pagamento dividido, leitor de código de barras,
  estoque por loja e comprovante de venda (não fiscal).
- Faturas, contas a receber, relatórios financeiros e fiscais.
- Planos e assinaturas das empresas, com cobrança por Pix, boleto e cartão via Asaas, Mercado Pago, Stripe,
  PayPal, PagBank, Efí, Pagar.me, Cakto, Cryptomus ou pagamento manual com comprovante; a assinatura renova
  sozinha quando o pagamento é confirmado.

**Administração**
- Perfis de administrador do sistema, administrador da empresa e atendente, com isolamento total dos dados de
  cada empresa.
- Marca branca: logotipo, cores, favicon, domínio próprio e editor da página inicial.
- Domínio do sistema e da Evolution Go com HTTPS automático, configurados pela tela do super admin.
- Registro de auditoria, backup e restauração no servidor, relatórios exportáveis (PDF, CSV e XLSX).
- Interface em 27 idiomas, com tema claro e escuro.

## Telas

Todas as telas, com o que cada uma faz, estão no [Manual do sistema](docs/manual/README.md); a
[galeria](docs/manual/galeria.md) reúne todas as capturas (cada tela e cada aba) e a
[proposta comercial](docs/comercial/proposta-comercial.md) apresenta o produto para clientes.

**Atendimento**

| | |
|---|---|
| ![Atendimentos em chat](docs/screenshots/05-tickets-chat.png) | ![Lista de tickets](docs/screenshots/04-tickets-lista.png) |
| ![Kanban de tickets](docs/screenshots/07-kanban.png) | ![Canais](docs/screenshots/barra-lateral/canais.png) |
| ![Contatos](docs/screenshots/barra-lateral/contatos.png) | ![Filas](docs/screenshots/barra-lateral/filas.png) |
| ![Disparo em massa](docs/screenshots/barra-lateral/disparo-em-massa.png) | ![Histórico de disparos](docs/screenshots/11-disparos-historico.png) |
| ![Mensagens agendadas](docs/screenshots/barra-lateral/mensagens-agendadas.png) | ![Chatbot com IA](docs/screenshots/barra-lateral/chatbot-com-ia.png) |
| ![Chat do site](docs/screenshots/10-chat-do-site.png) | ![Avaliações](docs/screenshots/barra-lateral/avaliacoes.png) |

**Vendas e gestão**

| | |
|---|---|
| ![CRM](docs/screenshots/barra-lateral/crm-kanban.png) | ![Funil de vendas](docs/screenshots/08-funil-de-vendas.png) |
| ![Produtos](docs/screenshots/barra-lateral/produtos.png) | ![PDV e ordens de serviço](docs/screenshots/barra-lateral/ordens-de-servico.png) |
| ![Análises e relatórios](docs/screenshots/barra-lateral/analises-e-relatorios.png) | ![Agentes nas análises](docs/screenshots/abas/analises-e-relatorios--agentes.png) |
| ![API e tokens](docs/screenshots/barra-lateral/api-e-tokens.png) | ![Configurações da empresa](docs/screenshots/empresa/configuracoes-da-empresa.png) |

**Administração do sistema**

| | |
|---|---|
| ![Empresas](docs/screenshots/barra-lateral/todas-empresas.png) | ![Pagamentos](docs/screenshots/barra-lateral/pagamentos.png) |
| ![Evolution Go](docs/screenshots/barra-lateral/evolution-go.png) | ![Domínios e SSL](docs/screenshots/barra-lateral/dominios-e-ssl.png) |
| ![API WhatsApp BOB](docs/screenshots/barra-lateral/whatsapp-bob.png) | ![Conectar pela API WhatsApp BOB](docs/screenshots/barra-lateral/whatsapp-bob-conectar.png) |
| ![Chamada de vídeo tocando para os atendentes](docs/screenshots/barra-lateral/chamada-tocando.png) | ![Chamada em andamento no navegador](docs/screenshots/barra-lateral/chamada-em-andamento.png) |
| ![Histórico de chamadas](docs/screenshots/barra-lateral/chamadas.png) | ![Ligar as chamadas no canal da BOB](docs/screenshots/barra-lateral/whatsapp-bob-chamadas.png) |
| ![Marca branca](docs/screenshots/barra-lateral/marca-branca.png) | ![Backup](docs/screenshots/barra-lateral/backup-restore.png) |
| ![Login](docs/screenshots/01-login.png) | ![Página inicial](docs/screenshots/02-pagina-inicial.png) |

**Tema escuro, celular e tablet**

![Tema escuro](docs/screenshots/12-tema-escuro.png)

<img src="docs/screenshots/13-celular.png" alt="Celular" width="300"> <img src="docs/screenshots/14-tablet.png" alt="Tablet" width="420">

## Requisitos

| Instalação | Requisitos |
|---|---|
| **VPS** (recomendado) | Ubuntu 22.04/24.04 ou Debian 12, 2 GB de memória. O instalador põe tudo: Docker ou PHP 8.5 + Nginx + MariaDB, Evolution Go, HTTPS |
| **Computador com Docker** | Linux, macOS ou Windows com Docker (Docker Desktop), 8 GB de memória. Inclui a Evolution Go |
| **cPanel / hospedagem** | PHP 8.3+ com `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `gd`, `zip`, `curl`, `dom`, `xml`; MySQL 8 ou MariaDB 10.6+; cron |
| **Computador sem Docker** | Windows (Laragon ou XAMPP), Linux ou macOS com PHP 8.3+ e MySQL/MariaDB |

Domínio com HTTPS é exigido pelos webhooks do WhatsApp oficial, Instagram, Facebook e dos meios de pagamento.

## Instalação

Guias passo a passo, explicando como funciona cada forma: **[docs/instalacao](docs/instalacao/README.md)** ·
resumo em [INSTALACAO.txt](INSTALACAO.txt). Todos os auto instaladores baixam o sistema, criam o banco,
configuram tudo e podem ser rodados de novo sem perder nada.

| Onde | Comando | WhatsApp Evolution Go | Guia |
|---|---|---|---|
| VPS (Docker, padrão) | `sudo bash instalar.sh --dominio atendimento.suaempresa.com.br --email voce@suaempresa.com.br` | ✅ junto | [vps.md](docs/instalacao/vps.md) |
| VPS (direto, sem Docker no sistema) | `sudo bash instalar.sh --modo vps --dominio ... --email ...` | ✅ junto | [vps.md](docs/instalacao/vps.md) |
| Linux / macOS / WSL com Docker | `bash instalar.sh --docker` | ✅ junto | [docker.md](docs/instalacao/docker.md) |
| Windows com Docker Desktop | `instalar-windows.bat` › opção 1 | ✅ junto | [windows.md](docs/instalacao/windows.md) |
| Windows com Laragon/XAMPP | `instalar-windows.bat` › opção 2 | ➖ externa | [windows.md](docs/instalacao/windows.md) |
| Linux / macOS sem Docker | `bash instalar.sh --local` | ➖ externa | [computador.md](docs/instalacao/computador.md) |
| cPanel | `bash instalar.sh --cpanel` no Terminal, ou só o instalador do navegador | ➖ externa | [cpanel.md](docs/instalacao/cpanel.md) |
| Atualizar | `sudo bash instalar.sh --atualizar` · painel **Servidor › Atualização** | | [atualizacao.md](docs/instalacao/atualizacao.md) |
| Conferir | `sudo bash instalar.sh --diagnostico [--relatorio]` | | [diagnostico.md](docs/instalacao/diagnostico.md) · [recuperacao.md](docs/instalacao/recuperacao.md) |
| Desinstalar | `sudo bash instalar.sh --desinstalar` (5 níveis; dados só com confirmação) | | [desinstalacao.md](docs/instalacao/desinstalacao.md) |

O repositório é privado: baixe o `instalar.sh` com um token do GitHub ([como gerar](docs/instalacao/antes-de-comecar.md#3-token-do-github-repositório-privado)).
O pacote `omniflow.zip` (bibliotecas e interface já compiladas, para cPanel e Laragon/XAMPP) é gerado
pelo GitHub Actions a cada versão publicada.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Guia de instalação](docs/instalacao/README.md) | Como funciona cada forma de instalar e qual escolher |
| [Antes de começar](docs/instalacao/antes-de-comecar.md) | Requisitos, onde baixar, token do GitHub, domínio |
| [VPS](docs/instalacao/vps.md) · [Docker](docs/instalacao/docker.md) · [Windows](docs/instalacao/windows.md) · [Computador](docs/instalacao/computador.md) · [cPanel](docs/instalacao/cpanel.md) | Passo a passo de cada instalação |
| [Primeiros passos](docs/instalacao/depois-de-instalar.md) | Licença da Evolution Go, WhatsApp, e-mail, pagamentos, backup |
| [Problemas comuns](docs/instalacao/problemas-comuns.md) | Cada mensagem dos instaladores e como resolver |
| [Manual do sistema](docs/manual/README.md) | Cada tela, com imagens |
| [Evolution Go](docs/evolution-go/README.md) | WhatsApp pela Evolution Go: instalação, licença, canais e manutenção |
| [Saúde do sistema e retenção](docs/sistema/saude-e-retencao.md) | Guardião do disco, prazos de retenção dos dados e afinação do servidor para o hardware |
| [WhatsApp Flows](docs/canais/whatsapp-flows.md) | Formulários dentro do WhatsApp oficial: construtor de telas, publicação na Meta, envio no atendimento e no chatbot, respostas em CSV |
| [Agentes de IA](docs/ia/agentes-de-ia.md) | Agentes de IA no chatbot dos canais, passagem para atendente e chaves de IA de cada empresa |
| [Assistente de configuração](docs/ia/assistente-de-configuracao.md) | IA da empresa que configura o sistema por pedido em português (filas, CRM, chatbot, agentes, produtos...), com plano conferido antes de aplicar |
| [Revenda: parceiros e clientes](docs/revenda/parceiros-e-clientes.md) | Empresa parceira com marca própria que cria, acessa, suspende e reativa as próprias empresas-clientes, com planos e preços próprios e cobrança pelo gateway dela |
| [API WhatsApp BOB](docs/whatsapp-bob/README.md) | WhatsApp pela API WhatsApp BOB (livre, com motor e painel próprios): instalar, atualizar e conectar |
| [TEF do PDV e nota fiscal](docs/pdv/tef.md) | Pagamento na maquininha: as 15 marcas e o caminho de cada uma (nuvem, smart POS, agente local), modo simulado, venda, cancelamento, estorno, conciliação e notas |
| [Nota fiscal do PDV](docs/pdv/nota-fiscal.md) | Provedores de nota (Focus NFe e Webmania), NFC-e, NF-e e NFS-e, contingência offline, situações da nota, aviso do provedor e cancelamento |
| [Mesas, comandas e cozinha](docs/pdv/mesas-e-comandas.md) | Restaurante e bar: mesas e comandas, pedidos com observação, tela da cozinha, trocar e juntar mesas, pré-conta, taxa de serviço e conta dividida |
| [Cardápio digital (QR Code)](docs/pdv/cardapio-digital.md) | O cliente lê o QR da mesa, vê o cardápio no celular e faz o pedido; o garçom confirma e o pedido entra na mesa e na cozinha |
| [Delivery e retirada](docs/pdv/delivery.md) | Pedidos de entrega e retirada com taxa por bairro, entregador, pagamento na entrega e avisos ao cliente por qualquer WhatsApp conectado |
| [Caixa sem internet](docs/pdv/caixa-sem-internet.md) | O caixa continua vendendo se a internet cair; as vendas guardadas são enviadas sozinhas, sem duplicar |
| [Promoções e fidelidade do PDV](docs/pdv/promocoes-e-fidelidade.md) | Oferta, atacarejo e leve X pague Y, etiqueta de balança, venda em espera, limite de crédito e de desconto, comissão, cashback, comprovante pelo WhatsApp e relatório com curva ABC |
| [Reforma tributária: CBS e IBS](docs/pdv/reforma-tributaria.md) | Estimativa de CBS e IBS nas vendas e ordens de serviço pela Calculadora de Tributos da Receita Federal, regime tributário, classificação tributária (cClassTrib) e NBS nos produtos |
| [Gateways e maquininhas](docs/pagamentos/gateways-e-maquininhas.md) | Qual gateway atende cada marca de maquininha, o que serve para cobrar à distância e o que serve só no balcão |
| [Segurança](SECURITY.md) | Como os dados são protegidos e boas práticas |
| [Histórico de versões](CHANGELOG.md) | O que mudou em cada versão |

## Segurança

- Dados de cada empresa isolados pela API do servidor, com regras por empresa e por perfil.
- Chaves de API e credenciais de pagamento criptografadas no banco, nunca enviadas ao navegador.
- Webhooks com segredo por canal; pagamentos sempre confirmados na API do gateway antes da baixa.
- Backup automático diário do banco e semanal dos arquivos.

Detalhes em [SECURITY.md](SECURITY.md).

## Desenvolvimento

```bash
composer install && npm ci
cp .env.example .env && php artisan key:generate
php artisan migrate --seed
npm run build && php artisan serve      # http://127.0.0.1:8000
npm run lint && npx tsc --noEmit -p tsconfig.app.json && php artisan test
```

O GitHub Actions roda lint, tipos, build, os testes PHP (8.3 e 8.5) e a verificação dos scripts a cada envio.

## Estrutura do projeto

```
app/                 servidor Laravel: API de dados, canais, IA, pagamentos, Evolution Go, instalador
database/            migrations e dados padrão (seeders)
routes/              rotas da API, webhooks e tarefas agendadas
resources/views/     instalador do navegador
src/                 interface React (telas, componentes, idiomas)
public/              ponto de entrada, interface compilada (build/) e widget webchat.js
infra/evolution-go/  Evolution Go + PostgreSQL (Docker)
infra/whatsapp-bob/  API WhatsApp BOB + PostgreSQL (Docker, compilada do repositório da BOB)
docker/              imagem Docker do OmniFlow
scripts/             manutenção da Evolution Go, domínios e instaladores (scripts/windows)
docs/                guias de instalação, manual, Evolution Go e ferramentas
instalar.sh          auto instalador (VPS, --docker, --local, --cpanel, --atualizar, --diagnostico, --desinstalar)
instalar-windows.bat instalador para Windows (Docker Desktop ou Laragon/XAMPP)
```

## Licença e autoria

**Criado e desenvolvido por [Edton Braz](https://www.linkedin.com/in/edton-braz-8b61732a0).** O crédito
"Desenvolvido por Edton Braz" aparece no rodapé do painel, da página inicial e das telas de acesso. A licença
proíbe remover, alterar ou esconder esse crédito.

O código, as telas e a documentação deste sistema são de propriedade de **Edton Braz**, com todos os direitos
reservados ([LICENSE](LICENSE)). As bibliotecas de terceiros seguem as licenças de seus autores, listadas em
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
