#!/usr/bin/env bash
# =============================================================================
# OmniFlow - inicialização do contêiner
#
#   app        Apache (interface + API). Roda migrações, dados iniciais,
#              caches e o provisionamento da Evolution Go.
#   worker     Fila de envios e webhooks (php artisan queue:work)
#   scheduler  Rotinas agendadas (php artisan schedule:work)
#   <comando>  Qualquer outro comando, ex.: "php artisan tinker"
# =============================================================================
set -euo pipefail

ROLE="${1:-app}"
APP_DIR=/var/www/html
EVO_ENV_FILE="${EVOLUTION_GO_ENV_FILE:-/run/omniflow/evolution-go.env}"
cd "$APP_DIR"

log() { printf '[omniflow:%s] %s\n' "$ROLE" "$*"; }
as_www() { runuser -u www-data -- "$@"; }

# Lê uma variável de um arquivo .env sem executá-lo
env_from_file() {
  local line
  line="$(grep -E "^$2=" "$1" 2>/dev/null | tail -n 1 || true)"
  line="${line#*=}"; line="${line%$'\r'}"
  line="${line#\"}"; line="${line%\"}"
  printf '%s' "$line"
}

# --- Evolution Go: a chave global vem do .env da própria Evolution Go --------
# Assim as duas pontas nunca ficam com chaves diferentes, mesmo que alguém
# troque a GLOBAL_API_KEY depois da instalação.
if [[ -r "$EVO_ENV_FILE" ]]; then
  key="$(env_from_file "$EVO_ENV_FILE" GLOBAL_API_KEY)"
  if [[ -n "$key" ]]; then
    export EVOLUTION_GO_API_KEY="$key"
    export EVOLUTION_GO_ENABLED="${EVOLUTION_GO_ENABLED:-true}"
  fi
fi

if [[ -z "${APP_KEY:-}" ]]; then
  log "APP_KEY não definida. Rode o instalador (bash instalar.sh) ou gere com: php artisan key:generate --show"
  exit 1
fi

wait_for_database() {
  local tries=0
  until php -r '
    try {
      new PDO("mysql:host=".getenv("DB_HOST").";port=".(getenv("DB_PORT") ?: 3306).";dbname=".getenv("DB_DATABASE"),
              getenv("DB_USERNAME"), getenv("DB_PASSWORD"), [PDO::ATTR_TIMEOUT => 3]);
    } catch (Throwable $e) { fwrite(STDERR, $e->getMessage()."\n"); exit(1); }
  ' 2>/dev/null; do
    tries=$((tries + 1))
    if (( tries > 60 )); then
      log "Banco de dados não respondeu em ${DB_HOST:-?}:${DB_PORT:-3306}"
      exit 1
    fi
    sleep 2
  done
}

fix_permissions() {
  mkdir -p storage/app/public storage/framework/{cache/data,sessions,views} storage/logs bootstrap/cache
  chown -R www-data:www-data storage bootstrap/cache
}

case "$ROLE" in
  app)
    fix_permissions
    log "Aguardando o banco de dados..."
    wait_for_database
    log "Aplicando migrações..."
    as_www php artisan migrate --force --no-interaction
    as_www php artisan db:seed --force --no-interaction
    as_www php artisan optimize:clear >/dev/null
    as_www php artisan config:cache
    as_www php artisan route:cache
    # Provisionamento da Evolution Go (cria a instância padrão e registra o
    # webhook na rota interna). Roda em segundo plano para não atrasar o
    # Apache; o agendador repete a cada 5 minutos.
    if [[ "${EVOLUTION_GO_ENABLED:-false}" == "true" ]]; then
      ( sleep 5; as_www php artisan evolution-go:provision --quiet-if-done || true ) &
    fi
    log "Pronto. Servindo em http://0.0.0.0:80"
    exec apache2-foreground
    ;;
  worker)
    fix_permissions
    wait_for_database
    log "Worker das filas iniciado"
    exec runuser -u www-data -- php artisan queue:work --sleep=1 --tries=3 --backoff=10 --max-time=3600 --memory=256
    ;;
  scheduler)
    fix_permissions
    wait_for_database
    log "Agendador iniciado"
    exec runuser -u www-data -- php artisan schedule:work
    ;;
  *)
    exec "$@"
    ;;
esac
