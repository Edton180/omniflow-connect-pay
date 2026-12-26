#!/usr/bin/env bash
# OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
#
# Testa a atualização do jeito que o painel faz: o botão "Atualizar agora" grava o pedido e o agente
# (scripts/atualizador.sh) o aplica pelo cron do root. O cron roda com um ambiente mínimo
# (PATH=/usr/bin:/bin, sem terminal, fora da pasta do sistema), então o agente roda aqui do mesmo jeito.
#
#   sudo bash .github/scripts/atualizar-pelo-painel.sh PASTA RAMO docker|vps
set -euo pipefail
ROOT="$1"; RAMO="$2"; MODO="$3"

artisan() {
  if [[ "$MODO" == "docker" ]]; then docker exec -u www-data omniflow-app php artisan "$@"
  else runuser -u www-data -- php "${ROOT}/artisan" "$@"; fi
}
estado() { artisan omniflow:atualizacao --estado | grep '^{' | tail -n 1; }

# Atualiza a partir deste mesmo ramo (no PR, o código novo é o do PR)
if grep -q '^OMNIFLOW_UPDATE_BRANCH=' "${ROOT}/.env"; then
  sed -i "s#^OMNIFLOW_UPDATE_BRANCH=.*#OMNIFLOW_UPDATE_BRANCH=${RAMO}#" "${ROOT}/.env"
else
  echo "OMNIFLOW_UPDATE_BRANCH=${RAMO}" >>"${ROOT}/.env"
fi

# O agente está agendado como o instalador deixa
grep -q 'scripts/atualizador.sh' /etc/cron.d/omniflow-atualizador

# 1. Pedido, como o botão do painel
artisan omniflow:atualizacao --pedir=sistema
grep -q '"state":"pending"' <<<"$(estado)"

# 2. O agente, com o mesmo ambiente do cron
cd /
inicio="$(date +%s)"
env -i PATH=/usr/bin:/bin HOME=/root LOGNAME=root SHELL=/bin/sh /bin/bash "${ROOT}/scripts/atualizador.sh" </dev/null \
  >/tmp/agente.log 2>&1 || true
echo "Agente terminou em $(( $(date +%s) - inicio ))s"

# 3. O painel precisa mostrar o agente no ar e a atualização concluída
final="$(estado)"
echo "$final"
if ! grep -q '"agent_online":true' <<<"$final" || ! grep -q '"state":"done"' <<<"$final"; then
  echo "::error::A atualização pelo painel não terminou"
  tail -n 60 /tmp/agente.log || true
  tail -n 60 "$(ls -t /var/log/omniflow-atualizacao-*.log 2>/dev/null | head -n 1)" 2>/dev/null || true
  exit 1
fi

# O comando que o painel mostra para ligar o agente usa a pasta de verdade no servidor
grep -q "\"agent_install\":\"sudo bash ${ROOT}/scripts/atualizador.sh --instalar-cron\"" <<<"$final"

# 4. Um segundo pedido logo depois também é aceito (nada ficou preso "em andamento")
artisan omniflow:atualizacao --pedir=sistema >/dev/null
artisan omniflow:atualizacao --status=done --mensagem="teste" >/dev/null
echo "Atualização pelo painel concluída"
