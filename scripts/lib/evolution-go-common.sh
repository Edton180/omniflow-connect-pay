#!/usr/bin/env bash
# =============================================================================
# OmniFlow - funções comuns dos scripts da Evolution Go
# Carregado por scripts/install-evolution-go.sh e scripts/evolution-go.sh
# =============================================================================

# Caminhos -------------------------------------------------------------------
# O cron roda os agentes (atualização, domínios) só com PATH=/usr/bin:/bin: sem /usr/sbin (runuser, nginx,
# swapon) nem /usr/local/bin (composer, go). Sem isso o agente não achava o runuser, não lia o pedido do
# painel e a atualização nunca começava. Vale para todo script que carrega este arquivo.
for _d in /usr/local/sbin /usr/local/bin /usr/sbin /usr/bin /sbin /bin /snap/bin; do
  [[ ":${PATH:-}:" == *":${_d}:"* ]] || PATH="${PATH:+${PATH}:}${_d}"
done
unset _d
export PATH
EVO_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OMNIFLOW_ROOT="$(cd "${EVO_SCRIPT_DIR}/.." && pwd)"
EVO_DIR="${OMNIFLOW_ROOT}/infra/evolution-go"
EVO_ENV="${EVO_DIR}/.env"
EVO_ENV_EXAMPLE="${EVO_DIR}/.env.example"
EVO_VERSION_FILE="${EVO_DIR}/VERSION"
OMNIFLOW_ENV="${OMNIFLOW_ROOT}/.env"
EVO_OFFICIAL_REPO="evolution-foundation/evolution-go"
EVO_OFFICIAL_GIT="https://github.com/${EVO_OFFICIAL_REPO}.git"

# Saída ----------------------------------------------------------------------
if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'; C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_RED=$'\033[31m'; C_BLUE=$'\033[34m'; C_BOLD=$'\033[1m'
else
  C_RESET=""; C_GREEN=""; C_YELLOW=""; C_RED=""; C_BLUE=""; C_BOLD=""
fi
info()  { printf '%s==>%s %s\n' "${C_BLUE}" "${C_RESET}" "$*"; }
ok()    { printf '%s ✓%s %s\n' "${C_GREEN}" "${C_RESET}" "$*"; }
warn()  { printf '%s ! %s%s\n' "${C_YELLOW}" "$*" "${C_RESET}" >&2; }
fail()  { printf '%s ✗ %s%s\n' "${C_RED}" "$*" "${C_RESET}" >&2; exit 1; }
title() { printf '\n%s%s%s\n' "${C_BOLD}" "$*" "${C_RESET}"; }

# .env -----------------------------------------------------------------------
# Lê uma variável de um arquivo .env (sem executar o arquivo).
env_get() {
  local file="$1" key="$2"
  [[ -f "$file" ]] || return 0
  local line
  line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
  line="${line#*=}"
  line="${line%$'\r'}"
  # remove aspas externas
  if [[ "$line" =~ ^\"(.*)\"$ ]] || [[ "$line" =~ ^\'(.*)\'$ ]]; then
    line="${BASH_REMATCH[1]}"
  fi
  printf '%s' "$line"
}

# Grava (ou substitui) uma variável no .env, preservando o resto do arquivo.
env_set() {
  local file="$1" key="$2" value="$3"
  touch "$file"
  local tmp
  tmp="$(mktemp)"
  if grep -qE "^${key}=" "$file"; then
    awk -v k="$key" -v v="$value" 'BEGIN{FS=OFS="="} $1==k {print k "=" v; next} {print}' "$file" > "$tmp"
  else
    cat "$file" > "$tmp"
    [[ -s "$tmp" && "$(tail -c 1 "$tmp")" != "" ]] && echo >> "$tmp"
    printf '%s=%s\n' "$key" "$value" >> "$tmp"
  fi
  cat "$tmp" > "$file"
  rm -f "$tmp"
}

random_secret() {
  local bytes="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$bytes"
  else
    head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

# Docker ---------------------------------------------------------------------
# Modo de instalação gravado no .env da raiz pelo instalador principal:
#   docker  tudo em contêineres (docker-compose.yml da raiz, projeto "omniflow")
#   vps     OmniFlow direto no servidor; só a Evolution Go em Docker
install_mode() {
  local m
  m="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE)"
  printf '%s' "${m:-vps}"
}

# Serviços da Evolution Go (os comandos de manutenção só mexem neles)
# shellcheck disable=SC2034 # usado por install-evolution-go.sh e evolution-go.sh
EVO_SERVICES=(evolution-go postgres)

compose() {
  if [[ "$(install_mode)" == "docker" ]]; then
    local files=(-f "${OMNIFLOW_ROOT}/docker-compose.yml")
    if [[ "${EVO_USE_BUILD:-0}" == "1" ]]; then
      files+=(-f "${EVO_DIR}/docker-compose.build.yml")
    fi
    EVOLUTION_GO_BUILD_CONTEXT="${EVO_DIR}" docker compose --project-directory "${OMNIFLOW_ROOT}" \
      --env-file "${OMNIFLOW_ENV}" --env-file "${EVO_ENV}" "${files[@]}" "$@"
  else
    local files=(-f "${EVO_DIR}/docker-compose.yml")
    if [[ "${EVO_USE_BUILD:-0}" == "1" ]]; then
      files+=(-f "${EVO_DIR}/docker-compose.build.yml")
    fi
    docker compose --project-directory "${EVO_DIR}" --env-file "${EVO_ENV}" "${files[@]}" "$@"
  fi
}

evo_port()      { local p; p="$(env_get "$EVO_ENV" EVOLUTION_GO_PORT)"; printf '%s' "${p:-4000}"; }
evo_container() { local c; c="$(env_get "$EVO_ENV" EVOLUTION_GO_CONTAINER)"; printf '%s' "${c:-omniflow-evolution-go}"; }
evo_data_dir()  { local d; d="$(env_get "$EVO_ENV" EVOLUTION_GO_DATA_DIR)"; printf '%s' "${d:-/var/lib/omniflow/evolution-go}"; }
evo_local_url() { printf 'http://127.0.0.1:%s' "$(evo_port)"; }

# Espera a API responder em /server/ok (segundos máximos no 1º argumento).
wait_for_health() {
  local timeout="${1:-180}" url
  url="$(evo_local_url)/server/ok"
  local start now
  start="$(date +%s)"
  while true; do
    if curl -fsS --max-time 5 "$url" 2>/dev/null | grep -q '"ok"'; then
      return 0
    fi
    now="$(date +%s)"
    if (( now - start >= timeout )); then
      return 1
    fi
    sleep 3
  done
}

# Status da licença: active, inactive ou unknown.
license_status() {
  local body
  body="$(curl -fsS --max-time 5 "$(evo_local_url)/license/status" 2>/dev/null || true)"
  if [[ "$body" == *'"status":"active"'* ]]; then
    echo active
  elif [[ "$body" == *'"status"'* ]]; then
    echo inactive
  else
    echo unknown
  fi
}

# Versões --------------------------------------------------------------------
pinned_version() {
  tr -d ' \n\r' < "$EVO_VERSION_FILE"
}

# Última versão publicada no repositório oficial (releases; se não houver, tags).
latest_official_version() {
  local tag=""
  tag="$(curl -fsSL --max-time 15 -H 'Accept: application/vnd.github+json' \
    "https://api.github.com/repos/${EVO_OFFICIAL_REPO}/releases/latest" 2>/dev/null \
    | grep -m1 '"tag_name"' | sed -E 's/.*"tag_name"[^"]*"([^"]+)".*/\1/' || true)"
  if [[ -z "$tag" ]]; then
    tag="$(git ls-remote --tags --refs "$EVO_OFFICIAL_GIT" 2>/dev/null \
      | awk -F/ '{print $3}' | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1 || true)"
  fi
  printf '%s' "$tag"
}

# Último código do repositório oficial (sem depender de versão publicada): "RAMO SHA".
official_head() {
  local out branch sha
  out="$(GIT_TERMINAL_PROMPT=0 git ls-remote --symref "$EVO_OFFICIAL_GIT" HEAD 2>/dev/null || true)"
  branch="$(awk '/^ref:/ {sub("refs/heads/", "", $2); print $2; exit}' <<<"$out")"
  sha="$(awk '$2 == "HEAD" && $1 ~ /^[0-9a-f]{40}$/ {print $1; exit}' <<<"$out")"
  if [[ -z "$sha" ]]; then # sem git: pela API do GitHub
    branch="$(curl -fsSL --max-time 15 "https://api.github.com/repos/${EVO_OFFICIAL_REPO}" 2>/dev/null \
      | grep -m1 '"default_branch"' | sed -E 's/.*"default_branch"[^"]*"([^"]+)".*/\1/' || true)"
    branch="${branch:-main}"
    sha="$(curl -fsSL --max-time 15 -H 'Accept: application/vnd.github.sha' \
      "https://api.github.com/repos/${EVO_OFFICIAL_REPO}/commits/${branch}" 2>/dev/null | grep -Eo '^[0-9a-f]{40}' || true)"
  fi
  [[ -n "$sha" ]] || return 1
  printf '%s %s' "${branch:-main}" "$sha"
}

# Arquivo do SEU repositório do OmniFlow, lido direto do GitHub (assim a Evolution Go acompanha o
# repositório mesmo sem atualizar o sistema). Com o token (privado) e sem ele (público, ou token
# vencido); pela API e, no limite de 60 consultas por hora, pelo raw.githubusercontent.com.
remote_repo_file() {
  local path="$1" repo branch token t url auth
  repo="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_REPO)"; repo="${repo:-Edton180/omniflow-connect-pay}"
  branch="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_BRANCH)"; branch="${branch:-main}"
  token="$(token_github | tr -d " \"'\r")"; [[ "$token" != "SEU_TOKEN" ]] || token=""
  for t in ${token:+"$token"} ""; do
    for url in "https://api.github.com/repos/${repo}/contents/${path}?ref=${branch}" \
               "https://raw.githubusercontent.com/${repo}/${branch}/${path}"; do
      auth=(); [[ -z "$t" ]] || auth=(-H "Authorization: Bearer ${t}")
      curl -fsSL --max-time 15 ${auth[@]+"${auth[@]}"} -H 'Accept: application/vnd.github.raw' "$url" 2>/dev/null && return 0
    done
  done
  return 1
}

# Versão da Evolution Go fixada no SEU repositório. Sem acesso: a da pasta local.
remote_pinned_version() {
  local v
  v="$(remote_repo_file infra/evolution-go/VERSION | tr -d ' \n\r' || true)"
  if [[ "$v" =~ ^v?[0-9]+(\.[0-9]+)*([.-][0-9A-Za-z.-]+)?$ ]]; then printf '%s' "$v"; return 0; fi
  pinned_version
}

# Receita de compilação (Dockerfile e override do compose) do SEU repositório: uma instalação que ainda
# não atualizou o sistema compila com a receita atual (ex.: Go novo que a Evolution Go passou a pedir).
# Sem acesso ou arquivo estranho, fica a da pasta local.
refresh_build_recipe() {
  local f tmp
  for f in Dockerfile docker-compose.build.yml; do
    tmp="$(mktemp)"
    if remote_repo_file "infra/evolution-go/${f}" > "$tmp" && grep -qE '^(FROM golang|services:)' "$tmp"; then
      cmp -s "$tmp" "${EVO_DIR}/${f}" || { cp "$tmp" "${EVO_DIR}/${f}"; ok "Receita de compilação atualizada pelo seu repositório: ${f}"; }
    fi
    rm -f "$tmp"
  done
}

# Confere se a imagem/tag existe no registro (Docker Hub).
image_tag_exists() {
  local image="$1" tag="$2"
  docker manifest inspect "${image}:${tag}" >/dev/null 2>&1
}

# OmniFlow -------------------------------------------------------------------
# Usuário dono do projeto, para rodar o artisan sem deixar arquivos do root.
project_owner() {
  stat -c '%U' "${OMNIFLOW_ROOT}/artisan" 2>/dev/null || echo root
}

run_artisan() {
  if [[ "$(install_mode)" == "docker" ]]; then
    # Como www-data: rodando como root, o artisan criaria logs e caches que o site não consegue gravar
    compose exec -T -u www-data omniflow php artisan "$@"
    return
  fi
  [[ -f "${OMNIFLOW_ROOT}/artisan" && -f "${OMNIFLOW_ENV}" ]] || return 2
  command -v php >/dev/null 2>&1 || return 2
  local owner
  owner="$(project_owner)"
  if [[ "$(id -u)" == "0" && "$owner" != "root" ]]; then
    runuser -u "$owner" -- php "${OMNIFLOW_ROOT}/artisan" "$@"
  else
    php "${OMNIFLOW_ROOT}/artisan" "$@"
  fi
}

# Token de leitura do GitHub (repositório privado): o salvo no painel (Super Admin › Atualização ›
# Acesso ao GitHub) e, se não houver, OMNIFLOW_UPDATE_TOKEN do .env. Vazio = repositório público.
token_github() {
  local t=""
  t="$(run_artisan omniflow:token-github 2>/dev/null | tr -d '\r' | grep -E '^(github_pat_|ghp_|gho_|ghs_)' | tail -n 1 || true)"
  [[ -n "$t" ]] || t="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_TOKEN)"
  printf '%s' "$t"
}

# Cria/atualiza infra/evolution-go/.env: copia o modelo, acrescenta variáveis
# novas sem mexer nas existentes e gera GLOBAL_API_KEY e senha do PostgreSQL
# quando estiverem vazias. Pode rodar quantas vezes quiser.
evo_prepare_env() {
  local r=0 added=0 line key
  # Arquivo regular (uma pasta no lugar do .env, criada pelo Docker, é guardada e corrigida)
  preparar_arquivo_config "$EVO_ENV" "$EVO_ENV_EXAMPLE" || r=$?
  case "$r" in
    0)
      while IFS= read -r line; do
        [[ "$line" =~ ^([A-Z0-9_]+)= ]] || continue
        key="${BASH_REMATCH[1]}"
        if ! grep -qE "^${key}=" "$EVO_ENV"; then
          printf '%s\n' "$line" >> "$EVO_ENV"
          added=$((added + 1))
        fi
      done < "$EVO_ENV_EXAMPLE"
      ok "infra/evolution-go/.env mantido (${added} variáveis novas acrescentadas)" ;;
    10)
      ok "infra/evolution-go/.env criado a partir do .env.example"
      # Contêineres de uma instalação anterior: usa as mesmas senhas (o volume do banco só aceita a antiga)
      recuperar_credenciais_docker ;;
    *) fail "Não foi possível preparar infra/evolution-go/.env (veja acima)." ;;
  esac
  chmod 600 "$EVO_ENV"

  if [[ -z "$(env_get "$EVO_ENV" GLOBAL_API_KEY)" ]]; then
    env_set "$EVO_ENV" GLOBAL_API_KEY "$(random_secret 32)"
    ok "GLOBAL_API_KEY gerada (64 caracteres)"
  else
    ok "GLOBAL_API_KEY já existe (mantida)"
  fi
  if [[ -z "$(env_get "$EVO_ENV" POSTGRES_PASSWORD)" ]]; then
    env_set "$EVO_ENV" POSTGRES_PASSWORD "$(random_secret 24)"
    ok "Senha do PostgreSQL da Evolution Go gerada"
  fi
}

# Docker Engine + Compose (repositório oficial do Docker, Ubuntu/Debian)
apt_install() {
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$@" >/dev/null
}

# Por que o Docker não responde? ok | sem-docker | sem-compose | snap | parado | sem-permissao
docker_estado() {
  command -v docker >/dev/null 2>&1 || { echo sem-docker; return; }
  docker compose version >/dev/null 2>&1 || { echo sem-compose; return; }
  local erro
  if erro="$(docker info 2>&1 >/dev/null)"; then echo ok; return; fi
  case "$erro" in
    *"ermission denied"*) echo sem-permissao ;;
    *) echo parado ;;
  esac
}

# Mensagem em português para cada estado (usada pelo instalador e pelos scripts de manutenção)
docker_explicar() {
  case "$1" in
    sem-docker)
      echo "O Docker não está instalado. Windows e macOS: instale o Docker Desktop (https://www.docker.com/products/docker-desktop)." \
        "Linux: curl -fsSL https://get.docker.com | sudo sh  (ou https://docs.docker.com/engine/install/)." ;;
    sem-compose)
      echo "Falta o Docker Compose v2 (comando \"docker compose\"). Ubuntu/Debian: sudo apt install docker-compose-plugin" \
        "(no Ubuntu sem o repositório do Docker: sudo apt install docker-compose-v2). O antigo docker-compose (com hífen) não serve." ;;
    parado)
      echo "O Docker está instalado mas não está rodando. Linux: sudo systemctl enable --now docker" \
        "(se não ligar: sudo systemctl status docker  e  sudo journalctl -u docker -n 50)." \
        "Windows/macOS/WSL: abra o Docker Desktop e espere \"Engine running\" (no WSL, ative a distribuição em Settings › Resources › WSL integration)." ;;
    sem-permissao)
      echo "Seu usuário ($(id -un)) não tem permissão para usar o Docker (o acesso a /var/run/docker.sock é negado)." \
        "Resolva de um destes jeitos: 1) sudo usermod -aG docker $(id -un)  e depois saia e entre de novo na sessão (ou rode: newgrp docker);" \
        "2) rode o mesmo comando com sudo na frente. Atenção: quem está no grupo docker tem poder de administrador na máquina." ;;
  esac
}

ensure_docker() {
  if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
    info "Instalando Docker Engine e Docker Compose (repositório oficial do Docker)"
    # shellcheck disable=SC1091
    . /etc/os-release
    apt-get update -qq
    apt_install ca-certificates curl gnupg
    install -m 0755 -d /etc/apt/keyrings
    local distro="${ID:-ubuntu}"
    [[ "$distro" == "debian" ]] || distro="ubuntu"
    curl -fsSL "https://download.docker.com/linux/${distro}/gpg" -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${distro} ${VERSION_CODENAME} stable" \
      > /etc/apt/sources.list.d/docker.list
    apt-get update -qq
    apt_install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    systemctl enable --now docker >/dev/null 2>&1 || true
  fi
  if [[ "$(command -v docker)" == /snap/* ]]; then
    fail "O Docker deste servidor foi instalado pelo Snap, que não enxerga /opt nem /var/lib e quebra os volumes. Remova-o (sudo snap remove docker) e rode o instalador de novo: ele instala o Docker oficial."
  fi
  if ! docker info >/dev/null 2>&1; then
    info "O serviço do Docker está parado; ligando"
    systemctl enable --now docker >/dev/null 2>&1 || systemctl start docker >/dev/null 2>&1 || service docker start >/dev/null 2>&1 || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do docker info >/dev/null 2>&1 && break; sleep 2; done
    docker info >/dev/null 2>&1 || fail "$(docker_explicar "$(docker_estado)")"
  fi
  ok "Docker $(docker version --format '{{.Server.Version}}') · Compose $(docker compose version --short 2>/dev/null)"
}

# Porta TCP em uso?
port_in_use() {
  if command -v ss >/dev/null 2>&1; then
    ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .
  else # macOS e sistemas sem o ss
    (echo >"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
  fi
}

# Caddy (modo Docker com HTTPS) ----------------------------------------------
# write_caddyfile DOMINIO_SISTEMA [DOMINIO_EVOLUTION] [EMAIL]
# Gera infra/caddy/Caddyfile (montado no contêiner omniflow-caddy).
write_caddyfile() {
  local sys="$1" evo="${2:-}" email="${3:-}" dir="${OMNIFLOW_ROOT}/infra/caddy"
  mkdir -p "$dir"
  {
    echo "# Gerado pelo OmniFlow (instalar.sh / Super Admin › Domínios). Não edite à mão."
    if [[ -n "$email" ]]; then
      printf '{\n\temail %s\n}\n\n' "$email"
    fi
    printf '%s {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 70MB\n\t}\n\treverse_proxy omniflow:80\n}\n' "$sys"
    if [[ -n "$evo" ]]; then
      printf '\n%s {\n\tencode zstd gzip\n\treverse_proxy evolution-go:4000\n}\n' "$evo"
    fi
  } > "${dir}/Caddyfile.tmp"
  mv -f "${dir}/Caddyfile.tmp" "${dir}/Caddyfile"
}

# Endereço público da Evolution Go -----------------------------------------
# sugerir_dominio_evolution DOMINIO_DO_SISTEMA
#   atendimento.empresa.com.br -> evolution.empresa.com.br
#   empresa.com.br / app.com   -> evolution.empresa.com.br / evolution.app.com
sugerir_dominio_evolution() {
  local d="$1" resto
  [[ -n "$d" ]] || return 0
  resto="${d#*.}"
  # Sem subdomínio (ou TLD composto tipo .com.br): acrescenta "evolution." na frente
  if [[ "$resto" != *.* ]] || [[ "$resto" =~ ^(com|net|org|gov|edu|app|art|blog|eco|ind|inf|med|adv|eng|tec|srv)\.[a-z]{2}$ ]]; then
    printf 'evolution.%s' "$d"
  else
    printf 'evolution.%s' "$resto"
  fi
}

# nginx_site_evolution DOMINIO  (modo vps) - publica a Evolution Go no domínio pelo Nginx
nginx_site_evolution() {
  local evo="$1" ipv6=""
  if [[ -z "$evo" ]]; then
    rm -f /etc/nginx/sites-enabled/omniflow-evolution
    return 0
  fi
  [[ -s /proc/net/if_inet6 ]] && ipv6="    listen [::]:80;"
  cat > /etc/nginx/sites-available/omniflow-evolution <<NGINX
# Evolution Go (gerado pelo OmniFlow: instalar.sh / Super Admin › Domínios)
server {
    listen 80;
${ipv6}
    server_name ${evo};
    client_max_body_size 70M;
    location / {
        proxy_pass http://127.0.0.1:$(evo_port);
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120;
    }
}
NGINX
  ln -sf /etc/nginx/sites-available/omniflow-evolution /etc/nginx/sites-enabled/omniflow-evolution
}

valid_domain() {
  [[ "$1" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]
}

# Funções do instalador (arquivos de configuração, subida em ordem, senhas dos bancos, registro)
# shellcheck source=scripts/lib/instalador-comum.sh
source "$(dirname "${BASH_SOURCE[0]}")/instalador-comum.sh"
