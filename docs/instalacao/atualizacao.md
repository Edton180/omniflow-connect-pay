# Atualização

Um comando só, em qualquer modo. O instalador descobre sozinho onde está a instalação de verdade, como ela
foi instalada (Git ou pacote) e qual arquivo Compose usar.

| Onde | Comando |
|---|---|
| VPS / servidor com Docker | `sudo bash /opt/omniflow/instalar.sh --atualizar` |
| Computador (Linux, macOS, WSL) | `bash ~/omniflow/instalar.sh --atualizar` (a pasta onde instalou) |
| Hospedagem cPanel | `bash ~/omniflow/instalar.sh --atualizar` ou Painel › **Atualização** |
| Windows (Docker Desktop) | baixe o código novo e rode o `instalar-windows.bat` de novo |
| Qualquer modo, pelo navegador | Super Admin › **Atualização** |

Rodou de uma pasta errada (por exemplo `~/omniflow` que só tem `infra/evolution-go/.env`)? O instalador
explica o que falta nessa pasta, encontra a instalação real (`/opt/omniflow`, pasta dos contêineres, cron)
e continua por lá. Se não houver nenhuma, ele para e **não baixa nada**.

## O que acontece, na ordem

1. Identifica a instalação (modo `docker`, `vps` ou `hospedagem`) e a pasta real.
2. Confere requisitos (Docker, Compose, disco, memória, arquivos `.env`).
3. **Backup do banco** (`php artisan omniflow:backup`, ou `mysqldump` se o sistema não responder). Sem backup,
   a atualização **não começa** (para forçar: `OMNIFLOW_ATUALIZAR_SEM_BACKUP=1`).
4. Cópia dos dois `.env` em `storage/app/backups/instalador/` (só o dono lê).
5. Código novo pelo mecanismo oficial: `git fetch` no ramo configurado (instalação por Git) ou o pacote
   `omniflow.zip` da release (instalação por pacote, com cópia do código atual antes).
6. `.env`, credenciais, bancos, volumes, uploads e sessões do WhatsApp **não são tocados**.
7. Dependências e imagem: a imagem só é montada de novo se o commit mudou (`OMNIFLOW_REMONTAR=1` força).
8. Migrações controladas (`php artisan migrate --force` dentro da aplicação, depois do backup).
9. Reinício em ordem: MySQL → PostgreSQL → Evolution Go → OmniFlow → fila, agendador e HTTPS.
10. Healthchecks de cada contêiner, com tempo limite (`--tempo-limite`) e novas tentativas (`--tentativas`).
11. Testes básicos: `/up`, banco + super administrador, fila, agendador e estado da Evolution Go.
12. Resultado na tela e em `storage/logs/instalador/` (registro sem senhas) + relatório.

## Se algo falhar

- Falha **depois** de trocar o código: o instalador volta sozinho para o código anterior (commit do Git ou
  cópia do pacote) e roda de novo. A mensagem diz "atualização revertida".
- Se a volta também falhar, a mensagem diz isso com todas as letras (não finge que voltou) e mostra o comando
  para recuperar e onde está o backup.
- Falha **antes** de trocar o código (ex.: sem backup): "atualização não iniciada"; nada mudou.
- Em todos os casos: `bash instalar.sh --diagnostico` mostra a causa. Veja [recuperação](recuperacao.md).

## "Não foi possível consultar o GitHub" ou "O repositório é privado" com o repositório público

Até a 12.17 o painel e o instalador perguntavam ao GitHub pela **API** (`api.github.com`). Sem token, a API
aceita só **60 consultas por hora** por endereço de internet. Cada clique em **Procurar atualização** gasta
umas 8 (sistema, Evolution Go e API WhatsApp BOB), então em poucos cliques o GitHub passava a responder
`HTTP 403`. O painel mostrava "GitHub respondeu HTTP 403" e o instalador entendia esse 403 como
"repositório privado", mesmo com o repositório público.

Agora o painel, o `instalar.sh` e o `scripts/whatsapp-bob.sh` leem o commit mais novo pelo mesmo endereço
que o `git fetch` usa (`github.com/DONO/REPO.git`), que não tem esse limite. A API fica só para os detalhes
(mensagem do commit e lista de mudanças). Se ela estiver no limite, a atualização segue sem esses detalhes.

O instalador também passou a separar os casos:

| Mensagem | O que fazer |
|---|---|
| "Não consegui falar com o GitHub" | Internet ou DNS da máquina. |
| "O repositório está privado (o GitHub respondeu 401 sem token)" | Deixe o repositório público ou salve um token em Super Admin › Atualização › Acesso ao GitHub. |
| "O GitHub recusou o token salvo, mas o repositório é público" | Só um aviso: segue sem token. Troque ou apague `OMNIFLOW_UPDATE_TOKEN` no `.env`. |

### Repositório público ou privado

Com o repositório **público**, a atualização funciona sem configurar nada.

Com o repositório **privado**, vá em **Super Admin › Atualização › Acesso ao GitHub**, cole um token de
leitura e clique em **Conferir e salvar**. O painel testa o token no omniflow-connect-pay e no
API-Whatsapp-BOB- antes de salvar e mostra a situação de cada repositório: público, privado com token,
privado sem token, token recusado ou sem internet. Para criar o token, use GitHub › Settings ›
Developer settings › Fine-grained tokens, com acesso aos dois repositórios e *Contents: Read-only*.

O token fica criptografado no banco e vale para o botão **Atualizar agora**, para o
`instalar.sh --atualizar` (que lê o token por `php artisan omniflow:token-github`) e para a atualização
da API WhatsApp BOB. Ele vale no lugar do `OMNIFLOW_UPDATE_TOKEN` do `.env`, que continua funcionando
como reserva. Também é possível passar o token só para uma vez: `sudo bash instalar.sh --atualizar --token SEU_TOKEN_AQUI`.

### Público, privado ou os dois

| Situação | O que fazer |
|---|---|
| Os dois repositórios públicos | Nada. O painel e os scripts leem sem token (e sem o limite da API, pelo endereço do git). |
| OmniFlow privado, BOB pública (ou o contrário) | Um token em `OMNIFLOW_UPDATE_TOKEN` com acesso ao que é privado. O que é público é lido sem token, mesmo que o token não tenha acesso a ele. |
| BOB privada em **outra conta** do GitHub | Token só da BOB em `WHATSAPP_BOB_UPDATE_TOKEN` no `.env` do OmniFlow. Sem ele, vale o `OMNIFLOW_UPDATE_TOKEN`. |
| Token vencido, mas o repositório ficou público | Segue sem token. Apague ou troque o token quando puder. |
| Repositório mudou de público para privado | Crie o token e grave no `.env`; o painel mostra "privado e o .env não tem token" até lá. |

Quando a BOB não abre, o card "Atualizar só a API WhatsApp BOB" mostra o motivo (privado sem token, token
recusado, ramo que não existe, sem internet ou limite do GitHub) em vez de dizer que está em dia. O endereço
SSH (`git@github.com:...` em `WHATSAPP_BOB_GIT`) usa a chave SSH do servidor, não o token.

### Comandos manuais (sem o painel)

```bash
cd ~/omniflow                                   # pasta da instalação (VPS: /opt/omniflow)
sudo bash instalar.sh --atualizar               # OmniFlow: backup, código novo, migrações e reinício
sudo bash scripts/whatsapp-bob.sh atualizar     # API WhatsApp BOB: código mais novo (volta sozinha se falhar)
sudo bash scripts/whatsapp-bob.sh versao        # BOB: commit instalado e o mais novo do repositório
```

Conferir se esta máquina enxerga o repositório (deve mostrar um código e `refs/heads/main`):

```bash
git ls-remote https://github.com/Edton180/omniflow-connect-pay.git refs/heads/main
git ls-remote https://github.com/Edton180/API-Whatsapp-BOB-.git refs/heads/main
```

Se ele pedir usuário e senha, o repositório está privado para quem não tem token. `git pull` sozinho
**não** basta no Docker: ele troca os arquivos mas não monta a imagem nem roda as migrações. Use sempre o
`instalar.sh --atualizar`.
