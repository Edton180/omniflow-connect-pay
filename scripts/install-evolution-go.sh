#!/usr/bin/env bash
# =============================================================================
# OmniFlow - instalação automática da Evolution Go (Ubuntu / Debian)
#
# Um comando, pode rodar quantas vezes quiser (idempotente):
#
#   sudo bash scripts/install-evolution-go.sh
#
# O que faz:
#   1. Confere o sistema e instala Docker + Docker Compose se faltarem
#   2. Confere se a porta da API está livre
#   3. Cria infra/evolution-go/.env, gera GLOBAL_API_KEY e senha do banco
#   4. Cria as pastas dos volumes persistentes
#   5. Baixa a imagem (ou compila o código oficial) e sobe os contêineres
#   6. Espera a API responder em /server/ok e confere a licença
#   7. Liga o OmniFlow à API (.env da raiz) e provisiona a instância padrão
#
# Opções:
#   --source omniflow|oficial  De onde vem a versão (padrão: omniflow, a fixada
#                              em infra/evolution-go/VERSION; oficial = última
#                              release do repositório da Evolution Foundation)
#   --version X.Y.Z            Força uma versão específica
#   --build                    Compila do código-fonte oficial em vez de baixar
#   --email EMAIL              E-mail da licença (EVOLUTION_OPERATOR_EMAIL)
#   --port PORTA               Porta da API no servidor (padrão 4000)
#   --bind IP                  IP publicado (padrão 127.0.0.1)
#   --data-dir PASTA           Pasta dos volumes (padrão /var/lib/omniflow/evolution-go)
#   --no-provision             Não roda o provisionamento no OmniFlow
#   -h, --help                 Mostra esta ajuda
# =============================================================================
set -Eeuo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"

SOURCE="omniflow"
VERSION_OVERRIDE=""
EVO_USE_BUILD=0
OPERATOR_EMAIL=""
PORT_OVERRIDE=""
BIND_OVERRIDE=""
DATA_DIR_OVERRIDE=""
DO_PROVISION=1

usage() { sed -n '2,32p' "$0" | sed 's/^# \{0,1\}//'; exit 0; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --source)       SOURCE="${2:-}"; shift 2 ;;
    --source=*)     SOURCE="${1#*=}"; shift ;;
    --version)      VERSION_OVERRIDE="${2:-}"; shift 2 ;;
    --version=*)    VERSION_OVERRIDE="${1#*=}"; shift ;;
    --build)        EVO_USE_BUILD=1; shift ;;
    --email)        OPERATOR_EMAIL="${2:-}"; shift 2 ;;
    --email=*)      OPERATOR_EMAIL="${1#*=}"; shift ;;
    --port)         PORT_OVERRIDE="${2:-}"; shift 2 ;;
    --port=*)       PORT_OVERRIDE="${1#*=}"; shift ;;
    --bind)         BIND_OVERRIDE="${2:-}"; shift 2 ;;
    --bind=*)       BIND_OVERRIDE="${1#*=}"; shift ;;
    --data-dir)     DATA_DIR_OVERRIDE="${2:-}"; shift 2 ;;
    --data-dir=*)   DATA_DIR_OVERRIDE="${1#*=}"; shift ;;
    --no-provision) DO_PROVISION=0; shift ;;
    -h|--help)      usage ;;
    *) fail "Opção desconhecida: $1 (use --help)" ;;
  esac
done
export EVO_USE_BUILD

[[ "$SOURCE" == "omniflow" || "$SOURCE" == "oficial" ]] || fail "--source deve ser omniflow ou oficial"

trap 'fail "A instalação parou na linha $LINENO. Veja a mensagem acima."' ERR

title "OmniFlow · Evolution Go"

# -----------------------------------------------------------------------------
# 1. Sistema e dependências
# -----------------------------------------------------------------------------
info "Conferindo o sistema"
[[ "$(id -u)" == "0" ]] || fail "Rode como root: sudo bash scripts/install-evolution-go.sh"
[[ -f "$EVO_DIR/docker-compose.yml" ]] || fail "Não encontrei $EVO_DIR/docker-compose.yml"

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    ubuntu|debian) ok "Sistema: ${PRETTY_NAME:-$ID}" ;;
    *) warn "Sistema ${PRETTY_NAME:-desconhecido}: o script foi feito para Ubuntu/Debian. Continuando." ;;
  esac
fi

ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|amd64|aarch64|arm64) ok "Arquitetura: $ARCH" ;;
  *) fail "Arquitetura $ARCH não suportada pela imagem oficial" ;;
esac

apt_install() {
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$@" >/dev/null
}

MISSING=()
for bin in curl openssl git; do
  command -v "$bin" >/dev/null 2>&1 || MISSING+=("$bin")
done
command -v ss >/dev/null 2>&1 || MISSING+=("iproute2")
if (( ${#MISSING[@]} > 0 )); then
  info "Instalando utilitários: ${MISSING[*]}"
  apt-get update -qq
  apt_install "${MISSING[@]}" ca-certificates
fi
ok "Utilitários: curl, openssl, git, ss"

install_docker() {
  info "Instalando Docker Engine e Docker Compose (repositório oficial do Docker)"
  apt-get update -qq
  apt_install ca-certificates curl gnupg
  install -m 0755 -d /etc/apt/keyrings
  local distro="${ID:-ubuntu}"
  [[ "$distro" == "debian" ]] || distro="ubuntu"
  curl -fsSL "https://download.docker.com/linux/${distro}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${distro} ${VERSION_CODENAME:-$(lsb_release -cs)} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt_install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker >/dev/null 2>&1 || true
}

if ! command -v docker >/dev/null 2>&1; then
  install_docker
fi
if ! docker compose version >/dev/null 2>&1; then
  info "Instalando o plugin Docker Compose"
  apt-get update -qq
  apt_install docker-compose-plugin || install_docker
fi
if ! docker info >/dev/null 2>&1; then
  systemctl start docker >/dev/null 2>&1 || service docker start >/dev/null 2>&1 || true
  sleep 3
  docker info >/dev/null 2>&1 || fail "O serviço do Docker não está rodando (systemctl status docker)"
fi
ok "Docker $(docker version --format '{{.Server.Version}}') · $(docker compose version --short 2>/dev/null || echo compose)"

# -----------------------------------------------------------------------------
# 2. .env da Evolution Go
# -----------------------------------------------------------------------------
info "Preparando infra/evolution-go/.env"
if [[ ! -f "$EVO_ENV" ]]; then
  cp "$EVO_ENV_EXAMPLE" "$EVO_ENV"
  ok "Criado a partir do .env.example"
else
  # Acrescenta variáveis novas do modelo sem mexer nas existentes
  added=0
  while IFS= read -r line; do
    [[ "$line" =~ ^([A-Z0-9_]+)= ]] || continue
    key="${BASH_REMATCH[1]}"
    if ! grep -qE "^${key}=" "$EVO_ENV"; then
      printf '%s\n' "$line" >> "$EVO_ENV"
      added=$((added + 1))
    fi
  done < "$EVO_ENV_EXAMPLE"
  ok "Mantido o .env existente (${added} variáveis novas acrescentadas)"
fi
chmod 600 "$EVO_ENV"

if [[ -z "$(env_get "$EVO_ENV" GLOBAL_API_KEY)" ]]; then
  env_set "$EVO_ENV" GLOBAL_API_KEY "$(random_secret 32)"
  ok "GLOBAL_API_KEY gerada (64 caracteres)"
else
  ok "GLOBAL_API_KEY já existe (mantida)"
fi
if [[ -z "$(env_get "$EVO_ENV" POSTGRES_PASSWORD)" ]]; then
  env_set "$EVO_ENV" POSTGRES_PASSWORD "$(random_secret 24)"
  ok "Senha do PostgreSQL gerada"
fi
[[ -n "$OPERATOR_EMAIL" ]]   && env_set "$EVO_ENV" EVOLUTION_OPERATOR_EMAIL "$OPERATOR_EMAIL"
[[ -n "$PORT_OVERRIDE" ]]    && env_set "$EVO_ENV" EVOLUTION_GO_PORT "$PORT_OVERRIDE"
[[ -n "$BIND_OVERRIDE" ]]    && env_set "$EVO_ENV" EVOLUTION_GO_BIND "$BIND_OVERRIDE"
[[ -n "$DATA_DIR_OVERRIDE" ]] && env_set "$EVO_ENV" EVOLUTION_GO_DATA_DIR "$DATA_DIR_OVERRIDE"

# -----------------------------------------------------------------------------
# 3. Versão
# -----------------------------------------------------------------------------
info "Escolhendo a versão"
IMAGE="$(env_get "$EVO_ENV" EVOLUTION_GO_IMAGE)"; IMAGE="${IMAGE:-evoapicloud/evolution-go}"
if [[ -n "$VERSION_OVERRIDE" ]]; then
  TARGET_VERSION="$VERSION_OVERRIDE"
elif [[ "$SOURCE" == "oficial" ]]; then
  TARGET_VERSION="$(latest_official_version)"
  [[ -n "$TARGET_VERSION" ]] || fail "Não consegui consultar a última versão em github.com/${EVO_OFFICIAL_REPO}"
else
  TARGET_VERSION="$(pinned_version)"
fi
ok "Versão: ${TARGET_VERSION} (origem: ${VERSION_OVERRIDE:+manual}${VERSION_OVERRIDE:-$SOURCE})"

if [[ "$EVO_USE_BUILD" != "1" ]] && ! image_tag_exists "$IMAGE" "$TARGET_VERSION"; then
  warn "A imagem ${IMAGE}:${TARGET_VERSION} não está no Docker Hub. Vou compilar do código oficial."
  EVO_USE_BUILD=1
  export EVO_USE_BUILD
fi
env_set "$EVO_ENV" EVOLUTION_GO_VERSION "$TARGET_VERSION"

# -----------------------------------------------------------------------------
# 4. Porta e volumes
# -----------------------------------------------------------------------------
PORT="$(evo_port)"
CONTAINER="$(evo_container)"
info "Conferindo a porta ${PORT}"
if ss -ltnH "( sport = :${PORT} )" 2>/dev/null | grep -q .; then
  holder="$(docker ps --filter "publish=${PORT}" --format '{{.Names}}' 2>/dev/null | head -n 1)"
  if [[ "$holder" == "$CONTAINER" ]]; then
    ok "Porta ${PORT} já é da Evolution Go (atualização)"
  else
    fail "A porta ${PORT} está em uso por outro programa${holder:+ (contêiner $holder)}. Use --port OUTRA_PORTA."
  fi
else
  ok "Porta ${PORT} livre"
fi

DATA_DIR="$(evo_data_dir)"
info "Criando volumes em ${DATA_DIR}"
mkdir -p "${DATA_DIR}/app" "${DATA_DIR}/logs" "${DATA_DIR}/postgres" "${DATA_DIR}/backups"
chmod 700 "${DATA_DIR}/postgres" "${DATA_DIR}/backups"
ok "Volumes: app (sessões), logs, postgres, backups"

# -----------------------------------------------------------------------------
# 5. Contêineres
# -----------------------------------------------------------------------------
compose config -q || fail "docker-compose.yml inválido com o .env atual"
if [[ "$EVO_USE_BUILD" == "1" ]]; then
  info "Compilando a Evolution Go ${TARGET_VERSION} do código-fonte oficial (alguns minutos)"
  compose build --pull evolution-go
else
  info "Baixando as imagens"
  compose pull --quiet
fi
info "Subindo os contêineres"
compose up -d --remove-orphans
ok "Contêineres iniciados"

# -----------------------------------------------------------------------------
# 6. Saúde e licença
# -----------------------------------------------------------------------------
info "Esperando a API responder em $(evo_local_url)/server/ok"
if ! wait_for_health 240; then
  compose ps || true
  compose logs --tail 60 evolution-go || true
  fail "A Evolution Go não respondeu em 4 minutos. Veja os logs acima."
fi
ok "API online"

LICENSE="$(license_status)"
case "$LICENSE" in
  active)   ok "Licença ativa" ;;
  inactive) warn "Licença ainda não ativada. A API responde 503 até a ativação (veja o resumo no fim)." ;;
  *)        warn "Não consegui ler o status da licença" ;;
esac

# -----------------------------------------------------------------------------
# 7. Ligar ao OmniFlow
# -----------------------------------------------------------------------------
API_KEY="$(env_get "$EVO_ENV" GLOBAL_API_KEY)"
if [[ -f "$OMNIFLOW_ENV" ]]; then
  info "Ligando o OmniFlow à Evolution Go (.env da raiz)"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED "true"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_URL "$(evo_local_url)"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_API_KEY "$API_KEY"
  # Se o OmniFlow roda com endereço local, a Evolution Go (dentro do Docker)
  # entrega os webhooks pelo host.docker.internal.
  APP_URL="$(env_get "$OMNIFLOW_ENV" APP_URL)"
  if [[ -z "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_WEBHOOK_BASE_URL)" ]]; then
    if [[ "$APP_URL" =~ ^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?(/.*)?$ ]]; then
      env_set "$OMNIFLOW_ENV" EVOLUTION_GO_WEBHOOK_BASE_URL "$(sed -E 's#://(localhost|127\.0\.0\.1)#://host.docker.internal#' <<<"$APP_URL")"
    else
      env_set "$OMNIFLOW_ENV" EVOLUTION_GO_WEBHOOK_BASE_URL ""
    fi
  fi
  ok "EVOLUTION_GO_URL e EVOLUTION_GO_API_KEY gravados"

  if [[ "$DO_PROVISION" == "1" ]]; then
    info "Provisionando a instância padrão no OmniFlow"
    run_artisan config:clear >/dev/null 2>&1 || true
    if run_artisan evolution-go:provision; then
      ok "Provisionamento concluído"
    else
      warn "O provisionamento não terminou. Rode depois: php artisan evolution-go:provision"
    fi
  fi
else
  warn "O OmniFlow ainda não foi instalado nesta pasta (sem .env na raiz)."
  warn "Depois de instalar, rode de novo este script ou: php artisan evolution-go:provision"
fi

trap - ERR

# -----------------------------------------------------------------------------
# Resumo
# -----------------------------------------------------------------------------
BIND="$(env_get "$EVO_ENV" EVOLUTION_GO_BIND)"; BIND="${BIND:-127.0.0.1}"
title "Evolution Go pronta"
cat <<EOF
  Versão ............ ${TARGET_VERSION}$( [[ "$EVO_USE_BUILD" == "1" ]] && echo " (compilada do código oficial)")
  API (local) ....... $(evo_local_url)
  Manager ........... $(evo_local_url)/manager/login
  Swagger ........... $(evo_local_url)/swagger/index.html
  Volumes ........... ${DATA_DIR}
  Chave da API ...... infra/evolution-go/.env (GLOBAL_API_KEY)
  Gerenciar ......... bash scripts/evolution-go.sh status|logs|restart|update|backup
EOF

if [[ "$LICENSE" != "active" ]]; then
  cat <<EOF

${C_YELLOW}Ativação da licença (uma vez):${C_RESET}
  1. Abra o Manager. Como a porta está presa a ${BIND}, acesse por túnel SSH:
       ssh -L ${PORT}:127.0.0.1:${PORT} usuario@SEU_SERVIDOR
     e no seu navegador: http://localhost:${PORT}/manager/login
  2. Informe a URL http://localhost:${PORT} e a GLOBAL_API_KEY do .env.
  3. Conclua o cadastro da licença da Evolution Foundation.
  4. Grave o e-mail usado em EVOLUTION_OPERATOR_EMAIL (infra/evolution-go/.env)
     para reativar sozinha em reinstalações: sudo bash scripts/install-evolution-go.sh --email SEU_EMAIL
  5. Rode: php artisan evolution-go:provision
EOF
fi
