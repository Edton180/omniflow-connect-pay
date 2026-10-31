#!/usr/bin/env bash
# =============================================================================
# OmniFlow - funções comuns dos scripts da Evolution Go
# Carregado por scripts/install-evolution-go.sh e scripts/evolution-go.sh
# =============================================================================

# Caminhos -------------------------------------------------------------------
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
compose() {
  local files=(-f "${EVO_DIR}/docker-compose.yml")
  if [[ "${EVO_USE_BUILD:-0}" == "1" ]]; then
    files+=(-f "${EVO_DIR}/docker-compose.build.yml")
  fi
  docker compose --project-directory "${EVO_DIR}" --env-file "${EVO_ENV}" "${files[@]}" "$@"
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
  [[ -f "${OMNIFLOW_ROOT}/artisan" && -f "${OMNIFLOW_ENV}" ]] || return 2
  command -v php >/dev/null 2>&1 || return 2
  local owner
  owner="$(project_owner)"
  if [[ "$(id -u)" == "0" && "$owner" != "root" ]]; then
    sudo -u "$owner" php "${OMNIFLOW_ROOT}/artisan" "$@"
  else
    php "${OMNIFLOW_ROOT}/artisan" "$@"
  fi
}
