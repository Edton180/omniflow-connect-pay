#!/usr/bin/env bash
# =============================================================================
# OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.
#
# Desinstalação controlada. Só mexe no que é do OmniFlow (projetos do Docker Compose omniflow,
# omniflow-evolution-go e omniflow-whatsapp-bob, e os arquivos que o instalador criou). Imagens,
# redes e volumes de outros projetos não são tocados.
#
#   bash instalar.sh --desinstalar                   menu com as opções
#   bash instalar.sh --desinstalar --nivel 1         sem perguntas (níveis abaixo)
#   bash instalar.sh --desinstalar --nivel 4 --simular   só mostra o que seria removido
#
# Níveis (cada um inclui os anteriores):
#   1  conteineres  Para e remove só os contêineres. Bancos, volumes, arquivos e .env ficam.
#                   Para voltar: bash instalar.sh (recria os contêineres com os mesmos dados).
#   2  imagens      + remove as imagens do OmniFlow (omniflow/app, omniflow/evolution-go, omniflow/whatsapp-bob
#                   e a evoapicloud/evolution-go se nenhum outro contêiner a usar). Imagens públicas
#                   (mysql, postgres, caddy) ficam: podem ser de outros projetos.
#   3  arquivos     + remove a instalação: cron, serviço da fila, sites do Nginx e a pasta do sistema.
#                   Antes, os .env, as credenciais, os backups e os uploads (modo vps) são copiados para
#                   uma pasta de segurança. Bancos e volumes de dados FICAM.
#   4  dados        + APAGA os bancos e volumes de dados (MySQL, PostgreSQL e sessões do WhatsApp),
#                   depois de um backup do banco na pasta de segurança. Pede confirmação escrita.
#   5  completa     + remove a rede omniflow (se nenhum contêiner de fora estiver nela), o arquivo de
#                   credenciais e os registros em /var/log. A pasta de segurança só sai com --apagar-copia.
#
# Opções: --nivel N|nome · --simular · -y (sem perguntas; níveis 4 e 5 exigem também --confirmar-apagar-dados)
#         --sem-backup (nível 4/5: não faz o backup do banco antes) · --apagar-copia (nível 5)
# =============================================================================
set -Eeuo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"
ROOT="$OMNIFLOW_ROOT"

NIVEL=""; SIMULAR=0; SIM=0; CONFIRMA_DADOS=0; SEM_BACKUP=0; APAGAR_COPIA=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --nivel) NIVEL="${2:-}"; shift 2 ;; --nivel=*) NIVEL="${1#*=}"; shift ;;
    --simular|--dry-run) SIMULAR=1; shift ;;
    -y|--sim) SIM=1; shift ;;
    --confirmar-apagar-dados) CONFIRMA_DADOS=1; shift ;;
    --sem-backup) SEM_BACKUP=1; shift ;;
    --apagar-copia) APAGAR_COPIA=1; shift ;;
    -h|--ajuda|--help) sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) fail "Opção desconhecida: $1 (use --ajuda)" ;;
  esac
done
case "$NIVEL" in
  conteineres|contêineres) NIVEL=1 ;; imagens) NIVEL=2 ;; arquivos|instalacao) NIVEL=3 ;; dados|volumes) NIVEL=4 ;; completa|tudo) NIVEL=5 ;;
esac

ENTRADA=""
if [[ -t 0 ]]; then ENTRADA=/dev/stdin; elif (exec </dev/tty) 2>/dev/null; then ENTRADA=/dev/tty; fi
perguntar_linha() { local r=""; [[ -n "$ENTRADA" ]] && read -r -p "  $1" r <"$ENTRADA"; printf '%s' "$r"; }

MODO="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE 2>/dev/null || true)"
TEM_DOCKER=0; [[ "$(docker_estado)" == "ok" ]] && TEM_DOCKER=1
if [[ "$MODO" == "vps" || "$MODO" == "docker" && "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_LOCAL)" != "1" ]]; then
  [[ "$(id -u)" == "0" || "$SIMULAR" == "1" ]] || fail "Rode como administrador: sudo bash ${ROOT}/instalar.sh --desinstalar"
fi

title "OmniFlow · desinstalação"
echo "  Instalação: ${ROOT} (modo ${MODO:-desconhecido})"

if [[ -z "$NIVEL" ]]; then
  [[ "$SIM" != "1" && -n "$ENTRADA" ]] || fail "Sem terminal: informe o nível (--nivel 1 a 5). Veja --ajuda."
  cat <<'TXT'

  O que você quer remover? (cada opção inclui as anteriores)
    1) Só os contêineres (os dados ficam; para voltar, rode o instalador)
    2) Contêineres e imagens do OmniFlow
    3) A instalação e os arquivos dela (bancos e volumes de dados ficam)
    4) Também os bancos e volumes de dados (APAGA conversas, contatos e sessões do WhatsApp)
    5) Desinstalação completa, incluindo dados persistentes, rede e registros
    0) Cancelar

TXT
  NIVEL="$(perguntar_linha 'Escolha [0]: ')"
fi
[[ "$NIVEL" =~ ^[0-5]$ ]] || fail "Nível inválido: ${NIVEL} (use 1 a 5)."
[[ "$NIVEL" != "0" ]] || { ok "Cancelado. Nada foi alterado."; exit 0; }

# -----------------------------------------------------------------------------
# O que pertence ao OmniFlow
# -----------------------------------------------------------------------------
conteineres_omniflow() {
  [[ "$TEM_DOCKER" == "1" ]] || return 0
  local p
  for p in "${OMNIFLOW_PROJETOS[@]}"; do docker ps -aq --filter "label=com.docker.compose.project=${p}"; done | sort -u
}
volumes_omniflow() {
  [[ "$TEM_DOCKER" == "1" ]] || return 0
  local p
  for p in "${OMNIFLOW_PROJETOS[@]}"; do docker volume ls -q --filter "label=com.docker.compose.project=${p}"; done | sort -u
}
imagens_omniflow() {
  [[ "$TEM_DOCKER" == "1" ]] || return 0
  docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^omniflow/(app|evolution-go|whatsapp-bob):' || true
  # a imagem pública da Evolution Go sai só se nenhum contêiner (de qualquer projeto) a usa
  docker images --format '{{.Repository}}:{{.Tag}}' | { grep -E '^evoapicloud/evolution-go:' || true; } | while IFS= read -r img; do
    [[ -n "$(docker ps -aq --filter "ancestor=${img}" 2>/dev/null)" ]] || echo "$img"
  done
}
pastas_dados() { # pastas de dados das APIs de WhatsApp (modo servidor)
  local d
  for d in "$(evo_data_dir)" "$(env_get "$ROOT/infra/whatsapp-bob/.env" WHATSAPP_BOB_DATA_DIR | grep . || echo /var/lib/omniflow/whatsapp-bob)"; do
    [[ -d "$d" ]] && echo "$d"
  done
  return 0
}
CRED_ARQS=(/root/omniflow-credenciais.txt "${HOME:-/root}/omniflow-credenciais.txt")
COPIA="${OMNIFLOW_COPIA_DESINSTALACAO:-$(dirname "$ROOT")/omniflow-copia-de-seguranca-$(agora)}"
[[ "$(id -u)" != "0" ]] || COPIA="${OMNIFLOW_COPIA_DESINSTALACAO:-/root/omniflow-copia-de-seguranca-$(agora)}"

# -----------------------------------------------------------------------------
# Plano: o que será removido e o que fica
# -----------------------------------------------------------------------------
echo
echo "  Será removido:"
mapfile_compat() { local l; while IFS= read -r l; do [[ -n "$l" ]] && printf '    - %s\n' "$l"; done; }
if [[ "$TEM_DOCKER" == "1" ]]; then
  conteineres_omniflow | while IFS= read -r id; do docker inspect --format 'contêiner {{.Name}}' "$id" 2>/dev/null | sed 's#/##'; done | mapfile_compat
fi
(( NIVEL < 2 )) || imagens_omniflow | sed 's/^/imagem /' | mapfile_compat
if (( NIVEL >= 3 )); then
  {
    for f in /etc/cron.d/omniflow /etc/cron.d/omniflow-atualizador /etc/cron.d/omniflow-dominios /etc/nginx/sites-enabled/omniflow \
      /etc/nginx/sites-enabled/omniflow-evolution /etc/systemd/system/omniflow-worker.service /etc/systemd/system/omniflow-worker-*.service; do
      [[ -e "$f" ]] && echo "$f"
    done
    crontab -l 2>/dev/null | grep -qE 'scripts/atualizador.sh|artisan schedule:run' && echo "linhas do OmniFlow no cron do usuário $(id -un)"
    echo "a pasta da instalação ${ROOT}"
  } | mapfile_compat
fi
if (( NIVEL >= 4 )); then
  volumes_omniflow | sed 's/^/volume /' | mapfile_compat
  pastas_dados | sed 's/^/pasta de dados /' | mapfile_compat
  [[ "$MODO" != "vps" ]] || echo "    - banco $(env_get "$OMNIFLOW_ENV" DB_DATABASE) e usuário $(env_get "$OMNIFLOW_ENV" DB_USERNAME) do MariaDB/MySQL"
fi
if (( NIVEL >= 5 )); then
  echo "    - rede $(env_get "$EVO_ENV" OMNIFLOW_NETWORK | grep . || echo omniflow) (só se nenhum contêiner de fora estiver nela)"
  for f in "${CRED_ARQS[@]}" /var/log/omniflow-*.log; do [[ -e "$f" ]] && echo "    - $f"; done
fi
echo
echo "  Fica:"
(( NIVEL >= 4 )) || echo "    - bancos de dados, volumes e sessões do WhatsApp (conversas, contatos, configurações)"
(( NIVEL >= 3 )) || echo "    - a pasta ${ROOT} com os arquivos .env"
(( NIVEL < 3 )) || echo "    - cópia de segurança (.env, credenciais, backups$([[ "$MODO" == vps ]] && echo ', uploads')) em ${COPIA}"
echo "    - imagens públicas (mysql, postgres, caddy) e tudo o que for de outros projetos do Docker"
echo

if [[ "$SIMULAR" == "1" ]]; then ok "Simulação: nada foi alterado."; exit 0; fi

# Confirmações: dados exigem confirmação escrita (ou -y --confirmar-apagar-dados)
if (( NIVEL >= 4 )); then
  if [[ "$SIM" == "1" ]]; then
    [[ "$CONFIRMA_DADOS" == "1" ]] || fail "O nível ${NIVEL} APAGA os dados. Sem perguntas, confirme com --confirmar-apagar-dados."
  else
    warn "ATENÇÃO: isto apaga para sempre conversas, contatos, cobranças e sessões do WhatsApp."
    [[ "$(perguntar_linha 'Para confirmar, digite APAGAR DADOS: ')" == "APAGAR DADOS" ]] || { ok "Cancelado. Nada foi alterado."; exit 0; }
  fi
elif [[ "$SIM" != "1" ]]; then
  [[ "$(perguntar_linha 'Confirmar a remoção acima? [s/N]: ')" =~ ^[sSyY] ]] || { ok "Cancelado. Nada foi alterado."; exit 0; }
fi

# -----------------------------------------------------------------------------
# 0. Cópia de segurança (níveis 3+) e backup do banco (níveis 4+), antes de remover qualquer coisa
# -----------------------------------------------------------------------------
if (( NIVEL >= 3 )); then
  info "Guardando a cópia de segurança em ${COPIA}"
  mkdir -p "$COPIA" && chmod 700 "$COPIA"
  for f in "$OMNIFLOW_ENV" "$EVO_ENV" "$ROOT/infra/whatsapp-bob/.env"; do [[ -f "$f" ]] && cp -a "$f" "${COPIA}/$(echo "${f#"${ROOT}"/}" | tr '/' '_')"; done
  for f in "${CRED_ARQS[@]}"; do [[ -f "$f" ]] && cp -a "$f" "$COPIA/" ; done
  [[ ! -d "$ROOT/storage/app/backups" ]] || cp -a "$ROOT/storage/app/backups" "$COPIA/backups"
  [[ "$MODO" != "vps" || ! -d "$ROOT/storage/app" ]] || cp -a "$ROOT/storage/app" "$COPIA/storage-app"
  ok "Cópia de segurança pronta"
fi
if (( NIVEL >= 4 )) && [[ "$SEM_BACKUP" != "1" ]]; then
  info "Backup do banco antes de apagar os dados"
  arq="${COPIA}/banco-$(agora).sql.gz"
  if [[ "$MODO" == "docker" ]] && [[ "$(saude_conteiner omniflow-mysql)" =~ ^(healthy|running)$ ]]; then
    docker exec -i omniflow-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --routines --triggers "$MYSQL_DATABASE"' 2>/dev/null | gzip >"$arq" || true
  elif [[ "$MODO" == "vps" ]] && command -v mysqldump >/dev/null 2>&1; then
    MYSQL_PWD="$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)" mysqldump -h 127.0.0.1 -u "$(env_get "$OMNIFLOW_ENV" DB_USERNAME)" --single-transaction \
      "$(env_get "$OMNIFLOW_ENV" DB_DATABASE)" 2>/dev/null | gzip >"$arq" || true
  fi
  if [[ -s "$arq" ]] && (( $(gzip -dc "$arq" 2>/dev/null | head -c 4096 | wc -c) > 100 )); then ok "Backup do banco: ${arq}"
  else
    rm -f "$arq"
    erro_explicado "Não foi possível fazer o backup do banco antes de apagar os dados." "O banco não está rodando ou não aceitou o acesso." \
      "Nada foi apagado. Ligue o banco (bash instalar.sh) e tente de novo, ou apague sem backup com --sem-backup."
    exit 1
  fi
fi

# Lido antes de remover a pasta (os .env saem junto com ela)
PASTAS_DADOS="$(pastas_dados)"
REDE="$(env_get "$EVO_ENV" OMNIFLOW_NETWORK | grep . || echo omniflow)"

# -----------------------------------------------------------------------------
# 1. Contêineres
# -----------------------------------------------------------------------------
if [[ "$TEM_DOCKER" == "1" ]]; then
  ids="$(conteineres_omniflow | tr '\n' ' ')"
  if [[ -n "${ids// /}" ]]; then
    info "Parando e removendo os contêineres do OmniFlow"
    # shellcheck disable=SC2086 # lista de ids
    docker stop $ids >/dev/null 2>&1 || true
    # shellcheck disable=SC2086
    docker rm $ids >/dev/null
    ok "Contêineres removidos (volumes mantidos$( (( NIVEL >= 4 )) && echo ' por enquanto'))"
  else
    ok "Nenhum contêiner do OmniFlow para remover"
  fi
fi
if (( NIVEL >= 3 )) && command -v systemctl >/dev/null 2>&1 && [[ "$(id -u)" == "0" ]]; then
  for u in /etc/systemd/system/omniflow-worker*.service; do
    [[ -f "$u" ]] || continue
    systemctl disable --now "$(basename "$u")" >/dev/null 2>&1 || true
  done
fi

# -----------------------------------------------------------------------------
# 2. Imagens do OmniFlow
# -----------------------------------------------------------------------------
if (( NIVEL >= 2 )) && [[ "$TEM_DOCKER" == "1" ]]; then
  imgs="$(imagens_omniflow | tr '\n' ' ')"
  if [[ -n "${imgs// /}" ]]; then
    info "Removendo as imagens do OmniFlow"
    for i in $imgs; do docker image rm "$i" >/dev/null 2>&1 && ok "Imagem $i removida" || warn "Imagem $i em uso por outro contêiner: mantida"; done
  fi
fi

# -----------------------------------------------------------------------------
# 3. Arquivos da instalação
# -----------------------------------------------------------------------------
if (( NIVEL >= 3 )); then
  info "Removendo cron, serviço da fila e sites do Nginx do OmniFlow"
  if [[ "$(id -u)" == "0" ]]; then
    rm -f /etc/cron.d/omniflow /etc/cron.d/omniflow-atualizador /etc/cron.d/omniflow-dominios
    rm -f /etc/systemd/system/omniflow-worker.service /etc/systemd/system/omniflow-worker-*.service
    command -v systemctl >/dev/null 2>&1 && systemctl daemon-reload >/dev/null 2>&1 || true
    if [[ -e /etc/nginx/sites-enabled/omniflow || -e /etc/nginx/sites-enabled/omniflow-evolution ]]; then
      rm -f /etc/nginx/sites-enabled/omniflow /etc/nginx/sites-enabled/omniflow-evolution /etc/nginx/sites-available/omniflow /etc/nginx/sites-available/omniflow-evolution
      nginx -t >/dev/null 2>&1 && systemctl reload nginx >/dev/null 2>&1 || warn "Recarregue o Nginx: sudo nginx -t && sudo systemctl reload nginx"
    fi
  fi
  if command -v crontab >/dev/null 2>&1 && crontab -l 2>/dev/null | grep -qE 'scripts/atualizador.sh|artisan schedule:run'; then
    crontab -l 2>/dev/null | grep -vE "${ROOT}/scripts/atualizador.sh|cd ${ROOT} && .*artisan schedule:run" | crontab - || true
  fi
  ok "Integrações com o sistema removidas"
  info "Removendo a pasta ${ROOT}"
  case "$ROOT" in /|/root|/home|/opt|/var|/usr|"$HOME") fail "Pasta ${ROOT} protegida: não removo. Apague à mão o que for do OmniFlow." ;; esac
  [[ -f "$ROOT/artisan" && -f "$ROOT/instalar.sh" ]] || fail "${ROOT} não parece a pasta do OmniFlow: não removo."
  cd / && rm -rf "${ROOT:?}"
  ok "Pasta removida (cópia de segurança em ${COPIA})"
fi

# -----------------------------------------------------------------------------
# 4. Dados (só com confirmação)
# -----------------------------------------------------------------------------
if (( NIVEL >= 4 )); then
  if [[ "$TEM_DOCKER" == "1" ]]; then
    for v in $(volumes_omniflow); do
      docker volume rm "$v" >/dev/null 2>&1 && ok "Volume $v apagado" || warn "Volume $v em uso: mantido"
    done
  fi
  while IFS= read -r d; do
    [[ -n "$d" ]] || continue
    case "$d" in /var/lib/omniflow/*|*/omniflow*/*) rm -rf "${d:?}" && ok "Pasta de dados ${d} apagada" ;; *) warn "Pasta ${d} fora do padrão: mantida (apague à mão se quiser)" ;; esac
  done <<<"$PASTAS_DADOS"
  rmdir /var/lib/omniflow 2>/dev/null || true
  if [[ "$MODO" == "vps" ]] && command -v mysql >/dev/null 2>&1; then
    db="$(sed -n 's/^DB_DATABASE=//p' "${COPIA}/.env" 2>/dev/null | tail -n1)"; us="$(sed -n 's/^DB_USERNAME=//p' "${COPIA}/.env" 2>/dev/null | tail -n1)"
    if [[ -n "$db" && -n "$us" ]]; then
      mysql -uroot -e "DROP DATABASE IF EXISTS \`${db//\`/}\`; DROP USER IF EXISTS '${us//\'/}'@'localhost'; DROP USER IF EXISTS '${us//\'/}'@'127.0.0.1'; FLUSH PRIVILEGES;" \
        && ok "Banco ${db} e usuário ${us} apagados" || warn "Não deu para apagar o banco ${db} (sudo mysql)"
    fi
  fi
fi

# -----------------------------------------------------------------------------
# 5. Completa
# -----------------------------------------------------------------------------
if (( NIVEL >= 5 )); then
  if [[ "$TEM_DOCKER" == "1" ]]; then
    rede="$REDE"
    if docker network inspect "$rede" >/dev/null 2>&1; then
      outros="$(docker network inspect "$rede" --format '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null || true)"
      if [[ -z "${outros// /}" ]]; then docker network rm "$rede" >/dev/null 2>&1 && ok "Rede ${rede} removida"
      else warn "Rede ${rede} mantida: está em uso por ${outros}"; fi
    fi
  fi
  for f in "${CRED_ARQS[@]}" /var/log/omniflow-*.log; do [[ -e "$f" ]] && rm -f "$f"; done
  ok "Credenciais e registros removidos"
  if [[ "$APAGAR_COPIA" == "1" && -d "$COPIA" ]]; then rm -rf "${COPIA:?}"; ok "Cópia de segurança apagada"; fi
fi

title "Desinstalação concluída (nível ${NIVEL})"
(( NIVEL >= 4 )) || echo "  Os dados foram mantidos. Para instalar de novo com eles: $( (( NIVEL >= 3 )) && echo "baixe o instalar.sh, coloque os .env de ${COPIA} na pasta nova e rode" || echo "bash ${ROOT}/instalar.sh")"
[[ ! -d "$COPIA" ]] || echo "  Cópia de segurança: ${COPIA}"
