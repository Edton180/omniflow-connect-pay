# Recuperação

Regra de ouro: **rode o mesmo comando de novo**. O instalador é idempotente, guarda o que estiver errado
(nunca apaga) e sincroniza as senhas com os bancos que já existem. Antes de qualquer comando manual, rode o
diagnóstico: `bash instalar.sh --diagnostico`.

## `infra/evolution-go/.env` (ou `.env`) virou uma PASTA

**Causa:** o arquivo era montado no contêiner. Quando a pasta do sistema foi apagada ou movida com os
contêineres ainda existindo (`restart: unless-stopped`), o Docker reiniciou o contêiner e criou uma pasta
vazia no lugar do arquivo. Erro típico: `not a directory: Are you trying to mount a directory onto a file`.

**Correção automática:** o instalador renomeia a pasta para `.env.pasta-criada-pelo-docker-DATA`,
aproveita um `.env` que estiver dentro dela, recupera as senhas dos contêineres antigos e cria o arquivo.
Desde a 12.16 as montagens usam `create_host_path: false`: se o arquivo sumir, o Docker avisa em vez de
criar a pasta.

## `password authentication failed` / `28P01` (PostgreSQL da Evolution Go)

**Causa:** o `POSTGRES_PASSWORD` só vale na criação do volume. Uma reinstalação gerou senha nova e o volume
antigo continuou com a anterior.

**Correção:** `bash instalar.sh` (ou `bash scripts/evolution-go.sh sincronizar-senha`). A senha do usuário
é trocada pelo acesso local do contêiner para a que está no `.env`. **Nenhum volume é apagado.**

## `Access denied for user` (MySQL do OmniFlow)

Mesmo motivo. O instalador tenta a senha do `.env`, depois a de root e, se nenhuma servir, sobe o MySQL em
modo de manutenção (sem rede) sobre o mesmo volume, troca as senhas e volta ao normal. Os dados ficam.

## Atualização rodada na pasta errada

Veja [atualização](atualizacao.md): o instalador encontra a instalação real ou para sem baixar nada.

## Instalação interrompida

O instalador grava a etapa em `storage/app/instalacao-em-andamento`. Na próxima execução avisa onde parou e
continua com as mesmas senhas.

## Contêiner que não fica saudável

A mensagem traz **Causa identificada** e **Ação recomendada** (porta ocupada, disco cheio, `APP_KEY`,
banco, migração, arquitetura da imagem). Registros: `docker logs --tail 100 NOME`.

## Ainda com problema

`bash instalar.sh --diagnostico --relatorio` gera um relatório **sem senhas** para enviar ao suporte.
