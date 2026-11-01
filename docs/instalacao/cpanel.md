# 🌐 Instalar em hospedagem com cPanel

[← Guia de instalação](README.md)

Funciona em qualquer hospedagem com PHP 8.3+ e MySQL. Todos os módulos funcionam; os canais WhatsApp
Cloud API (oficial), Instagram, Facebook, Telegram, e-mail e webchat também. A **Evolution Go** precisa de
Docker, que a hospedagem compartilhada não tem: use uma Evolution Go instalada em outro servidor (informe o
endereço e a chave no instalador ou em **Evolution Go**).

## Passo 1: ativar o HTTPS

No cPanel, abra **SSL/TLS Status** e clique em **Run AutoSSL** para o domínio (ou subdomínio) do sistema.

## Passo 2: escolher o PHP 8.3 ou mais novo

Em **MultiPHP Manager** (ou **Selecionar versão do PHP**), escolha **PHP 8.3, 8.4 ou 8.5** para o domínio e
ative as extensões `pdo_mysql`, `mbstring`, `fileinfo`, `gd`, `zip`, `curl`, `dom`, `xml` e `intl`.

## Passo 3: criar o banco de dados

Em **Assistente de banco de dados MySQL**: crie o banco (ex.: `conta_omniflow`), crie o usuário com uma
senha forte e marque **TODOS OS PRIVILÉGIOS**. Anote banco, usuário e senha (o cPanel coloca o prefixo da
conta nos nomes).

## Passo 4: enviar os arquivos

1. Em **Gerenciador de arquivos**, abra a pasta do domínio (`public_html` ou a pasta do subdomínio).
2. **Carregar** › envie o `omniflow.zip` › clique nele com o botão direito › **Extract**.
3. Confira se os arquivos ocultos vieram (**Configurações** › **Mostrar arquivos ocultos**): `.htaccess`,
   `.env.example` e `public/.htaccess`.

O ideal é o domínio apontar para a pasta `public/` (em **Domínios**, ajuste a *raiz do documento*). Se não
der, deixe na raiz: o `.htaccess` encaminha tudo para `public/` e bloqueia o acesso ao resto (`.env`,
`storage`, `vendor`).

## Passo 5: rodar o instalador

Abra o endereço do sistema no navegador. O instalador abre sozinho:

1. **Sistema**: nome e endereço.
2. **Banco de dados**: servidor `localhost`, porta `3306`, o banco, o usuário e a senha do passo 3.
3. **Administrador**: nome, e-mail e senha do super administrador.
4. **WhatsApp**: endereço e GLOBAL_API_KEY de uma Evolution Go (opcional).

Clique em **Instalar**. Em segundos as tabelas são criadas e a tela de acesso abre.

## Passo 6: configurar o cron

Em **Trabalhos Cron**, adicione (uma vez por minuto, `* * * * *`):

```
cd /home/SUA_CONTA/public_html && /usr/local/bin/php artisan schedule:run >> /dev/null 2>&1
```

Troque o caminho pela pasta do sistema. Sem o cron, a fila de envios, a leitura
dos e-mails, a conferência de pagamentos e o backup diário não rodam.

## Atalho pelo Terminal: `instalar.sh --cpanel`

Se o cPanel tem **Terminal**, depois de extrair o zip rode:

```bash
cd ~/public_html && bash instalar.sh --cpanel
```

Ele acha o PHP 8.3+ do servidor, cria o banco e o usuário pela UAPI, ajusta permissões e `.htaccess`,
liga o cron e mostra os dados para o passo 5.

## Atualizar para uma nova versão

1. Faça um backup em **Backup/Restore** e baixe-o.
2. Envie o `omniflow.zip` novo e extraia por cima (**sem apagar** o `.env` e a pasta `storage/`).
3. No Terminal: `php artisan omniflow:atualizar`. Sem Terminal, crie um cron único com o mesmo comando
   e apague-o depois de rodar.

## Problemas comuns

- **Página em branco ou erro 500:** confira as permissões de `storage/` e `bootstrap/cache/` (755) e veja
  `storage/logs/laravel.log`.
- **Erro 404 nas telas:** o `.htaccess` não foi enviado (arquivos ocultos) ou o `mod_rewrite` está desligado.
- **"Usuário ou senha do banco incorretos":** o banco e o usuário levam o prefixo da conta, e o usuário
  precisa estar adicionado ao banco com todos os privilégios.
- **Mensagens ficam "enviando" ou e-mails não são lidos:** o cron do passo 6 não está ativo.
