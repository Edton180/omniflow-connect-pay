#!/usr/bin/env bash
# =============================================================================
# OmniFlow - afinação do servidor para o hardware atual
#
# Ajusta PHP-FPM, banco de dados e número de workers da fila à memória e aos núcleos do servidor,
# com a conta mostrada em Super Admin › Saúde do sistema. Roda sozinho quando o painel pede (botão
# "Aplicar afinação" ou upgrade da VPS detectado pelo guardião), pelo agente scripts/atualizador.sh.
#
#   sudo bash scripts/otimizar-hardware.sh mostrar     hardware e afinação recomendada
#   sudo bash scripts/otimizar-hardware.sh aplicar     aplica agora
#   sudo bash scripts/otimizar-hardware.sh --pendente  aplica o pedido do painel, se houver (cron)
#
# Seguro: valida a configuração antes de recarregar, não reinicia o banco (as variáveis são trocadas
# com o banco no ar) e não derruba conversas nem conexões dos canais.
# =============================================================================
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

MODE="$(install_mode)"
APPLIED=()

num() { printf '%s' "$REQ" | grep -o "\"$1\":[0-9]*" | head -n 1 | cut -d: -f2; }
report() { run_artisan system:hardware --status="$1" --mensagem="$2" ${3:+--aplicado="$3"} >/dev/null 2>&1 || true; }

tune_php_fpm() {
  local conf php_bin dir pool=/dev/null
  for conf in /etc/php/*/fpm/pool.d/www.conf; do [[ -f "$conf" ]] && pool="$conf"; done
  if [[ "$pool" == /dev/null ]]; then
    warn "PHP-FPM não encontrado: ajuste do PHP pulado"
    return 0
  fi
  dir="$(dirname "$pool")"
  php_bin="php-fpm$(basename "$(dirname "$(dirname "$dir")")")"
  cat > "${dir}/zz-omniflow-tuning.conf" <<CONF
; Gerado por scripts/otimizar-hardware.sh (OmniFlow). Apague o arquivo para voltar ao padrão.
[www]
pm = dynamic
pm.max_children = ${PHP_MAX}
pm.start_servers = ${PHP_START}
pm.min_spare_servers = ${PHP_MIN}
pm.max_spare_servers = ${PHP_MAXSPARE}
pm.max_requests = 500
CONF
  if command -v "$php_bin" >/dev/null 2>&1 && ! "$php_bin" -t >/dev/null 2>&1; then
    rm -f "${dir}/zz-omniflow-tuning.conf"
    warn "Configuração do PHP-FPM recusada pelo teste: mantida a anterior"
    return 0
  fi
  systemctl reload "${php_bin}" 2>/dev/null || systemctl restart "${php_bin}"
  APPLIED+=("PHP-FPM: ${PHP_MAX} processos")
}

tune_db_vps() {
  local cnf_dir=/etc/mysql/mariadb.conf.d
  [[ -d "$cnf_dir" ]] || cnf_dir=/etc/mysql/conf.d
  if ! mysql -uroot -e "SET GLOBAL innodb_buffer_pool_size=${DB_POOL}*1024*1024; SET GLOBAL max_connections=${DB_CONN};" 2>/dev/null; then
    warn "Banco não aceitou a troca no ar (acesso root pelo socket): grava só para o próximo reinício"
  fi
  if [[ -d "$cnf_dir" ]]; then
    printf '# Gerado por scripts/otimizar-hardware.sh (OmniFlow)\n[mysqld]\ninnodb_buffer_pool_size = %sM\nmax_connections = %s\n' "$DB_POOL" "$DB_CONN" > "${cnf_dir}/99-omniflow-tuning.cnf"
  fi
  APPLIED+=("banco: ${DB_POOL} MB de cache, ${DB_CONN} conexões")
}

tune_db_docker() {
  local pass
  pass="$(env_get "$OMNIFLOW_ENV" DB_ROOT_PASSWORD)"
  if [[ -z "$pass" ]] || ! docker exec -e MYSQL_PWD="$pass" omniflow-mysql mysql -uroot \
      -e "SET PERSIST innodb_buffer_pool_size=${DB_POOL}*1024*1024; SET PERSIST max_connections=${DB_CONN};" >/dev/null 2>&1; then
    warn "Não foi possível ajustar o banco do Docker"
    return 0
  fi
  APPLIED+=("banco: ${DB_POOL} MB de cache, ${DB_CONN} conexões")
}

# Workers extras da fila: omniflow-worker-2 ... (o omniflow-worker principal nunca é parado)
tune_workers_vps() {
  local base=/etc/systemd/system/omniflow-worker.service i unit
  [[ -f "$base" ]] || { warn "omniflow-worker não encontrado: workers pulados"; return 0; }
  for i in 2 3 4 5 6 7 8; do
    unit="/etc/systemd/system/omniflow-worker-${i}.service"
    if (( i <= WORKERS )); then
      if [[ ! -f "$unit" ]]; then
        sed "s/^Description=.*/Description=OmniFlow - fila (worker ${i})/" "$base" > "$unit"
        systemctl daemon-reload
        systemctl enable --now "omniflow-worker-${i}" >/dev/null 2>&1 || true
      fi
    elif [[ -f "$unit" ]]; then
      # stop espera o job atual terminar (queue:work trata o SIGTERM)
      systemctl disable --now "omniflow-worker-${i}" >/dev/null 2>&1 || true
      rm -f "$unit"
      systemctl daemon-reload
    fi
  done
  APPLIED+=("fila: ${WORKERS} worker(s)")
}

apply() {
  PHP_MAX="$(num php_max_children)"; PHP_START="$(num php_start_servers)"; PHP_MIN="$(num php_min_spare)"; PHP_MAXSPARE="$(num php_max_spare)"
  DB_POOL="$(num db_buffer_pool_mb)"; DB_CONN="$(num db_max_connections)"; WORKERS="$(num queue_workers)"
  [[ -n "$PHP_MAX" && -n "$DB_POOL" && -n "$WORKERS" ]] || { report error "Pedido de afinação inválido."; fail "Pedido inválido: $REQ"; }
  report running "Ajustando PHP, banco e fila ao hardware..."

  if [[ "$MODE" == "docker" ]]; then
    tune_db_docker
    APPLIED+=("PHP e fila do Docker: mantidos (Apache do contêiner)")
  else
    tune_php_fpm
    tune_db_vps
    tune_workers_vps
  fi
  local msg tuning
  msg="Afinação aplicada: $(IFS='; '; echo "${APPLIED[*]}")."
  tuning="$(printf '{"php_max_children":%s,"db_buffer_pool_mb":%s,"db_max_connections":%s,"queue_workers":%s}' "$PHP_MAX" "$DB_POOL" "$DB_CONN" "$WORKERS")"
  report "done" "$msg" "$tuning"
  ok "$msg"
}

[[ "$(id -u)" == "0" ]] || fail "Rode como root (sudo)."

case "${1:-mostrar}" in
  --pendente)
    REQ="$(run_artisan system:hardware --pendente 2>/dev/null | grep '^{' | tail -n 1 || true)"
    [[ -n "$REQ" ]] || exit 0
    info "$(date '+%F %T') Afinação pedida pelo painel"
    apply
    ;;
  aplicar)
    run_artisan system:hardware --pedir >/dev/null
    REQ="$(run_artisan system:hardware --pendente 2>/dev/null | grep '^{' | tail -n 1 || true)"
    [[ -n "$REQ" ]] || fail "Não foi possível ler a afinação recomendada (o OmniFlow está no ar?)"
    apply
    ;;
  mostrar)
    run_artisan system:hardware
    ;;
  *)
    echo "Uso: sudo bash scripts/otimizar-hardware.sh mostrar|aplicar|--pendente"
    exit 1
    ;;
esac
