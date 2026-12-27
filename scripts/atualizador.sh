#!/usr/bin/env bash
# =============================================================================
# OmniFlow - agente de atualização
#
# Aplica as atualizações pedidas no painel (Super Admin › Atualização e › Evolution Go):
#   sistema    sudo bash instalar.sh --atualizar   (backup, código novo, migrações, reinício)
#   evolution  sudo bash scripts/evolution-go.sh update [--source oficial]
#   whatsapp_bob  sudo bash scripts/whatsapp-bob.sh atualizar
#   hardware   sudo bash scripts/otimizar-hardware.sh --pendente   (afinação pedida em Saúde do sistema)
# e informa o resultado ao painel.
#
# Roda pelo cron do root a cada minuto (instalado pelo instalar.sh):
#   sudo bash scripts/atualizador.sh --instalar-cron
# Uso manual:
#   sudo bash scripts/atualizador.sh            aplica o pedido pendente, se houver
# =============================================================================
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

# No computador (instalação local com Docker) roda como o próprio usuário; no servidor, como root
if [[ "$(id -u)" == "0" ]]; then
  LOGDIR=/var/log; LOCKDIR=/var/lock
else
  [[ "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_LOCAL)" == "1" ]] || fail "Rode como root (sudo)."
  LOGDIR="${ROOT}/storage/logs"; LOCKDIR="${TMPDIR:-/tmp}"
fi

if [[ "${1:-}" == "--instalar-cron" ]]; then
  if [[ "$(id -u)" == "0" ]]; then
    {
      echo "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
      echo "* * * * * root /bin/bash ${ROOT}/scripts/atualizador.sh >> /var/log/omniflow-atualizador.log 2>&1"
    } > /etc/cron.d/omniflow-atualizador
    chmod 644 /etc/cron.d/omniflow-atualizador
    ok "Agente de atualização agendado (/etc/cron.d/omniflow-atualizador)"
  else
    line="* * * * * /bin/bash ${ROOT}/scripts/atualizador.sh >> ${LOGDIR}/omniflow-atualizador.log 2>&1"
    { crontab -l 2>/dev/null | grep -v 'scripts/atualizador.sh' || true; echo "$line"; } | crontab -
    ok "Agente de atualização agendado no cron do usuário $(id -un)"
  fi
  exit 0
fi

exec 9>"${LOCKDIR}/omniflow-atualizador.lock"
flock -n 9 || exit 0

# Afinação do hardware pedida pelo painel (Saúde do sistema) ou pelo guardião após upgrade da VPS
if [[ "$(id -u)" == "0" ]]; then
  bash "${ROOT}/scripts/otimizar-hardware.sh" --pendente >>"${LOGDIR}/omniflow-hardware.log" 2>&1 || true
fi

# Sem conseguir falar com o sistema o painel mostra o agente fora do ar: o motivo fica no registro do cron
if ! SAIDA="$(run_artisan omniflow:atualizacao --pendente 2>&1)"; then
  warn "$(date '+%F %T') Não consegui ler o pedido do painel (php artisan omniflow:atualizacao): $(printf '%s' "$SAIDA" | tail -n 3 | tr '\n' ' ')"
  exit 1
fi
REQ="$(printf '%s\n' "$SAIDA" | grep '^{' | tail -n 1 || true)"
[[ -n "$REQ" ]] || exit 0

json() { printf '%s' "$REQ" | grep -o "\"$1\":\"[^\"]*\"" | head -n 1 | cut -d'"' -f4; }
TARGET="$(json target)"
SOURCE="$(json source)"
LOG="${LOGDIR}/omniflow-atualizacao-$(date +%Y%m%d-%H%M%S).log"
# Tempo máximo de cada atualização: uma etapa presa (rede, compilação, computador que dormiu) não pode
# segurar a trava do agente para sempre, senão nenhum pedido novo do painel é aplicado.
limite() { local seg="$1"; shift; if command -v timeout >/dev/null 2>&1; then timeout --kill-after=60 "$seg" "$@"; else "$@"; fi; }
report() { run_artisan omniflow:atualizacao --status="$1" --mensagem="$2" >/dev/null 2>&1 || true; }
info "$(date '+%F %T') Atualizando: ${TARGET} (${SOURCE:-omniflow}) · log em ${LOG}"

case "$TARGET" in
  evolution)
    args=(update)
    [[ "$SOURCE" == "oficial" ]] && args+=(--source oficial)
    if limite 3600 bash "${ROOT}/scripts/evolution-go.sh" "${args[@]}" >"$LOG" 2>&1; then
      run_artisan evolution-go:reconnect >/dev/null 2>&1 || true
      report "done" "Evolution Go atualizada: $(env_get "$EVO_ENV" EVOLUTION_GO_VERSION) ($([[ "$SOURCE" == "oficial" ]] && echo 'último código oficial' || echo 'pelo seu projeto')). Os números continuam conectados."
    else
      # O motivo real (ex.: "go: go.mod requires go >= 1.26.0") fica antes do resumo final do Docker
      motivo="$(grep -E '(^|[[:space:]])go: ' "$LOG" | grep -v 'go: downloading' | tail -n 2 | redigir | tr '\n' ' ' || true)"
      if [[ "$(saude_conteiner "$(evo_container)")" == "healthy" ]]; then
        report error "A atualização da Evolution Go falhou e a versão que está no ar ($(docker inspect --format '{{.Config.Image}}' "$(evo_container)" 2>/dev/null)) continua funcionando. Veja ${LOG} no servidor: ${motivo}$(tail -n 3 "$LOG" | redigir | tr '\n' ' ')"
      else
        report error "A atualização da Evolution Go falhou e ela NÃO está respondendo agora. Os dados (sessões e banco) não foram apagados. Rode no servidor: bash scripts/evolution-go.sh status  e veja ${LOG}: ${motivo}$(tail -n 3 "$LOG" | redigir | tr '\n' ' ')"
      fi
      exit 1
    fi
    ;;
  whatsapp_bob)
    if limite 3600 bash "${ROOT}/scripts/whatsapp-bob.sh" atualizar >"$LOG" 2>&1; then
      report "done" "API WhatsApp BOB: $(grep -E 'atualizada|nada-novo' "$LOG" | tail -n 1 | sed 's/^[^A-Za-z]*//')"
    else
      report error "A atualização da API WhatsApp BOB falhou e a versão anterior continua no ar. Veja ${LOG} no servidor: $(tail -n 3 "$LOG" | tr '\n' ' ')"
      exit 1
    fi
    ;;
  sistema)
    # O instalar.sh reinicia o site: o resultado é gravado ao final, com a versão nova
    resultado=0; OMNIFLOW_PELO_AGENTE=1 limite 7200 bash "${ROOT}/instalar.sh" --atualizar >"$LOG" 2>&1 || resultado=$?
    garantir_no_ar >>"$LOG" 2>&1
    if [[ "$resultado" == "0" ]]; then
      report "done" "Sistema atualizado para o código $(cut -c1-7 "${ROOT}/COMMIT" 2>/dev/null || echo 'mais novo') (versão $(grep -o "'version' => '[0-9.]*'" "${ROOT}/config/app.php" | grep -o '[0-9][0-9.]*' || echo '?')). Conversas, dados e conexões mantidos."
    else
      # O instalador grava o que realmente aconteceu: só diz que voltou se a volta aconteceu de verdade
      case "$(cat "${ROOT}/storage/logs/instalador/ultimo-resultado.txt" 2>/dev/null)" in
        atualizacao-falhou-revertida*)
          report error "A atualização falhou e o sistema voltou para o código anterior, que foi reinstalado e passou nos testes. Nenhum dado foi apagado (backup feito antes). Veja ${LOG} no servidor: $(tail -n 3 "$LOG" | redigir | tr '\n' ' ')" ;;
        atualizacao-nao-iniciada)
          report error "A atualização não começou porque o backup do banco falhou; nada foi alterado. Veja ${LOG} no servidor: $(tail -n 3 "$LOG" | redigir | tr '\n' ' ')" ;;
        *)
          report error "A atualização falhou e NÃO foi possível voltar sozinho para o código anterior. Os dados não foram apagados; rode o diagnóstico no servidor (instalar.sh --diagnostico) e veja ${LOG}: $(tail -n 3 "$LOG" | redigir | tr '\n' ' ')" ;;
      esac
      exit 1
    fi
    ;;
  *) report error "Pedido de atualização desconhecido." ;;
esac
ok "Concluído"
