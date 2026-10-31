# OmniFlow

Sistema de atendimento omnicanal para empresas: WhatsApp, Telegram, Instagram, Facebook, e-mail e chat do
site numa única caixa de entrada, com filas, chatbot com IA, CRM, PDV, faturas e pagamentos, para várias
empresas no mesmo servidor (multiempresa).

> Propriedade de **Edton Braz**, todos os direitos reservados. Veja [LICENSE](LICENSE) e
> [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Índice

- [O que o sistema faz](#o-que-o-sistema-faz)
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
- Canais: WhatsApp Business API oficial (Cloud API), Evolution API, Z-API, Twilio, Telegram, Instagram Direct,
  Facebook Messenger, e-mail e chat do site (widget `webchat.js`).
- Envio e recebimento de texto, imagem, áudio, vídeo e documentos; modelos de mensagem do WhatsApp (WABA e
  Twilio); disparos em massa com agendamento.
- Avaliação do atendimento (CSAT), ranking de atendentes e mensagens automáticas por horário e evento.
- Chat interno entre a equipe e central de suporte com o administrador do sistema.

**Inteligência Artificial**
- Chatbot por empresa com intenções, base de conhecimento (perguntas frequentes e documentos) e transferência
  para atendente.
- Sugestões de resposta, melhoria de texto, resumo e tradução para o atendente.
- Oito provedores, cada empresa usando a própria chave de API: OpenAI, Google Gemini, Anthropic Claude, xAI
  Grok, DeepSeek, Mistral, Cohere e Groq. Modelo por canal e reserva automática: se um provedor falhar, o
  próximo com chave ativa responde.
- Integrações com N8N e Typebot por webhook.

**Vendas e financeiro**
- CRM com funil de vendas, contatos, agenda de compromissos e ordens de serviço.
- PDV com abertura e fechamento de caixa, sangria e suprimento, pagamento dividido, leitor de código de barras,
  estoque por loja e cupom (NFC-e e não fiscal).
- Faturas, contas a receber, relatórios financeiros e fiscais.
- Planos e assinaturas das empresas, com cobrança por Asaas, Mercado Pago, Stripe, PayPal, Cakto, Cryptomus ou
  pagamento manual com comprovante.

**Administração**
- Perfis de administrador do sistema, administrador da empresa e atendente, com isolamento total dos dados de
  cada empresa.
- Marca branca: logotipo, cores, favicon, domínio próprio e editor da página inicial.
- Registro de auditoria, backup e restauração, relatórios exportáveis (PDF, CSV e XLSX).
- Interface em 27 idiomas, com tema claro e escuro.

## Requisitos

- Node.js 20 LTS (para compilar a interface).
- Projeto Supabase (PostgreSQL, autenticação, arquivos e Edge Functions), na nuvem ou instalado no servidor.
- Servidor web para os arquivos compilados (Nginx, Apache ou o contêiner Docker incluído).
- Domínio com HTTPS, exigido pelos webhooks do WhatsApp, Instagram, Facebook e dos meios de pagamento.

## Instalação

| Guia | Para quem |
|---|---|
| [Início rápido](QUICK_START.md) | Visão geral e primeiros passos |
| [Instalação completa](INSTALLATION.md) | VPS Ubuntu/Debian, Docker ou computador local |
| [Hospedagem cPanel](MANUAL_INSTALL_CPANEL.md) | Hospedagem compartilhada |
| [Publicação em produção](DEPLOY.md) | Banco, funções, domínio e HTTPS |
| [HTTPS](HTTPS_SETUP.md) | Certificado SSL com Certbot |

Resumo:

```bash
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
cp .env.example .env      # preencha os dados do Supabase
npm ci
npm run build             # gera a pasta dist/
```

Na VPS, `sudo bash scripts/install.sh` instala Node.js, Nginx e o certificado, compila e publica o sistema.

**Primeiro acesso:** a primeira conta criada vira administrador do sistema. Depois, crie a primeira empresa e
conecte os canais em **Canais**.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Manual do usuário](USER_MANUAL.md) | Uso de cada tela |
| [Telas do sistema](PAGES_DOCUMENTATION.md) | O que cada página faz |
| [Integrações](INTEGRATION_GUIDE.md) | Canais, N8N, Typebot e pagamentos |
| [Webhooks](WEBHOOK_SETUP_GUIDE.md) | Endereços e segredos de cada serviço |
| [WhatsApp (Evolution API)](EVOLUTION_API_SETUP.md) · [Twilio](TWILIO_WHATSAPP_SETUP.md) · [Instagram](INSTAGRAM_SETUP.md) | Conexão dos canais |
| [Faturamento](BILLING_SYSTEM.md) | Planos, assinaturas e faturas |
| [Marca branca](BRANDING_GUIDE.md) | Logotipo, cores e domínio |
| [Referência da API](API_REFERENCE.md) | Funções e webhooks |
| [Administrador inicial](SUPER_ADMIN_SETUP.md) | Criação do primeiro administrador |
| [Segurança](SECURITY_GUIDE.md) · [Checklist de produção](PRODUCTION_CHECKLIST.md) | Boas práticas |
| [Solução de problemas](TROUBLESHOOTING.md) | Erros comuns |
| [Histórico de versões](CHANGELOG.md) | O que mudou em cada versão |

## Segurança

- Isolamento dos dados de cada empresa no banco (Row Level Security em todas as tabelas).
- Webhooks dos meios de pagamento validados por assinatura e processados uma única vez.
- Chaves de API e segredos guardados no servidor, nunca no código ou no navegador.
- Registro de auditoria nas tabelas principais.
- O arquivo `.env` não é publicado no repositório (`.gitignore`); use o `.env.example` como modelo.

Para relatar uma falha de segurança, veja [SECURITY.md](SECURITY.md).

## Desenvolvimento

```bash
npm ci
npm run dev        # http://localhost:8080
npm run lint
npm run build
```

## Estrutura do projeto

```
src/
  components/        componentes de tela por módulo (tickets, canais, chatbot, PDV...)
  components/ui/     componentes base (shadcn/ui)
  core/              normalização e processamento das mensagens recebidas
  hooks/             autenticação, permissões, idioma, tema e configurações
  i18n/              traduções (27 idiomas)
  integrations/      cliente do banco de dados
  pages/             telas do sistema
supabase/
  functions/         webhooks dos canais e pagamentos, envio de mensagens, IA e rotinas
  migrations/        estrutura do banco de dados
public/webchat.js    widget de chat para o site do cliente
scripts/             instalação, atualização, backup e diagnóstico
```

## Licença e autoria

**Criado e desenvolvido por [Edton Braz](https://www.linkedin.com/in/edton-braz-8b61732a0).** O crédito
"Desenvolvido por Edton Braz" aparece no rodapé do painel, da página inicial e das telas de acesso. A licença
proíbe remover, alterar ou esconder esse crédito.

O código, as telas e a documentação deste sistema são de propriedade de **Edton Braz**, com todos os direitos
reservados ([LICENSE](LICENSE)). As bibliotecas de terceiros seguem as licenças de seus autores, listadas em
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
