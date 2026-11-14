# Guia de instalação

OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.

Nunca instalou um sistema? Sem problema: cada guia explica cada clique, e os comandos são só copiar e
colar. Os auto instaladores fazem quase tudo sozinhos: baixam o sistema, criam o banco com senha
aleatória, configuram o domínio com HTTPS, a fila de envios, as tarefas agendadas e a Evolution Go
(WhatsApp), e no fim mostram o endereço e o login.

## 1. Escolha onde instalar

| | Onde | Guia | WhatsApp pela Evolution Go | Tempo |
|---|---|---|---|---|
| 🖥️ | **VPS** (servidor próprio na internet) | [vps.md](vps.md) | ✅ instalada junto | 10 a 20 min |
| 💻 | **Computador com Docker** (Linux, macOS ou WSL) | [docker.md](docker.md) | ✅ instalada junto | 10 a 20 min |
| 🪟 | **Windows** (Docker Desktop ou Laragon/XAMPP) | [windows.md](windows.md) | ✅ com o Docker Desktop | 10 a 30 min |
| 🐧 | **Computador sem Docker** (Linux ou macOS) | [computador.md](computador.md) | ➖ só servidor externo | 5 a 10 min |
| 🌐 | **Hospedagem cPanel** (compartilhada) | [cpanel.md](cpanel.md) | ➖ só servidor externo | 15 a 30 min |

Leia antes: **[Antes de começar](antes-de-comecar.md)** (o que você precisa e como baixar o sistema).
Depois de instalar: **[Primeiros passos](depois-de-instalar.md)** (licença da Evolution Go, conectar o
WhatsApp, e-mail, domínio, pagamentos e backup). Deu erro? **[Problemas comuns](problemas-comuns.md)** e **[Recuperação](recuperacao.md)**.

### Qual escolher?

- **Vai atender clientes de verdade?** Use uma **VPS**. É a única opção que fica no ar 24 horas com
  domínio, HTTPS e todos os canais: WhatsApp pela Evolution Go (QR Code) e pela API oficial da Meta,
  Instagram, Facebook, Telegram, e-mail e chat do site.
- **Já paga uma hospedagem com cPanel?** Funciona todo o sistema e todos os canais oficiais. A
  Evolution Go precisa de Docker, que a hospedagem compartilhada não tem: use uma Evolution Go
  instalada em outro servidor (por exemplo, numa VPS pequena).
- **Só quer conhecer ou testar no seu computador?** Use o **Docker** (tem tudo, inclusive o WhatsApp
  pela Evolution Go) ou, sem Docker, o modo simples.

## 2. Como cada instalação funciona

| | VPS modo Docker (padrão) | VPS modo direto | Computador com Docker / Windows opção 1 | Computador sem Docker / Windows opção 2 | cPanel |
|---|---|---|---|---|---|
| Comando | `sudo bash instalar.sh` | `sudo bash instalar.sh --modo vps` | `bash instalar.sh --docker` · `instalar-windows.bat` › 1 | `bash instalar.sh --local` · `instalar-windows.bat` › 2 | `bash instalar.sh --cpanel` ou só o navegador |
| Baixa o sistema sozinho | ✅ | ✅ | ✅ (Linux/macOS) | ✅ (Linux/macOS) | ✅ (Terminal) |
| Servidor web | Apache no contêiner + Caddy (HTTPS) | Nginx + PHP 8.5 + Certbot | Apache no contêiner | Servidor do PHP | Apache da hospedagem |
| Banco de dados | MySQL 8.4 no contêiner | MariaDB no servidor | MySQL 8.4 no contêiner | MySQL/MariaDB do computador | MySQL da hospedagem (criado pela UAPI) |
| Fila de envios | contêiner `omniflow-worker` | serviço `omniflow-worker` (systemd) | contêiner `omniflow-worker` | junto com o servidor | cron |
| Tarefas agendadas | contêiner `omniflow-scheduler` | cron a cada minuto | contêiner `omniflow-scheduler` | junto com o servidor | cron (Trabalhos Cron) |
| Evolution Go | contêiner, chave e webhook automáticos | contêiner ao lado, chave e webhook automáticos | contêiner, chave e webhook automáticos | servidor externo | servidor externo |
| HTTPS | automático (Let's Encrypt) | automático (Let's Encrypt) | não precisa (localhost) | não precisa | AutoSSL do cPanel |
| Termina no navegador? | Não: já cria o administrador | Não | Não | Sim, instalador do navegador | Sim, instalador do navegador |

Nos modos que terminam no navegador, o **instalador do navegador** abre sozinho no endereço do sistema:
confere o servidor, pede o banco (já preenchido quando o auto instalador criou) e o super
administrador, e cria as tabelas. Depois de instalado, o endereço `/install` deixa de existir.

## 3. Auto instaladores

| Arquivo | O que faz |
|---|---|
| [`instalar.sh`](../../instalar.sh) | Um arquivo para tudo no Linux/macOS. Sem opção, instala na VPS. `--docker` instala completo no computador, `--local` prepara o computador sem Docker, `--cpanel` prepara a hospedagem, `--atualizar` atualiza ([guia](atualizacao.md)), `--diagnostico` confere tudo ([guia](diagnostico.md)), `--desinstalar` remove em 5 níveis ([guia](desinstalacao.md)). `--ajuda` lista todas as opções. Pode rodar de novo quantas vezes quiser: mantém senhas, chaves e dados. |
| [`instalar-windows.bat`](../../instalar-windows.bat) | Dois cliques no Windows. Opção 1: completo pelo Docker Desktop ([`scripts/windows/instalar-docker.ps1`](../../scripts/windows/instalar-docker.ps1)). Opção 2: Laragon ou XAMPP, acha o PHP, cria o banco e abre o instalador do navegador. |
| [`scripts/install-evolution-go.sh`](../../scripts/install-evolution-go.sh) | Só a Evolution Go, para quem já tem o OmniFlow instalado direto no servidor ou quer um servidor de WhatsApp separado. |
| [`scripts/evolution-go.sh`](../../scripts/evolution-go.sh) | Manutenção da Evolution Go: `status`, `logs`, `restart`, `update`, `backup`, `restore`. |
| [`docs/ferramentas/empacotar.sh`](../ferramentas/empacotar.sh) | Gera o `omniflow.zip` pronto (bibliotecas e interface compiladas). O GitHub também gera, veja [Antes de começar](antes-de-comecar.md#2-baixar-o-sistema). |

Todos são testados a cada mudança no GitHub (aba **Actions** › **CI**): uma VPS Ubuntu 24.04 é
instalada do zero nos modos Docker e direto, e o teste entra no sistema com o administrador criado.

## 4. Atualizar e mudar de servidor

**A atualização acompanha o GitHub, não as versões.** Toda alteração enviada para a `main` do seu
repositório já pode ser instalada: a tela **Sistema › Atualização** compara o código instalado com o
último do GitHub, mostra o que mudou e atualiza com um clique. Ali você também atualiza **só a Evolution
Go**, escolhendo de onde: pelo **seu projeto** (a versão definida em `infra/evolution-go/VERSION` do seu
repositório) ou pelo **projeto oficial** (o último código do GitHub da Evolution Foundation, compilado no
servidor).

Em toda atualização: backup do banco antes, conversas, arquivos, `.env` e sessões do WhatsApp mantidos, e
os canais seguem conectados. Se algo falhar, o sistema volta sozinho para o código que estava
funcionando (e a Evolution Go para a versão anterior).

| Onde | Como atualizar |
|---|---|
| VPS | Painel › **Atualização**, ou `sudo bash /opt/omniflow/instalar.sh --atualizar` (backup, último código e reaplica tudo; o WhatsApp continua conectado) |
| Computador com Docker | `bash instalar.sh --atualizar` na pasta do sistema |
| Windows | Baixe a versão nova por cima (sem apagar o `.env` e a pasta `storage`) e rode o `instalar-windows.bat` de novo |
| cPanel e computador sem Docker | Painel › **Atualização** › Atualizar agora, ou envie o zip novo por cima e rode `php artisan omniflow:atualizar` |

**Mudar de servidor sem perder nada:** no servidor antigo, **Backup/Restore** › gerar backup completo e
baixar. Instale no servidor novo, entre e use **Backup/Restore** › enviar e restaurar. Depois aponte o
domínio para o servidor novo e, na Evolution Go, leia o QR Code de novo (as sessões do WhatsApp ficam no
servidor antigo; veja `bash scripts/evolution-go.sh backup` para levá-las junto).

## 5. Publicar uma versão nova (para o dono do repositório)

Para atualizar os servidores **não precisa publicar versão**: cada push na `main` monta sozinho o
`omniflow.zip` do último código na release fixa **`codigo-atual`** (aba **Releases**, marcada como
pré-release). É dele que o cPanel e a hospedagem baixam pelo botão **Atualizar agora** (uns 5 minutos
depois do push; antes disso a tela avisa que o pacote está sendo montado). VPS e Docker baixam o código
direto do GitHub.

Publicar uma versão numerada continua opcional, para marcar um marco:

1. Suba o número em `config/app.php` e `package.json` e escreva a seção dela no `CHANGELOG.md`.
2. Depois do merge na `main`: aba **Actions** › **Pacote para instalação** › **Run workflow** › em
   **versao** digite o número (ex.: `12.4.0`) › **Run workflow**.
3. Em uns 5 minutos a release `v12.4.0` aparece na aba **Releases**, com o `omniflow.zip`, o
   `omniflow.zip.sha256` e as notas do CHANGELOG. Enviar uma tag `v*` pelo git faz o mesmo.

Depois de instalado, veja o [manual do sistema](../manual/README.md), tela por tela.
