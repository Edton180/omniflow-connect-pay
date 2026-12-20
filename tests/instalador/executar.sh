#!/usr/bin/env bash
# =============================================================================
# OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.
#
# Testes automáticos do instalador (cenários de falha que não dá para provocar numa instalação real
# a cada commit). Cada teste roda numa cópia temporária do sistema e, quando precisa do Docker,
# usa um "docker" de mentira no PATH que responde o que o cenário pede. Nada da máquina é alterado.
#
#   bash tests/instalador/executar.sh            todos os testes
#   bash tests/instalador/executar.sh env porta  só os que têm "env" ou "porta" no nome
#
# Os cenários de instalação, segunda execução, atualização e atualização mantendo a configuração
# rodam de verdade no CI (jobs "Instalação completa" e "Instalação direta no servidor").
# Lista completa e o que cobre cada um: docs/instalacao/testes-do-instalador.md
# =============================================================================
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP_BASE="$(mktemp -d "${TMPDIR:-/tmp}/omniflow-testes.XXXXXX")"
# Os testes nunca podem achar (nem atualizar) a instalação real desta máquina: /opt/omniflow, o cron e o
# SUDO_USER ficam apontando para lugares que não existem.
export OMNIFLOW_PASTA_PADRAO="$TMP_BASE/sem-instalacao-padrao" OMNIFLOW_CRON_ARQUIVO="$TMP_BASE/sem-cron"
unset SUDO_USER
trap 'rm -rf "$TMP_BASE"' EXIT
FILTROS=("$@")
PASSOU=0; FALHOU=0; PULOU=0; FALHAS=()

# Cópia mínima do sistema: o que os scripts de instalação leem
nova_raiz() {
  local r="$TMP_BASE/raiz-$RANDOM$RANDOM"
  mkdir -p "$r/config" "$r/storage/app" "$r/storage/logs"
  cp -R "$REPO/scripts" "$REPO/infra" "$r/"
  rm -f "$r/infra/evolution-go/.env" "$r/infra/whatsapp-bob/.env"
  cp "$REPO/instalar.sh" "$REPO/.env.example" "$REPO/artisan" "$REPO/composer.json" "$REPO/docker-compose.yml" "$REPO/Dockerfile" "$r/"
  cp "$REPO/config/app.php" "$r/config/"
  printf '%s' "$r"
}

# docker de mentira: o comportamento vem de variáveis FD_* exportadas pelo teste
docker_falso() {
  local bin="$TMP_BASE/bin-$RANDOM$RANDOM"
  mkdir -p "$bin"
  cat >"$bin/docker" <<'FALSO'
#!/usr/bin/env bash
case "$1" in
  compose) [[ "${FD_SEM_COMPOSE:-0}" == "1" ]] && exit 1; [[ "${2:-}" == "version" ]] && { echo "Docker Compose version v2.30.0"; exit 0; }; exit 0 ;;
  info) [[ "${FD_PARADO:-0}" == "1" ]] && { echo "Cannot connect to the Docker daemon" >&2; exit 1; }; exit 0 ;;
  inspect)
    shift; fmt=""; [[ "$1" == "--format" ]] && { fmt="$2"; shift 2; }; nome="$1"
    var="FD_ESTADO_${nome//-/_}"; estado="${!var:-}"
    [[ -n "$estado" ]] || exit 1
    case "$fmt" in
      *Restarting*) [[ "$estado" == "restarting" ]] && echo true || echo false ;;
      *Config.Env*) envv="FD_ENV_${nome//-/_}"; printf '%b\n' "${!envv:-}" ;;
      *working_dir*) wd="FD_PASTA_${nome//-/_}"; printf '%s\n' "${!wd:-}" ;;
      *"{{.State.Health}}"*) [[ "$estado" =~ ^(healthy|unhealthy|starting)$ ]] && echo "{x}" || echo "<nil>" ;;
      *) [[ "$estado" == "restarting" ]] && echo starting || echo "$estado" ;;
    esac ;;
  image) [[ "${FD_IMAGEM:-0}" == "1" ]] && exit 0; exit 1 ;;
  logs) nome="${*: -1}"; var="FD_LOGS_${nome//-/_}"; printf '%b\n' "${!var:-}" ;;
  exec)
    # FD_EXEC_SEQ: arquivo com uma resposta por chamada (a última se repete); senão, FD_EXEC sempre
    if [[ -n "${FD_EXEC_SEQ:-}" ]]; then
      n=$(( $(cat "${FD_EXEC_SEQ}.n" 2>/dev/null || echo 0) + 1 )); echo "$n" >"${FD_EXEC_SEQ}.n"
      linha="$(sed -n "${n}p" "$FD_EXEC_SEQ")"; [[ -n "$linha" ]] || linha="$(tail -n 1 "$FD_EXEC_SEQ")"
      printf '%b\n' "$linha"; exit 0
    fi
    printf '%b\n' "${FD_EXEC:-}"; exit 0 ;;
  ps|volume|network|images) shift; for a in "$@"; do :; done; printf '%b' "${FD_LISTA:-}" ;;
  *) exit 0 ;;
esac
FALSO
  chmod +x "$bin/docker"
  printf '%s' "$bin"
}

# carrega as funções do instalador a partir de uma raiz temporária (num subshell do teste)
carregar() { # carregar RAIZ
  NO_COLOR=1; export NO_COLOR
  # shellcheck disable=SC1091
  source "$1/scripts/lib/evolution-go-common.sh"
  set +e
}

afirmar() { # afirmar "descrição" comando...
  local d="$1"; shift
  if "$@"; then return 0; fi
  echo "    falhou: $d" >&2
  return 1
}
contem() { [[ "$1" == *"$2"* ]] || { echo "    esperado conter: $2" >&2; echo "    obtido: ${1:0:400}" >&2; return 1; }; }

teste() { # teste "nome" funcao
  local nome="$1" fn="$2" f escolhido=1 saida rc
  if (( ${#FILTROS[@]} > 0 )); then
    escolhido=0; for f in "${FILTROS[@]}"; do [[ "$nome" == *"$f"* ]] && escolhido=1; done
  fi
  (( escolhido )) || return 0
  saida="$( ("$fn") 2>&1 )"; rc=$?
  if (( rc == 0 )); then PASSOU=$((PASSOU + 1)); printf '  APROVADO  %s\n' "$nome"
  elif (( rc == 77 )); then PULOU=$((PULOU + 1)); printf '  PULADO    %s (%s)\n' "$nome" "$(tail -n 1 <<<"$saida")"
  else FALHOU=$((FALHOU + 1)); FALHAS+=("$nome"); printf '  FALHA     %s\n' "$nome"; sed 's/^/      /' <<<"$saida" | tail -n 25; fi
}

# ----------------------------------------------------------------------------- cenários
t_env_pasta() { # 4: .env criado como pasta pelo Docker
  local r; r="$(nova_raiz)"; mkdir -p "$r/infra/evolution-go/.env"
  carregar "$r"; PATH="$(docker_falso):$PATH"; export FD_PARADO=1
  local saida; saida="$(evo_prepare_env 2>&1)"
  afirmar "virou arquivo" test -f "$r/infra/evolution-go/.env" || return 1
  afirmar "pasta guardada, não apagada" compgen -G "$r/infra/evolution-go/.env.pasta-criada-pelo-docker-*" >/dev/null || return 1
  contem "$saida" "era uma PASTA" || return 1
  afirmar "senha gerada" test -n "$(env_get "$EVO_ENV" POSTGRES_PASSWORD)" || return 1
  afirmar "permissão 600" test "$(stat -c %a "$EVO_ENV")" = 600
}

t_env_pasta_com_arquivo_dentro() { # 4: .env de verdade dentro da pasta é aproveitado
  local r; r="$(nova_raiz)"; mkdir -p "$r/infra/evolution-go/.env"
  printf 'POSTGRES_PASSWORD=senha-antiga\nGLOBAL_API_KEY=chave-antiga\n' >"$r/infra/evolution-go/.env/.env"
  carregar "$r"; PATH="$(docker_falso):$PATH"; export FD_PARADO=1
  evo_prepare_env >/dev/null 2>&1
  afirmar "senha antiga mantida" test "$(env_get "$EVO_ENV" POSTGRES_PASSWORD)" = senha-antiga || return 1
  afirmar "chave antiga mantida" test "$(env_get "$EVO_ENV" GLOBAL_API_KEY)" = chave-antiga
}

t_env_ausente() { # 5: .env ausente é criado a partir do modelo
  local r rc; r="$(nova_raiz)"; carregar "$r"
  preparar_arquivo_config "$r/.env" "$r/.env.example" >/dev/null 2>&1; rc=$?
  afirmar "retorno 10 (criado)" test "$rc" = 10 || return 1
  afirmar "arquivo criado" test -f "$r/.env" || return 1
  preparar_arquivo_config "$r/.env" "$r/.env.example" >/dev/null 2>&1; rc=$?
  afirmar "segunda vez: retorno 0 (mantido)" test "$rc" = 0
}

t_env_link_quebrado() { # 5: link simbólico apontando para nada
  local r; r="$(nova_raiz)"; ln -s /caminho/que/nao/existe "$r/.env"; carregar "$r"
  preparar_arquivo_config "$r/.env" "$r/.env.example" >/dev/null 2>&1
  afirmar "arquivo comum agora" test -f "$r/.env" -a ! -L "$r/.env" || return 1
  afirmar "link guardado" compgen -G "$r/.env.link-quebrado-*" >/dev/null
}

t_env_sem_permissao() { # 6: .env de outro usuário, sem permissão
  local r; r="$(nova_raiz)"
  if [[ "$(id -u)" == 0 ]]; then
    id nobody >/dev/null 2>&1 || { echo "sem o usuário nobody"; return 77; }
    cp "$r/.env.example" "$r/.env"; chmod 600 "$r/.env"; chmod -R o+rX "$TMP_BASE"
    local saida; saida="$(cd / && su -s /bin/bash nobody -c "NO_COLOR=1 bash -c 'source \"$r/scripts/lib/evolution-go-common.sh\"; preparar_arquivo_config \"$r/.env\" \"$r/.env.example\"'" 2>&1)"
    local rc=$?
    afirmar "recusa (retorno 1)" test "$rc" = 1 || return 1
    contem "$saida" "Sem permissão para ler ou gravar" || return 1
    contem "$saida" "sudo chown" || return 1
    afirmar "arquivo intacto" cmp -s "$r/.env" "$r/.env.example"
  else
    cp "$r/.env.example" "$r/.env"; chmod 000 "$r/.env"; carregar "$r"
    local saida rc; saida="$(preparar_arquivo_config "$r/.env" "$r/.env.example" 2>&1)"; rc=$?
    chmod 600 "$r/.env"
    afirmar "recusa (retorno 1)" test "$rc" = 1 || return 1
    contem "$saida" "Sem permissão"
  fi
}

t_senha_postgres_diferente() { # 8: volume antigo com outra senha (28P01)
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  export FD_EXEC='psql: error: FATAL:  password authentication failed for user "evolution" (28P01)'
  evo_pg_testar_senha omniflow-evolution-go-postgres evolution x; local rc=$?
  afirmar "senha recusada = 1" test "$rc" = 1 || return 1
  export FD_EXEC='1'; evo_pg_testar_senha omniflow-evolution-go-postgres evolution x; rc=$?
  afirmar "senha aceita = 0" test "$rc" = 0 || return 1
  export FD_EXEC='psql: error: connection refused'; evo_pg_testar_senha omniflow-evolution-go-postgres evolution x; rc=$?
  afirmar "banco fora = 2" test "$rc" = 2
}

t_senha_postgres_bob() { # 8b: o PostgreSQL da API WhatsApp BOB também é sincronizado, sem apagar o volume
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  mkdir -p "$r/infra/whatsapp-bob"
  printf 'POSTGRES_USER=bob\nPOSTGRES_PASSWORD=SenhaNovaBob123\n' >"$r/infra/whatsapp-bob/.env"
  export FD_ESTADO_omniflow_whatsapp_bob_postgres=healthy FD_EXEC_SEQ="$r/respostas"
  # recusa (28P01) -> usuário do contêiner -> ALTER ROLE -> aceita -> os dois bancos já existem
  printf '%s\n' 'FATAL:  password authentication failed for user "bob" (28P01)' bob '' 1 1 1 >"$FD_EXEC_SEQ"
  local saida rc
  saida="$(pg_sincronizar omniflow-whatsapp-bob-postgres "$r/infra/whatsapp-bob/.env" "API WhatsApp BOB" bob bob_auth bob_users 2>&1)"; rc=$?
  afirmar "sincronizou (retorno 0)" test "$rc" = 0 || { echo "$saida" >&2; return 1; }
  contem "$saida" "PostgreSQL da API WhatsApp BOB sincronizada" || return 1
  afirmar "senha fora da saída" test "${saida//SenhaNovaBob123/}" = "$saida" || return 1
  # o banco não aceita a troca: para com a causa e aponta o .env da BOB, sem sugerir apagar o volume
  rm -f "${FD_EXEC_SEQ}.n"; printf '%s\n' 'FATAL:  password authentication failed for user "bob" (28P01)' >"$FD_EXEC_SEQ"
  saida="$(pg_sincronizar omniflow-whatsapp-bob-postgres "$r/infra/whatsapp-bob/.env" "API WhatsApp BOB" bob bob_auth bob_users 2>&1)"; rc=$?
  afirmar "recusa (retorno 1)" test "$rc" = 1 || return 1
  contem "$saida" "infra/whatsapp-bob/.env" || return 1
  contem "$saida" "Não apague o volume" || return 1
  # o script da BOB sincroniza antes de subir a API
  afirmar "whatsapp-bob.sh sincroniza antes de subir" grep -q 'if ! bob_pg_sincronizar' "$REPO/scripts/whatsapp-bob.sh" || return 1
  # a falha volta para quem chamou (a atualização precisa conseguir voltar para a versão anterior)
  afirmar "bob_subir não encerra o script" bash -c '! sed -n "/^bob_subir() {/,/^}/p" "$1" | grep -q "fail "' _ "$REPO/scripts/whatsapp-bob.sh"
}

t_banco_fora() { # 14: MySQL fora do ar x senha errada
  local r rc; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  export FD_EXEC="ERROR 2002 (HY000): Can't connect to local server through socket"
  mysql_testar_senha omniflow x; rc=$?; afirmar "fora do ar = 2" test "$rc" = 2 || return 1
  export FD_EXEC="ERROR 1045 (28000): Access denied for user 'omniflow'"
  mysql_testar_senha omniflow x; rc=$?; afirmar "senha errada = 1" test "$rc" = 1 || return 1
  export FD_EXEC="1"; mysql_testar_senha omniflow x; rc=$?; afirmar "aceita = 0" test "$rc" = 0
}

t_porta_ocupada() { # 9: porta em uso por outro programa
  command -v python3 >/dev/null 2>&1 || { echo "sem python3"; return 77; }
  local r porta pid; r="$(nova_raiz)"; carregar "$r"
  porta=$(( 20000 + RANDOM % 20000 ))
  python3 -c "import socket,time;s=socket.socket();s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind(('127.0.0.1',$porta));s.listen();time.sleep(30)" & pid=$!
  sleep 1
  port_in_use "$porta"; local rc=$?
  kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
  afirmar "porta $porta ocupada detectada" test "$rc" = 0 || return 1
  ! port_in_use "$porta" || { echo "    porta livre detectada como ocupada" >&2; return 1; }
}

t_sem_docker() { # 10: Docker não instalado
  local r vazio; r="$(nova_raiz)"; carregar "$r"; vazio="$TMP_BASE/vazio"; mkdir -p "$vazio"
  local b; for b in bash sed grep awk cat id; do ln -sf "$(command -v "$b")" "$vazio/$b"; done
  local e; e="$(PATH="$vazio" docker_estado)"
  afirmar "sem-docker" test "$e" = sem-docker || return 1
  contem "$(docker_explicar sem-docker)" "get.docker.com"
}

t_sem_compose() { # 11: Docker sem o Compose v2
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"; export FD_SEM_COMPOSE=1
  afirmar "sem-compose" test "$(docker_estado)" = sem-compose || return 1
  contem "$(docker_explicar sem-compose)" "docker-compose-plugin" || return 1
  export FD_SEM_COMPOSE=0 FD_PARADO=1
  afirmar "parado" test "$(docker_estado)" = parado
}

t_conteiner_nao_saudavel() { # 12: contêiner unhealthy, reiniciando em laço ou parado
  local r rc; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  export FD_ESTADO_omniflow_app=unhealthy; esperar_saudavel omniflow-app 4; rc=$?
  afirmar "unhealthy: tempo esgotado = 1" test "$rc" = 1 || return 1
  export FD_ESTADO_omniflow_app=exited; esperar_saudavel omniflow-app 4; rc=$?
  afirmar "parado = 2" test "$rc" = 2 || return 1
  export FD_ESTADO_omniflow_app=healthy; esperar_saudavel omniflow-app 4; rc=$?
  afirmar "saudável = 0" test "$rc" = 0 || return 1
  export FD_ESTADO_omniflow_app=exited FD_LOGS_omniflow_app='Error: not a directory: Are you trying to mount a directory onto a file (or vice-versa)?'
  contem "$(causa_da_falha omniflow-app)" "virou pasta"
}

t_evolution_estados() { # 13: Evolution Go fora, parada, com PostgreSQL recusando, licença pendente
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  afirmar "não instalada" test "$(evo_estado)" = nao-instalada || return 1
  export FD_IMAGEM=1; afirmar "instalada (imagem sem contêiner)" test "$(evo_estado)" = instalada || return 1
  export FD_ESTADO_omniflow_evolution_go=exited FD_ESTADO_omniflow_evolution_go_postgres=healthy
  afirmar "parada = instalada" test "$(evo_estado)" = instalada || return 1
  export FD_ESTADO_omniflow_evolution_go=unhealthy FD_LOGS_omniflow_evolution_go='FATAL: password authentication failed (SQLSTATE 28P01)'
  afirmar "falha-postgres" test "$(evo_estado)" = falha-postgres || return 1
  export FD_LOGS_omniflow_evolution_go='' FD_ESTADO_omniflow_evolution_go=starting
  afirmar "iniciada" test "$(evo_estado)" = iniciada || return 1
  export FD_ESTADO_omniflow_evolution_go=healthy
  license_status() { echo inactive; }
  afirmar "licença pendente (não é falha)" test "$(evo_estado)" = licenca-pendente || return 1
  contem "$(evo_estado_texto licenca-pendente)" "não é falha"
}

t_instalacao_interrompida() { # 15: instalação que parou no meio
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"; export FD_PARADO=1
  marcar_em_andamento "Subindo os contêineres"
  afirmar "etapa lida" test "$(etapa_interrompida)" = "Subindo os contêineres" || return 1
  afirmar "situação interrompida" test "$(situacao_instalacao 0 "$(etapa_interrompida)")" = interrompida || return 1
  limpar_marcador
  afirmar "sem marcador: primeira instalação" test "$(situacao_instalacao 0 "")" = primeira || return 1
  cp "$r/.env.example" "$r/.env"; env_set "$r/.env" OMNIFLOW_INSTALL_MODE docker
  afirmar "com administrador: reinstalação" test "$(situacao_instalacao 1 "")" = reinstalacao
}

t_recupera_credenciais() { # 16: .env perdido, contêineres antigos ainda existem
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  cp "$r/.env.example" "$r/.env"; env_set "$r/.env" DB_PASSWORD ""; env_set "$r/.env" APP_KEY ""
  export FD_ESTADO_omniflow_mysql=running FD_ENV_omniflow_mysql='MYSQL_PASSWORD=senha-do-volume\nMYSQL_ROOT_PASSWORD=root-do-volume'
  export FD_ESTADO_omniflow_app=running FD_ENV_omniflow_app='APP_KEY=base64:chave-antiga'
  recuperar_credenciais_docker >/dev/null 2>&1
  afirmar "senha do MySQL recuperada" test "$(env_get "$r/.env" DB_PASSWORD)" = senha-do-volume || return 1
  afirmar "APP_KEY recuperada" test "$(env_get "$r/.env" APP_KEY)" = base64:chave-antiga
}

t_conteineres_de_outra_pasta() { # 7/16: contêineres criados de outra pasta (instalação movida)
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  export FD_ESTADO_omniflow_app=running FD_PASTA_omniflow_app=/opt/omniflow
  afirmar "detecta" test "$(situacao_instalacao 0 "")" = conteineres-de-outra-pasta
}

t_pasta_sem_git() { # 20: pasta que não é um repositório git (ou fantasma criada pelo Docker)
  local fantasma casa saida rc; fantasma="$TMP_BASE/fantasma/omniflow"; casa="$TMP_BASE/casa"
  mkdir -p "$fantasma/infra/evolution-go/.env" "$casa"; cp "$REPO/instalar.sh" "$fantasma/"
  saida="$(cd "$fantasma" && HOME="$casa" PATH="$(docker_falso):$PATH" DESTINO="$TMP_BASE/nao-existe" bash instalar.sh --atualizar 2>&1)"; rc=$?
  afirmar "sai com erro" test "$rc" != 0 || return 1
  contem "$saida" "não é uma instalação completa" || return 1
  contem "$saida" "PASTA infra/evolution-go/.env" || return 1
  contem "$saida" "Não encontrei nenhuma instalação" || return 1
  [[ "$saida" != *"baixando o sistema"* ]] || { echo "    tentou baixar o sistema" >&2; return 1; }
}

t_pasta_sem_git_acha_a_real() { # 20/P4: atualização chamada da pasta errada continua na instalação real
  local fantasma real saida; fantasma="$TMP_BASE/fantasma2/omniflow"; real="$TMP_BASE/real/omniflow"
  mkdir -p "$fantasma" "$real/scripts/lib"; cp "$REPO/instalar.sh" "$fantasma/"
  printf '#!/usr/bin/env bash\necho "INSTALACAO REAL CHAMADA COM: $*"\n' >"$real/instalar.sh"
  touch "$real/scripts/lib/evolution-go-common.sh"; printf 'OMNIFLOW_INSTALL_MODE=docker\n' >"$real/.env"
  saida="$(cd "$fantasma" && HOME="$TMP_BASE/casa2" PATH="$(docker_falso):$PATH" DESTINO="$real" bash instalar.sh --atualizar 2>&1)"
  contem "$saida" "Continuando por lá" || return 1
  contem "$saida" "INSTALACAO REAL CHAMADA COM: --atualizar"
}

t_testes_isolados() { # os testes não enxergam uma instalação real em /opt/omniflow
  local r; r="$(nova_raiz)"; carregar "$r"; PATH="$(docker_falso):$PATH"
  mkdir -p "$OMNIFLOW_PASTA_PADRAO"
  afirmar "pasta padrão desviada" test "$OMNIFLOW_PASTA_PADRAO" != /opt/omniflow || return 1
  local achou; achou="$(OMNIFLOW_ROOT="" DESTINO="" HOME=/nao-existe localizar_instalacoes)"
  [[ $'\n'"$achou"$'\n' != *$'\n'/opt/omniflow$'\n'* ]] || { echo "    achou /opt/omniflow" >&2; return 1; }
}

t_metodo_atualizacao() { # P4: git x pacote
  local r; r="$(nova_raiz)"; carregar "$r"
  afirmar "sem .git = pacote" test "$(metodo_atualizacao "$r")" = pacote || return 1
  command -v git >/dev/null 2>&1 || return 0
  git -C "$r" init -q && git -C "$r" -c user.email=t@t -c user.name=t commit -q --allow-empty -m t
  afirmar "com .git = git" test "$(metodo_atualizacao "$r")" = git
}

t_registro_sem_segredos() { # logs sem credenciais
  local r s; r="$(nova_raiz)"; carregar "$r"
  s="$(printf '%s\n' 'DB_PASSWORD=segredo1' 'GLOBAL_API_KEY: segredo2' 'https://x-access-token:segredo3@github.com/x' \
    'postgres://evolution:segredo4@db/x' 'Senha .......... segredo5' 'Chave da BOB ....... segredo6' 'APP_KEY=base64:c2VncmVkbzdzZWdyZWRvNw==' \
    'Authorization: Bearer segredo8segredo8' 'ghp_segredo9abc' | redigir)"
  local i; for i in 1 2 3 4 5 6 7 8 9; do
    [[ "$s" != *"segredo$i"* ]] || { echo "    vazou segredo$i: $s" >&2; return 1; }
  done
}

t_relatorio_de_diagnostico_sem_segredos() { # --diagnostico --relatorio não mostra senhas
  local r saida; r="$(nova_raiz)"
  cp "$r/.env.example" "$r/.env"
  printf 'DB_PASSWORD=senha-secreta-123\nOMNIFLOW_INSTALL_MODE=docker\nAPP_KEY=base64:Y2hhdmUtc2VjcmV0YQ==\n' >>"$r/.env"
  saida="$(cd "$r" && PATH="$(docker_falso):$PATH" FD_PARADO=1 NO_COLOR=1 bash scripts/diagnostico.sh --relatorio "$r/rel.txt" --sem-cor 2>&1)"
  afirmar "relatório gravado" test -s "$r/rel.txt" || { echo "$saida" | tail -5 >&2; return 1; }
  ! grep -q 'senha-secreta-123\|Y2hhdmUtc2VjcmV0YQ' "$r/rel.txt" "$r"/storage/logs/instalador/* 2>/dev/null \
    || { echo "    segredo no relatório" >&2; return 1; }
  grep -q 'FALHA\|REQUER INTERVENÇÃO\|ALERTA' "$r/rel.txt"
}

t_desinstalar_simulado() { # 17: --simular não remove nada e mostra o plano
  local r saida; r="$(nova_raiz)"; cp "$r/.env.example" "$r/.env"
  printf 'OMNIFLOW_INSTALL_MODE=docker\nOMNIFLOW_LOCAL=1\n' >>"$r/.env"
  saida="$(cd "$r" && PATH="$(docker_falso):$PATH" NO_COLOR=1 bash scripts/desinstalar.sh --nivel 5 --simular -y 2>&1)"
  afirmar "pasta continua" test -f "$r/.env" -a -f "$r/instalar.sh" || return 1
  contem "$saida" "simula" || contem "$saida" "Simula"
}

t_desinstalar_dados_exige_confirmacao() { # 18: apagar dados sem a confirmação explícita é recusado
  local r saida rc; r="$(nova_raiz)"; cp "$r/.env.example" "$r/.env"
  printf 'OMNIFLOW_INSTALL_MODE=docker\nOMNIFLOW_LOCAL=1\n' >>"$r/.env"
  saida="$(cd "$r" && PATH="$(docker_falso):$PATH" NO_COLOR=1 bash scripts/desinstalar.sh --nivel 4 -y </dev/null 2>&1)"; rc=$?
  afirmar "recusa" test "$rc" != 0 || return 1
  afirmar "nada removido" test -f "$r/.env" -a -f "$r/instalar.sh" || return 1
  contem "$saida" "confirmar-apagar-dados"
}

t_compose_nao_cria_pasta() { # P1: montagens de arquivo não criam pasta no lugar do arquivo
  grep -q 'create_host_path: false' "$REPO/docker-compose.yml" || return 1
  grep -q 'create_host_path: false' "$REPO/infra/evolution-go/docker-compose.yml" || return 1
  grep -q 'create_host_path: false' "$REPO/infra/whatsapp-bob/docker-compose.yml" || return 1
  # nenhuma montagem curta de arquivo .env/.sh sobrou (essas viram pasta quando o arquivo some)
  ! grep -nE '^\s*-\s*\.{1,2}/[^:]*\.(env|sh|conf):' "$REPO/docker-compose.yml" "$REPO"/infra/*/docker-compose.yml \
    || { echo "    montagem curta de arquivo encontrada" >&2; return 1; }
}

echo "Testes do instalador do OmniFlow"
t_interface_troca_no_fim() { # a interface nova só entra quando compilou; se falhar, a anterior continua
  local r npm_falso; r="$(nova_raiz)"; carregar "$r"
  mkdir -p "$r/public/build" && echo anterior > "$r/public/build/index.html"
  npm_falso="$TMP_BASE/npm-$RANDOM"; mkdir -p "$npm_falso"
  printf '#!/usr/bin/env bash\nexit 1\n' > "$npm_falso/npm"; chmod +x "$npm_falso/npm"
  PATH="$npm_falso:$PATH" montar_interface "$r" && return 1
  afirmar "falhou: segue a anterior" grep -qx anterior "$r/public/build/index.html" || return 1
  afirmar "falhou: sem sobra" test ! -e "$r/public/build.novo" || return 1
  printf '#!/usr/bin/env bash\nmkdir -p public/build.novo && echo nova > public/build.novo/index.html\n' > "$npm_falso/npm"
  PATH="$npm_falso:$PATH" montar_interface "$r" || return 1
  afirmar "compilou: troca para a nova" grep -qx nova "$r/public/build/index.html" || return 1
  afirmar "compilou: sem sobra" test ! -e "$r/public/build.antigo"
}

teste "env-pasta: .env criado como pasta pelo Docker"           t_env_pasta
teste "env-pasta: aproveita .env de dentro da pasta"           t_env_pasta_com_arquivo_dentro
teste "env-ausente: cria a partir do modelo e mantém depois"   t_env_ausente
teste "env-link: link quebrado no lugar do .env"               t_env_link_quebrado
teste "env-permissao: .env sem permissão"                      t_env_sem_permissao
teste "banco-senha: PostgreSQL com senha diferente (28P01)"    t_senha_postgres_diferente
teste "banco-senha: PostgreSQL da API WhatsApp BOB"              t_senha_postgres_bob
teste "banco-fora: MySQL fora do ar x senha errada"            t_banco_fora
teste "porta: porta ocupada"                                   t_porta_ocupada
teste "docker: Docker ausente"                                 t_sem_docker
teste "docker: Compose ausente e Docker parado"                t_sem_compose
teste "conteiner: unhealthy, parado e causa explicada"         t_conteiner_nao_saudavel
teste "evolution: estados (fora, parada, PostgreSQL, licença)" t_evolution_estados
teste "interrompida: instalação parada no meio"                t_instalacao_interrompida
teste "recuperacao: credenciais dos contêineres antigos"      t_recupera_credenciais
teste "recuperacao: contêineres de outra pasta"               t_conteineres_de_outra_pasta
teste "atualizar: pasta sem git e sem o sistema"               t_pasta_sem_git
teste "atualizar: pasta errada continua na instalação real"    t_pasta_sem_git_acha_a_real
teste "atualizar: testes não enxergam a instalação real"        t_testes_isolados
teste "atualizar: método git x pacote"                         t_metodo_atualizacao
teste "seguranca: registro sem segredos"                       t_registro_sem_segredos
teste "seguranca: relatório do diagnóstico sem segredos"       t_relatorio_de_diagnostico_sem_segredos
teste "desinstalar: simulação não remove nada"                 t_desinstalar_simulado
teste "desinstalar: apagar dados exige confirmação"            t_desinstalar_dados_exige_confirmacao
teste "compose: montagens não criam pasta no lugar do arquivo" t_compose_nao_cria_pasta
teste "atualizar: interface nova só entra quando compilou"     t_interface_troca_no_fim

echo
echo "Resultado: ${PASSOU} aprovados, ${FALHOU} com falha, ${PULOU} pulados"
(( FALHOU == 0 )) || { printf '  falharam: %s\n' "${FALHAS[@]}"; exit 1; }
