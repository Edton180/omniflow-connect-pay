#!/usr/bin/env bash
# =============================================================================
# OmniFlow - gerenciamento da Evolution Go (ciclo de vida do serviço)
#
#   bash scripts/evolution-go.sh <comando> [opções]
#
# Comandos:
#   status                 Contêineres, saúde da API, licença e versão
#   estado                 Uma linha: instalada, iniciada, saudável, licença pendente, indisponível
#                          ou falha de conexão com o PostgreSQL
#   start | stop | restart Liga, desliga ou reinicia a pilha (start sincroniza a senha do PostgreSQL)
#   sincronizar-senha      Deixa a senha do PostgreSQL igual à do .env (volume de uma instalação
#                          anterior), sem apagar dados
#   logs [N]               Últimas N linhas (padrão 200) e segue o log
#   update [opções]        Atualiza a API. Opções:
#                            --source omniflow  versão fixada no SEU repositório
#                                               do OmniFlow no GitHub (infra/evolution-go/VERSION)
#                            --source oficial   último código do projeto oficial
#                                               no GitHub (compila; sem esperar versão)
#                            --source oficial-versao  última versão publicada (imagem pronta)
#                            --version X.Y.Z    versão específica
#                            --build            compila do código-fonte oficial
#   backup                 Copia banco e sessões para <volumes>/backups
#   restore ARQUIVO        Restaura um backup (.tar.gz) criado pelo comando backup
#   reconnect NOME         Reconecta uma instância travada (via OmniFlow)
#   provision              Roda o provisionamento automático no OmniFlow
#   version                Versão instalada, fixada e última oficial
# =============================================================================
set -Eeuo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"

[[ ! -d "$EVO_ENV" ]] || fail "infra/evolution-go/.env é uma PASTA (criada pelo Docker). Rode o instalador de novo: ele guarda a pasta e recria o arquivo, sem apagar dados."
[[ -f "$EVO_ENV" ]] || fail "infra/evolution-go/.env não existe. Instale antes: sudo bash scripts/install-evolution-go.sh"

# Se a imagem atual é um build local, os comandos de compose usam o override.
if [[ "$(docker inspect --format '{{.Config.Image}}' "$(evo_container)" 2>/dev/null || true)" == omniflow/evolution-go:* ]]; then
  export EVO_USE_BUILD=1
fi

need_root() {
  local estado_docker; estado_docker="$(docker_estado)"
  [[ "$estado_docker" == "ok" ]] || fail "$(docker_explicar "$estado_docker")"
}

cmd_status() {
  need_root
  title "Contêineres"
  compose ps "${EVO_SERVICES[@]}"
  title "API"
  if curl -fsS --max-time 5 "$(evo_local_url)/server/ok" >/dev/null 2>&1; then
    ok "Online em $(evo_local_url)"
  else
    warn "Sem resposta em $(evo_local_url)/server/ok"
  fi
  case "$(license_status)" in
    active)   ok "Licença ativa" ;;
    inactive) warn "Licença não ativada (Manager: $(evo_local_url)/manager/login)" ;;
    *)        warn "Status da licença indisponível" ;;
  esac
  ok "Versão configurada: $(env_get "$EVO_ENV" EVOLUTION_GO_VERSION)"
  if run_artisan evolution-go:status 2>/dev/null; then :; fi
}

cmd_update() {
  need_root
  local args=("$@")
  info "Fazendo backup antes de atualizar"
  cmd_backup
  bash "${EVO_SCRIPT_DIR}/install-evolution-go.sh" "${args[@]}"
}

cmd_backup() {
  need_root
  local data_dir stamp target pg_user tmp
  data_dir="$(evo_data_dir)"
  [[ -z "$(env_get "$EVO_ENV" EVOLUTION_GO_VOLUME_SESSOES)" ]] || data_dir="${EVO_DIR}"
  stamp="$(date +%Y%m%d-%H%M%S)"
  target="${data_dir}/backups/evolution-go-${stamp}.tar.gz"
  pg_user="$(env_get "$EVO_ENV" POSTGRES_USER)"; pg_user="${pg_user:-evolution}"
  tmp="$(mktemp -d)"
  mkdir -p "${data_dir}/backups"

  info "Exportando o banco (pg_dumpall)"
  compose exec -T postgres pg_dumpall -U "$pg_user" --clean --if-exists > "${tmp}/postgres.sql"
  info "Copiando sessões do WhatsApp e .env"
  if [[ -n "$(env_get "$EVO_ENV" EVOLUTION_GO_VOLUME_SESSOES)" ]]; then
    # Computador com Docker Desktop: as sessões ficam num volume do Docker
    docker cp "$(evo_container):/app/dbdata" "${tmp}/app" >/dev/null
    tar -C "$tmp" -czf "${tmp}/app.tar.gz" app && rm -rf "${tmp}/app"
  else
    tar -C "${data_dir}" -czf "${tmp}/app.tar.gz" app
  fi
  cp "$EVO_ENV" "${tmp}/evolution-go.env"
  env_get "$EVO_ENV" EVOLUTION_GO_VERSION > "${tmp}/VERSION"
  tar -C "$tmp" -czf "$target" postgres.sql app.tar.gz evolution-go.env VERSION
  chmod 600 "$target"
  rm -rf "$tmp"
  ok "Backup salvo em ${target}"

  # Mantém os 14 backups mais recentes
  ls -1t "${data_dir}/backups"/evolution-go-*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f
}

cmd_restore() {
  need_root
  local file="${1:-}" data_dir pg_user tmp
  [[ -f "$file" ]] || fail "Informe o arquivo: bash scripts/evolution-go.sh restore /caminho/evolution-go-AAAAMMDD.tar.gz"
  data_dir="$(evo_data_dir)"
  pg_user="$(env_get "$EVO_ENV" POSTGRES_USER)"; pg_user="${pg_user:-evolution}"
  tmp="$(mktemp -d)"
  tar -C "$tmp" -xzf "$file"
  [[ -f "${tmp}/postgres.sql" && -f "${tmp}/app.tar.gz" ]] || fail "Arquivo de backup inválido"
  [[ -z "$(env_get "$EVO_ENV" EVOLUTION_GO_VOLUME_SESSOES)" ]] || fail "No computador com Docker Desktop restaure pelo painel (Backup/Restore) ou reinstale; este comando é para a VPS."

  warn "A restauração substitui o banco e as sessões atuais da Evolution Go."
  read -r -p "Digite RESTAURAR para continuar: " answer
  [[ "$answer" == "RESTAURAR" ]] || fail "Cancelado"

  info "Parando a API"
  compose stop evolution-go
  compose up -d postgres
  sleep 5
  info "Restaurando o banco"
  compose exec -T postgres psql -U "$pg_user" -d postgres -v ON_ERROR_STOP=0 < "${tmp}/postgres.sql" >/dev/null
  info "Restaurando as sessões"
  rm -rf "${data_dir}/app.restore-old"
  [[ -d "${data_dir}/app" ]] && mv "${data_dir}/app" "${data_dir}/app.restore-old"
  tar -C "${data_dir}" -xzf "${tmp}/app.tar.gz"
  rm -rf "$tmp"
  compose up -d "${EVO_SERVICES[@]}"
  wait_for_health 180 && ok "Restaurado e online" || warn "Restaurado, mas a API ainda não respondeu (veja os logs)"
}

case "${1:-}" in
  status)    cmd_status ;;
  start)     need_root; compose up -d postgres; evo_pg_sincronizar || true; compose up -d "${EVO_SERVICES[@]}"; wait_for_health 180 && ok "Online" || warn "Ainda iniciando: $(evo_estado_texto "$(evo_estado)")" ;;
  estado)    echo "Evolution Go: $(evo_estado_texto "$(evo_estado)")" ;;
  sincronizar-senha) need_root; compose up -d postgres; evo_pg_sincronizar ;;
  stop)      need_root; compose stop "${EVO_SERVICES[@]}"; ok "Parada" ;;
  restart)   need_root; compose restart "${EVO_SERVICES[@]}"; wait_for_health 180 && ok "Reiniciada e online" || warn "Ainda iniciando (veja os logs)" ;;
  logs)      need_root; compose logs --tail "${2:-200}" -f evolution-go ;;
  update)    shift; cmd_update "$@" ;;
  backup)    cmd_backup ;;
  restore)   cmd_restore "${2:-}" ;;
  reconnect) [[ -n "${2:-}" ]] || fail "Informe o nome da instância"; run_artisan evolution-go:reconnect "$2" ;;
  provision) run_artisan evolution-go:provision ;;
  version)
    echo "Instalada .......... $(env_get "$EVO_ENV" EVOLUTION_GO_VERSION) (origem: $(env_get "$EVO_ENV" EVOLUTION_GO_SOURCE | grep . || echo omniflow))"
    echo "No seu repositório . $(remote_pinned_version)"
    echo "Código oficial ..... $(official_head | awk '{print $1 "-" substr($2,1,7)}' || echo 'indisponível')"
    echo "Última oficial ..... $(latest_official_version || echo 'indisponível')"
    ;;
  *) sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
