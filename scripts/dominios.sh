#!/usr/bin/env bash
# =============================================================================
# OmniFlow - agente de domínios e SSL
#
# Aplica o que o super administrador configurou em Super Admin › Domínios:
#   Docker: gera infra/caddy/Caddyfile e sobe o Caddy (Let's Encrypt automático)
#   VPS:    ajusta o Nginx e emite os certificados com o certbot
# Depois atualiza APP_URL, recadastra os webhooks dos canais e informa o painel.
#
# Renovação do certificado HTTPS:
#   Docker: o Caddy renova sozinho (30 dias antes de vencer)
#   VPS:    certbot.timer (ou /etc/cron.d/omniflow-ssl, duas vezes por dia) com hook que
#           recarrega o Nginx e avisa o painel. O botão "Renovar agora" do painel e o
#           agendador do OmniFlow (quando faltam 20 dias) passam por aqui também.
#
# Roda pelo cron do root a cada minuto (instalado pelo instalar.sh):
#   sudo bash scripts/dominios.sh --instalar-cron
# Uso manual:
#   sudo bash scripts/dominios.sh            aplica o pedido pendente, se houver
#   sudo bash scripts/dominios.sh --renovar  renova agora os certificados que estiverem para vencer
# =============================================================================
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

[[ "$(id -u)" == "0" ]] || fail "Rode como root (sudo)."

# Renovação automática na VPS: timer do certbot (pacote apt ou snap) ou, sem ele, cron
# duas vezes por dia. O hook de deploy recarrega o Nginx e registra a renovação no painel.
setup_auto_renew() {
  [[ "$(install_mode)" == "vps" ]] || return 0
  command -v certbot >/dev/null 2>&1 || return 0
  mkdir -p /etc/letsencrypt/renewal-hooks/deploy
  cat > /etc/letsencrypt/renewal-hooks/deploy/omniflow.sh <<HOOK
#!/bin/sh
# Gerado pelo OmniFlow (scripts/dominios.sh): certificado renovado
systemctl reload nginx >/dev/null 2>&1 || nginx -s reload >/dev/null 2>&1 || true
owner="\$(stat -c '%U' '${ROOT}/artisan' 2>/dev/null || echo root)"
runuser -u "\$owner" -- php '${ROOT}/artisan' omniflow:dominios --renovado=ok --hook \\
  --mensagem="Certificado renovado automaticamente pelo servidor (\${RENEWED_DOMAINS:-})." >/dev/null 2>&1 || true
HOOK
  chmod 755 /etc/letsencrypt/renewal-hooks/deploy/omniflow.sh
  local timer=""
  for t in certbot.timer snap.certbot.renew.timer; do
    if systemctl list-unit-files "$t" 2>/dev/null | grep -q "^${t}"; then timer="$t"; break; fi
  done
  if [[ -n "$timer" ]]; then
    systemctl enable --now "$timer" >/dev/null 2>&1 || true
    rm -f /etc/cron.d/omniflow-ssl
    ok "Renovação automática do HTTPS ativa (${timer})"
  else
    echo "17 3,15 * * * root certbot renew --quiet >> /var/log/omniflow-dominios.log 2>&1" > /etc/cron.d/omniflow-ssl
    chmod 644 /etc/cron.d/omniflow-ssl
    ok "Renovação automática do HTTPS ativa (/etc/cron.d/omniflow-ssl, duas vezes por dia)"
  fi
}

# renew_now: renova (ou emite, se faltar) os certificados dos domínios do sistema e da Evolution Go
renew_now() {
  local d failed="" out
  if [[ "$MODE" == "docker" ]]; then
    # O Caddy confere e renova na partida; o reload sozinho não dispara a renovação
    compose restart caddy >/dev/null 2>&1 || { echo "O contêiner do Caddy não reiniciou."; return 1; }
    sleep 20
    echo "O Caddy conferiu os certificados (ele renova sozinho 30 dias antes de vencer)."
    return 0
  fi
  command -v certbot >/dev/null 2>&1 || apt_install certbot python3-certbot-nginx
  setup_auto_renew >/dev/null
  local email cb_mail=(--register-unsafely-without-email)
  email="$(env_get "$OMNIFLOW_ENV" ACME_EMAIL)"
  [[ -z "$email" ]] || cb_mail=(-m "$email")
  for d in "$@"; do
    valid_domain "$d" || continue
    # --keep-until-expiring: só renova quando faltam 30 dias (evita o limite do Let's Encrypt) e emite se não houver
    if ! out="$(certbot --nginx -d "$d" --non-interactive --agree-tos "${cb_mail[@]}" --redirect --keep-until-expiring 2>&1)"; then
      failed+=" ${d}"
      printf '%s\n' "$out" | tail -n 20
    fi
  done
  certbot renew --quiet --no-random-sleep-on-renew >/dev/null 2>&1 || true
  systemctl reload nginx >/dev/null 2>&1 || true
  if [[ -n "$failed" ]]; then
    echo "O certbot não conseguiu renovar:${failed}. Confira se o DNS aponta para este servidor e se a porta 80 está liberada."
    return 1
  fi
  echo "Certificados conferidos e renovados quando estavam perto de vencer."
}

if [[ "${1:-}" == "--instalar-cron" ]]; then
  setup_auto_renew
  echo "* * * * * root /bin/bash ${ROOT}/scripts/dominios.sh >> /var/log/omniflow-dominios.log 2>&1" > /etc/cron.d/omniflow-dominios
  chmod 644 /etc/cron.d/omniflow-dominios
  ok "Agente de domínios agendado (/etc/cron.d/omniflow-dominios)"
  exit 0
fi

exec 9>/var/lock/omniflow-dominios.lock
flock -n 9 || exit 0

MODE="$(install_mode)"
[[ "$MODE" == "docker" || "$MODE" == "vps" ]] || exit 0
# Instalações antigas (ou certbot instalado à mão): liga a renovação automática uma vez
[[ "$MODE" != "vps" || -x /etc/letsencrypt/renewal-hooks/deploy/omniflow.sh ]] || setup_auto_renew >/dev/null 2>&1 || true

# Renovação pedida pelo painel ("Renovar agora") ou pelo agendador (perto de vencer)
if [[ "${1:-}" == "--renovar" ]]; then
  REN='{"manual":true}'
else
  REN="$(run_artisan omniflow:dominios --renovacao 2>/dev/null | grep '^{' | tail -n 1 || true)"
fi
if [[ -n "$REN" ]]; then
  # Domínios vindos do painel; na linha de comando, os do .env (OMNIFLOW_DOMAIN ou o host do APP_URL)
  lista="$(printf '%s' "$REN" | grep -o '"domains":\[[^]]*\]' | grep -o '"[^"]*"' | tr -d '"' | grep -v '^domains$' || true)"
  if [[ -z "$lista" ]]; then
    app_host="$(env_get "$OMNIFLOW_ENV" APP_URL | sed -E 's#^https?://##; s#[:/].*$##')"
    lista="$(printf '%s\n%s\n' "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_DOMAIN | grep . || printf '%s' "$app_host")" "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN)")"
  fi
  doms=()
  while IFS= read -r d; do
    [[ -n "$d" ]] && valid_domain "$d" && doms+=("$d")
  done <<< "$lista"

  info "$(date '+%F %T') Renovando certificados: ${doms[*]:-(nenhum domínio)}"
  if [[ ${#doms[@]} -eq 0 ]]; then
    run_artisan omniflow:dominios --renovado=error --mensagem="Nenhum domínio configurado. Salve o domínio do sistema primeiro." >/dev/null 2>&1 || true
  elif msg="$(renew_now "${doms[@]}" 2>&1)"; then
    printf '%s\n' "$msg"
    run_artisan omniflow:dominios --renovado=ok --mensagem="$(printf '%s' "$msg" | tail -n 1)" >/dev/null 2>&1 || true
  else
    printf '%s\n' "$msg"
    run_artisan omniflow:dominios --renovado=error --mensagem="$(printf '%s' "$msg" | tail -n 1)" >/dev/null 2>&1 || true
  fi
  [[ "${1:-}" == "--renovar" ]] && exit 0
fi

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
  setup_auto_renew >/dev/null 2>&1 || true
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
