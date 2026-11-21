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
