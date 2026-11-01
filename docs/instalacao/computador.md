# 🐧 Instalar no computador sem Docker (Linux e macOS)

[← Guia de instalação](README.md) · Windows: [windows.md](windows.md) · Com WhatsApp pela Evolution Go: [docker.md](docker.md)

O modo mais leve: usa o PHP e o MySQL/MariaDB do próprio computador e o servidor embutido do PHP. O
`instalar.sh --local` confere o PHP, instala as bibliotecas, compila a interface se preciso, **cria o
banco e o usuário** no MySQL/MariaDB e abre o **instalador do navegador**, onde você cria o super
administrador.

> A Evolution Go (WhatsApp por QR Code) precisa de Docker. Para tê-la no computador, use
> [docker.md](docker.md). Neste modo funcionam o WhatsApp oficial (Meta) e uma Evolution Go externa.

## Linux (Ubuntu, Debian, Mint)

### Passo 1: programas

```bash
sudo apt update
sudo apt install -y php-cli php-mysql php-mbstring php-xml php-curl php-zip php-gd php-intl \
  mariadb-server unzip curl git
php -v    # precisa ser 8.3 ou mais novo
```

**PHP mais antigo que 8.3** (Ubuntu 22.04, Debian 12)? Antes do comando acima:
Ubuntu: `sudo add-apt-repository -y ppa:ondrej/php` · Debian: siga <https://packages.sury.org/php/README.txt>.
Depois instale com a versão no nome: `php8.3-cli php8.3-mysql php8.3-mbstring ...`.

Usando o código do repositório (e não o `omniflow.zip`)? Instale também o Node.js 22 ou mais novo
(<https://nodejs.org>) para compilar a interface.

### Passo 2: baixar e rodar

Escolha **um** dos dois jeitos.

**Jeito A, sem token (mais fácil):** no navegador, entre no GitHub com a conta que tem acesso ao
repositório, abra **[Releases › última versão](https://github.com/Edton180/omniflow-connect-pay/releases/latest)**
e clique em **`omniflow.zip`** para baixar. Depois, no terminal:

```bash
unzip -o "$(xdg-user-dir DOWNLOAD 2>/dev/null || echo ~/Downloads)/omniflow.zip" -d ~/omniflow && cd ~/omniflow
bash instalar.sh --local
```

(O comando acha sozinho a pasta de downloads, mesmo com o Linux em português. Se salvou o zip em outro
lugar, troque o caminho.)

**Jeito B, pelo terminal com token:** o comando pede o token e o instalador baixa o sistema sozinho
na pasta `~/omniflow`:

```bash
cd ~
read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
  https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
bash instalar.sh --local
```

> **Não digite `SEU_TOKEN`.** O primeiro comando pede o token e você cola o seu (o texto não aparece
> enquanto cola, é normal). Sem um token válido o GitHub responde `404`, porque o repositório é privado.
> Como criar o token: [Antes de começar › Token](antes-de-comecar.md#3-token-do-github-repositório-privado).

Para criar o banco ele entra no MySQL/MariaDB como `root` (pode pedir a senha do `sudo`). Se não
conseguir, ele avisa e você cria à mão:

```bash
sudo mysql -e "CREATE DATABASE omniflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'omniflow'@'localhost' IDENTIFIED BY 'troque-esta-senha';
GRANT ALL ON omniflow.* TO 'omniflow'@'localhost';"
```

### Passo 3: terminar no navegador

O navegador abre em `http://127.0.0.1:8000` com o instalador:

1. **Sistema:** nome e endereço (já preenchido).
2. **Banco de dados:** já vem preenchido quando o instalador criou o banco; **deixe a senha em branco**
   que ele usa a que gravou (ou digite a mostrada no terminal).
3. **Administrador:** seu nome, e-mail (login) e senha.
4. **WhatsApp:** endereço e chave de uma Evolution Go externa (opcional).

Clique em **Instalar**. Em segundos a tela de acesso abre.

**Deixe o terminal aberto** enquanto usa o sistema: ele também roda as tarefas agendadas (fila de
envios, e-mails, cobranças). Para parar: **Ctrl+C**. Para abrir outro dia: `bash instalar.sh --local`
na pasta do sistema.

## macOS

```bash
# Homebrew: https://brew.sh
brew install php mysql
brew services start mysql
cd ~
read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
  https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
bash instalar.sh --local
```

Ou baixe o `omniflow.zip` pelo navegador (jeito A do passo 2). O MySQL do Homebrew vem com `root` sem
senha: o instalador cria o banco sozinho. Siga o passo 3 acima.

## Dicas

- Outra porta: `PORTA=9000 bash instalar.sh --local`.
- Arquivos enviados: `storage/app/public`. Backups: `storage/app/private/backups`.
- Para outros computadores da rede acessarem, use o [Docker](docker.md) ou uma [VPS](vps.md).
- Vai mandar para uma hospedagem depois? Use o `omniflow.zip` e o guia do [cPanel](cpanel.md).

## Problemas comuns

| Mensagem | Solução |
|---|---|
| `curl: (22) ... 404` | O token não foi colado (ficou `SEU_TOKEN`) ou está errado. Use o jeito A do passo 2 ou crie o token de novo |
| `PHP não encontrado` / `É preciso o PHP 8.3` | Instale o PHP 8.3+ (passo 1) |
| `Extensões do PHP faltando: gd zip` | `sudo apt install php8.3-gd php8.3-zip` (troque pela sua versão) |
| `Falta a interface compilada` | Use o `omniflow.zip` ou instale o Node.js 22+ e rode de novo |
| `Não deu para entrar no banco como root` | Crie o banco à mão (passo 2) e informe no instalador |
| `Access denied for user` no instalador | Senha do banco errada: use a mostrada no terminal ou a que você criou |
| `Porta 8000 ocupada` | O instalador tenta a próxima sozinho; ou use `PORTA=9000` |

Mais em [Problemas comuns](problemas-comuns.md).
