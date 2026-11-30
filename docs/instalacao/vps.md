# 🖥️ Instalar na VPS (recomendado)

[← Guia de instalação](README.md) · Leia antes: [Antes de começar](antes-de-comecar.md)

Guia para um servidor próprio com **Ubuntu 22.04/24.04 ou Debian 12** (Contabo, Hostinger VPS,
DigitalOcean, Vultr, Hetzner, AWS Lightsail, Oracle Cloud...). Você só copia e cola comandos. Com o auto
instalador leva de 10 a 20 minutos e no fim o sistema está no ar com:

- o OmniFlow (sistema e interface) no seu domínio, com **HTTPS** gratuito e renovação automática;
- o banco de dados criado com senha aleatória;
- a **fila de envios** e as **tarefas agendadas** ligadas (cobranças, e-mails, backups);
- a **Evolution Go** (WhatsApp por QR Code) instalada e já ligada ao sistema, com chave e webhook, e
  com **endereço próprio com HTTPS** (ex.: `https://evolution.suaempresa.com.br/manager`) para você abrir
  o painel dela no navegador;
- o **super administrador** criado com o e-mail e a senha que você escolher;
- o firewall liberado e as credenciais guardadas em `/root/omniflow-credenciais.txt`.

> **Vai usar um painel de VPS (aaPanel, CloudPanel, HestiaCP, CyberPanel)?** Ele ocupa as portas 80 e
> 443. Use o [passo a passo manual](#instalação-manual-sem-o-auto-instalador): crie no painel um site
> PHP 8.3+ apontando para a pasta `public/`, o banco e o cron, e instale a Evolution Go com
> `sudo bash scripts/install-evolution-go.sh`.

## Visão geral

| Passo | O que fazer | Tempo |
|---|---|---|
| 1 | Apontar o domínio para a VPS | 2 min (a propagação pode levar algumas horas) |
| 2 | Entrar na VPS pelo SSH | 1 min |
| 3 | Baixar o auto instalador (um arquivo) | 1 min |
| 4 | Rodar o auto instalador e responder às perguntas | 10 a 20 min |
| 5 | Entrar no sistema e ativar a licença da Evolution Go | 5 min |

## Passo 1: apontar o domínio para a VPS

No site onde você comprou o domínio (Registro.br, GoDaddy, Hostinger, Cloudflare...), abra a área de
**DNS** e crie um registro do tipo **A**:

| Tipo | Nome | Valor |
|---|---|---|
| A | `atendimento` (para `atendimento.suaempresa.com.br`) ou `@` (para o domínio sem nada antes) | IP da sua VPS |
| A | `evolution` (para `evolution.suaempresa.com.br`, o endereço da Evolution Go) | IP da sua VPS |

- O IP vem no e-mail do provedor da VPS ou no painel dele.
- **Cloudflare:** deixe a nuvem **cinza** ("DNS only") durante a instalação. Depois pode ligar a laranja
  com SSL no modo *Full (strict)*.
- Para conferir, no seu computador: `ping atendimento.suaempresa.com.br` deve responder com o IP da VPS.
- O segundo registro é para abrir a Evolution Go pelo navegador. O instalador sugere
  `evolution.` + o seu domínio e você pode trocar (ex.: `whatsapp.suaempresa.com.br`), desde que crie o
  registro A com o mesmo nome. Sem ele o WhatsApp funciona igual; só o painel da Evolution Go fica sem
  endereço até o DNS apontar.

Não tem domínio ainda? Pode instalar mesmo assim: o sistema fica no IP da VPS, sem HTTPS, e você coloca
o domínio depois em **Sistema › Domínios e SSL** (veja [Domínio depois](#domínio-depois-da-instalação)).

## Passo 2: entrar na VPS pelo SSH

O provedor envia o IP, o usuário (geralmente `root`) e a senha.

- **Windows 10/11:** abra o **Terminal** ou o **PowerShell** e digite `ssh root@IP_DA_VPS`.
- **macOS / Linux:** abra o **Terminal** e digite `ssh root@IP_DA_VPS`.

Na primeira vez, responda `yes` e depois digite a senha (ela não aparece enquanto você digita, é normal).
Para colar no terminal: botão direito do mouse (Windows) ou **Ctrl+Shift+V** (Linux).

Se o usuário não for `root` (ex.: `ubuntu` na AWS e na Oracle), use `sudo` na frente dos comandos, como
nos exemplos abaixo.

## Passo 3: baixar o auto instalador

Um arquivo só. Ele mesmo baixa o sistema no passo 4. O comando pede o token de leitura do GitHub
([como criar](antes-de-comecar.md#3-token-do-github-repositório-privado)):

```bash
cd /root
read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
  https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
```

> **Não digite `SEU_TOKEN`.** O primeiro comando pede o token e você cola o seu (o texto não aparece
> enquanto cola, é normal). Sem um token válido o GitHub responde `404`, porque o repositório é privado.
> Como criar o token: [Antes de começar › Token](antes-de-comecar.md#3-token-do-github-repositório-privado).

No passo 4, use `sudo -E bash instalar.sh ...` (o `-E` passa o token adiante) ou cole o token de novo
quando o instalador pedir.

Confira: `ls -l instalar.sh` deve mostrar o arquivo. Se aparecer `404`, o token está errado ou sem
acesso ao repositório.

**Prefere enviar o ZIP?** Envie o `omniflow.zip` por SFTP (WinSCP ou FileZilla, porta 22) para `/root`,
rode `apt-get install -y unzip && unzip omniflow.zip -d /root/omniflow` e, no passo 4, use
`sudo bash /root/omniflow/instalar.sh`. O instalador copia o sistema para `/opt/omniflow` sozinho. No modo
Docker (o padrão) ele completa a pasta com o código do GitHub, porque o zip não traz o `Dockerfile`; o
modo direto (`--modo vps`) usa o zip como está.

## Passo 4: rodar o auto instalador

```bash
sudo bash instalar.sh
```

Ele pergunta, uma coisa de cada vez. Responda e aperte **Enter** (Enter sozinho usa o valor entre
colchetes):

| Pergunta | O que responder |
|---|---|
| Token do GitHub | Só aparece se o repositório for privado: cole o mesmo token do passo 3 (não aparece ao colar) |
| Tipo de instalação | `1` Docker (**recomendado**) ou `2` direto no servidor. Veja [Docker ou direto?](#docker-ou-direto-no-servidor) |
| Domínio do sistema | `atendimento.suaempresa.com.br` (sem `https://`). Enter vazio = usar o IP, sem HTTPS |
| Nome da empresa/sistema | Aparece nas telas e nos e-mails, ex.: `Sua Empresa Atendimento` |
| Seu nome | Nome do super administrador |
| Seu e-mail | É o **login** do sistema |
| Senha de acesso | Mínimo 8 caracteres (não aparece ao digitar). **Enter gera uma senha forte**, mostrada no fim |
| E-mail para o certificado HTTPS | Enter usa o seu e-mail. A Let's Encrypt avisa nele se o certificado tiver problema |
| Instalar a Evolution Go? | Só no modo direto: `S` instala o WhatsApp por QR Code |
| E-mail da licença da Evolution Go | Enter para ativar depois pelo painel (mais fácil) |
| Endereço da Evolution Go | Enter usa o sugerido (`evolution.suaempresa.com.br`). Digite outro subdomínio ou `nao` para não ter endereço próprio. Só aparece quando você informou o domínio |

Aparece um **resumo**. Confira e aperte **Enter** para começar. Daí em diante não pergunta mais nada:

1. Confere o servidor (sistema, memória, disco) e cria 2 GB de memória de troca se a VPS tiver pouca.
2. Baixa o sistema em `/opt/omniflow`.
3. Confere se o domínio do sistema e o da Evolution Go já apontam para a VPS (só avisa, não para).
4. Libera o firewall (`ufw`) para SSH, HTTP e HTTPS, se ele estiver ligado.
5. Gera o `.env` com chave da aplicação, senhas do banco e a chave da Evolution Go.
6. **Docker:** instala o Docker, monta a imagem do OmniFlow e sobe MySQL, sistema, fila, agendador,
   Evolution Go, PostgreSQL e o Caddy (HTTPS automático).
   **Direto:** instala Nginx, PHP 8.5, MariaDB, Composer e Node.js, cria o banco, compila a interface,
   configura o Nginx, emite o certificado com o Certbot e liga o serviço `omniflow-worker` e o cron;
   depois instala a Evolution Go em Docker ao lado.
7. Cria as tabelas, os dados padrão e o **super administrador**.
8. Liga a Evolution Go ao sistema (chave, instância padrão e webhook interno) e publica a Evolution Go no
   endereço dela com HTTPS (Caddy no Docker, Nginx + Certbot no modo direto).
9. Agenda o agente de domínios (para trocar o domínio pelo painel).

No fim aparece:

```
OmniFlow instalado
  Endereço ........... https://atendimento.suaempresa.com.br
  Modo ............... docker
  Login .............. voce@suaempresa.com.br
  Senha .............. a que você digitou
  Evolution Go ....... https://evolution.suaempresa.com.br/manager (chave GLOBAL_API_KEY nas credenciais)
  Credenciais ........ /root/omniflow-credenciais.txt (só a sua conta lê)
  Diagnóstico ........ sudo bash /opt/omniflow/instalar.sh --diagnostico
  Atualizar .......... sudo bash /opt/omniflow/instalar.sh --atualizar
```

O login, a senha, os dados do banco, o endereço da Evolution Go e a chave dela (`GLOBAL_API_KEY`, que
entra no Manager da Evolution Go) ficam em `/root/omniflow-credenciais.txt`:
`sudo cat /root/omniflow-credenciais.txt`.

> **Endereço da Evolution Go sem domínio.** Instalando só com o IP, a Evolution Go fica em
> `http://IP_DA_VPS:4000/manager` (porta 4000 liberada no `ufw`; libere também no firewall do provedor,
> se ele tiver um). É sem HTTPS: assim que tiver domínio, cadastre os dois em **Sistema › Domínios e SSL**.

**Deu erro?** A mensagem diz em que etapa parou. Corrija o que ela pedir e rode **o mesmo comando de
novo**: o instalador continua de onde parou e não perde nada. Veja [Problemas comuns](problemas-comuns.md).

<details>
<summary>Instalar sem perguntas (várias VPS, script do provedor)</summary>

Passe as respostas antes do comando e acrescente `-y`. O que não for passado usa o padrão:

```bash
sudo DOMINIO=atendimento.suaempresa.com.br EMPRESA="Sua Empresa" ADMIN_NOME="Ana Silva" \
  ADMIN_EMAIL=ana@suaempresa.com.br ADMIN_SENHA='Senha#Forte1' GITHUB_TOKEN=SEU_TOKEN \
  bash instalar.sh -y
```

Outras variáveis: `MODO=vps`, `EMAIL_SSL=...`, `EVOLUTION_EMAIL=...`,
`DOMINIO_EVOLUTION=whatsapp.suaempresa.com.br` (padrão `evolution.` + o domínio; `nao` para nenhum),
`SEM_EVOLUTION_GO=1` (só modo vps), `PORTA=8080` (sem domínio), `DESTINO=/srv/omniflow` (outra pasta). Também existem como opções:
`sudo bash instalar.sh --ajuda`.

</details>

## Passo 5: entrar e ativar o WhatsApp

1. Abra o endereço mostrado no fim e entre com o e-mail e a senha.
2. Menu **Sistema › Evolution Go** › **Ativar licença**. Conclua o cadastro grátis no portal da
   Evolution Foundation; você volta para o sistema com a licença ativa. O canal padrão é criado sozinho
   em até 5 minutos (ou na hora, com **Provisionar agora**).
3. Menu **Canais** › **WhatsApp (Evolution Go)** › **Conectar** › leia o QR Code no celular
   (WhatsApp › Aparelhos conectados › Conectar um aparelho), ou use o código de pareamento.

Continue em **[Primeiros passos](depois-de-instalar.md)**: e-mail para recuperação de senha, pagamentos,
empresas clientes e backup.

## Docker ou direto no servidor?

| | Docker (padrão) | Direto no servidor |
|---|---|---|
| Para quem | Quase todo mundo | Quem quer o PHP e o Nginx "na mão" ou já usa Nginx para outros sites |
| Isolamento | Cada parte num contêiner; não mexe no resto da VPS | Instala PHP 8.5, Nginx e MariaDB no sistema |
| HTTPS | Caddy, automático e renovado sozinho | Certbot, automático e renovado sozinho |
| Portas usadas | 80 e 443 (Caddy) | 80 e 443 (Nginx) |
| Outros sites na mesma VPS | Não (o Caddy fica com as portas) | Sim, com outros blocos `server` no Nginx |
| Onde ficam os dados | Volumes `omniflow_omniflow-mysql` e `omniflow_omniflow-storage`; Evolution Go em `/var/lib/omniflow/evolution-go` | `/opt/omniflow/storage`, MariaDB do sistema; Evolution Go em `/var/lib/omniflow/evolution-go` |
| Registros | `cd /opt/omniflow && docker compose logs -f omniflow` | `/opt/omniflow/storage/logs` e `journalctl -u omniflow-worker` |

Os dois usam a mesma Evolution Go em Docker. Depois de instalado não dá para trocar de modo na mesma
pasta: faça um backup e instale numa VPS nova.

## Domínio depois da instalação

Instalou sem domínio, ou quer trocar? Aponte o registro A (passo 1), entre como super administrador e
abra **Sistema › Domínios e SSL**. Informe o domínio do sistema (e, se quiser, um para a Evolution Go,
ex.: `evolution.suaempresa.com.br`) e salve. Em até 1 minuto o servidor configura o proxy, emite os
certificados, atualiza o endereço e recadastra os webhooks dos canais. O resultado aparece na mesma tela.

### Renovação do certificado

Não precisa fazer nada: o agente do servidor (`/etc/cron.d/omniflow-dominios`) confere duas vezes por
dia. No Docker ele garante que o Caddy está no ar (o Caddy renova sozinho); no modo direto roda
`certbot renew` e recarrega o Nginx. A validade de cada certificado aparece em **Sistema › Domínios e
SSL**, com os botões **Conferir agora** e **Renovar agora**, e os super administradores recebem um e-mail
quando faltam 14 dias ou menos. Para rodar à mão: `sudo bash /opt/omniflow/scripts/dominios.sh --renovar`
(o registro fica em `/var/log/omniflow-dominios.log`).

## Atualizar

```bash
sudo bash /opt/omniflow/instalar.sh --atualizar
```

Faz o backup do banco, baixa o **último código do GitHub** (não precisa esperar versão nova), reconstrói e
reaplica tudo, mantendo senhas, chaves, conversas, arquivos e dados. A Evolution Go não é reiniciada:
**o WhatsApp continua conectado** e as mensagens que chegarem durante a atualização entram normalmente.
Se alguma etapa falhar, o instalador **volta sozinho para o código anterior** e deixa o sistema no ar.

Também dá para atualizar pelo painel: **Sistema › Atualização** mostra o que mudou no GitHub e atualiza o
sistema todo ou só a Evolution Go (pelo seu projeto ou pelo projeto oficial). Outro ramo: `OMNIFLOW_UPDATE_BRANCH`
no `.env` (padrão `main`).

## Comandos úteis

| Comando | O que faz |
|---|---|
| `sudo bash /opt/omniflow/instalar.sh --diagnostico` | Confere site, banco, fila, agendador, Evolution Go, licença, certificado e disco |
| `sudo bash /opt/omniflow/instalar.sh` | Reaplica a configuração (corrige permissões, serviços e chaves) sem perder nada |
| `cd /opt/omniflow && docker compose ps` | Contêineres e situação (modo Docker) |
| `cd /opt/omniflow && docker compose logs -f omniflow` | Registros do sistema (modo Docker) |
| `cd /opt/omniflow && docker compose restart` | Reinicia tudo (modo Docker) |
| `sudo systemctl status omniflow-worker` | Fila de envios (modo direto) |
| `bash /opt/omniflow/scripts/evolution-go.sh status` | Saúde da Evolution Go, licença e canais |
| `bash /opt/omniflow/scripts/evolution-go.sh logs` | Registros da Evolution Go |
| `bash /opt/omniflow/scripts/evolution-go.sh backup` | Backup das sessões do WhatsApp e do banco da Evolution Go |
| `cd /opt/omniflow && docker compose exec -u www-data omniflow php artisan omniflow:backup --arquivos` | Backup do sistema agora (modo Docker; no modo direto: `sudo -u www-data php artisan omniflow:backup --arquivos`) |
| `... php artisan omniflow:admin email@x.com --password='NovaSenha1'` | Troca a senha do super administrador |

Backups automáticos: banco todo dia às 2h e arquivos aos domingos, em **Backup/Restore** (baixe cópias
com frequência para fora da VPS).

## Instalação manual (sem o auto instalador)

Use só se não puder usar o auto instalador (painel de VPS, outra distribuição). Exemplo para Ubuntu 24.04:

```bash
# 1. Programas
sudo add-apt-repository -y ppa:ondrej/php && sudo apt update
sudo apt install -y nginx mariadb-server git unzip curl php8.5-fpm php8.5-cli php8.5-mysql \
  php8.5-mbstring php8.5-xml php8.5-curl php8.5-gd php8.5-zip php8.5-bcmath php8.5-intl
curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash - && sudo apt install -y nodejs

# 2. Banco (troque SENHA_FORTE)
sudo mysql -e "CREATE DATABASE omniflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'omniflow'@'localhost' IDENTIFIED BY 'SENHA_FORTE';
CREATE USER 'omniflow'@'127.0.0.1' IDENTIFIED BY 'SENHA_FORTE';
GRANT ALL ON omniflow.* TO 'omniflow'@'localhost'; GRANT ALL ON omniflow.* TO 'omniflow'@'127.0.0.1';"

# 3. Sistema
sudo git clone https://github.com/Edton180/omniflow-connect-pay.git /opt/omniflow   # usuário: seu login, senha: o token
cd /opt/omniflow && sudo cp .env.example .env && sudo nano .env
#    APP_URL=https://atendimento.suaempresa.com.br  DB_HOST=127.0.0.1  DB_PASSWORD=SENHA_FORTE
#    OMNIFLOW_INSTALL_MODE=vps  QUEUE_WORKER_DAEMON=true
sudo chown -R www-data:www-data /opt/omniflow
sudo -u www-data composer install --no-dev --optimize-autoloader
sudo -u www-data npm ci && sudo -u www-data npm run build
sudo -u www-data php artisan key:generate --force
sudo -u www-data php artisan migrate --seed --force
sudo -u www-data php artisan omniflow:admin voce@suaempresa.com.br --password='SuaSenha1' --name="Seu Nome"
```

4. **Nginx:** um bloco `server` com `root /opt/omniflow/public;`, `client_max_body_size 70M;`,
   `try_files $uri $uri/ /index.php?$query_string;` e o PHP em `unix:/run/php/php8.5-fpm.sock` (o
   instalador gera esse arquivo em `/etc/nginx/sites-available/omniflow`). HTTPS:
   `sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d SEU_DOMINIO`.
5. **Cron:** `echo "* * * * * www-data cd /opt/omniflow && php artisan schedule:run >> /dev/null 2>&1" | sudo tee /etc/cron.d/omniflow`.
6. **Fila:** um serviço systemd com `ExecStart=/usr/bin/php /opt/omniflow/artisan queue:work --sleep=1 --tries=3`
   e `User=www-data`.
7. **Evolution Go:** `sudo bash /opt/omniflow/scripts/install-evolution-go.sh`.

## Problemas comuns

Veja a lista completa em [Problemas comuns](problemas-comuns.md). Os mais frequentes na VPS:

- **O HTTPS não saiu:** o domínio ainda não aponta para a VPS ou as portas 80/443 estão bloqueadas no
  firewall do **provedor** (Oracle Cloud, AWS e Google Cloud têm um firewall próprio no painel). Corrija
  e rode o instalador de novo, ou salve em **Sistema › Domínios e SSL**.
- **"A porta 80 está em uso":** outro servidor web (Apache, Nginx de um painel) está ligado. Desligue-o
  (`sudo systemctl disable --now apache2 nginx`) ou use o modo direto, que usa o Nginx.
- **Falta de memória durante a instalação:** o instalador cria swap sozinho; se a VPS não permitir,
  contrate 2 GB de memória.
- **Evolution Go "aguardando licença":** ative em **Sistema › Evolution Go › Ativar licença**.
