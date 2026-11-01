#!/usr/bin/env bash
# =============================================================================
# OmniFlow - instalador principal (Ubuntu 22.04/24.04 ou Debian 12)
#
#   sudo bash instalar.sh                      # pergunta o que precisar
#   sudo bash instalar.sh --dominio atendimento.suaempresa.com.br \
#        --email admin@suaempresa.com.br       # sem perguntas, com HTTPS
#
# Modos:
#   docker (padrão)  Tudo em contêineres, num comando: Laravel + interface,
#                    MySQL, worker, agendador e Evolution Go (WhatsApp), na
#                    mesma rede interna. A GLOBAL_API_KEY é gerada uma vez e
#                    gravada nos dois .env; o webhook da Evolution Go é
#                    registrado na rota interna do Laravel.
#   vps              OmniFlow direto no servidor (PHP 8.5 + Nginx + MySQL),
#                    worker no systemd e agendador no cron. A Evolution Go
#                    sobe em Docker ao lado (desligue com --sem-evolution-go).
#
# Sem mexer no sistema operacional (sem sudo):
#   bash instalar.sh --local   Computador com Linux ou macOS: instala as
#                              bibliotecas e abre o instalador no navegador.
#   bash instalar.sh --cpanel  Terminal do cPanel: cria o banco pela UAPI,
#                              ajusta permissões, .htaccess e o cron.
#   No Windows: dê dois cliques em instalar-windows.bat.
#   Hospedagem sem Terminal: envie o omniflow.zip e abra o endereço no
#   navegador (o instalador abre sozinho). Guias: docs/instalacao/README.md
#
# Opções:
#   --modo docker|vps        Tipo de instalação (padrão: docker)
#   --dominio DOMINIO        Endereço do sistema. Com domínio, liga o HTTPS
#                            automático (Let's Encrypt)
#   --email EMAIL            E-mail do super administrador (e do certificado)
#   --senha SENHA            Senha do super administrador (padrão: gerada)
#   --nome NOME              Nome do super administrador
#   --porta PORTA            Porta HTTP sem domínio (padrão 80)
#   --evolution-email EMAIL  E-mail da licença da Evolution Go
#   --sem-evolution-go       (modo vps) Não instala a Evolution Go
#   --atualizar              Atualiza uma instalação Docker/VPS: backup do banco,
#                            código novo (git pull) e reaplica tudo, sem perguntas
#   -y, --sim                Não pergunta nada (usa padrões e gera senhas)
#   -h, --ajuda              Mostra esta ajuda
#
# Pode rodar de novo a qualquer momento: mantém senhas, chaves e dados e só
# aplica o que mudou (atualização).
# =============================================================================
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

MODE=""
DOMAIN=""
ADMIN_EMAIL=""
ADMIN_PASSWORD=""
ADMIN_NAME="Administrador"
HTTP_PORT=""
EVO_EMAIL=""
WITH_EVO=1
ASSUME_YES=0
UPDATE=0

usage() { sed -n '2,45p' "$0" | sed 's/^# \{0,1\}//'; exit 0; }

# Computador e cPanel: instalação sem root, terminada pelo instalador do navegador
case "${1:-}" in
  --local|--cpanel)
    # shellcheck source=scripts/lib/instalar-hospedagem.sh
    source "${ROOT}/scripts/lib/instalar-hospedagem.sh"
    if [[ "$1" == "--local" ]]; then instalar_local; else instalar_cpanel; fi
    exit 0 ;;
esac

while [[ $# -gt 0 ]]; do
  case "$1" in
    --modo)              MODE="${2:-}"; shift 2 ;;
    --modo=*)            MODE="${1#*=}"; shift ;;
    --dominio)           DOMAIN="${2:-}"; shift 2 ;;
    --dominio=*)         DOMAIN="${1#*=}"; shift ;;
    --email)             ADMIN_EMAIL="${2:-}"; shift 2 ;;
    --email=*)           ADMIN_EMAIL="${1#*=}"; shift ;;
    --senha)             ADMIN_PASSWORD="${2:-}"; shift 2 ;;
    --senha=*)           ADMIN_PASSWORD="${1#*=}"; shift ;;
    --nome)              ADMIN_NAME="${2:-}"; shift 2 ;;
    --nome=*)            ADMIN_NAME="${1#*=}"; shift ;;
    --porta)             HTTP_PORT="${2:-}"; shift 2 ;;
    --porta=*)           HTTP_PORT="${1#*=}"; shift ;;
    --evolution-email)   EVO_EMAIL="${2:-}"; shift 2 ;;
    --evolution-email=*) EVO_EMAIL="${1#*=}"; shift ;;
    --sem-evolution-go)  WITH_EVO=0; shift ;;
    --atualizar)         UPDATE=1; ASSUME_YES=1; shift ;;
    -y|--sim)            ASSUME_YES=1; shift ;;
    -h|--ajuda|--help)   usage ;;
    *) fail "Opção desconhecida: $1 (use --ajuda)" ;;
  esac
done

trap 'fail "A instalação parou na linha $LINENO. Veja a mensagem acima e rode de novo depois de corrigir."' ERR

ask() { # ask VAR "pergunta" "padrão"
  local __var="$1" __q="$2" __def="${3:-}" __ans=""
  if [[ "$ASSUME_YES" == "1" || ! -t 0 ]]; then
    printf -v "$__var" '%s' "$__def"; return
  fi
  read -r -p "  ${__q}${__def:+ [${__def}]}: " __ans || true
  printf -v "$__var" '%s' "${__ans:-$__def}"
}

title "OmniFlow · instalação"

# -----------------------------------------------------------------------------
# 1. Sistema
# -----------------------------------------------------------------------------
[[ "$(id -u)" == "0" ]] || fail "Rode como root: sudo bash instalar.sh"
if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    ubuntu|debian) ok "Sistema: ${PRETTY_NAME:-$ID}" ;;
    *) warn "Sistema ${PRETTY_NAME:-desconhecido}: feito para Ubuntu/Debian. Continuando." ;;
  esac
fi
for bin in curl openssl; do
  command -v "$bin" >/dev/null 2>&1 || { apt-get update -qq; apt_install curl openssl ca-certificates; break; }
done
command -v ss >/dev/null 2>&1 || apt_install iproute2

PREV_MODE="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE)"
if [[ -z "$MODE" ]]; then
  MODE="${PREV_MODE:-}"
  [[ -n "$MODE" ]] || ask MODE "Tipo de instalação (docker ou vps)" "docker"
fi
[[ "$MODE" == "docker" || "$MODE" == "vps" ]] || fail "--modo deve ser docker ou vps"
if [[ -n "$PREV_MODE" && "$PREV_MODE" != "$MODE" ]]; then
  fail "Este servidor já está instalado no modo ${PREV_MODE}. Para trocar, faça backup e instale numa pasta nova."
fi
ok "Modo: ${MODE}"

if [[ "$UPDATE" == "1" ]]; then
  [[ -n "$PREV_MODE" ]] || fail "Nada para atualizar: este servidor ainda não tem o OmniFlow instalado (rode sem --atualizar)."
  title "Atualização"
  if run_artisan omniflow:backup >/dev/null 2>&1; then
    ok "Backup do banco feito antes de atualizar (storage/app/private/backups)"
  else
    warn "Não deu para fazer o backup antes de atualizar (seguindo mesmo assim)"
  fi
  if [[ -d "${ROOT}/.git" ]]; then
    owner="$(project_owner)"
    if [[ "$owner" != "root" ]]; then
      sudo -u "$owner" git -C "$ROOT" pull --ff-only || fail "git pull falhou. Resolva as alterações locais e rode de novo."
    else
      git -C "$ROOT" pull --ff-only || fail "git pull falhou. Resolva as alterações locais e rode de novo."
    fi
    ok "Código atualizado: $(git -C "$ROOT" log -1 --format='%h %s')"
    # O próprio instalar.sh pode ter mudado: continua com a versão nova
    exec bash "${ROOT}/instalar.sh" -y
  else
    warn "Sem .git nesta pasta: envie os arquivos da versão nova por cima (sem apagar .env e storage) e rode de novo."
  fi
fi

# -----------------------------------------------------------------------------
# 2. Endereço e administrador
# -----------------------------------------------------------------------------
CURRENT_URL="$(env_get "$OMNIFLOW_ENV" APP_URL)"
if [[ -z "$DOMAIN" && -n "$CURRENT_URL" && "$CURRENT_URL" == https://* ]]; then
  DOMAIN="${CURRENT_URL#https://}"; DOMAIN="${DOMAIN%%/*}"
fi
if [[ -z "$DOMAIN" && -z "$CURRENT_URL" ]]; then
  ask DOMAIN "Domínio do sistema (vazio = usar o IP, sem HTTPS)" ""
fi
DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"

if [[ -n "$DOMAIN" ]]; then
  APP_URL="https://${DOMAIN}"
else
  HTTP_PORT="${HTTP_PORT:-$(env_get "$OMNIFLOW_ENV" APP_PORT)}"
  HTTP_PORT="${HTTP_PORT:-80}"
  if [[ -n "$CURRENT_URL" && "$CURRENT_URL" != https://* ]]; then
    APP_URL="$CURRENT_URL"
  else
    IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
    APP_URL="http://${IP:-localhost}$([[ "$HTTP_PORT" == "80" ]] || echo ":${HTTP_PORT}")"
  fi
fi
ok "Endereço: ${APP_URL}"

FIRST_INSTALL=1
[[ -f "$OMNIFLOW_ENV" && -n "$(env_get "$OMNIFLOW_ENV" APP_KEY)" ]] && FIRST_INSTALL=0

# Super administrador: criado quando ainda não existe nenhum (primeira
# instalação ou instalação anterior interrompida)
ADMIN_CREATED=0
ensure_admin() { # ensure_admin comando-artisan...
  "$@" omniflow:admin --check >/dev/null 2>&1 && return 0
  [[ -n "$ADMIN_EMAIL" ]] || ask ADMIN_EMAIL "E-mail do super administrador" "admin@${DOMAIN:-omniflow.local}"
  if [[ -z "$ADMIN_PASSWORD" ]]; then
    ADMIN_PASSWORD="$(random_secret 6)Of!"
    GENERATED_PASSWORD=1
  fi
  "$@" omniflow:admin "$ADMIN_EMAIL" --password="$ADMIN_PASSWORD" --name="$ADMIN_NAME"
  ADMIN_CREATED=1
}
if [[ "$FIRST_INSTALL" == "1" && -z "$ADMIN_EMAIL" ]]; then
  ask ADMIN_EMAIL "E-mail do super administrador" "admin@${DOMAIN:-omniflow.local}"
fi

# -----------------------------------------------------------------------------
# 3. .env do OmniFlow
# -----------------------------------------------------------------------------
info "Preparando o .env do OmniFlow"
if [[ ! -f "$OMNIFLOW_ENV" ]]; then
  cp "${ROOT}/.env.example" "$OMNIFLOW_ENV"
  ok ".env criado a partir do .env.example"
else
  added=0
  while IFS= read -r line; do
    [[ "$line" =~ ^([A-Z0-9_]+)= ]] || continue
    grep -qE "^${BASH_REMATCH[1]}=" "$OMNIFLOW_ENV" || { printf '%s\n' "$line" >> "$OMNIFLOW_ENV"; added=$((added + 1)); }
  done < "${ROOT}/.env.example"
  ok ".env mantido (${added} variáveis novas acrescentadas)"
fi
chmod 600 "$OMNIFLOW_ENV"

env_set "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE "$MODE"
env_set "$OMNIFLOW_ENV" APP_URL "$APP_URL"
env_set "$OMNIFLOW_ENV" APP_ENV production
env_set "$OMNIFLOW_ENV" APP_DEBUG false
[[ -n "$(env_get "$OMNIFLOW_ENV" APP_KEY)" ]] || env_set "$OMNIFLOW_ENV" APP_KEY "base64:$(openssl rand -base64 32)"
[[ -n "$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)" ]] || env_set "$OMNIFLOW_ENV" DB_PASSWORD "$(random_secret 20)"
[[ -n "$(env_get "$OMNIFLOW_ENV" DB_ROOT_PASSWORD)" ]] || env_set "$OMNIFLOW_ENV" DB_ROOT_PASSWORD "$(random_secret 20)"
[[ -n "$DOMAIN" ]] && env_set "$OMNIFLOW_ENV" SESSION_SECURE_COOKIE true
env_set "$OMNIFLOW_ENV" QUEUE_CONNECTION database
env_set "$OMNIFLOW_ENV" QUEUE_WORKER_DAEMON true
ok "Chave da aplicação e senhas do banco prontas"

# -----------------------------------------------------------------------------
# 4. Evolution Go: .env próprio e a mesma chave nos dois lados
# -----------------------------------------------------------------------------
if [[ "$MODE" == "docker" || "$WITH_EVO" == "1" ]]; then
  info "Preparando a Evolution Go"
  evo_prepare_env
  [[ -n "$EVO_EMAIL" ]] && env_set "$EVO_ENV" EVOLUTION_OPERATOR_EMAIL "$EVO_EMAIL"
  env_set "$EVO_ENV" EVOLUTION_GO_VERSION "$(env_get "$EVO_ENV" EVOLUTION_GO_VERSION | grep . || pinned_version)"
  EVO_KEY="$(env_get "$EVO_ENV" GLOBAL_API_KEY)"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED true
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_API_KEY "$EVO_KEY"
  ok "GLOBAL_API_KEY sincronizada em infra/evolution-go/.env e no .env do OmniFlow"
else
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED false
fi

# =============================================================================
# MODO DOCKER
# =============================================================================
install_docker_mode() {
  ensure_docker

  if [[ -n "$DOMAIN" ]]; then
    env_set "$OMNIFLOW_ENV" COMPOSE_PROFILES https
    env_set "$OMNIFLOW_ENV" OMNIFLOW_DOMAIN "$DOMAIN"
    env_set "$OMNIFLOW_ENV" ACME_EMAIL "${ADMIN_EMAIL:-$(env_get "$OMNIFLOW_ENV" ACME_EMAIL)}"
    write_caddyfile "$DOMAIN" "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN)" "$(env_get "$OMNIFLOW_ENV" ACME_EMAIL)"
    # O Caddy fica com 80/443; o OmniFlow responde só para ele
    env_set "$OMNIFLOW_ENV" APP_BIND 127.0.0.1
    env_set "$OMNIFLOW_ENV" APP_PORT 8080
  else
    env_set "$OMNIFLOW_ENV" COMPOSE_PROFILES ""
    env_set "$OMNIFLOW_ENV" APP_BIND 0.0.0.0
    env_set "$OMNIFLOW_ENV" APP_PORT "$HTTP_PORT"
  fi
  env_set "$OMNIFLOW_ENV" DB_HOST mysql
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_URL "http://evolution-go:4000"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_WEBHOOK_BASE_URL "http://omniflow"

  # Portas
  local running ports=()
  running="$(docker ps --filter "label=com.docker.compose.project=omniflow" --format '{{.Names}}' 2>/dev/null || true)"
  if [[ -n "$DOMAIN" ]]; then ports=(80 443); else ports=("$HTTP_PORT"); fi
  for p in "${ports[@]}"; do
    if port_in_use "$p"; then
      local holder
      holder="$(docker ps --filter "publish=${p}" --format '{{.Names}}' | head -n 1)"
      if [[ -n "$holder" && "$running" == *"$holder"* ]]; then
        ok "Porta ${p} já é do OmniFlow (atualização)"
      else
        fail "A porta ${p} está em uso${holder:+ pelo contêiner $holder}. Libere-a (ex.: systemctl stop nginx apache2) ou use --porta."
      fi
    else
      ok "Porta ${p} livre"
    fi
  done

  # Evolution Go instalada antes, sozinha: passa a fazer parte do projeto
  # completo (os dados ficam na mesma pasta e são reaproveitados)
  if docker ps -a --filter "label=com.docker.compose.project=omniflow-evolution-go" --format '{{.Names}}' | grep -q .; then
    info "Integrando a Evolution Go já instalada ao projeto completo (dados mantidos)"
    docker compose -p omniflow-evolution-go down >/dev/null 2>&1 || true
  fi

  local data_dir
  data_dir="$(evo_data_dir)"
  mkdir -p "${data_dir}/app" "${data_dir}/logs" "${data_dir}/postgres" "${data_dir}/backups"
  chmod 700 "${data_dir}/postgres" "${data_dir}/backups"

  local evo_image evo_version
  evo_image="$(env_get "$EVO_ENV" EVOLUTION_GO_IMAGE)"; evo_image="${evo_image:-evoapicloud/evolution-go}"
  evo_version="$(env_get "$EVO_ENV" EVOLUTION_GO_VERSION)"
  if ! image_tag_exists "$evo_image" "$evo_version" && ! docker image inspect "${evo_image}:${evo_version}" >/dev/null 2>&1; then
    warn "A imagem ${evo_image}:${evo_version} não está no Docker Hub. Vou compilar do código oficial."
    export EVO_USE_BUILD=1
  fi

  compose config -q || fail "docker-compose.yml inválido com os .env atuais"
  # OMNIFLOW_TAG=local (padrão) monta a imagem a partir deste código; outra
  # tag usa uma imagem pronta (OMNIFLOW_IMAGE:OMNIFLOW_TAG) do registro
  local app_tag
  app_tag="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_TAG)"
  if [[ -z "$app_tag" || "$app_tag" == "local" ]]; then
    info "Montando a imagem do OmniFlow (na primeira vez leva alguns minutos)"
    compose build --pull omniflow
  else
    info "Usando a imagem pronta $(env_get "$OMNIFLOW_ENV" OMNIFLOW_IMAGE):${app_tag}"
    docker image inspect "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_IMAGE):${app_tag}" >/dev/null 2>&1 || compose pull omniflow
  fi
  [[ "${EVO_USE_BUILD:-0}" == "1" ]] && compose build --pull evolution-go
  info "Baixando MySQL, Evolution Go e PostgreSQL"
  compose pull --quiet --ignore-buildable 2>/dev/null || compose pull --quiet mysql postgres
  info "Subindo os contêineres"
  compose up -d --remove-orphans

  info "Esperando o OmniFlow ficar pronto (migrações e caches)"
  local start state
  start="$(date +%s)"
  while true; do
    state="$(docker inspect --format '{{.State.Health.Status}}' omniflow-app 2>/dev/null || echo starting)"
    [[ "$state" == "healthy" ]] && break
    if (( $(date +%s) - start > 420 )); then
      compose ps || true
      compose logs --tail 80 omniflow || true
      fail "O OmniFlow não ficou pronto em 7 minutos. Veja os logs acima."
    fi
    sleep 5
  done
  ok "OmniFlow online"

  if wait_for_health 240; then ok "Evolution Go online"; else warn "A Evolution Go ainda não respondeu (bash scripts/evolution-go.sh logs)"; fi

  ensure_admin compose exec -T omniflow php artisan
  info "Provisionando a Evolution Go (instância padrão e webhook interno)"
  compose exec -T omniflow php artisan evolution-go:provision || warn "Provisionamento pendente: bash scripts/evolution-go.sh provision"
}

# =============================================================================
# MODO VPS (sem Docker para o OmniFlow)
# =============================================================================
install_vps_mode() {
  local php=8.5
  info "Instalando PHP ${php}, Nginx, MySQL, Composer e Node.js"
  apt-get update -qq
  apt_install software-properties-common ca-certificates curl gnupg unzip git lsb-release cron
  if ! apt-cache policy "php${php}-fpm" 2>/dev/null | grep -q 'Candidate: [0-9]'; then
    if [[ "${ID:-}" == "ubuntu" ]]; then
      add-apt-repository -y ppa:ondrej/php >/dev/null
    else
      curl -fsSL https://packages.sury.org/php/apt.gpg -o /etc/apt/keyrings/sury-php.gpg
      echo "deb [signed-by=/etc/apt/keyrings/sury-php.gpg] https://packages.sury.org/php/ ${VERSION_CODENAME} main" > /etc/apt/sources.list.d/sury-php.list
    fi
    apt-get update -qq
  fi
  apt_install nginx "php${php}-fpm" "php${php}-cli" "php${php}-mysql" "php${php}-intl" "php${php}-zip" \
    "php${php}-gd" "php${php}-bcmath" "php${php}-mbstring" "php${php}-xml" "php${php}-curl"
  command -v mysql >/dev/null 2>&1 || apt_install mysql-server || apt_install mariadb-server
  systemctl enable --now mysql >/dev/null 2>&1 || systemctl enable --now mariadb >/dev/null 2>&1 || true
  if ! command -v composer >/dev/null 2>&1; then
    curl -fsSL https://getcomposer.org/installer | php -- --install-dir=/usr/local/bin --filename=composer >/dev/null
  fi
  if [[ ! -f "${ROOT}/public/build/manifest.json" ]] && ! command -v npm >/dev/null 2>&1; then
    curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
    apt_install nodejs
  fi
  ok "PHP $(php -r 'echo PHP_VERSION;'), Nginx, MySQL e Composer"

  info "Criando o banco de dados"
  local db user pass
  db="$(env_get "$OMNIFLOW_ENV" DB_DATABASE)"; db="${db:-omniflow}"
  user="$(env_get "$OMNIFLOW_ENV" DB_USERNAME)"; user="${user:-omniflow}"
  pass="$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)"
  mysql -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${user}'@'localhost' IDENTIFIED BY '${pass}';
ALTER USER '${user}'@'localhost' IDENTIFIED BY '${pass}';
GRANT ALL PRIVILEGES ON \`${db}\`.* TO '${user}'@'localhost';
FLUSH PRIVILEGES;
SQL
  env_set "$OMNIFLOW_ENV" DB_HOST 127.0.0.1
  ok "Banco ${db} e usuário ${user}"

  info "Instalando dependências e montando a interface"
  chown -R www-data:www-data "$ROOT"
  runuser -u www-data -- env COMPOSER_HOME=/tmp/composer composer install --no-dev --optimize-autoloader --no-interaction --working-dir="$ROOT" >/dev/null
  if [[ ! -f "${ROOT}/public/build/manifest.json" || -d "${ROOT}/.git" ]] && command -v npm >/dev/null 2>&1; then
    (cd "$ROOT" && runuser -u www-data -- env npm_config_cache=/tmp/npm npm ci --no-audit --no-fund >/dev/null && runuser -u www-data -- npm run build >/dev/null)
  fi
  local artisan=(runuser -u www-data -- php "${ROOT}/artisan")
  "${artisan[@]}" migrate --force
  "${artisan[@]}" db:seed --force
  ensure_admin "${artisan[@]}"
  "${artisan[@]}" optimize:clear >/dev/null
  "${artisan[@]}" config:cache >/dev/null
  "${artisan[@]}" route:cache >/dev/null
  ok "Laravel pronto"

  info "Configurando o Nginx"
  local server_name="${DOMAIN:-_}" listen="${HTTP_PORT:-80}"
  [[ -n "$DOMAIN" ]] && listen=80
  cat > /etc/nginx/sites-available/omniflow <<NGINX
# OmniFlow (gerado por instalar.sh)
server {
    listen ${listen};
    listen [::]:${listen};
    server_name ${server_name};
    root ${ROOT}/public;
    index index.php;
    client_max_body_size 70M;
    charset utf-8;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Frame-Options "SAMEORIGIN" always;

    location /build/assets/ {
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files \$uri =404;
    }

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php${php}-fpm.sock;
        fastcgi_param SCRIPT_FILENAME \$realpath_root\$fastcgi_script_name;
        include fastcgi_params;
        fastcgi_read_timeout 120;
    }

    location ~ /\.(?!well-known).* { deny all; }
}
NGINX
  ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/omniflow
  [[ "$listen" == "80" ]] && rm -f /etc/nginx/sites-enabled/default
  nginx -t >/dev/null 2>&1 || fail "Configuração do Nginx inválida (nginx -t)"
  systemctl reload nginx || systemctl restart nginx
  ok "Nginx servindo ${ROOT}/public"

  if [[ -n "$DOMAIN" ]]; then
    info "Emitindo o certificado HTTPS (Let's Encrypt)"
    apt_install certbot python3-certbot-nginx
    if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "${ADMIN_EMAIL:-admin@${DOMAIN}}" --redirect >/dev/null 2>&1; then
      ok "HTTPS ativo em https://${DOMAIN}"
    else
      warn "Não consegui emitir o certificado. Confira se o domínio aponta para este servidor e rode: certbot --nginx -d ${DOMAIN}"
    fi
  fi

  info "Worker das filas (systemd) e agendador (cron)"
  cat > /etc/systemd/system/omniflow-worker.service <<UNIT
[Unit]
Description=OmniFlow - fila de envios e webhooks
After=network.target mysql.service mariadb.service

[Service]
User=www-data
Group=www-data
Restart=always
RestartSec=5
ExecStart=/usr/bin/php ${ROOT}/artisan queue:work --sleep=1 --tries=3 --backoff=10 --max-time=3600 --memory=256

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable omniflow-worker >/dev/null 2>&1
  systemctl restart omniflow-worker
  echo "* * * * * www-data php ${ROOT}/artisan schedule:run >> /dev/null 2>&1" > /etc/cron.d/omniflow
  chmod 644 /etc/cron.d/omniflow
  ok "omniflow-worker ativo e agendador a cada minuto"

  if [[ "$WITH_EVO" == "1" ]]; then
    info "Instalando a Evolution Go"
    bash "${ROOT}/scripts/install-evolution-go.sh" ${EVO_EMAIL:+--email "$EVO_EMAIL"}
    runuser -u www-data -- php "${ROOT}/artisan" config:cache >/dev/null
  fi
}

if [[ "$MODE" == "docker" ]]; then install_docker_mode; else install_vps_mode; fi
# Domínios e SSL configuráveis pelo painel (Super Admin › Domínios)
bash "${ROOT}/scripts/dominios.sh" --instalar-cron
trap - ERR

# -----------------------------------------------------------------------------
# Resumo
# -----------------------------------------------------------------------------
title "OmniFlow instalado"
cat <<EOF
  Endereço ........... ${APP_URL}
  Modo ............... ${MODE}
EOF
if [[ "$ADMIN_CREATED" == "1" ]]; then
  cat <<EOF
  Super administrador  ${ADMIN_EMAIL}
  Senha .............. ${ADMIN_PASSWORD}$( [[ "${GENERATED_PASSWORD:-0}" == "1" ]] && echo "  (gerada; troque no primeiro acesso)")
EOF
fi
if [[ "$MODE" == "docker" ]]; then
  cat <<EOF
  Contêineres ........ docker compose ps
  Logs ............... docker compose logs -f omniflow
  Atualizar .......... git pull && sudo bash instalar.sh
EOF
else
  cat <<EOF
  Logs ............... ${ROOT}/storage/logs
  Worker ............. systemctl status omniflow-worker
  Atualizar .......... git pull && sudo bash instalar.sh
EOF
fi
if [[ "$MODE" == "docker" || "$WITH_EVO" == "1" ]]; then
  cat <<EOF
  Evolution Go ....... bash scripts/evolution-go.sh status
  Licença ............ ative em ${APP_URL}/admin/evolution-go (botão "Ativar licença")
  Domínios e SSL ..... ${APP_URL}/admin/dominios
EOF
fi
echo
