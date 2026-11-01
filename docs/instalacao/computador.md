# 💻 Instalar no computador (localhost)

[← Guia de instalação](README.md)

Para usar numa rede interna ou conhecer o sistema. Funciona no Windows, Linux e macOS.

## Windows (Laragon, recomendado, ou XAMPP)

### Passo 1: instalar o Laragon

Baixe o **Laragon Full** em <https://laragon.org/download> e instale (ele traz PHP, MySQL e Composer).
Abra o Laragon e clique em **Start All**. Confira em **Menu › PHP › Versão** que o PHP é 8.3 ou mais novo
(se não for, baixe o PHP 8.3+ "Thread Safe" em <https://windows.php.net/download> e descompacte em
`C:\laragon\bin\php`).

> **XAMPP:** instale o XAMPP com PHP 8.3+, ligue o **MySQL** no painel e, no `php.ini` (botão **Config**
> do Apache), tire o `;` das linhas `extension=gd`, `extension=zip`, `extension=intl`, `extension=fileinfo`.

### Passo 2: criar o banco

No Laragon: **Banco de dados** (abre o HeidiSQL) › botão direito › **Criar novo › Banco de dados** ›
nome `omniflow`, agrupamento `utf8mb4_unicode_ci`. No XAMPP, use o phpMyAdmin (`http://localhost/phpmyadmin`).

### Passo 3: rodar o auto instalador

1. Descompacte o `omniflow.zip` numa pasta (ex.: `C:\laragon\www\omniflow`).
2. No Laragon, clique em **Terminal**, entre na pasta e rode `instalar-windows.bat`
   (ou dê dois cliques no arquivo, se o `php` estiver no PATH do Windows).
3. O navegador abre o instalador. No passo **Banco de dados** use: servidor `127.0.0.1`, porta `3306`,
   banco `omniflow`, usuário `root`, senha em branco.

Deixe a janela aberta enquanto usa o sistema; uma segunda janela minimizada roda as tarefas agendadas.
Para abrir de novo outro dia, rode o `instalar-windows.bat` de novo.

## Linux (Ubuntu 24.04 / Debian 13)

```bash
sudo apt-get install -y php8.3-cli php8.3-mysql php8.3-mbstring php8.3-xml php8.3-curl php8.3-zip \
  php8.3-gd php8.3-intl mariadb-server unzip
sudo mysql -e "CREATE DATABASE omniflow CHARACTER SET utf8mb4; CREATE USER 'omniflow'@'localhost' IDENTIFIED BY 'troque-esta-senha'; GRANT ALL ON omniflow.* TO 'omniflow'@'localhost';"
unzip omniflow.zip -d omniflow && cd omniflow
bash instalar.sh --local
```

O navegador abre o instalador em `http://127.0.0.1:8000`. Use o banco e o usuário criados acima.
Com o código do repositório em vez do zip, o instalador também baixa as bibliotecas (Composer) e compila
a interface (precisa do Node.js 22 ou mais novo).

> Quer o WhatsApp pela Evolution Go no seu Linux? Instale o Docker e use `sudo bash instalar.sh`
> (modo docker), como numa [VPS](vps.md).

## macOS

```bash
brew install php mysql && brew services start mysql
mysql -uroot -e "CREATE DATABASE omniflow CHARACTER SET utf8mb4"
unzip omniflow.zip -d omniflow && cd omniflow && bash instalar.sh --local
```

## Dicas

- Para outra porta: `PORTA=9000 bash instalar.sh --local` (no Windows o instalador procura uma livre).
- Para outras máquinas da rede acessarem, use uma [VPS](vps.md) ou o modo docker.
- Os arquivos enviados ficam em `storage/app/public` e os backups em `storage/app/private/backups`.

## Problemas comuns

- **"PHP não encontrado":** rode pelo Terminal do Laragon/XAMPP ou adicione a pasta do PHP ao PATH.
- **"Extensão do PHP desativada":** ative a linha `extension=...` indicada no `php.ini` e rode de novo.
- **"Access denied" no banco:** no Laragon/XAMPP o usuário é `root` com senha em branco; no Linux, use o
  usuário criado no comando acima.
