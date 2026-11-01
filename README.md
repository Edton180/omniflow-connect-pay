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
- Canais: WhatsApp pela **Evolution Go** (instalada junto, com QR Code ou código de pareamento), WhatsApp
  Business API oficial (Cloud API), Evolution API, Z-API, Twilio, Telegram, Instagram Direct, Facebook
  Messenger, e-mail (IMAP/SMTP) e chat do site (widget `webchat.js`).
- Envio e recebimento de texto, imagem, áudio, vídeo e documentos; modelos de mensagem do WhatsApp (WABA e
  Twilio); disparos em massa enviados pelo servidor, com agendamento, intervalo entre mensagens,
  pausa e cancelamento; mensagens agendadas para um contato.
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

Todas as telas, com o que cada uma faz, estão no [Manual do sistema](docs/manual/README.md).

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
| ![Relatórios de agentes](docs/screenshots/barra-lateral/relatorios-de-agentes.png) | ![Analytics](docs/screenshots/barra-lateral/analytics-avancado.png) |
| ![API e tokens](docs/screenshots/barra-lateral/api-e-tokens.png) | ![Configurações da empresa](docs/screenshots/empresa/configuracoes-da-empresa.png) |

**Administração do sistema**

| | |
|---|---|
| ![Empresas](docs/screenshots/barra-lateral/todas-empresas.png) | ![Pagamentos](docs/screenshots/barra-lateral/pagamentos.png) |
| ![Evolution Go](docs/screenshots/barra-lateral/evolution-go.png) | ![Domínios e SSL](docs/screenshots/barra-lateral/dominios-e-ssl.png) |
| ![Marca branca](docs/screenshots/barra-lateral/marca-branca.png) | ![Backup](docs/screenshots/barra-lateral/backup-restore.png) |
| ![Login](docs/screenshots/01-login.png) | ![Página inicial](docs/screenshots/02-pagina-inicial.png) |

**Tema escuro, celular e tablet**

![Tema escuro](docs/screenshots/12-tema-escuro.png)

<img src="docs/screenshots/13-celular.png" alt="Celular" width="300"> <img src="docs/screenshots/14-tablet.png" alt="Tablet" width="420">

## Requisitos

| Instalação | Requisitos |
|---|---|
| **VPS** (recomendado) | Ubuntu 22.04/24.04 ou Debian 12, 2 GB de memória. O instalador põe tudo: PHP 8.5, MySQL, Evolution Go, HTTPS |
| **cPanel / hospedagem** | PHP 8.3+ com `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `gd`, `zip`, `curl`, `dom`, `xml`; MySQL 8 ou MariaDB 10.6+; cron |
| **Computador** | Windows (Laragon ou XAMPP), Linux ou macOS com PHP 8.3+ e MySQL/MariaDB |

Domínio com HTTPS é exigido pelos webhooks do WhatsApp oficial, Instagram, Facebook e dos meios de pagamento.

## Instalação

Guias passo a passo: **[docs/instalacao](docs/instalacao/README.md)** · resumo em [INSTALACAO.txt](INSTALACAO.txt).

| Onde | Como |
|---|---|
| VPS | `sudo bash instalar.sh --dominio atendimento.suaempresa.com.br --email voce@suaempresa.com.br` |
| cPanel | Envie o `omniflow.zip` (aba Releases), extraia e abra o endereço: o instalador abre sozinho. Com Terminal: `bash instalar.sh --cpanel` |
| Windows | Extraia o `omniflow.zip` e dê dois cliques em `instalar-windows.bat` |
| Linux / macOS | `bash instalar.sh --local` |
| Atualizar | VPS: `sudo bash instalar.sh --atualizar` · hospedagem: envie os arquivos novos e rode `php artisan omniflow:atualizar` |

O pacote `omniflow.zip` (bibliotecas e interface já compiladas) é gerado pelo GitHub Actions a cada versão.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Guia de instalação](docs/instalacao/README.md) | Antes de começar, VPS, cPanel e computador |
| [Manual do sistema](docs/manual/README.md) | Cada tela, com imagens |
| [Evolution Go](docs/evolution-go/README.md) | WhatsApp pela Evolution Go: instalação, licença, canais e manutenção |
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
docker/              imagem Docker do OmniFlow
scripts/             manutenção da Evolution Go, domínios e instaladores
docs/                guias de instalação, manual, Evolution Go e ferramentas
instalar.sh          instalador (VPS, --local, --cpanel, --atualizar)
instalar-windows.bat instalador para Windows
```

## Licença e autoria

**Criado e desenvolvido por [Edton Braz](https://www.linkedin.com/in/edton-braz-8b61732a0).** O crédito
"Desenvolvido por Edton Braz" aparece no rodapé do painel, da página inicial e das telas de acesso. A licença
proíbe remover, alterar ou esconder esse crédito.

O código, as telas e a documentação deste sistema são de propriedade de **Edton Braz**, com todos os direitos
reservados ([LICENSE](LICENSE)). As bibliotecas de terceiros seguem as licenças de seus autores, listadas em
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
