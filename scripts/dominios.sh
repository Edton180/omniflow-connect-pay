#!/usr/bin/env bash
# =============================================================================
# OmniFlow - agente de domínios e SSL
#
# Aplica o que o super administrador configurou em Super Admin › Domínios:
#   Docker: gera infra/caddy/Caddyfile e sobe o Caddy (Let's Encrypt automático)
#   VPS:    ajusta o Nginx e emite os certificados com o certbot
# Depois atualiza APP_URL, recadastra os webhooks dos canais e informa o painel.
#
# Também cuida da renovação do certificado HTTPS (Let's Encrypt):
#   Docker: o Caddy renova sozinho; o agente confere se ele está no ar e o religa
#   VPS:    certbot renew (renova a partir de 30 dias antes de vencer) e recarga do Nginx
# e devolve ao painel a validade de cada certificado (Super Admin › Domínios e SSL).
#
# Roda pelo cron do root (instalado pelo instalar.sh): a cada minuto para os pedidos do
# painel e duas vezes por dia para a renovação:
#   sudo bash scripts/dominios.sh --instalar-cron
# Uso manual:
#   sudo bash scripts/dominios.sh            aplica o pedido pendente, se houver
#   sudo bash scripts/dominios.sh --renovar  confere e renova o certificado agora
# =============================================================================
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

[[ "$(id -u)" == "0" ]] || fail "Rode como root (sudo)."

CRON_FILE=/etc/cron.d/omniflow-dominios
instalar_cron() {
  # Minuto da renovação sorteado por servidor, para não bater todos juntos no Let's Encrypt
  local min=$(( RANDOM % 60 ))
  {
    echo "# OmniFlow: pedidos do painel (Domínios e SSL) e renovação do certificado HTTPS"
    echo "* * * * * root /bin/bash ${ROOT}/scripts/dominios.sh >> /var/log/omniflow-dominios.log 2>&1"
    echo "${min} 3,15 * * * root /bin/bash ${ROOT}/scripts/dominios.sh --renovar >> /var/log/omniflow-dominios.log 2>&1"
  } > "${CRON_FILE}.tmp"
  chmod 644 "${CRON_FILE}.tmp"
  mv -f "${CRON_FILE}.tmp" "$CRON_FILE"
}

if [[ "${1:-}" == "--instalar-cron" ]]; then
  instalar_cron
  ok "Agente de domínios e renovação do HTTPS agendados (${CRON_FILE})"
  exit 0
fi

exec 9>/var/lock/omniflow-dominios.lock
if [[ "${1:-}" == "--renovar" ]]; then
  flock -w 900 9 || exit 0 # espera o pedido do painel em andamento terminar (não pula a renovação)
else
  flock -n 9 || exit 0
fi

MODE="$(install_mode)"
[[ "$MODE" == "docker" || "$MODE" == "vps" ]] || exit 0

# Servidores instalados antes da renovação pelo agente: acrescenta a linha dela ao cron
if [[ -f "$CRON_FILE" ]] && ! grep -q -- '--renovar' "$CRON_FILE"; then
  instalar_cron
  info "$(date '+%F %T') Renovação automática do HTTPS acrescentada ao cron"
fi

# renovar ORIGEM (cron|painel): mantém o certificado em dia e informa o painel
renovar() {
  local origem="$1" estado=ok msg="" saida erros rc=0
  info "$(date '+%F %T') Renovação do certificado (${origem})"
  if [[ "$MODE" == "docker" ]]; then
    if [[ "$(env_get "$OMNIFLOW_ENV" COMPOSE_PROFILES)" != *https* ]]; then
      msg="Sem domínio com HTTPS neste servidor. Informe o domínio em Domínios e SSL para emitir o certificado."
    elif ! docker ps --format '{{.Names}}' 2>/dev/null | grep -qx omniflow-caddy; then
      if compose up -d caddy >/dev/null 2>&1; then
        msg="O Caddy (HTTPS) estava parado e foi religado. Ele confere e renova o certificado ao subir."
      else
        estado=error; msg="O Caddy (HTTPS) está parado e não subiu. Veja: docker logs omniflow-caddy"
      fi
    else
      # Recarregar faz o Caddy conferir os certificados na hora (renova se faltar 1/3 da validade)
      compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || compose restart caddy >/dev/null 2>&1 || true
      msg="O Caddy está no ar e renova o certificado sozinho antes de vencer."
    fi
  else
    if ! command -v certbot >/dev/null 2>&1; then
      if [[ -n "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_DOMAIN)" ]]; then apt_install certbot python3-certbot-nginx >/dev/null 2>&1 || true; fi
    fi
    if ! command -v certbot >/dev/null 2>&1; then
      msg="Sem certificado emitido neste servidor ainda. Informe o domínio em Domínios e SSL para emitir."
    else
      # Recarga do Nginx depois de cada renovação (também vale para o timer do próprio certbot)
      mkdir -p /etc/letsencrypt/renewal-hooks/deploy
      # O hook também registra no painel a data da troca, inclusive quando quem renovou foi o certbot.timer
      cat > /etc/letsencrypt/renewal-hooks/deploy/omniflow-nginx.sh <<HOOK
#!/bin/sh
# OmniFlow: recarrega o Nginx com o certificado novo e registra a renovação no painel
systemctl reload nginx 2>/dev/null || nginx -s reload 2>/dev/null || true
dono="\$(stat -c '%U' '${ROOT}/artisan' 2>/dev/null || echo root)"
runuser -u "\$dono" -- php '${ROOT}/artisan' omniflow:dominios --renovacao=ok --renovado \\
  --mensagem="Certificado renovado pelo certbot (\${RENEWED_DOMAINS:-}) e Nginx recarregado." >/dev/null 2>&1 || true
HOOK
      chmod 755 /etc/letsencrypt/renewal-hooks/deploy/omniflow-nginx.sh
      systemctl enable --now certbot.timer >/dev/null 2>&1 || true
      saida="$(certbot renew --non-interactive 2>&1)" || rc=$?
      if [[ "$rc" != "0" ]]; then
        estado=error
        erros="$(printf '%s' "$saida" | grep -iE 'error|fail|problem' | head -n 3 | tr '\n' ' ' || true)"
        msg="O certbot não conseguiu renovar: ${erros}Confira o DNS e se a porta 80 está liberada."
      elif grep -qi 'Congratulations' <<<"$saida"; then
        msg="Certificado renovado pelo certbot e Nginx recarregado."
      else
        msg="Conferido pelo certbot: ainda não está na hora de renovar (ele renova a partir de 30 dias antes de vencer)."
      fi
    fi
  fi
  run_artisan omniflow:dominios --certificados >/dev/null 2>&1 || true
  run_artisan omniflow:dominios --renovacao="$estado" --mensagem="$msg" >/dev/null 2>&1 || true
  info "$(date '+%F %T') ${msg}"
  [[ "$estado" == "ok" ]]
}

if [[ "${1:-}" == "--renovar" ]]; then
  renovar cron
  exit $?
fi

SAIDA="$(run_artisan omniflow:dominios --pendente 2>/dev/null | grep '^{' || true)"
if grep -q '"acao":"renovar"' <<<"$SAIDA"; then
  renovar painel || true
fi
REQ="$(grep -v '"acao":"renovar"' <<<"$SAIDA" | tail -n 1 || true)"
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
EVO_AVISO=""
if [[ -n "$EVO" && "$(printf '%s' "$REQ" | grep -o '"evolution_auto":true' || true)" ]]; then
  # Domínio da Evolution Go sugerido automaticamente: sem o registro A ainda, aplica só o do sistema
  evo_ips="$(getent ahostsv4 "$EVO" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')"
  if [[ -z "$evo_ips" || ( -n "$my_ip" && " $evo_ips " != *" $my_ip "* ) ]]; then
    EVO_AVISO=" A Evolution Go fica em ${EVO} assim que o registro A desse endereço apontar para ${my_ip:-este servidor}: depois clique em Salvar de novo."
    EVO=""
  fi
elif [[ -n "$EVO" ]]; then
  check_dns "$EVO"
fi

env_set "$OMNIFLOW_ENV" APP_URL "https://${SYS}"
env_set "$OMNIFLOW_ENV" OMNIFLOW_DOMAIN "$SYS"
env_set "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN "$EVO"
if [[ -n "$EVO" ]]; then
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_PUBLIC_URL "https://${EVO}"
fi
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
  nginx_site_evolution "$EVO"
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
report applied "Domínios aplicados com HTTPS: https://${SYS}${EVO:+ e https://${EVO}}.${EVO_AVISO}"
ok "Aplicado"
