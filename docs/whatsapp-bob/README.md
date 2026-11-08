# API WhatsApp BOB no OmniFlow

A [API WhatsApp BOB](https://github.com/Edton180/API-Whatsapp-BOB-) é a API de WhatsApp livre criada por
Edton Braz, escrita em Go, com motor próprio sobre a biblioteca [whatsmeow](https://github.com/tulir/whatsmeow)
e painel web próprio (Apache 2.0, sem licença para ativar). No OmniFlow ela é um canal próprio, com menu
próprio, e roda ao lado da Evolution Go sem mexer nos números que já estão conectados.

| Sistema › API WhatsApp BOB | Canais › Conectar |
| --- | --- |
| ![API WhatsApp BOB no super admin](../screenshots/barra-lateral/whatsapp-bob.png) | ![Conectar um número pela BOB](../screenshots/barra-lateral/whatsapp-bob-conectar.png) |

## Instalar

No servidor (VPS ou instalação Docker), na pasta do OmniFlow:

```bash
sudo bash scripts/whatsapp-bob.sh instalar
```

O script:

1. cria `infra/whatsapp-bob/.env` com chave e senha aleatórias;
2. compila a BOB direto do repositório oficial dela (último commit do ramo `main`), com cache de compilação;
3. sobe a API na porta `4100` (só no `127.0.0.1`) e o PostgreSQL dela, com dados em `/var/lib/omniflow/whatsapp-bob`;
4. grava no `.env` do OmniFlow `WHATSAPP_BOB_ENABLED`, `WHATSAPP_BOB_URL` e `WHATSAPP_BOB_API_KEY`.

Depois, crie o canal em **Canais › Novo canal › WhatsApp (API WhatsApp BOB)** e leia o QR Code ou use o código
de pareamento. Não há licença para ativar.

## Painel da BOB

A BOB tem painel próprio em `http://SEU-SERVIDOR:4100/painel/` (ou no endereço público em
`WHATSAPP_BOB_PUBLIC_URL`). Em **Sistema › API WhatsApp BOB**, o botão **Abrir painel da BOB** leva até ele.
Entre com a `GLOBAL_API_KEY` de `infra/whatsapp-bob/.env`. Lá ficam as instâncias, o QR Code, os webhooks, as
integrações (Chatwoot, Typebot, N8N), o registro de cada número e os eventos ao vivo.

Hospedagem compartilhada (cPanel) não roda Docker. Nela, escolha **Meu servidor da API WhatsApp BOB** ao criar o
canal e informe a URL e a `GLOBAL_API_KEY` de uma BOB instalada em outro servidor.

## Atualizar

Pelo painel: **Sistema › API WhatsApp BOB › Atualizar agora** (ou **Sistema › Atualização**). O botão só fica
ativo quando o repositório da BOB tem commit novo, e a tela lista os commits que vão entrar.

Pelo terminal:

```bash
sudo bash scripts/whatsapp-bob.sh atualizar
```

A atualização faz backup do banco e das sessões, recompila só o que mudou e troca só o contêiner da BOB. Se a
versão nova não responder em `/server/ok`, a anterior volta sozinha. Sessões e banco ficam em pastas do
servidor, então os números continuam conectados.

Ao atualizar uma BOB 1.x para a 2.x, as instâncias e as sessões são lidas das mesmas tabelas: os números
continuam conectados ([detalhes](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/atualizacao.md)).

## O que a BOB traz (versão 2.3)

- **Grupos**: quem pode enviar e editar, aprovação de entrada, pedidos pendentes, ver convite sem entrar,
  mensagens temporárias e apagar foto.
- **Comunidades** e **canais** (newsletters): criar, ligar grupos, seguir, silenciar e ler mensagens.
- **Envio**: vídeo redondo (`type: ptv`) e áudio como arquivo comum (`type: audio-file`).
- **Rotas no padrão v2** (`/message/sendText/{instância}`, `/group/fetchAllGroups/{instância}`...), para ligar
  n8n, CRMs e chatbots feitos nesse formato direto na BOB ([lista completa](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/padrao-v2.md)).
- **Histórico** (2.2): mensagens, conversas, status de entrega e votos de enquete decifrados, consultáveis em
  `/chat/messages`, `/chat/findMessages/{instância}` e afins. O OmniFlow guarda as conversas no próprio banco;
  na BOB o histórico fica por 30 dias (`WHATSAPP_BOB_STORE_MESSAGES_DAYS` no `infra/whatsapp-bob/.env`).
- **Webhook no padrão v2** (2.3): um endereço por evento (`URL/messages-upsert`, `URL/connection-update`...) e
  mídia em base64 ligada ou desligada por instância. O OmniFlow usa o webhook único de sempre, então nada
  muda para ele.
- **Conexão mais estável** (2.3): quando o WhatsApp recusa a versão (erro 405), a BOB busca a versão atual do
  WhatsApp Web e reconecta sozinha, e a versão é conferida a cada 6 horas. Instâncias que parecem conectadas
  mas não recebem nada há 6 horas são reconectadas (`WHATSAPP_BOB_RECONNECT_IDLE_HOURS`, 0 desliga). Um QR
  que falhou é descartado antes de gerar outro, então o botão **Conectar** sempre mostra um QR novo.

O OmniFlow continua usando as rotas nativas da BOB, que não mudaram (as 30 que ele chama foram conferidas na
2.3.0). A lista completa de rotas fica em `http://SEU-SERVIDOR:4100/swagger/index.html`.

## Comandos

| Ação | Comando |
| --- | --- |
| Status, versão e painel | `bash scripts/whatsapp-bob.sh status` |
| Logs | `bash scripts/whatsapp-bob.sh logs` |
| Backup | `sudo bash scripts/whatsapp-bob.sh backup` |
| Versão instalada e do repositório | `bash scripts/whatsapp-bob.sh versao` |
| Parar sem apagar dados | `sudo bash scripts/whatsapp-bob.sh desligar` |
| Criar o canal padrão | `php artisan whatsapp-bob:provision` |
| Reconectar instância | `php artisan whatsapp-bob:reconnect NOME` |

## Variáveis do `.env` do OmniFlow

| Variável | Padrão | Uso |
| --- | --- | --- |
| `WHATSAPP_BOB_ENABLED` | `false` | Liga o canal (o instalador grava `true`) |
| `WHATSAPP_BOB_URL` | `http://127.0.0.1:4100` | Endereço da API (Docker: `http://whatsapp-bob:4000`) |
| `WHATSAPP_BOB_API_KEY` | | `GLOBAL_API_KEY` da BOB |
| `WHATSAPP_BOB_WEBHOOK_BASE_URL` | o da Evolution Go | Endereço do OmniFlow visto pela BOB |
| `WHATSAPP_BOB_REPO` / `WHATSAPP_BOB_BRANCH` | `Edton180/API-Whatsapp-BOB-` / `main` | De onde vem a atualização |
| `WHATSAPP_BOB_AUTO_PROVISION` | `false` | Cria sozinho o canal padrão da BOB |

## Como funciona por dentro

As rotas da BOB têm o mesmo formato das da Evolution Go. Por isso o canal `whatsapp_bob` reaproveita o cliente
do OmniFlow (`App\Services\WhatsappBob\WhatsappBobService`, que estende o da Evolution Go) com outra configuração
(`config/whatsapp-bob.php`) e outro webhook (`/api/webhooks/whatsapp-bob/{canal}/{segredo}`). Mensagens,
mídia, figurinhas, botões, listas, enquetes, contatos e reações funcionam igual.
