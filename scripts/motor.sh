#!/usr/bin/env bash
# =============================================================================
# OmniFlow - motor em Go (infra/omniflow-engine)
# WebSocket da tela (/ws), entrada rápida de webhooks (/go-webhooks), disparos em massa
# simultâneos com pausa na hora e IA com reserva entre provedores. Opcional: sem ele, o
# sistema funciona como sempre (consulta periódica e agendador).
#
#   sudo bash scripts/motor.sh <comando>
#
# Comandos:
#   instalar     VPS: instala Redis e a extensão redis do PHP, compila o motor, cria o serviço
#                omniflow-engine (systemd) e liga no .env. Docker: sobe os serviços redis e engine.
#   atualizar    Compila de novo a partir do código atual e reinicia (sem apagar nada)
#   status       Serviço, saúde (/healthz) e batimento no Redis
#   logs [N]     Últimas N linhas do motor (padrão 100)
#   start | stop | restart
#   desligar     Para o motor e volta o sistema para a consulta periódica (OMNIFLOW_ENGINE_ENABLED=false)
# =============================================================================
set -Eeuo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"

ENGINE_SRC="${OMNIFLOW_ROOT}/infra/omniflow-engine"
ENGINE_BIN_DIR="/opt/omniflow-engine/bin"
ENGINE_BIN="${ENGINE_BIN_DIR}/omniflow-engine"
ENGINE_ENV="/etc/omniflow-engine.env"
ENGINE_UNIT="/etc/systemd/system/omniflow-engine.service"
ENGINE_PORT="${ENGINE_PORT:-8090}"
GO_VERSION="${GO_VERSION:-1.24.7}"

need_root() { [[ "$(id -u)" == "0" ]] || fail "Rode como root: sudo bash scripts/motor.sh $*"; }

engine_health() {
  local timeout="${1:-30}" start; start="$(date +%s)"
  while (( $(date +%s) - start < timeout )); do
    curl -fsS --max-time 3 "http://127.0.0.1:${ENGINE_PORT}/healthz" >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

# Go 1.23 ou mais novo: usa o do sistema ou baixa o oficial em /usr/local/go
garantir_go() {
  local atual=""
  if command -v go >/dev/null 2>&1; then atual="$(go env GOVERSION 2>/dev/null | sed 's/^go//')"; fi
  if [[ -n "$atual" ]] && printf '1.23\n%s\n' "$atual" | sort -V -C; then ok "Go ${atual}"; return; fi
  if [[ -x /usr/local/go/bin/go ]]; then
    atual="$(/usr/local/go/bin/go env GOVERSION | sed 's/^go//')"
    if printf '1.23\n%s\n' "$atual" | sort -V -C; then export PATH="/usr/local/go/bin:$PATH"; ok "Go ${atual}"; return; fi
  fi
  local arch
  case "$(uname -m)" in x86_64|amd64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; *) fail "Arquitetura $(uname -m) sem Go oficial." ;; esac
  info "Baixando o Go ${GO_VERSION} (só na primeira vez)"
  local tmp; tmp="$(mktemp -d)"
  curl -fsSL --retry 3 -o "${tmp}/go.tgz" "https://go.dev/dl/go${GO_VERSION}.linux-${arch}.tar.gz" || fail "Não deu para baixar o Go (internet do servidor?)."
  local antigo="/usr/local/go"
  [[ ! -d "$antigo" ]] || mv "$antigo" "${antigo}.anterior-$(date +%s)"
  tar -C /usr/local -xzf "${tmp}/go.tgz"
  rm -f "${tmp}/go.tgz"; rmdir "$tmp" 2>/dev/null || true
  export PATH="/usr/local/go/bin:$PATH"
  ok "Go $(go env GOVERSION | sed 's/^go//') instalado em /usr/local/go"
}

compilar() {
  [[ -f "${ENGINE_SRC}/go.mod" ]] || fail "Código do motor não encontrado em ${ENGINE_SRC}."
  garantir_go
  info "Compilando o motor"
  local versao; versao="$(cat "${ENGINE_SRC}/VERSION" 2>/dev/null || echo dev)"
  mkdir -p "$ENGINE_BIN_DIR"
  ( cd "$ENGINE_SRC" && CGO_ENABLED=0 GOFLAGS=-mod=readonly go build -trimpath \
      -ldflags "-s -w -X github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/server.Version=${versao}" \
      -o "${ENGINE_BIN}.novo" ./cmd/omniflow-engine ) || fail "A compilação do motor falhou (veja acima)."
  mv -f "${ENGINE_BIN}.novo" "$ENGINE_BIN"
  ok "Motor ${versao} em ${ENGINE_BIN}"
}

# Redis local (só 127.0.0.1) e a extensão redis do PHP
garantir_redis() {
  if ! command -v redis-server >/dev/null 2>&1; then
    info "Instalando o Redis"
    apt_install redis-server
  fi
  sed -i 's/^#\?\s*bind .*/bind 127.0.0.1 -::1/' /etc/redis/redis.conf 2>/dev/null || true
  systemctl enable --now redis-server >/dev/null 2>&1 || systemctl restart redis-server
  redis-cli ping 2>/dev/null | grep -q PONG && ok "Redis respondendo em 127.0.0.1:6379" || fail "O Redis não respondeu (systemctl status redis-server)."
  local php; php="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;' 2>/dev/null || true)"
  if [[ -n "$php" ]] && ! php -m 2>/dev/null | grep -qi '^redis$'; then
    info "Instalando a extensão redis do PHP ${php}"
    apt_install "php${php}-redis"
    systemctl restart "php${php}-fpm" 2>/dev/null || true
  fi
}

escrever_servico() {
  local app_key; app_key="$(env_get "$OMNIFLOW_ENV" APP_KEY)"
  [[ -n "$app_key" ]] || fail "APP_KEY vazio em ${OMNIFLOW_ENV}."
  local app_url; app_url="http://127.0.0.1"
  umask 077
  cat > "$ENGINE_ENV" <<ENV
# Gerado por scripts/motor.sh. A APP_KEY é a mesma do Laravel (assina tokens e chamadas internas).
APP_KEY=${app_key}
ENGINE_ADDR=127.0.0.1:${ENGINE_PORT}
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=$(env_get "$OMNIFLOW_ENV" REDIS_PASSWORD)
ENGINE_LARAVEL_URL=${app_url}
ENGINE_ALLOWED_ORIGINS=$(env_get "$OMNIFLOW_ENV" APP_URL)
ENV
  chmod 600 "$ENGINE_ENV"
  umask 022
  cat > "$ENGINE_UNIT" <<UNIT
[Unit]
Description=OmniFlow - motor em Go (tempo real, webhooks, disparos e IA)
After=network.target redis-server.service
Wants=redis-server.service

[Service]
EnvironmentFile=${ENGINE_ENV}
ExecStart=${ENGINE_BIN}
User=www-data
Group=www-data
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable omniflow-engine >/dev/null 2>&1
}

ligar_no_env() {
  env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED true
  env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_URL "http://127.0.0.1:${ENGINE_PORT}"
  env_set "$OMNIFLOW_ENV" REDIS_CLIENT phpredis
  env_set "$OMNIFLOW_ENV" REDIS_HOST 127.0.0.1
  env_set "$OMNIFLOW_ENV" REDIS_PORT 6379
  run_artisan config:cache >/dev/null 2>&1 || true
  systemctl restart omniflow-worker 2>/dev/null || true
}

cmd_instalar() {
  if [[ "$(install_mode)" == "docker" ]]; then
    compose up -d --build redis engine
    env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED true
    compose up -d omniflow worker scheduler
    ok "Motor em Go rodando no Docker (serviço engine)"
    return
  fi
  need_root instalar
  title "OmniFlow · motor em Go"
  garantir_redis
  compilar
  escrever_servico
  systemctl restart omniflow-engine
  engine_health 30 || { journalctl -u omniflow-engine -n 30 --no-pager || true; fail "O motor não respondeu em /healthz."; }
  ligar_no_env
  ok "Motor em Go ativo (127.0.0.1:${ENGINE_PORT}). O Nginx encaminha /ws e /go-webhooks para ele."
}

cmd_atualizar() {
  if [[ "$(install_mode)" == "docker" ]]; then compose up -d --build engine; return; fi
  need_root atualizar
  [[ -f "$ENGINE_UNIT" ]] || { cmd_instalar; return; }
  compilar
  escrever_servico
  systemctl restart omniflow-engine
  engine_health 30 && ok "Motor atualizado e respondendo" || fail "O motor não voltou (journalctl -u omniflow-engine)."
}

cmd_status() {
  if [[ "$(install_mode)" == "docker" ]]; then compose ps redis engine; fi
  if curl -fsS --max-time 3 "http://127.0.0.1:${ENGINE_PORT}/healthz" >/dev/null 2>&1 \
     || { [[ "$(install_mode)" == "docker" ]] && compose exec -T engine wget -qO- http://127.0.0.1:8090/healthz >/dev/null 2>&1; }; then
    ok "Motor respondendo (/healthz)"
  else
    warn "Motor sem resposta"
  fi
  [[ "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED)" == "true" ]] && ok "Ligado no .env (OMNIFLOW_ENGINE_ENABLED=true)" || warn "Desligado no .env: a tela usa a consulta periódica"
  if command -v redis-cli >/dev/null 2>&1; then
    redis-cli get omniflow:engine:heartbeat 2>/dev/null | grep -q . && ok "Batimento do motor no Redis" || warn "Sem batimento no Redis (o Laravel vê o motor como parado)"
  fi
}

cmd_desligar() {
  env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED false
  if [[ "$(install_mode)" == "docker" ]]; then
    compose up -d omniflow worker scheduler && compose stop engine
  else
    systemctl disable --now omniflow-engine >/dev/null 2>&1 || true
    run_artisan config:cache >/dev/null 2>&1 || true
  fi
  ok "Motor desligado: tempo real por consulta periódica e disparos pelo agendador."
}

case "${1:-}" in
  instalar)  cmd_instalar ;;
  atualizar) cmd_atualizar ;;
  status)    cmd_status ;;
  logs)      if [[ "$(install_mode)" == "docker" ]]; then compose logs --tail "${2:-100}" engine; else journalctl -u omniflow-engine -n "${2:-100}" --no-pager; fi ;;
  start|stop|restart)
             if [[ "$(install_mode)" == "docker" ]]; then compose "$1" engine; else need_root "$1"; systemctl "$1" omniflow-engine; fi ;;
  desligar)  cmd_desligar ;;
  ""|-h|--help|ajuda) sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' ;;
  *) fail "Comando desconhecido: $1 (veja: bash scripts/motor.sh ajuda)" ;;
esac
