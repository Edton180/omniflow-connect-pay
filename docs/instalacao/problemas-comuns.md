# 🛠️ Problemas comuns na instalação

[← Guia de instalação](README.md)

**Regra de ouro:** todos os auto instaladores podem ser rodados de novo. Se algo falhar, a mensagem diz
em que etapa parou; corrija o que ela pedir e rode **o mesmo comando outra vez**. Nada é perdido: senhas,
chaves, banco e arquivos são mantidos.

Para ver o que está errado numa instalação que já terminou:

```bash
sudo bash /opt/omniflow/instalar.sh --diagnostico   # VPS
bash instalar.sh --diagnostico                      # Docker no computador (na pasta do sistema)
bash instalar.sh --diagnostico --relatorio          # relatório para o suporte, sem senhas
```

Guias: [diagnóstico](diagnostico.md) · [recuperação](recuperacao.md) · [atualização](atualizacao.md) ·
[desinstalação](desinstalacao.md) · [contêineres, volumes e backup](containers-e-volumes.md)

## Arquivos de configuração, senhas dos bancos e pasta errada

| Mensagem | Causa e solução |
|---|---|
| `not a directory: Are you trying to mount a directory onto a file` / `infra/evolution-go/.env` é uma pasta | O Docker criou uma pasta no lugar do `.env` ao reiniciar um contêiner depois que a pasta do sistema foi apagada ou movida. Rode o instalador de novo: ele guarda a pasta, recupera as senhas e recria o arquivo ([recuperação](recuperacao.md)) |
| `password authentication failed` / `28P01` (PostgreSQL) | O volume antigo tem outra senha. Rode o instalador de novo ou `bash scripts/evolution-go.sh sincronizar-senha`: a senha é sincronizada sem apagar dados |
| `Access denied for user` (MySQL) | Mesma causa no banco do OmniFlow. Rode o instalador de novo: ele sincroniza as senhas sem apagar dados |
| `não é uma instalação completa do OmniFlow` ao rodar `--atualizar` | A pasta atual não é a instalação (ex.: `~/omniflow` que só tem `infra/evolution-go/.env`). O instalador procura a instalação real e continua por lá; se não achar, não baixa nada ([atualização](atualizacao.md)) |
| `Sem permissão para ler ou gravar .env` | O arquivo é de outro usuário: `sudo chown $USER .env` ou rode com `sudo` |
| `A instalação anterior não terminou` | Normal depois de uma falha: o instalador continua de onde parou, com as mesmas senhas |

## Baixar o sistema

| Mensagem | Causa e solução |
|---|---|
| `curl: (22) ... 404` ao baixar o `instalar.sh` | O comando foi rodado com o texto `SEU_TOKEN` em vez do token, ou o token está errado, vencido ou sem acesso ao repositório. Use o comando que pede o token, ou baixe o `omniflow.zip` pelo navegador em **Releases**. Gere outro com **Contents: Read-only** só para o `omniflow-connect-pay` ([como](antes-de-comecar.md#3-token-do-github-repositório-privado)) |
| `O repositório é privado: é preciso um token` | Cole o token quando pedir, ou rode com `GITHUB_TOKEN=SEU_TOKEN` antes do comando |
| `Não deu para baixar o sistema do GitHub` | Token sem permissão de leitura ou sem internet. Teste: `curl -I https://github.com` |
| `--atualizar` pede token de novo | O token guardado venceu: gere outro e troque `OMNIFLOW_UPDATE_TOKEN=` no `.env` |

## VPS

| Mensagem | Causa e solução |
|---|---|
| `Rode como administrador` | Use `sudo bash instalar.sh` (ou entre como `root`) |
| `o instalador automático é para Ubuntu 22.04/24.04 ou Debian 12` | Reinstale a VPS com Ubuntu 24.04 pelo painel do provedor (recomendado) ou use a [instalação manual](vps.md#instalação-manual-sem-o-auto-instalador) |
| `O domínio ... ainda não aponta para nenhum IP` | Crie o registro A (passo 1 do [guia da VPS](vps.md)). A instalação continua; o HTTPS sai quando o DNS propagar |
| O endereço da Evolution Go (`evolution.seudominio`) não abre | Crie o registro A do subdomínio apontando para a VPS. No Docker o certificado sai sozinho quando o DNS propagar; no modo direto, salve em **Sistema › Domínios e SSL** (ou rode o instalador de novo). Confira com `sudo bash /opt/omniflow/instalar.sh --diagnostico` |
| `Endereço da Evolution Go inválido` / `precisa ser diferente do domínio do sistema` | Use um subdomínio só para ela, ex.: `evolution.suaempresa.com.br`, ou responda `nao` |
| `O certificado ainda não saiu` | Confira o DNS e se as portas **80 e 443** estão liberadas no firewall do **provedor** (Oracle Cloud: *Security List*; AWS: *Security Group*; Google Cloud: *Firewall rules*). Depois rode o instalador de novo ou salve em **Sistema › Domínios e SSL** |
| `A porta 80 está em uso pelo programa apache2/nginx` | Outro servidor web está ligado: `sudo systemctl disable --now apache2 nginx` e rode de novo (no modo direto, só o Apache precisa sair) |
| `O Apache está ligado e ocupa a porta 80` | Modo direto usa o Nginx: `sudo systemctl disable --now apache2` |
| `Não foi possível entrar no banco como root` | Já havia um MySQL com senha de root. Crie `/root/.my.cnf` com `[client]`, `user=root` e `password=SENHA_DO_ROOT` e rode de novo |
| `O Composer não instalou as bibliotecas` / `A interface não compilou` | Quase sempre falta de memória ou internet. O instalador cria 2 GB de swap; rode de novo. Com 512 MB de memória não dá: contrate 2 GB |
| `O OmniFlow não ficou pronto em 10 minutos` | Veja os registros mostrados. Comum: VPS sem memória (`free -m`) ou disco cheio (`df -h`) |
| Certificado vencido ou "Sua conexão não é particular" | Em **Sistema › Domínios e SSL › Certificado HTTPS**, clique em **Renovar agora** e leia a mensagem. Pelo terminal: `sudo bash /opt/omniflow/scripts/dominios.sh --renovar` (o registro fica em `/var/log/omniflow-dominios.log`). No modo direto, confira o timer: `systemctl status certbot.timer` |
| Site abre em `http://` e não em `https://` | O certificado não saiu (veja acima). Enquanto isso o sistema fica em http para o login funcionar |

## Docker (VPS e computador)

| Mensagem | Causa e solução |
|---|---|
| `Instale o Docker` | Veja o [passo 1 do guia Docker](docker.md#passo-1-instalar-o-docker) |
| `O Docker está instalado mas não está rodando` | Linux: `sudo systemctl enable --now docker` (se não ligar: `sudo systemctl status docker` e `sudo journalctl -u docker -n 50`). Windows/macOS/WSL: abra o Docker Desktop e espere *Engine running*; no WSL ative a distribuição em *Settings › Resources › WSL integration*. O instalador oferece ligar sozinho |
| `Seu usuário (...) não tem permissão para usar o Docker` | O acesso a `/var/run/docker.sock` foi negado. Responda **S** quando o instalador oferecer entrar no grupo `docker` (ele continua na hora), ou: `sudo usermod -aG docker $USER` e `newgrp docker`, ou rode com `sudo` na frente |
| `Falta o Docker Compose v2` | `sudo apt install docker-compose-plugin` (Ubuntu sem o repositório do Docker: `sudo apt install docker-compose-v2`). O antigo `docker-compose` com hífen não serve |
| `O Docker deste servidor foi instalado pelo Snap` | `sudo snap remove docker` e rode o instalador de novo: ele instala o Docker oficial |
| `Faltam arquivos para montar a imagem Docker` | A pasta veio do `omniflow.zip` (que é para cPanel). O instalador completa com o código do GitHub (pede o token); ou baixe o código completo (git clone / Download ZIP) |
| Windows: `Seu usuário do Windows não tem permissão para usar o Docker Desktop` | PowerShell como administrador: `net localgroup docker-users "SEU_USUARIO" /add`, saia e entre de novo no Windows |
| `A porta 8080 está em uso` | Use outra: `bash instalar.sh --docker --porta 9000` |
| `A porta 4000 ... em uso` | Outro programa usa a porta da Evolution Go. Troque `EVOLUTION_GO_PORT` em `infra/evolution-go/.env` |
| `toomanyrequests` ao baixar imagens | Limite do Docker Hub: espere alguns minutos ou entre com `docker login` |
| Contêiner reiniciando sem parar | `docker compose logs --tail 100 omniflow` mostra o motivo |

## Windows

Veja a tabela em [windows.md](windows.md#problemas-comuns-no-windows).

## cPanel e computador sem Docker

| Sintoma | Causa e solução |
|---|---|
| `É preciso o PHP 8.3 ou mais novo` | cPanel: **MultiPHP Manager**. Computador: instale o PHP 8.3+ |
| `Extensões do PHP faltando: ...` | Ative as extensões listadas (cPanel: *Selecionar versão do PHP › Extensões*; Linux: `apt install php8.3-NOME`; Windows: `extension=NOME` no `php.ini`) |
| `Falta a interface compilada (public/build)` | Use o pacote pronto `omniflow.zip`, ou instale o Node.js 22+ e rode de novo |
| Página em branco ou erro 500 | Permissões (`storage/` e `bootstrap/cache/` em 755) e o arquivo `storage/logs/laravel.log` |
| Erro 404 nas telas | `.htaccess` não enviado (arquivos ocultos) ou `mod_rewrite` desligado |
| `Não foi possível conectar ao banco de dados: ... Access denied` | Usuário ou senha errados; no cPanel, nomes com o prefixo da conta e usuário adicionado ao banco |
| `O banco ... já tem tabelas de outro sistema` | Use um banco vazio |
| `já tem uma instalação anterior do OmniFlow` | Marque **Apagar a instalação anterior** no instalador para recomeçar (apaga os dados daquele banco) |
| Erro 419 ("Página expirada") ao entrar | `APP_URL` com `https` sem certificado, ou cookies bloqueados. Confira o endereço no `.env` |

## Depois de instalado

| Sintoma | Causa e solução |
|---|---|
| Mensagens ficam "enviando" | A fila não roda: VPS direto `sudo systemctl restart omniflow-worker`; Docker `docker compose restart worker`; cPanel/computador confira o cron/a janela aberta |
| Evolution Go "aguardando licença" | **Sistema › Evolution Go › Ativar licença** |
| WhatsApp não recebe mensagens | **Sistema › Evolution Go** › **Provisionar agora** (recadastra o webhook). Veja também `bash scripts/evolution-go.sh status` |
| Esqueci a senha do super administrador | VPS/Docker: `docker compose exec -u www-data omniflow php artisan omniflow:admin SEU_EMAIL --password='NovaSenha1'` (modo direto/cPanel: `php artisan omniflow:admin SEU_EMAIL --password='NovaSenha1'`) |
| E-mail de recuperação não chega | Configure o SMTP ([Primeiros passos › E-mail](depois-de-instalar.md#3-e-mail-para-recuperação-de-senha-e-avisos)) |

Não resolveu? Mande ao suporte a saída do `--diagnostico` e as últimas linhas do registro
(`storage/logs/laravel.log` ou `docker compose logs --tail 200 omniflow`), **sem** o arquivo `.env`.
