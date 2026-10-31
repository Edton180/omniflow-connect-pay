#!/usr/bin/env bash
# =============================================================================
# OmniFlow - agente de domínios e SSL
#
# Aplica o que o super administrador configurou em Super Admin › Domínios:
#   Docker: gera infra/caddy/Caddyfile e sobe o Caddy (Let's Encrypt automático)
#   VPS:    ajusta o Nginx e emite os certificados com o certbot
# Depois atualiza APP_URL, recadastra os webhooks dos canais e informa o painel.
#
# Roda pelo cron do root a cada minuto (instalado pelo instalar.sh):
#   sudo bash scripts/dominios.sh --instalar-cron
# Uso manual:
#   sudo bash scripts/dominios.sh            aplica o pedido pendente, se houver
# =============================================================================
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

[[ "$(id -u)" == "0" ]] || fail "Rode como root (sudo)."

if [[ "${1:-}" == "--instalar-cron" ]]; then
  echo "* * * * * root /bin/bash ${ROOT}/scripts/dominios.sh >> /var/log/omniflow-dominios.log 2>&1" > /etc/cron.d/omniflow-dominios
  chmod 644 /etc/cron.d/omniflow-dominios
  ok "Agente de domínios agendado (/etc/cron.d/omniflow-dominios)"
  exit 0
fi

exec 9>/var/lock/omniflow-dominios.lock
flock -n 9 || exit 0

MODE="$(install_mode)"
[[ "$MODE" == "docker" || "$MODE" == "vps" ]] || exit 0

REQ="$(run_artisan omniflow:dominios --pendente 2>/dev/null | grep '^{' | tail -n 1 || true)"
[[ -n "$REQ" ]] || exit 0

json() { printf '%s' "$REQ" | grep -o "\"$1\":\"[^\"]*\"" | head -n 1 | cut -d'"' -f4; }
SYS="$(json system_domain)"
EVO="$(json evolution_domain)"
EMAIL="$(json acme_email)"
report() { run_artisan omniflow:dominios --status="$1" --mensagem="$2" >/dev/null 2>&1 || true; }
trap 'report error "Falha ao aplicar (linha ${LINENO}). Veja /var/log/omniflow-dominios.log no servidor."' ERR

valid_domain "$SYS" || { report error "Domínio do sistema inválido."; exit 1; }
[[ -z "$EVO" ]] || valid_domain "$EVO" || { report error "Domínio da Evolution Go inválido."; exit 1; }
[[ -z "$EMAIL" ]] || [[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || EMAIL=""
EMAIL="${EMAIL:-$(env_get "$OMNIFLOW_ENV" ACME_EMAIL)}"
info "$(date '+%F %T') Aplicando: sistema=${SYS} evolution=${EVO:-(nenhum)}"

# Confere se o DNS já aponta para este servidor (o Let's Encrypt exige)
my_ip="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
check_dns() {
  local d="$1" ips
  ips="$(getent ahostsv4 "$d" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')"
  [[ -n "$ips" ]] || { report error "O domínio ${d} ainda não resolve. Crie o registro A apontando para ${my_ip:-o IP do servidor}."; exit 1; }
  if [[ -n "$my_ip" && " $ips " != *" $my_ip "* ]]; then
    report error "O domínio ${d} aponta para ${ips% } e não para este servidor (${my_ip}). Ajuste o registro A e salve de novo."
    exit 1
  fi
}
check_dns "$SYS"
[[ -z "$EVO" ]] || check_dns "$EVO"

env_set "$OMNIFLOW_ENV" APP_URL "https://${SYS}"
env_set "$OMNIFLOW_ENV" OMNIFLOW_DOMAIN "$SYS"
env_set "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN "$EVO"
env_set "$OMNIFLOW_ENV" SESSION_SECURE_COOKIE true
[[ -n "$EMAIL" ]] && env_set "$OMNIFLOW_ENV" ACME_EMAIL "$EMAIL"
if [[ -f "$EVO_ENV" ]]; then
  env_set "$EVO_ENV" PASSKEY_PUBLIC_URL "${EVO:+https://${EVO}}"
fi

wait_https() { # wait_https dominio
  for _ in $(seq 1 36); do
    curl -fsS --max-time 5 -o /dev/null "https://$1/up" 2>/dev/null && return 0
    curl -fsS --max-time 5 -o /dev/null "https://$1/" 2>/dev/null && return 0
    sleep 5
  done
  return 1
}

if [[ "$MODE" == "docker" ]]; then
  write_caddyfile "$SYS" "$EVO" "$EMAIL"
  env_set "$OMNIFLOW_ENV" COMPOSE_PROFILES https
  env_set "$OMNIFLOW_ENV" APP_BIND 127.0.0.1
  env_set "$OMNIFLOW_ENV" APP_PORT 8080
  for p in 80 443; do
    if port_in_use "$p"; then
      holder="$(docker ps --filter "publish=${p}" --format '{{.Names}}' | head -n 1)"
      if [[ "$holder" != "omniflow-caddy" && "$holder" != "omniflow-app" ]]; then
        report error "A porta ${p} está em uso${holder:+ por ${holder}} ${holder:-por outro programa (ex.: nginx/apache)}. Libere-a para o HTTPS automático."
        exit 1
      fi
    fi
  done
  compose up -d --remove-orphans >/dev/null 2>&1
  compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || compose restart caddy >/dev/null 2>&1
else
  site=/etc/nginx/sites-available/omniflow
  [[ -f "$site" ]] || { report error "Configuração do Nginx do OmniFlow não encontrada (${site})."; exit 1; }
  sed -i -E "s/server_name [^;]*;/server_name ${SYS};/g" "$site"
  if [[ -n "$EVO" ]]; then
    cat > /etc/nginx/sites-available/omniflow-evolution <<NGINX
# Evolution Go (gerado por scripts/dominios.sh)
server {
    listen 80;
    listen [::]:80;
    server_name ${EVO};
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
  else
    rm -f /etc/nginx/sites-enabled/omniflow-evolution
  fi
  nginx -t >/dev/null 2>&1 || { report error "Configuração do Nginx inválida após a troca (nginx -t)."; exit 1; }
  systemctl reload nginx
  command -v certbot >/dev/null 2>&1 || apt_install certbot python3-certbot-nginx
  if [[ -n "$EMAIL" ]]; then cb_mail=(-m "$EMAIL"); else cb_mail=(--register-unsafely-without-email); fi
  certbot --nginx -d "$SYS" --non-interactive --agree-tos "${cb_mail[@]}" --redirect --keep-until-expiring >/dev/null 2>&1 \
    || { report error "O certbot não conseguiu emitir o certificado de ${SYS}. Confira o DNS e se a porta 80 está liberada."; exit 1; }
  if [[ -n "$EVO" ]]; then
    certbot --nginx -d "$EVO" --non-interactive --agree-tos "${cb_mail[@]}" --redirect --keep-until-expiring >/dev/null 2>&1 \
      || { report error "O certbot não conseguiu emitir o certificado de ${EVO}."; exit 1; }
    [[ -f "$EVO_ENV" ]] && compose up -d >/dev/null 2>&1 || true
  fi
  run_artisan config:cache >/dev/null
  systemctl restart omniflow-worker >/dev/null 2>&1 || true
fi

if ! wait_https "$SYS"; then
  report error "O HTTPS de ${SYS} não respondeu em 3 minutos. Confira o DNS e as portas 80/443 no firewall."
  exit 1
fi
run_artisan channels:register-webhooks >/dev/null 2>&1 || true
run_artisan evolution-go:provision >/dev/null 2>&1 || true
report applied "Domínios aplicados com HTTPS: https://${SYS}${EVO:+ e https://${EVO}}."
ok "Aplicado"
