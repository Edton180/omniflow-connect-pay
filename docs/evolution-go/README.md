# Evolution Go no OmniFlow

A [Evolution Go](https://github.com/evolution-foundation/evolution-go) é a API de WhatsApp da Evolution Foundation, escrita em Go. No OmniFlow ela vem embutida: é instalada junto com o sistema, recebe a chave e o webhook sozinha e aparece como o canal **WhatsApp (Evolution Go)** na tela de Canais.

> Precisa de **Docker**, então vem instalada junto em toda instalação que usa Docker:
>
> | Instalação | Evolution Go |
> |---|---|
> | VPS ou servidor dedicado (Linux), modo Docker ou direto | ✅ instalada junto ([vps.md](../instalacao/vps.md)) |
> | Computador Linux, macOS ou WSL com Docker (`bash instalar.sh --docker`) | ✅ instalada junto ([docker.md](../instalacao/docker.md)) |
> | Windows com Docker Desktop (`instalar-windows.bat`, opção 1) | ✅ instalada junto ([windows.md](../instalacao/windows.md)) |
> | cPanel, Windows com Laragon/XAMPP, `--local` sem Docker | ➖ use uma Evolution Go de outro servidor: em **Canais**, escolha *Evolution Go* e marque **Servidor próprio** |

## Sumário

- [Arquitetura](#arquitetura)
- [Instalação em um comando](#instalação-em-um-comando)
- [Ativação da licença](#ativação-da-licença)
- [Conectar um número](#conectar-um-número)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Rotas do OmniFlow](#rotas-do-omniflow)
- [Endpoints da Evolution Go usados](#endpoints-da-evolution-go-usados)
- [Atualização](#atualização)
- [Manutenção e solução de problemas](#manutenção-e-solução-de-problemas)
- [Arquivos desta integração](#arquivos-desta-integração)
- [Licença e marca](#licença-e-marca)

## Arquitetura

```
                       Internet (HTTPS)
                              │
                     ┌────────▼────────┐
                     │  Caddy (443)    │  opcional, certificado automático
                     └────────┬────────┘
                              │
  rede Docker "omniflow"      │
 ┌────────────────────────────┼─────────────────────────────────────────┐
 │                   ┌────────▼────────┐        ┌───────────────────┐   │
 │                   │  omniflow       │◄──────►│  mysql            │   │
 │                   │  Laravel + React│        │  dados do sistema │   │
 │                   └──┬──────────▲───┘        └───────────────────┘   │
 │   chamadas à API     │          │  webhooks (rota interna)           │
 │   apikey: GLOBAL ou  │          │  http://omniflow/api/webhooks/...  │
 │   token da instância │          │                                    │
 │                   ┌──▼──────────┴───┐        ┌───────────────────┐   │
 │                   │  evolution-go   │◄──────►│  postgres         │   │
 │                   │  :4000          │        │  evogo_auth/users │   │
 │                   └────────┬────────┘        └───────────────────┘   │
 │   worker · scheduler (mesma imagem do omniflow: filas e rotinas)     │
 └────────────────────────────┼─────────────────────────────────────────┘
                              │ WhatsApp Web (whatsmeow)
                              ▼
                       Servidores do WhatsApp
```

Como as partes conversam:

| De → Para | Como | Autenticação |
|---|---|---|
| OmniFlow → Evolution Go | `http://evolution-go:4000` (Docker) ou `http://127.0.0.1:4000` (VPS) | Cabeçalho `apikey`: `GLOBAL_API_KEY` para criar/apagar instâncias; token da instância para conectar e enviar |
| Evolution Go → OmniFlow | `POST /api/webhooks/evolution-go/{canal}/{segredo}` na rota interna | Segredo aleatório por canal (comparação em tempo constante) e token da instância |
| Navegador → OmniFlow | Tela de Canais e `/admin/evolution-go` | Sessão do usuário (admin da empresa ou super admin) |

Fluxo de uma mensagem recebida: a Evolution Go entrega o evento `Message` → o OmniFlow grava em `webhook_logs` e coloca na fila → o worker cria ou reaproveita o contato e o ticket, salva a mídia em `storage/app/public/ticket-media` e aplica menu, horário de atendimento e saudação.

Fluxo de uma resposta: o atendente responde → a mensagem nasce com status `sending` → a fila chama `POST /send/text` ou `/send/media` → o status vira `sent`, e depois `delivered` e `read` com os eventos `Receipt` (nunca volta para trás).

## Instalação em um comando

### Instalação completa (recomendada)

Sobe OmniFlow, MySQL, worker, agendador e Evolution Go juntos. Na VPS (o próprio script baixa o sistema):

```bash
read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
  https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
sudo -E bash instalar.sh --dominio atendimento.suaempresa.com.br --email voce@suaempresa.com.br
```

No computador: `bash instalar.sh --docker` (Linux, macOS, WSL) ou `instalar-windows.bat` › opção 1
(Windows com Docker Desktop). Passo a passo de cada um em [docs/instalacao](../instalacao/README.md).

O instalador:

1. Instala Docker e Docker Compose se faltarem (na VPS) e confere as portas.
2. Cria o `.env` do OmniFlow e o `infra/evolution-go/.env`, com chave da aplicação e senhas aleatórias.
3. Gera a `GLOBAL_API_KEY` **uma vez** e grava a mesma chave nos dois arquivos. Ao iniciar, o contêiner do OmniFlow ainda relê a chave do `.env` da Evolution Go, então as duas pontas nunca ficam diferentes.
4. Sobe tudo na rede interna `omniflow` e espera os healthchecks (`/up` do Laravel e `/server/ok` da Evolution Go).
5. Cria o super administrador.
6. Provisiona a instância padrão `omniflow` e registra o webhook apontando para `http://omniflow/api/webhooks/evolution-go/...`.

Sem domínio, o sistema fica em `http://IP_DO_SERVIDOR` (use `--porta 8080` para outra porta). No
computador, os dados da Evolution Go (sessões, registros e PostgreSQL) ficam em volumes do Docker
(`EVOLUTION_GO_VOLUME_*` no `infra/evolution-go/.env`), o que funciona também no Docker Desktop.

### Endereço da Evolution Go no navegador

O instalador já deixa a Evolution Go com endereço próprio para você abrir o Manager dela
(`/manager`, entra com a `GLOBAL_API_KEY`):

| Instalação | Endereço |
|---|---|
| VPS com domínio | `https://evolution.suaempresa.com.br/manager` (sugerido como `evolution.` + o domínio; troque com `--dominio-evolution` ou na pergunta). HTTPS pelo Caddy (Docker) ou Nginx + Certbot (modo direto) |
| VPS só com IP | `http://IP_DA_VPS:4000/manager` (porta liberada no `ufw`) |
| Computador (Docker, Windows) | `http://localhost:4000/manager` |

Crie o registro A do subdomínio apontando para a VPS. O endereço e a chave aparecem no fim da instalação
e ficam no arquivo de credenciais (`/root/omniflow-credenciais.txt` na VPS). O endereço também fica no
`.env` do sistema (`EVOLUTION_GO_PUBLIC_URL`) e aparece em **Sistema › Domínios e SSL**, com link para o
Manager. Nessa tela o domínio da Evolution Go já vem preenchido com o sugerido; se você salvar o domínio do
sistema antes de criar o registro A da Evolution Go, o sistema é aplicado e a Evolution Go entra quando
você salvar de novo.

### OmniFlow direto no servidor (modo direto da VPS)

```bash
sudo bash instalar.sh --modo vps --dominio atendimento.suaempresa.com.br --email voce@suaempresa.com.br
```

PHP 8.5, Nginx e MariaDB/MySQL são instalados no servidor, e só a Evolution Go roda em Docker, em `127.0.0.1:4000`, publicada pelo Nginx no endereço dela. Para pular a Evolution Go, use `--sem-evolution-go`.

### Só a Evolution Go

Para um OmniFlow que já está instalado no modo VPS:

```bash
sudo bash scripts/install-evolution-go.sh
```

| Opção | O que faz |
|---|---|
| `--source omniflow` | Usa a versão testada e fixada em `infra/evolution-go/VERSION` (padrão) |
| `--source oficial` | Usa a última versão publicada no repositório oficial |
| `--version 0.7.3` | Força uma versão |
| `--build` | Compila do código-fonte oficial em vez de baixar a imagem |
| `--whatsmeow COMMIT` | Compila com a biblioteca do WhatsApp Web (whatsmeow) neste commit, para quando o WhatsApp muda antes de sair Evolution Go nova. `--whatsmeow oficial` volta à da versão |
| `--email EMAIL` | E-mail da licença (`EVOLUTION_OPERATOR_EMAIL`) |
| `--port 4000` / `--bind 127.0.0.1` | Porta e IP publicados |
| `--data-dir PASTA` | Pasta dos volumes (padrão `/var/lib/omniflow/evolution-go`) |
| `--no-provision` | Não provisiona a instância no OmniFlow |

Os dois instaladores podem rodar de novo quando quiser: mantêm chaves, senhas e sessões e aplicam só o que mudou.

## Ativação da licença

A Evolution Foundation exige uma licença, que é gratuita para começar. Até ativar, a API responde `503 LICENSE_REQUIRED` em tudo, menos em `/server/ok` e `/license/*`. O OmniFlow detecta isso e mostra o aviso na tela, sem erros soltos.

**Pelo OmniFlow (mais fácil):** entre como super admin em **Evolution Go** (`/admin/evolution-go`) → **Ativar licença** → conclua o cadastro no portal da Evolution Foundation. Você volta para o OmniFlow com a licença ativa, e o canal padrão é criado em até 5 minutos (ou na hora, com **Provisionar agora**).

**Sem tela (reinstalações):** grave o e-mail usado no cadastro em `EVOLUTION_OPERATOR_EMAIL` (`infra/evolution-go/.env`) e reinicie. A Evolution Go se reativa sozinha:

```bash
sudo bash scripts/evolution-go.sh restart
```

## Conectar um número

1. Em **Canais**, abra o canal **WhatsApp (Evolution Go)**, criado pelo provisionamento, ou crie um em **Novo canal → Evolution Go**.
2. Clique em **Conectar** e escolha:
   - **QR Code:** no celular, abra WhatsApp → Aparelhos conectados → Conectar aparelho. O código se renova sozinho a cada 20 segundos.
   - **Código de pareamento:** informe o número com DDI e DDD (ex.: `5511999998888`) e digite o código de 8 letras no celular.
3. Quando o status ficar **Conectado**, use **Enviar teste** para conferir o envio.

No mesmo modal ficam **Reconectar**, **Reenviar webhook**, **Desconectar**, **Sair do WhatsApp** (encerra a sessão no celular) e **Excluir instância**.

Cada empresa pode ter vários números. Com **Servidor próprio**, a empresa usa outra Evolution Go (URL e chave dela). A chave fica criptografada no banco e nunca volta para o navegador.

## Variáveis de ambiente

### OmniFlow (`.env` da raiz)

| Variável | Padrão | Descrição |
|---|---|---|
| `EVOLUTION_GO_ENABLED` | `false` | Liga a integração com o servidor local. Os instaladores definem `true` |
| `EVOLUTION_GO_URL` | `http://127.0.0.1:4000` | Endereço da API. No Docker: `http://evolution-go:4000` |
| `EVOLUTION_GO_API_KEY` | vazio | Igual à `GLOBAL_API_KEY`. Preenchida pelo instalador e, no Docker, relida a cada início |
| `EVOLUTION_GO_WEBHOOK_BASE_URL` | `APP_URL` | Endereço do OmniFlow visto pela Evolution Go. No Docker: `http://omniflow` |
| `EVOLUTION_GO_AUTO_PROVISION` | `true` | Cria a instância padrão sozinho (a cada 5 minutos, até conseguir) |
| `EVOLUTION_GO_DEFAULT_INSTANCE` | `omniflow` | Nome da instância padrão |
| `EVOLUTION_GO_DEFAULT_TENANT_ID` | vazio | Empresa que recebe o canal padrão (vazio = a primeira cadastrada) |
| `EVOLUTION_GO_DEFAULT_CHANNEL_NAME` | `WhatsApp (Evolution Go)` | Nome do canal criado |
| `EVOLUTION_GO_EVENTS` | `MESSAGE,SEND_MESSAGE,READ_RECEIPT,CONNECTION,QRCODE` | Eventos assinados no webhook |
| `EVOLUTION_GO_TIMEOUT` / `EVOLUTION_GO_CONNECT_TIMEOUT` | `30` / `5` | Tempo limite das chamadas, em segundos |
| `EVOLUTION_GO_IGNORE_GROUPS` / `EVOLUTION_GO_IGNORE_STATUS` | `true` | Ignora grupos e status |
| `EVOLUTION_GO_REJECT_CALL` / `EVOLUTION_GO_REJECT_CALL_MESSAGE` | `false` / vazio | Recusa ligações e responde com a mensagem |
| `EVOLUTION_GO_ALWAYS_ONLINE` / `EVOLUTION_GO_READ_MESSAGES` | `false` | Aparece sempre online e marca como lidas |
| `EVOLUTION_GO_MEDIA_DISK` | `public` | Disco onde as mídias recebidas são salvas |
| `EVOLUTION_GO_QUEUE` | vazio | Fila dedicada para envios e webhooks |

### Evolution Go (`infra/evolution-go/.env`)

O modelo completo e comentado está em [`infra/evolution-go/.env.example`](../../infra/evolution-go/.env.example). As principais variáveis:

| Variável | Padrão | Descrição |
|---|---|---|
| `GLOBAL_API_KEY` | gerada | Chave mestra da API (64 caracteres) |
| `EVOLUTION_GO_VERSION` | `0.7.3` | Versão da imagem `evoapicloud/evolution-go` |
| `EVOLUTION_GO_BIND` / `EVOLUTION_GO_PORT` | `127.0.0.1` / `4000` | Onde a API é publicada no servidor |
| `EVOLUTION_GO_DATA_DIR` | `/var/lib/omniflow/evolution-go` | Volumes: `app` (sessões), `logs`, `postgres`, `backups` |
| `POSTGRES_PASSWORD` | gerada | Senha do PostgreSQL interno |
| `EVOLUTION_OPERATOR_EMAIL` | vazio | E-mail da licença, para reativação automática |
| `DATABASE_SAVE_MESSAGES` | `false` | Guarda as mensagens também na Evolution Go |
| `DEBUG_ENABLED` / `LOG_TYPE` | `WARN` / `json` | Nível e formato dos logs |
| `CONNECT_ON_STARTUP` | `true` | Reconecta as instâncias quando o contêiner sobe |
| `WEBHOOK_FILES` | `true` | Envia as mídias em base64 no webhook |
| `QRCODE_MAX_COUNT` | `5` | QR Codes gerados antes de expirar |
| `MINIO_*`, `AMQP_*`, `NATS_*`, `PROXY_*` | vazio | Armazenamento S3, filas externas e proxy de saída (opcionais) |

## Rotas do OmniFlow

| Método e rota | Quem usa | Para quê |
|---|---|---|
| `POST /api/webhooks/evolution-go/{canal}/{segredo}` | Evolution Go | Eventos de um canal (mensagens, recibos, conexão, QR) |
| `POST /api/webhooks/evolution-go` | Evolution Go | Webhook global. O canal é achado pelo `instanceId` |
| `PUT /api/channels/{id}/evolution-go` | Tela de Canais | Salva servidor, URL, chave e nome da instância |
| `POST /api/channels/{id}/evolution-go/connect` | Tela de Canais | Cria a instância se faltar, registra o webhook e inicia a conexão |
| `GET /api/channels/{id}/evolution-go/qr` | Modal de conexão | QR Code atual (imagem e código) |
| `POST /api/channels/{id}/evolution-go/pair` | Modal de conexão | Código de pareamento por número |
| `GET /api/channels/{id}/evolution-go/status` | Modal e card do canal | Status ao vivo |
| `POST …/reconnect`, `…/disconnect`, `…/logout`, `…/webhook`, `…/test` | Modal de conexão | Ações do canal |
| `DELETE /api/channels/{id}/evolution-go/instance` | Modal de conexão | Exclui a instância no servidor |
| `GET /api/evolution-go/server` | `/admin/evolution-go` | Saúde, licença, versão e canais (super admin) |
| `POST /api/evolution-go/provision` | `/admin/evolution-go` | Provisiona na hora |
| `POST /api/evolution-go/license/register` | `/admin/evolution-go` | Inicia a ativação da licença |
| `GET /evolution-go/license/callback` | Portal de licenças | Conclui a ativação e volta para a tela |

Comandos Artisan:

```bash
php artisan evolution-go:provision           # cria a instância padrão e ressincroniza webhooks
php artisan evolution-go:status --refresh    # status do servidor e de cada canal
php artisan evolution-go:reconnect NOME      # reconecta uma instância
php artisan evolution-go:reconnect --sync-webhooks   # regrava o webhook de todos os canais
```

No Docker, rode com `docker compose exec omniflow php artisan ...`.

## Endpoints da Evolution Go usados

Conferidos no código-fonte oficial da versão fixada. A referência completa está em [`oficial/swagger.yaml`](oficial/swagger.yaml) e na [wiki versionada](oficial/).

| Endpoint | Chave | Uso no OmniFlow |
|---|---|---|
| `GET /server/ok` | nenhuma | Healthcheck |
| `GET /license/status`, `/license/register`, `/license/activate` | nenhuma | Licença |
| `POST /instance/create`, `GET /instance/all`, `GET /instance/info/{id}`, `DELETE /instance/delete/{id}` | global | Instâncias |
| `POST /instance/forcereconnect/{id}` | global | Reconexão forçada |
| `POST /instance/connect` | instância | Conecta e registra webhook e eventos |
| `GET /instance/status`, `GET /instance/qr`, `POST /instance/pair` | instância | Status, QR Code e pareamento |
| `POST /instance/reconnect`, `/instance/disconnect`, `DELETE /instance/logout` | instância | Ações de conexão |
| `PUT /instance/{id}/advanced-settings` | instância | Grupos, status, ligações, sempre online |
| `POST /send/text`, `POST /send/media` | instância | Envio de texto, imagem, vídeo, áudio e documento |
| `POST /send/sticker` | instância | Figurinha (URL http; a Evolution Go converte para WebP) |
| `POST /message/delete` | instância | Apagar para todos |
| `GET /user/contacts` | instância | Sincronizar contatos da agenda |
| `POST /user/check`, `/message/markread` | instância | Validação de número e leitura |

## Atualização

A atualização acompanha o GitHub, sem esperar versão nova. Você escolhe de onde vem:

| Origem | O que instala |
|---|---|
| **Seu projeto** (`--source omniflow`, padrão) | A versão definida em `infra/evolution-go/VERSION` do **seu repositório no GitHub**, lida na hora (não precisa atualizar o sistema antes) |
| **Projeto oficial** (`--source oficial`) | O **último código** do GitHub da Evolution Foundation, compilado no servidor (alguns minutos, com a versão atual no ar) |
| Versão oficial publicada (`--source oficial-versao`) | A última versão publicada pela Evolution Foundation (imagem pronta) |

```bash
# Pelo seu projeto
sudo bash scripts/evolution-go.sh update

# Pelo último código oficial
sudo bash scripts/evolution-go.sh update --source oficial

# Uma versão específica, ou compilando do código oficial
sudo bash scripts/evolution-go.sh update --version 0.7.3
sudo bash scripts/evolution-go.sh update --source oficial --build

# WhatsApp Web mais novo que o da versão oficial (ex.: whatsmeow de 09/12/2026)
sudo bash scripts/evolution-go.sh update --whatsmeow c9d56b97bb4c

# Ver o que está instalado e o que existe
bash scripts/evolution-go.sh version
```

O `update` faz backup antes, prepara a imagem nova com a atual ainda no ar, troca em segundos, espera a API responder e ressincroniza os webhooks. As sessões do WhatsApp ficam no volume, então ninguém precisa ler o QR Code de novo. Se a versão nova não compilar, não baixar ou não responder em 4 minutos, **a anterior volta sozinha**.

Para atualizar o OmniFlow inteiro: `sudo bash /opt/omniflow/instalar.sh --atualizar`.

**Atualização incremental:** o painel compara o código instalado com o do seu projeto e com o do
projeto oficial e lista os commits e arquivos que mudaram; sem novidade, o botão fica desligado. Na
compilação, os módulos Go e os pacotes já compilados ficam em cache no servidor (BuildKit), então só o que
mudou é baixado e recompilado.

Pelo painel: **Sistema › Atualização › Atualizar só a Evolution Go** ou **Super admin › Evolution Go › Atualizar a Evolution Go**, com os botões **pelo meu projeto** e **pelo projeto oficial** (o agente `scripts/atualizador.sh` roda o mesmo `update`).

Para atualizar a documentação oficial versionada aqui: `bash scripts/evolution-go-sync-docs.sh`.

## Manutenção e solução de problemas

| Comando | O que faz |
|---|---|
| `bash scripts/evolution-go.sh status` | Contêineres, saúde da API, licença e canais |
| `bash scripts/evolution-go.sh logs [linhas]` | Logs em tempo real |
| `sudo bash scripts/evolution-go.sh restart` | Reinicia a Evolution Go e o PostgreSQL dela |
| `sudo bash scripts/evolution-go.sh reconnect NOME` | Reconecta uma instância travada |
| `sudo bash scripts/evolution-go.sh backup` | Backup do banco, das sessões e do `.env` (guarda os 14 últimos) |
| `sudo bash scripts/evolution-go.sh restore ARQUIVO` | Restaura um backup |

Os backups ficam em `/var/lib/omniflow/evolution-go/backups/evolution-go-AAAAMMDD-HHMMSS.tar.gz`. Copie-os para fora do servidor. Para backup diário automático:

```bash
echo "30 3 * * * root bash /opt/omniflow/scripts/evolution-go.sh backup >/dev/null 2>&1" | sudo tee /etc/cron.d/omniflow-evolution-go
```

### Problemas comuns

**A tela mostra "Aguardando ativação da licença".** Ative em `/admin/evolution-go` ([veja acima](#ativação-da-licença)). Para conferir: `curl -s http://127.0.0.1:4000/license/status`.

**"Serviço fora do ar".** Rode `bash scripts/evolution-go.sh status`. Se o contêiner estiver reiniciando, veja `bash scripts/evolution-go.sh logs 200`. As causas mais comuns são senha do PostgreSQL trocada no `.env` depois da primeira instalação, ou pouco espaço em disco (`df -h`).

**Instância travada em "Conectando" ou "Reconectando".**

1. No modal do canal, clique em **Reconectar**.
2. Se não resolver: `sudo bash scripts/evolution-go.sh reconnect NOME_DA_INSTANCIA`.
3. Ainda travada: **Sair do WhatsApp** e conecte de novo pelo QR Code.

A rotina automática roda a cada 10 minutos: confere no servidor o status real de cada número (inclusive dos
que aparecem como conectados) e reconecta os que caíram.

**O QR Code não aparece.**

1. Clique em **Gerar QR Code**. Se o servidor não entregar o QR, o OmniFlow recria a sessão sozinho
   (`/instance/reconnect`) e tenta de novo; não precisa reiniciar o contêiner.
2. Se a tela disser que o WhatsApp recusou a versão do motor (erro 405, cliente desatualizado), atualize a
   Evolution Go em **Sistema › Atualização**. A API WhatsApp BOB já busca sozinha a versão atual do WhatsApp Web.
3. Ainda sem QR: use a aba **Código de pareamento** com o número do celular.

**Número aparece "Conectado", mas parou de receber mensagens (instância "zumbi").** Acontece com qualquer API
não oficial depois de muito tempo ligada. A **sanitização diária** (04:30) reinicia a conexão, sem pedir QR, dos
números conectados que estão sem nenhum evento há mais de 6 horas (`EVOLUTION_GO_ZOMBIE_HOURS`). Para rodar na
hora: `php artisan evolution-go:reconnect --sanitizar` (BOB: `whatsapp-bob:reconnect --sanitizar`).

**Mensagens não chegam no OmniFlow.**

1. Confira o webhook: no modal, **Reenviar webhook** (ou `php artisan evolution-go:reconnect --sync-webhooks`).
2. Veja os últimos eventos recebidos: tabela `webhook_logs` (`gateway = evolution_go`).
3. No modo VPS, a Evolution Go precisa alcançar o OmniFlow. Com `APP_URL` local, o instalador usa `http://host.docker.internal`; com domínio, o endereço público.
4. Confira se o worker está rodando: `docker compose ps worker` ou `systemctl status omniflow-worker`.

**Respostas ficam com status "falhou".** Abra a mensagem no ticket para ver o motivo. Sem licença ou com o número desconectado, o envio falha com a mensagem do servidor. Depois de reconectar, envie de novo.

**Porta 4000 em uso.** Reinstale com outra porta: `sudo bash scripts/install-evolution-go.sh --port 4100`.

**Mover para outro servidor.** Faça `backup` no servidor antigo, copie o arquivo e o repositório, rode o instalador no novo e depois `restore ARQUIVO`.

## Arquivos desta integração

```
infra/evolution-go/
  docker-compose.yml        Evolution Go + PostgreSQL (healthchecks, volumes, rede omniflow)
  docker-compose.build.yml  Build local a partir do código oficial
  Dockerfile                Compila uma tag do repositório oficial
  .env.example              Todas as variáveis, comentadas
  VERSION                   Versão testada pelo OmniFlow
  postgres/                 Criação dos bancos evogo_auth e evogo_users
scripts/
  install-evolution-go.sh   Instalação idempotente (Ubuntu/Debian)
  evolution-go.sh           status, logs, restart, update, backup, restore, reconnect
  evolution-go-sync-docs.sh Atualiza docs/evolution-go/oficial
app/Services/EvolutionGo/   Cliente HTTP, serviço do canal, webhooks e provisionamento
app/Http/Controllers/
  Webhooks/EvolutionWebhookController.php
  Channels/EvolutionGoController.php
  Admin/EvolutionGoServerController.php
config/evolution-go.php
docs/evolution-go/oficial/  Wiki, swagger, CHANGELOG e licenças do projeto oficial
```

## Licença e marca

A Evolution Go é distribuída pela Evolution Foundation sob a **Apache License 2.0**. O texto da licença, o `NOTICE` e a política de marca estão em [`oficial/`](oficial/). O OmniFlow usa a imagem oficial sem modificações. "Evolution" e "Evolution Go" são marcas da Evolution Foundation, citadas aqui só para identificar o software integrado. Veja também [THIRD-PARTY-NOTICES.md](../../THIRD-PARTY-NOTICES.md).
