#!/usr/bin/env bash
# =============================================================================
# OmniFlow - API WhatsApp BOB (https://github.com/Edton180/API-Whatsapp-BOB-)
# Motor próprio sobre a biblioteca whatsmeow, painel web em /painel/. Sem licença para ativar.
#
#   sudo bash scripts/whatsapp-bob.sh <comando>
#
# Comandos:
#   instalar        Cria infra/whatsapp-bob/.env, compila do repositório da BOB, sobe e liga ao OmniFlow
#   atualizar       Puxa o código mais novo do repositório da BOB (só se houver commit novo). Faz backup
#                   antes e, se a versão nova não subir, volta sozinho para a anterior. Sessões, números
#                   conectados e banco ficam nas pastas do servidor e não são apagados.
#   status          Contêineres, saúde da API, commit instalado e a chave de acesso
#   chave           Mostra a chave de acesso (GLOBAL_API_KEY) para entrar no painel da BOB
#   ligar           Liga de novo a BOB ao OmniFlow (grava a chave no .env e reinicia o OmniFlow)
#   start | stop | restart | logs [N]
#   backup          Copia banco e sessões para <dados>/backups
#   versao          Commit instalado e o mais novo do repositório
#   desligar        Para a BOB e desliga o canal no OmniFlow (não apaga dados)
#   sincronizar-senha  Iguala a senha do PostgreSQL da BOB à do .env, sem apagar dados
# =============================================================================
set -Eeuo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"

BOB_DIR="${OMNIFLOW_ROOT}/infra/whatsapp-bob"
BOB_ENV="${BOB_DIR}/.env"
BOB_ENV_EXAMPLE="${BOB_DIR}/.env.example"
BOB_SERVICES=(whatsapp-bob bob-postgres)

bob_compose() { docker compose --project-directory "$BOB_DIR" --env-file "$BOB_ENV" -f "${BOB_DIR}/docker-compose.yml" "$@"; }
bob_port()      { local p; p="$(env_get "$BOB_ENV" WHATSAPP_BOB_PORT)"; printf '%s' "${p:-4100}"; }
bob_container() { local c; c="$(env_get "$BOB_ENV" WHATSAPP_BOB_CONTAINER)"; printf '%s' "${c:-omniflow-whatsapp-bob}"; }
bob_data_dir()  { local d; d="$(env_get "$BOB_ENV" WHATSAPP_BOB_DATA_DIR)"; printf '%s' "${d:-/var/lib/omniflow/whatsapp-bob}"; }
bob_url()       { printf 'http://127.0.0.1:%s' "$(bob_port)"; }
bob_git()       { local g; g="$(env_get "$BOB_ENV" WHATSAPP_BOB_GIT)"; printf '%s' "${g:-https://github.com/Edton180/API-Whatsapp-BOB-.git}"; }
bob_branch()    { local b; b="$(env_get "$BOB_ENV" WHATSAPP_BOB_BRANCH)"; printf '%s' "${b:-main}"; }

# Repositório da BOB privado: usa WHATSAPP_BOB_UPDATE_TOKEN e, sem ele, o token de leitura do OmniFlow
# (salvo no painel ou em OMNIFLOW_UPDATE_TOKEN no .env), só na linha de comando (não fica gravado em
# nenhum arquivo). Público: não precisa de token. Token vencido com o repositório público: segue sem token.
BOB_TOKEN_CACHE=""
bob_token_env() { [[ -n "$(env_get "$OMNIFLOW_ENV" WHATSAPP_BOB_UPDATE_TOKEN | tr -d " \"'")" ]] && echo WHATSAPP_BOB_UPDATE_TOKEN || echo OMNIFLOW_UPDATE_TOKEN; }
bob_token() {
  local t
  if [[ -n "$BOB_TOKEN_CACHE" ]]; then printf '%s' "$BOB_TOKEN_CACHE"; return 0; fi
  t="$(env_get "$OMNIFLOW_ENV" WHATSAPP_BOB_UPDATE_TOKEN | tr -d " \"'\r")"
  [[ "$t" == "SEU_TOKEN" ]] && t="" # texto de exemplo dos guias, não é um token
  if [[ -z "$t" ]]; then
  t="$(token_github | tr -d " \"'\r")"
    [[ "$t" == "SEU_TOKEN" ]] && t="" # texto de exemplo dos guias, não é um token
  fi
  BOB_TOKEN_CACHE="$t"
  printf '%s' "$BOB_TOKEN_CACHE"
}
bob_git_token() { local g t; g="$(bob_git)"; t="$(bob_token)"; [[ -n "$t" && "$g" == https://* ]] && printf '%s' "${g/https:\/\//https://x-access-token:${t}@}"; }
bob_ls_remote() { GIT_TERMINAL_PROMPT=0 git ls-remote "$1" "refs/heads/$(bob_branch)" 2>/dev/null | awk '{print $1}' | head -n 1; }
bob_publico() { [[ -n "$(bob_ls_remote "$(bob_git)")" ]]; }

# Commit mais novo do ramo do repositório da BOB (sem baixar o código; sem token e, se privado, com o token)
bob_head() {
  local sha auth; sha="$(bob_ls_remote "$(bob_git)")"
  if [[ -z "$sha" ]]; then auth="$(bob_git_token)"; [[ -z "$auth" ]] || sha="$(bob_ls_remote "$auth")"; fi
  printf '%s' "$sha"
}
bob_sem_acesso() { # explica por que não deu para ler o repositório
  local g env; g="$(bob_git)"; env="$(bob_token_env)"
  # O repositório abre (sem ou com token), mas o ramo não existe
  if GIT_TERMINAL_PROMPT=0 git ls-remote --heads "$g" >/dev/null 2>&1 \
    || { [[ -n "$(bob_git_token)" ]] && GIT_TERMINAL_PROMPT=0 git ls-remote --heads "$(bob_git_token)" >/dev/null 2>&1; }; then
    fail "O repositório ${g} abriu, mas não tem o ramo \"$(bob_branch)\". Confira WHATSAPP_BOB_BRANCH em ${BOB_ENV} (o normal é main)."
  fi
  if ! curl -sS -o /dev/null --max-time 15 https://github.com 2>/dev/null; then
    fail "Sem resposta do GitHub (internet ou DNS do servidor). Confira a conexão e rode de novo."
  fi
  if [[ "$g" != https://* ]]; then
    fail "Não consegui ler ${g}. Endereço SSH usa a chave SSH do servidor (o token não vale para ele): troque WHATSAPP_BOB_GIT para https://github.com/DONO/REPO.git ou confira a chave."
  fi
  if [[ -z "$(bob_token)" ]]; then
    fail "O repositório ${g} está privado (ou o endereço está errado) e não há token do GitHub salvo. Deixe-o público no GitHub ou salve um token de leitura (Contents: Read-only) no painel (Super Admin › Atualização › Acesso ao GitHub) ou em ${env} no .env do OmniFlow."
  fi
  fail "O GitHub recusou o token do GitHub salvo para ${g} (vencido ou sem acesso a esse repositório). Confira ${env} no .env do OmniFlow ou o token salvo no painel (Super Admin › Atualização › Acesso ao GitHub); gere um token novo ou deixe o repositório público."
}

bob_health() {
  local timeout="${1:-300}" start; start="$(date +%s)"
  while (( $(date +%s) - start < timeout )); do
    curl -fsS --max-time 5 "$(bob_url)/server/ok" 2>/dev/null | grep -q '"ok"' && return 0
    sleep 3
  done
  return 1
}

need_docker() {
  local e; e="$(docker_estado)"
  [[ "$e" == "ok" ]] || fail "$(docker_explicar "$e")"
}

prepare_env() {
  if [[ ! -f "$BOB_ENV" || ! -s "$BOB_ENV" ]]; then
    cp "$BOB_ENV_EXAMPLE" "$BOB_ENV"
    ok "infra/whatsapp-bob/.env criado"
  else
    local line key
    while IFS= read -r line; do
      [[ "$line" =~ ^([A-Z0-9_]+)= ]] || continue
      key="${BASH_REMATCH[1]}"
      grep -qE "^${key}=" "$BOB_ENV" || printf '%s\n' "$line" >> "$BOB_ENV"
    done < "$BOB_ENV_EXAMPLE"
  fi
  chmod 600 "$BOB_ENV"
  [[ -n "$(env_get "$BOB_ENV" GLOBAL_API_KEY)" ]] || env_set "$BOB_ENV" GLOBAL_API_KEY "$(random_secret 32)"
  [[ -n "$(env_get "$BOB_ENV" POSTGRES_PASSWORD)" ]] || env_set "$BOB_ENV" POSTGRES_PASSWORD "$(random_secret 24)"
  # IPs anunciados ao navegador nas chamadas de voz e vídeo (WebRTC). A BOB 2.4.2+ soma esses IPs
  # aos endereços do contêiner: o IP público serve a quem está fora, e 127.0.0.1 serve ao navegador
  # no próprio computador (a porta UDP publicada pelo Docker atende ali).
  local ips; ips="$(env_get "$BOB_ENV" WHATSAPP_BOB_PUBLIC_IP)"
  if [[ -z "$ips" && "$(uname -s)" == "Linux" && "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_LOCAL)" != "1" ]]; then
    ips="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null | grep -E '^[0-9.]+$' || true)"
    [[ -z "$ips" ]] || ok "IP público para as chamadas: $ips (libere a porta $(env_get "$BOB_ENV" WHATSAPP_BOB_WEBRTC_PORT | grep . || echo 40000)/udp no firewall)"
  fi
  # IP do computador na rede local: o navegador nem sempre alcança 127.0.0.1 da porta publicada pelo
  # Docker (aí o áudio não conectava e a BOB derrubava a ligação em 30 s, que aparecia como perdida).
  local lan
  lan="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit }}' || true)"
  [[ -n "$lan" ]] || lan="$(ipconfig getifaddr en0 2>/dev/null || true)"
  [[ -z "$lan" || ",${ips}," == *",${lan},"* ]] || ips="${ips:+${ips},}${lan}"
  [[ ",${ips}," == *",127.0.0.1,"* ]] || ips="${ips:+${ips},}127.0.0.1"
  env_set "$BOB_ENV" WHATSAPP_BOB_PUBLIC_IP "$ips"
  if [[ "$(uname -s)" != "Linux" || "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_LOCAL)" == "1" ]]; then
    # Computador (Docker Desktop): volumes do Docker em vez de pastas
    env_set "$BOB_ENV" WHATSAPP_BOB_VOLUME_SESSOES whatsapp-bob-sessoes
    env_set "$BOB_ENV" WHATSAPP_BOB_VOLUME_LOGS whatsapp-bob-logs
    env_set "$BOB_ENV" WHATSAPP_BOB_VOLUME_POSTGRES whatsapp-bob-postgres
  else
    local d; d="$(bob_data_dir)"
    mkdir -p "$d/app" "$d/logs" "$d/postgres" "$d/backups"
  fi
  docker network inspect "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_NETWORK | grep . || echo omniflow)" >/dev/null 2>&1 \
    || docker network create "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_NETWORK | grep . || echo omniflow)" >/dev/null
}

# Compila e sobe o commit informado; grava no .env o que está instalado
build_and_up() {
  local sha="$1"
  env_set "$BOB_ENV" WHATSAPP_BOB_REF "$sha"
  env_set "$BOB_ENV" WHATSAPP_BOB_COMMIT "$sha"
  env_set "$BOB_ENV" WHATSAPP_BOB_TAG "${sha:0:12}"
  info "Compilando a API WhatsApp BOB (${sha:0:7}); só o que mudou é recompilado"
  if bob_publico; then
    DOCKER_BUILDKIT=1 bob_compose build whatsapp-bob || return 1
  else
    # Privado: baixa o commit com o token numa pasta temporária e compila dela (mesma imagem e argumentos)
    local tmp rc=0; tmp="$(mktemp -d)"
    if ! ( cd "$tmp" && git init -q && GIT_TERMINAL_PROMPT=0 git fetch -q --depth 1 "$(bob_git_token)" "$sha" && git checkout -q FETCH_HEAD ); then
      rm -rf "$tmp"; warn "Não deu para baixar o código da BOB com o token do .env."; return 1
    fi
    DOCKER_BUILDKIT=1 docker build -t "omniflow/whatsapp-bob:${sha:0:12}" \
      --build-arg "VERSION=$(env_get "$BOB_ENV" WHATSAPP_BOB_VERSION)" --build-arg "COMMIT=${sha}" "$tmp" || rc=1
    rm -rf "$tmp"
    [[ "$rc" == 0 ]] || return 1
  fi
  remove_old_postgres
  bob_subir
}

# Sobe o banco, confere a senha dele com o .env (volume de uma instalação anterior guarda a senha antiga:
# troca pelo socket local, sem apagar nada) e só então a API.
bob_pg_sincronizar() { pg_sincronizar "$(bob_container)-postgres" "$BOB_ENV" "API WhatsApp BOB" bob bob_auth bob_users; }
# Retorna 1 (não encerra) para que a atualização consiga voltar para a versão anterior.
bob_subir() {
  bob_compose up -d bob-postgres || return 1
  if ! bob_pg_sincronizar; then
    warn "O PostgreSQL da API WhatsApp BOB não aceitou as credenciais (veja acima). Os dados existentes foram preservados."
    return 1
  fi
  bob_compose up -d whatsapp-bob
}

# Até a 12.10.0 o banco da BOB era o serviço "postgres", nome que a Evolution Go também usa na
# rede omniflow. Remove só o contêiner antigo; os dados ficam na pasta do servidor e são reaproveitados.
remove_old_postgres() {
  docker ps -aq --filter "label=com.docker.compose.project=omniflow-whatsapp-bob" \
    --filter "label=com.docker.compose.service=postgres" | xargs -r docker rm -f >/dev/null 2>&1 || true
}

# OmniFlow em Docker? Vale o .env ou o contêiner omniflow-app rodando (instalações antigas sem o modo no .env)
omniflow_in_docker() {
  [[ "$(install_mode)" == "docker" ]] && return 0
  if docker container inspect omniflow-app >/dev/null 2>&1; then
    env_set "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE docker
    return 0
  fi
  return 1
}

show_key() {
  local key; key="$(env_get "$BOB_ENV" GLOBAL_API_KEY)"
  if [[ -z "$key" ]]; then
    warn "A BOB ainda não tem chave. Rode: sudo bash scripts/whatsapp-bob.sh instalar"
    return 1
  fi
  echo
  echo "  ${C_BOLD}Chave de acesso da API WhatsApp BOB (GLOBAL_API_KEY)${C_RESET}"
  echo "  ${key}"
  echo "  Painel da BOB: $(bob_url)/painel/  (cole a chave acima para entrar)"
  echo "  Ela também aparece no OmniFlow em Super Admin › API WhatsApp BOB."
  echo
}

link_omniflow() {
  [[ -f "$OMNIFLOW_ENV" ]] || { warn "Não achei ${OMNIFLOW_ENV}: ligue a BOB ao OmniFlow depois de instalá-lo."; return 0; }
  env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_ENABLED true
  env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_API_KEY "$(env_get "$BOB_ENV" GLOBAL_API_KEY)"
  env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_PUBLIC_URL "$(bob_url)"
  if omniflow_in_docker; then
    env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_ENV_FILE "/run/omniflow/whatsapp-bob/.env"
    env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_URL "http://whatsapp-bob:4000"
    # Recria os contêineres do OmniFlow para lerem o .env novo (conversas e filas continuam).
    # Sem isso o sistema continua com a configuração antiga e mostra a BOB "Fora do ar".
    info "Reiniciando o OmniFlow para ler a chave da BOB"
    compose up -d --no-deps --force-recreate omniflow worker scheduler \
      || fail "Não consegui reiniciar o OmniFlow. Rode na pasta ${OMNIFLOW_ROOT}: docker compose up -d --force-recreate omniflow worker scheduler"
    local start state; start="$(date +%s)"
    while (( $(date +%s) - start < 300 )); do
      state="$(docker inspect --format '{{.State.Health.Status}}' omniflow-app 2>/dev/null || echo starting)"
      [[ "$state" == "healthy" ]] && break
      sleep 3
    done
    if docker exec omniflow-app curl -fsS --max-time 5 http://whatsapp-bob:4000/server/ok >/dev/null 2>&1; then
      ok "O OmniFlow alcança a BOB pela rede interna (http://whatsapp-bob:4000)"
    else
      warn "O OmniFlow ainda não alcança http://whatsapp-bob:4000. Confira: docker network inspect omniflow"
    fi
  else
    env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_ENV_FILE "$BOB_ENV"
    env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_URL "$(bob_url)"
    run_artisan config:clear >/dev/null 2>&1 || true
    run_artisan config:cache >/dev/null 2>&1 || warn "Rode no OmniFlow: php artisan config:cache"
    systemctl restart omniflow-worker >/dev/null 2>&1 || true
  fi
  ok "OmniFlow ligado à API WhatsApp BOB"
}

cmd_instalar() {
  need_docker
  prepare_env
  local sha; sha="$(bob_head)"
  [[ -n "$sha" ]] || bob_sem_acesso
  build_and_up "$sha" || fail "A API WhatsApp BOB não subiu (veja acima). Os dados existentes foram preservados."
  bob_health 300 || fail "A API WhatsApp BOB não respondeu em $(bob_url)/server/ok. Veja: bash scripts/whatsapp-bob.sh logs"
  ok "API WhatsApp BOB no ar em $(bob_url) (commit ${sha:0:7})"
  link_omniflow
  show_key || true
  echo "Próximo passo: Super Admin › API WhatsApp BOB › Abrir painel, ou conecte o número em Canais."
  echo "Depois crie um canal \"WhatsApp (API WhatsApp BOB)\" em Canais e leia o QR Code."
}

cmd_backup() {
  need_docker
  local d stamp tmp target pg_user
  d="$(bob_data_dir)"; stamp="$(date +%Y%m%d-%H%M%S)"; tmp="$(mktemp -d)"
  mkdir -p "$d/backups" 2>/dev/null || d="$BOB_DIR"
  mkdir -p "$d/backups"
  target="$d/backups/whatsapp-bob-${stamp}.tar.gz"
  pg_user="$(env_get "$BOB_ENV" POSTGRES_USER)"; pg_user="${pg_user:-bob}"
  info "Exportando o banco e as sessões"
  bob_compose exec -T bob-postgres pg_dumpall -U "$pg_user" --clean --if-exists > "$tmp/postgres.sql"
  docker cp "$(bob_container):/app/dbdata" "$tmp/app" >/dev/null 2>&1 || mkdir -p "$tmp/app"
  cp "$BOB_ENV" "$tmp/whatsapp-bob.env"
  tar -C "$tmp" -czf "$target" postgres.sql app whatsapp-bob.env
  chmod 600 "$target"
  find "$tmp" -mindepth 1 -delete; rmdir "$tmp"
  ls -1t "$d/backups"/whatsapp-bob-*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f
  ok "Backup salvo em ${target}"
}

cmd_atualizar() {
  need_docker
  [[ -f "$BOB_ENV" ]] || fail "A BOB não está instalada. Rode: sudo bash scripts/whatsapp-bob.sh instalar"
  prepare_env
  local atual novo tag_atual
  atual="$(env_get "$BOB_ENV" WHATSAPP_BOB_COMMIT)"
  novo="$(bob_head)"
  [[ -n "$novo" ]] || bob_sem_acesso
  if [[ "$novo" == "$atual" ]]; then
    ok "nada-novo: a API WhatsApp BOB já está no commit mais novo (${novo:0:7})"
    return 0
  fi
  cmd_backup
  tag_atual="$(env_get "$BOB_ENV" WHATSAPP_BOB_TAG)"
  if build_and_up "$novo" && bob_health 300; then
    ok "API WhatsApp BOB atualizada: ${atual:0:7} -> ${novo:0:7}. Os números continuam conectados."
    run_artisan whatsapp-bob:reconnect >/dev/null 2>&1 || true
    return 0
  fi
  warn "A versão nova não subiu; voltando para ${atual:0:7}"
  env_set "$BOB_ENV" WHATSAPP_BOB_REF "${atual:-main}"
  env_set "$BOB_ENV" WHATSAPP_BOB_COMMIT "$atual"
  env_set "$BOB_ENV" WHATSAPP_BOB_TAG "${tag_atual:-main}"
  remove_old_postgres
  bob_subir || true
  bob_health 180 || true
  fail "Atualização desfeita: a versão anterior continua no ar."
}

cmd_status() {
  need_docker
  title "Contêineres"; bob_compose ps
  title "API"
  if curl -fsS --max-time 5 "$(bob_url)/server/ok" >/dev/null 2>&1; then ok "Online em $(bob_url)"; else warn "Sem resposta em $(bob_url)/server/ok"; fi
  local info; info="$(curl -fsS --max-time 5 "$(bob_url)/" 2>/dev/null || true)"
  [[ "$info" =~ \"version\":\"([^\"]+)\" ]] && ok "Versão ${BASH_REMATCH[1]}"
  ok "Commit instalado: $(env_get "$BOB_ENV" WHATSAPP_BOB_COMMIT | cut -c1-7)"
  show_key || true
}

case "${1:-}" in
  instalar|install) cmd_instalar ;;
  atualizar|update) cmd_atualizar ;;
  status)  cmd_status ;;
  chave|key) show_key ;;
  ligar|link) need_docker; [[ -f "$BOB_ENV" ]] || fail "A BOB não está instalada. Rode: sudo bash scripts/whatsapp-bob.sh instalar"; link_omniflow; show_key || true ;;
  start)   need_docker; bob_subir || fail "A API WhatsApp BOB não subiu (veja acima). Os dados existentes foram preservados."; bob_health 180 && ok "Online" || warn "Ainda iniciando" ;;
  stop)    need_docker; bob_compose stop "${BOB_SERVICES[@]}"; ok "Parada" ;;
  sincronizar-senha) need_docker; [[ -f "$BOB_ENV" ]] || fail "A BOB não está instalada. Rode: sudo bash scripts/whatsapp-bob.sh instalar"; bob_compose up -d bob-postgres; bob_pg_sincronizar ;;
  restart) need_docker; bob_compose restart "${BOB_SERVICES[@]}"; bob_health 180 && ok "Online" || warn "Ainda iniciando" ;;
  logs)    need_docker; bob_compose logs --tail "${2:-200}" -f whatsapp-bob ;;
  backup)  cmd_backup ;;
  versao|version)
    echo "Instalado ..... $(env_get "$BOB_ENV" WHATSAPP_BOB_COMMIT | cut -c1-7)"
    echo "Repositório ... $(bob_head | cut -c1-7) ($(bob_git) @ $(bob_branch))" ;;
  desligar)
    need_docker; bob_compose stop "${BOB_SERVICES[@]}" || true
    [[ -f "$OMNIFLOW_ENV" ]] && env_set "$OMNIFLOW_ENV" WHATSAPP_BOB_ENABLED false
    run_artisan config:clear >/dev/null 2>&1 || true
    ok "API WhatsApp BOB desligada (dados mantidos em $(bob_data_dir))" ;;
  *) sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
