# 🌐 Instalar em hospedagem com cPanel

[← Guia de instalação](README.md) · Leia antes: [Antes de começar](antes-de-comecar.md)

Funciona em qualquer hospedagem com **PHP 8.3+**, **MySQL** e **cron** (Hostinger, HostGator, KingHost,
Locaweb, UOL Host...). Todos os módulos funcionam, e também os canais WhatsApp oficial (Cloud
API da Meta), Instagram, Facebook, Telegram, e-mail e chat do site.

> **WhatsApp por QR Code (Evolution Go):** precisa de Docker, que a hospedagem compartilhada não tem.
> Use uma Evolution Go instalada em outro servidor (uma VPS pequena com
> `sudo bash scripts/install-evolution-go.sh`) e informe o endereço e a chave no instalador, ou depois em
> **Canais** › Evolution Go › **Servidor próprio**.

## Visão geral

| Passo | O que fazer | Com Terminal | Sem Terminal |
|---|---|---|---|
| 1 | Criar o subdomínio e ativar o HTTPS | ✋ você | ✋ você |
| 2 | Escolher o PHP 8.3+ | ✋ você | ✋ você |
| 3 | Enviar o `omniflow.zip` e extrair | ✋ você | ✋ você |
| 4 | Banco, permissões, `.htaccess` e cron | 🤖 `bash instalar.sh --cpanel` | ✋ você (passos 4b e 6) |
| 5 | Instalador do navegador (administrador) | ✋ você | ✋ você |

## Passo 1: subdomínio e HTTPS

1. No cPanel, **Domínios** (ou **Subdomínios**) › crie `atendimento.suaempresa.com.br`.
2. Em **Raiz do documento** (*Document Root*), coloque `omniflow/public` (o sistema vai ficar em
   `~/omniflow` e só a pasta `public/` fica visível na internet, o mais seguro).
3. **SSL/TLS Status** › marque o domínio › **Run AutoSSL**. Em alguns minutos o cadeado aparece.

> Sua hospedagem não deixa escolher a raiz? Use a pasta do domínio (`public_html`) no passo 3: o
> `.htaccess` da raiz encaminha tudo para `public/` e bloqueia o acesso ao resto (`.env`, `storage`,
> `vendor`).

## Passo 2: PHP 8.3 ou mais novo

**MultiPHP Manager** (ou **Selecionar versão do PHP**) › marque o domínio › **PHP 8.3**, 8.4 ou 8.5 ›
**Aplicar**. Na tela de extensões (*Extensions*), deixe marcadas: `pdo_mysql`, `mbstring`, `fileinfo`,
`gd`, `zip`, `curl`, `dom`, `xml`, `intl` e `opcache`.

## Passo 3: enviar os arquivos

1. Baixe o **`omniflow.zip`** ([onde encontrar](antes-de-comecar.md#2-baixar-o-sistema)): ele já traz as
   bibliotecas e a interface compilada.
2. **Gerenciador de arquivos** › crie a pasta `omniflow` na pasta inicial (ao lado de `public_html`).
3. Abra a pasta › **Carregar** › envie o `omniflow.zip` › volte, clique no zip com o botão direito ›
   **Extract** › extraia em `/home/SUA_CONTA/omniflow`.
4. **Configurações** (canto de cima) › marque **Mostrar arquivos ocultos**. Confira se existem
   `.htaccess`, `.env.example` e `public/.htaccess`. Pode apagar o `omniflow.zip`.

## Passo 4: auto instalador pelo Terminal (recomendado)

No cPanel, abra **Terminal** (em *Avançado*) e rode:

```bash
cd ~/omniflow && bash instalar.sh --cpanel
```

Ele faz sozinho:

1. Acha o PHP 8.3+ do servidor (o `php` do Terminal às vezes é mais antigo que o do site).
2. Confere as extensões, as bibliotecas e a interface.
3. Cria o `.env` com a chave do sistema e o modo produção.
4. **Cria o banco e o usuário pela UAPI do cPanel** (com o prefixo da conta e senha forte), dá todos os
   privilégios e testa a conexão.
5. Acerta as permissões, confere os `.htaccess` e cria o link das imagens.
6. **Liga o cron** (uma vez por minuto) para a fila, os e-mails, as cobranças e o backup.

No fim mostra o banco, o usuário e a senha (guardados também em `~/omniflow-credenciais.txt`). Vá para o
passo 5.

> Sem o zip: coloque só o arquivo `instalar.sh` em `~/omniflow` e rode o mesmo comando; ele baixa o
> pacote da última versão publicada (aba Releases), pedindo o token se o repositório for privado.

### Passo 4b: sem Terminal (manual)

1. **Assistente de banco de dados MySQL**: crie o banco (ex.: `conta_omniflow`), crie o usuário com uma
   senha forte (botão **Gerador de senha**) e marque **TODOS OS PRIVILÉGIOS**. Anote os três (o cPanel
   põe o prefixo da conta nos nomes).
2. **Gerenciador de arquivos**: clique com o botão direito em `storage` › **Change Permissions** › `755`
   (o mesmo para `bootstrap/cache`).
3. Faça o passo 6 (cron) depois do passo 5.

## Passo 5: instalador do navegador

Abra `https://atendimento.suaempresa.com.br`. O instalador abre sozinho:

1. **Sistema:** nome da empresa e endereço (já preenchido; confira se está com `https://`).
2. **Banco de dados:** servidor `localhost`, porta `3306`, banco e usuário (já preenchidos quando o
   passo 4 criou; a senha pode ficar em branco, ele usa a gravada).
3. **Administrador:** seu nome, e-mail (login) e senha.
4. **WhatsApp:** endereço e `GLOBAL_API_KEY` de uma Evolution Go externa (opcional).

Clique em **Instalar**. Em segundos as tabelas são criadas e a tela de acesso abre. Depois de instalado,
o endereço `/install` deixa de existir.

## Passo 6: cron (só sem Terminal)

**Trabalhos Cron** › *Configuração comum*: **Uma vez por minuto** (`* * * * *`) › Comando:

```
cd /home/SUA_CONTA/omniflow && /usr/local/bin/php artisan schedule:run >> /dev/null 2>&1
```

Troque `SUA_CONTA` pelo usuário do cPanel. Se a hospedagem tiver várias versões de PHP, use o caminho da
8.3+, por exemplo `/opt/cpanel/ea-php83/root/usr/bin/php`. Sem o cron, as mensagens ficam "enviando", os
e-mails não são lidos e as cobranças e backups não rodam.

## Depois de instalar

Siga os [Primeiros passos](depois-de-instalar.md): e-mail (SMTP) para recuperação de senha, pagamentos,
empresas clientes e backup.

## Atualizar para uma nova versão

**Pelo painel (mais fácil):** **Sistema › Atualização** › **Atualizar agora**. Faz backup, baixa e aplica
a versão nova sem tirar os canais do ar.

**Manual:** **Backup/Restore** › gere e baixe um backup. Envie o `omniflow.zip` novo para `~/omniflow` e
extraia por cima (**sem apagar** o `.env` e a pasta `storage/`). No Terminal:
`cd ~/omniflow && php artisan omniflow:atualizar`. Sem Terminal, crie um cron único com esse comando e
apague-o depois de rodar.

## Problemas comuns

| Sintoma | Solução |
|---|---|
| Página em branco ou erro 500 | Permissões de `storage/` e `bootstrap/cache/` (755) e veja `storage/logs/laravel.log` |
| Erro 404 nas telas | O `.htaccess` não foi enviado (arquivos ocultos) ou a raiz do documento não aponta para `omniflow/public` |
| "Usuário ou senha do banco incorretos" | O banco e o usuário levam o prefixo da conta, e o usuário precisa estar **adicionado ao banco** com todos os privilégios |
| `A UAPI não criou o usuário` | A senha foi recusada pela regra de força do cPanel ou o limite de bancos do plano acabou; crie pelo painel (passo 4b) |
| `É preciso o PHP 8.3` no Terminal | O instalador procura sozinho; se não achar, rode com o caminho completo: `/opt/cpanel/ea-php83/root/usr/bin/php artisan ...` |
| Mensagens ficam "enviando" | O cron do passo 6 não está ativo |
| Erro 419 (página expirada) ao entrar | O endereço no `.env` (`APP_URL`) está com `https` mas o certificado ainda não saiu: rode o AutoSSL ou troque para `http` |

Mais em [Problemas comuns](problemas-comuns.md).
