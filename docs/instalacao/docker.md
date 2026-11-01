# 💻 Instalar no computador com Docker (Linux, macOS e WSL)

[← Guia de instalação](README.md) · No Windows, veja [windows.md](windows.md)

Instala o **sistema completo** no seu computador, igual a uma VPS: OmniFlow, MySQL, fila de envios,
tarefas agendadas e a **Evolution Go (WhatsApp por QR Code)**, cada um num contêiner do Docker. Não mexe
no seu sistema (não instala PHP, MySQL nem Nginx) e no fim o navegador abre em `http://localhost:8080`
com o super administrador já criado.

Serve para testar, treinar a equipe ou atender numa rede interna. Para atender clientes pela internet
com domínio e HTTPS, use uma [VPS](vps.md).

## Passo 1: instalar o Docker

| Sistema | Como |
|---|---|
| **Ubuntu / Debian / Mint** | `curl -fsSL https://get.docker.com \| sudo sh` e depois `sudo usermod -aG docker $USER` (saia e entre de novo na sessão) |
| **Fedora / outras** | Siga <https://docs.docker.com/engine/install/> |
| **macOS** | Baixe o **Docker Desktop** em <https://www.docker.com/products/docker-desktop>, instale e abra uma vez |
| **Windows com WSL** | Veja [windows.md](windows.md) (opção 1 já faz tudo pelo Docker Desktop) |

Confira no terminal: `docker compose version` deve mostrar a versão. No Docker Desktop, reserve pelo
menos **4 GB de memória** em *Settings › Resources*.

## Passo 2: baixar o auto instalador

O comando pede o token de leitura do GitHub ([como criar](antes-de-comecar.md#3-token-do-github-repositório-privado)):

```bash
cd ~
read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
  https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
```

> **Não digite `SEU_TOKEN`.** O primeiro comando pede o token e você cola o seu (o texto não aparece
> enquanto cola, é normal). Sem um token válido o GitHub responde `404`, porque o repositório é privado.
> Como criar o token: [Antes de começar › Token](antes-de-comecar.md#3-token-do-github-repositório-privado).

Sem token: baixe o código pelo navegador (GitHub › botão verde **Code** › **Download ZIP**), extraia e
rode o passo 3 de dentro da pasta.

Já tem a pasta do sistema (zip ou `git clone`)? Pule este passo e rode o passo 3 de dentro dela.

## Passo 3: rodar

```bash
bash instalar.sh --docker
```

Sozinho (só o arquivo), ele baixa o sistema na pasta `omniflow` ao lado e continua de lá; se o
repositório for privado, pede o token. Depois pergunta:

| Pergunta | Exemplo |
|---|---|
| Nome da empresa/sistema | `Minha Empresa` |
| Seu nome | Nome do super administrador |
| Seu e-mail | É o login |
| Senha de acesso | Mínimo 8 caracteres. Enter gera uma, mostrada no fim |
| E-mail da licença da Evolution Go | Enter para ativar depois pelo painel |

Na primeira vez leva de 10 a 20 minutos (monta a imagem do sistema e baixa MySQL, Evolution Go e
PostgreSQL). Nas próximas, segundos. No fim:

```
OmniFlow instalado
  Endereço ........... http://localhost:8080
  Login .............. voce@email.com
  Credenciais ........ /home/voce/omniflow-credenciais.txt (só a sua conta lê)
  Evolution Go ....... http://localhost:4000/manager (chave GLOBAL_API_KEY nas credenciais)
  Parar / ligar ...... cd /home/voce/omniflow && docker compose stop  |  docker compose start
```

O navegador abre sozinho. Entre e siga os [Primeiros passos](depois-de-instalar.md): ative a licença da
Evolution Go em **Sistema › Evolution Go** e conecte o WhatsApp em **Canais**.

**Outra porta:** `bash instalar.sh --docker --porta 9000`. **Sem perguntas:**
`ADMIN_EMAIL=voce@email.com ADMIN_SENHA='Senha#Forte1' bash instalar.sh --docker -y`.

> **O instalador confere o Docker antes de começar** e resolve o que der, sempre perguntando antes:
>
> | Situação | O que ele faz |
> |---|---|
> | Docker não instalado (Ubuntu/Debian/Mint) | Oferece instalar pelo instalador oficial (pede a senha do `sudo`) |
> | Serviço do Docker parado | Oferece ligar (`sudo systemctl enable --now docker`). No macOS/WSL, abre e espera o Docker Desktop |
> | Seu usuário sem permissão (`permission denied` em `/var/run/docker.sock`) | Oferece colocar você no grupo `docker` e **continua na mesma hora**, sem precisar sair e entrar na sessão |
> | Já está no grupo, mas a sessão é antiga | Continua sozinho com o grupo `docker` |
> | Falta o `docker compose` v2 | Explica como instalar (`sudo apt install docker-compose-plugin`) |
>
> Se preferir não deixar ele mexer: `sudo usermod -aG docker $USER` e `newgrp docker`, ou rode com
> `sudo bash instalar.sh --docker`. Com `-y` (sem perguntas) ele só explica o que fazer. Veja os
> [Problemas comuns](problemas-comuns.md#docker-vps-e-computador).
>
> **Precisa do código completo** (git clone, Download ZIP ou o próprio instalador baixando). O
> `omniflow.zip` da aba Releases não traz o `Dockerfile` nem a pasta `docker/`; se rodar a partir dele, o
> instalador completa a pasta com o código do GitHub (pede o token) sem mexer no `.env` e nos dados.

## Como funciona

```
  navegador ──► localhost:8080 ──► omniflow (sistema + interface)
                                     │   ▲
                                     │   │ webhooks pela rede interna do Docker
                                     ▼   │
                 mysql (dados)       evolution-go ──► postgres (sessões e instâncias)
                 worker (fila)       scheduler (rotinas)
```

- Tudo roda na rede interna `omniflow`. A Evolution Go entrega as mensagens direto no sistema, sem
  passar pela internet, e a chave dela (`GLOBAL_API_KEY`) é a mesma nos dois `.env`.
- Os dados ficam em **volumes do Docker** (`omniflow_omniflow-mysql`, `omniflow_omniflow-storage` e
  `omniflow_evolution-go-*`): sobrevivem a reinícios, atualizações e ao `docker compose down`.
- A Evolution Go fica disponível só no próprio computador, em `http://localhost:4000/manager`. O
  endereço e a chave para entrar (`GLOBAL_API_KEY`) aparecem no fim da instalação e ficam no arquivo de
  credenciais.

## Comandos do dia a dia (dentro da pasta do sistema)

| Comando | O que faz |
|---|---|
| `docker compose stop` / `docker compose start` | Desliga / liga tudo |
| `docker compose ps` | Situação dos contêineres |
| `docker compose logs -f omniflow` | Registros do sistema |
| `bash instalar.sh --diagnostico` | Confere tudo de uma vez |
| `bash instalar.sh --atualizar` | Baixa a versão nova e reaplica, sem perder dados |
| `bash scripts/evolution-go.sh status` | Evolution Go e licença |
| `bash scripts/evolution-go.sh backup` | Backup das sessões do WhatsApp (em `infra/evolution-go/backups`) |
| `docker compose down -v` | **Apaga tudo**, inclusive os dados (para recomeçar do zero) |

Os contêineres voltam sozinhos quando o computador reinicia (desde que o Docker abra junto).

## Acessar de outros computadores da rede

O sistema responde em todas as interfaces na porta escolhida. Descubra o IP do computador
(`hostname -I` no Linux, *Ajustes › Rede* no macOS) e abra `http://IP:8080` nos outros computadores.
Para o login funcionar por esse endereço, troque `APP_URL` no arquivo `.env` para `http://IP:8080` e
rode `docker compose up -d`.
