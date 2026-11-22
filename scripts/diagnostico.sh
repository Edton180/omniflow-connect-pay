#!/usr/bin/env bash
# =============================================================================
# OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.
#
# Diagnóstico completo da instalação. Não altera nada: só lê e explica.
#
#   bash instalar.sh --diagnostico                 (servidor: sudo bash /opt/omniflow/instalar.sh --diagnostico)
#   bash instalar.sh --diagnostico --relatorio     grava também um relatório para o suporte técnico, SEM senhas,
#                                                  tokens nem chaves (storage/logs/instalador/diagnostico-*.txt)
#   bash scripts/diagnostico.sh [--relatorio [ARQUIVO]] [--sem-cor]
#
# Cada item recebe uma classificação:
#   APROVADO              funcionando
#   ALERTA                funciona, mas merece atenção (ex.: licença da Evolution Go pendente)
#   FALHA                 não funciona; a causa provável e a solução segura aparecem logo abaixo
#   REQUER INTERVENÇÃO    precisa de uma decisão sua (ex.: duas instalações, permissão negada)
# Código de saída: 0 sem FALHA nem REQUER INTERVENÇÃO; 1 caso contrário.
# =============================================================================
set -uo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"
ROOT="$OMNIFLOW_ROOT"

RELATORIO=""; SEM_COR=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --relatorio) RELATORIO="${2:-}"; [[ -n "$RELATORIO" && "$RELATORIO" != --* ]] && shift 2 || { RELATORIO="auto"; shift; } ;;
    --relatorio=*) RELATORIO="${1#*=}"; shift ;;
    --sem-cor) SEM_COR=1; shift ;;
    -h|--ajuda|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) shift ;;
  esac
done
if [[ -n "$RELATORIO" ]]; then
  SEM_COR=1
  [[ "$RELATORIO" != "auto" ]] || { mkdir -p "${ROOT}/storage/logs/instalador" 2>/dev/null; RELATORIO="${ROOT}/storage/logs/instalador/diagnostico-$(agora).txt"; }
  : >"$RELATORIO" 2>/dev/null || RELATORIO="${TMPDIR:-/tmp}/omniflow-diagnostico-$(agora).txt"
  chmod 600 "$RELATORIO" 2>/dev/null || true
  # tudo o que aparece na tela vai também para o relatório, sem segredos
  exec > >(tee >(redigir >>"$RELATORIO")) 2>&1
fi
if [[ "$SEM_COR" == "1" || ! -t 1 ]]; then C_RESET=""; C_GREEN=""; C_YELLOW=""; C_RED=""; C_BOLD=""; fi

N_OK=0; N_ALERTA=0; N_FALHA=0; N_INTERV=0
# item STATUS "Item" "detalhe" ["causa provável"] ["solução segura"]
item() {
  local st="$1" nome="$2" det="${3:-}" causa="${4:-}" sol="${5:-}" cor rotulo
  case "$st" in
    ok)     cor="$C_GREEN";  rotulo="APROVADO";           N_OK=$((N_OK + 1)) ;;
    alerta) cor="$C_YELLOW"; rotulo="ALERTA";             N_ALERTA=$((N_ALERTA + 1)) ;;
    falha)  cor="$C_RED";    rotulo="FALHA";              N_FALHA=$((N_FALHA + 1)) ;;
    *)      cor="$C_RED";    rotulo="REQUER INTERVENÇÃO"; N_INTERV=$((N_INTERV + 1)) ;;
  esac
  printf '  %s%-20s%s %s%s\n' "$cor" "[$rotulo]" "$C_RESET" "$nome" "${det:+ · $det}"
  [[ -z "$causa" ]] || printf '  %21s Causa provável: %s\n' "" "$causa"
  [[ -z "$sol" ]] || printf '  %21s Solução segura: %s\n' "" "$sol"
}
secao() { printf '\n%s%s%s\n' "$C_BOLD" "$*" "$C_RESET"; }
sudo_txt() { [[ "$(id -u)" == "0" ]] && echo "sudo " || true; }

MODO="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE 2>/dev/null || true)"
APP_URL="$(env_get "$OMNIFLOW_ENV" APP_URL 2>/dev/null || true)"
EVO_LIGADA="$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED 2>/dev/null || true)"
printf '%sOmniFlow · diagnóstico%s (%s) · %s\n' "$C_BOLD" "$C_RESET" "$(date '+%d/%m/%Y %H:%M')" "$(uname -srm)"

# -----------------------------------------------------------------------------
secao "1. Instalação"
if instalacao_valida "$ROOT"; then
  item ok "Pasta da instalação" "${ROOT} · modo ${MODO}"
else
  faltas="$(faltas_da_pasta "$ROOT" | tr '\n' ' ')"
  outras="$(localizar_instalacoes | grep -vx "$ROOT" | head -n 1 || true)"
  if [[ -n "$outras" ]]; then
    item interv "Pasta da instalação" "${ROOT} não é a instalação" "A instalação está em ${outras}." "Rode os comandos de lá: $(sudo_txt)bash ${outras}/instalar.sh --diagnostico"
  else
    item falha "Pasta da instalação" "${ROOT} sem instalação concluída${faltas:+ (faltam: ${faltas})}" \
      "O instalador não terminou nesta pasta ou o .env não existe." "Rode o instalador: $(sudo_txt)bash ${ROOT}/instalar.sh"
  fi
fi
METODO="$(metodo_atualizacao "$ROOT")"
if [[ "$METODO" == "git" ]]; then
  item ok "Código" "git, commit $(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null) · versão $(grep -o "'version' => '[0-9.]*'" "$ROOT/config/app.php" 2>/dev/null | grep -o '[0-9][0-9.]*')"
else
  item ok "Código" "instalado por pacote (sem git), commit $(cut -c1-7 "$ROOT/COMMIT" 2>/dev/null || echo '?') · a atualização usa o mecanismo de pacote"
fi
if [[ "$MODO" == "docker" ]]; then
  for f in docker-compose.yml infra/evolution-go/docker-compose.yml Dockerfile; do
    if [[ -f "$ROOT/$f" ]]; then item ok "Arquivo $f" "presente"
    elif [[ "$f" == "Dockerfile" && -n "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_TAG | grep -v '^local$')" ]]; then item ok "Arquivo Dockerfile" "não precisa (imagem pronta)"
    else item falha "Arquivo $f" "ausente" "A pasta está incompleta (código baixado pela metade ou pasta errada)." "$(sudo_txt)bash ${ROOT}/instalar.sh --atualizar (baixa o código completo sem apagar .env e dados)"
    fi
  done
fi
PASTA_C="$(pasta_dos_conteineres)"
if [[ -n "$PASTA_C" && "$PASTA_C" != "$ROOT" ]]; then
  if instalacao_valida "$PASTA_C"; then
    item interv "Origem dos contêineres" "criados a partir de ${PASTA_C}" "Há duas pastas do OmniFlow nesta máquina; os contêineres são da outra." "Use os comandos da pasta ${PASTA_C}, ou desinstale uma delas (--desinstalar)."
  else
    item falha "Origem dos contêineres" "criados a partir de ${PASTA_C}, que não existe mais" \
      "A pasta original foi apagada ou movida; ao reiniciar, o Docker recria nela uma PASTA .env e os contêineres não sobem." \
      "Rode o instalador nesta pasta: $(sudo_txt)bash ${ROOT}/instalar.sh  (ele assume os contêineres e mantém os volumes)."
  fi
elif [[ -n "$PASTA_C" ]]; then
  item ok "Origem dos contêineres" "esta pasta"
fi
if [[ -n "$(etapa_interrompida)" ]]; then
  item alerta "Instalação interrompida" "parou em \"$(etapa_interrompida)\"" "A última execução do instalador não terminou." "Rode o mesmo comando de novo: ele continua de onde parou, com as mesmas senhas."
fi
ULT="$(cat "$ROOT/storage/logs/instalador/ultimo-resultado.txt" 2>/dev/null || true)"
case "$ULT" in
  "") ;;
  instalado|atualizado) item ok "Última execução do instalador" "$ULT" ;;
  *falhou-revertida*) item alerta "Última execução do instalador" "atualização falhou e voltou ao código anterior" "" "Veja o relatório em storage/logs/instalador e tente --atualizar de novo." ;;
  *com-alertas*) item alerta "Última execução do instalador" "$ULT" ;;
  *) item falha "Última execução do instalador" "$ULT" "" "Veja o relatório mais recente em ${ROOT}/storage/logs/instalador." ;;
esac

# -----------------------------------------------------------------------------
secao "2. Arquivos de configuração (.env)"
conferir_env() { # conferir_env CAMINHO "obrigatórias..."
  local f="$1" rotulo tipo perm dono vazias=() k
  rotulo="${f#"${ROOT}"/}"
  tipo="$(tipo_caminho "$f")"
  case "$tipo" in
    arquivo) ;;
    pasta) item falha "$rotulo" "é uma PASTA, não um arquivo" "O Docker criou a pasta ao subir um contêiner quando o arquivo não existia (pasta do sistema apagada ou movida)." \
             "Rode o instalador: $(sudo_txt)bash ${ROOT}/instalar.sh  (ele guarda a pasta e recria o arquivo, recuperando as senhas; nada é apagado)."; return ;;
    ausente) item falha "$rotulo" "não existe" "Instalação não concluída ou arquivo apagado." "Rode o instalador (recria a partir do modelo e recupera as senhas dos contêineres que existirem)."; return ;;
    *) item falha "$rotulo" "tipo inválido (${tipo})" "" "Renomeie e rode o instalador de novo."; return ;;
  esac
  [[ -r "$f" ]] || { item interv "$rotulo" "sem permissão de leitura para $(id -un)" "" "Rode o diagnóstico com sudo."; return; }
  perm="$(stat -c '%a' "$f" 2>/dev/null || stat -f '%Lp' "$f" 2>/dev/null)"; dono="$(stat -c '%U' "$f" 2>/dev/null || stat -f '%Su' "$f" 2>/dev/null)"
  shift
  for k in "$@"; do [[ -n "$(env_get "$f" "$k")" ]] || vazias+=("$k"); done
  if (( ${#vazias[@]} > 0 )); then
    item falha "$rotulo" "variáveis vazias: ${vazias[*]}" "Configuração incompleta." "Rode o instalador: ele gera ou recupera as que faltam."
  elif [[ "${perm: -1}" =~ [4-7] ]]; then
    item alerta "$rotulo" "permissão ${perm} (dono ${dono}): outros usuários podem ler as senhas" "" "chmod 600 ${f}"
  else
    item ok "$rotulo" "arquivo, permissão ${perm}, dono ${dono}, variáveis obrigatórias preenchidas"
  fi
}
if [[ "$MODO" == "docker" ]]; then conferir_env "$OMNIFLOW_ENV" APP_KEY APP_URL DB_PASSWORD DB_ROOT_PASSWORD
else conferir_env "$OMNIFLOW_ENV" APP_KEY APP_URL; fi
if [[ "$EVO_LIGADA" == "true" || -e "$EVO_ENV" ]]; then
  conferir_env "$EVO_ENV" GLOBAL_API_KEY POSTGRES_PASSWORD
  if [[ -f "$EVO_ENV" && "$MODO" != "docker" ]]; then
    if [[ "$(env_get "$EVO_ENV" GLOBAL_API_KEY)" == "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_API_KEY)" ]]; then item ok "Chave da Evolution Go" "igual nos dois .env"
    else item falha "Chave da Evolution Go" "diferente nos dois .env" "GLOBAL_API_KEY foi trocada só de um lado." "$(sudo_txt)bash ${ROOT}/scripts/install-evolution-go.sh (sincroniza a chave)"; fi
  fi
fi
[[ ! -e "$ROOT/infra/whatsapp-bob/.env" ]] || conferir_env "$ROOT/infra/whatsapp-bob/.env"
for sobra in "$ROOT"/infra/evolution-go/.env.pasta-criada-pelo-docker-*; do
  [[ -e "$sobra" ]] || continue
  item alerta "Sobra de correção" "${sobra#"${ROOT}"/}" "Pasta errada guardada pelo instalador ao corrigir o .env." "Depois de conferir que tudo funciona, pode apagá-la: rm -r ${sobra}"
done

# -----------------------------------------------------------------------------
USA_DOCKER=0
[[ "$MODO" == "docker" || "$EVO_LIGADA" == "true" ]] && USA_DOCKER=1
DOCKER_OK=0
if [[ "$USA_DOCKER" == "1" ]]; then
  secao "3. Docker"
  case "$(docker_estado)" in
    ok) DOCKER_OK=1; item ok "Docker" "$(docker version --format '{{.Server.Version}}' 2>/dev/null) · Compose $(docker compose version --short 2>/dev/null)" ;;
    sem-permissao) item interv "Docker" "sem permissão para $(id -un)" "" "Rode o diagnóstico com sudo, ou entre no grupo docker." ;;
    *) e="$(docker_estado)"; item falha "Docker" "$e" "" "$(docker_explicar "$e")" ;;
  esac
  if [[ "$DOCKER_OK" == "1" ]]; then
    [[ "$(command -v docker)" != /snap/* ]] || item falha "Docker pelo Snap" "" "O Docker do Snap não enxerga /opt nem /var/lib e quebra os volumes." "sudo snap remove docker e rode o instalador (instala o Docker oficial)."
    if erro_cfg="$(compose config -q 2>&1)"; then item ok "Configuração do Docker Compose" "válida"
    else item falha "Configuração do Docker Compose" "inválida" "$(printf '%s' "$erro_cfg" | redigir | tail -n 2 | tr '\n' ' ')" "Corrija os .env apontados (ou rode o instalador)."; fi
  fi
fi

if [[ "$DOCKER_OK" == "1" ]]; then
  secao "4. Contêineres e healthchecks"
  ESPERADOS=()
  [[ "$MODO" != "docker" ]] || ESPERADOS+=(omniflow-app omniflow-worker omniflow-scheduler omniflow-mysql)
  [[ "$MODO" != "docker" || "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED)" == "false" ]] || ESPERADOS+=(omniflow-redis omniflow-engine)
  [[ "$MODO" != "docker" || "$(env_get "$OMNIFLOW_ENV" COMPOSE_PROFILES)" != *https* ]] || ESPERADOS+=(omniflow-caddy)
  [[ "$EVO_LIGADA" != "true" ]] || ESPERADOS+=("$(evo_container)-postgres" "$(evo_container)")
  for c in "${ESPERADOS[@]}"; do
    est="$(saude_conteiner "$c")"
    reinicios="$(docker inspect --format '{{.RestartCount}}' "$c" 2>/dev/null || echo 0)"
    case "$est" in
      healthy|running) item ok "$c" "${est}$( (( reinicios > 0 )) && echo " · ${reinicios} reinício(s)")" ;;
      starting) item alerta "$c" "iniciando" "" "Espere alguns minutos e rode o diagnóstico de novo." ;;
      ausente) item falha "$c" "não existe" "Instalação incompleta ou contêiner removido." "$(sudo_txt)bash ${ROOT}/instalar.sh (recria sem apagar volumes)" ;;
      *) linha="$(causa_da_falha "$c")"
         item falha "$c" "${est} · ${reinicios} reinício(s)" "${linha%%|*}" "${linha#*|}" ;;
    esac
  done

  secao "5. Imagens"
  for c in "${ESPERADOS[@]}"; do
    img="$(docker inspect --format '{{.Config.Image}}' "$c" 2>/dev/null || true)"
    [[ -n "$img" ]] || continue
    if docker image inspect "$img" >/dev/null 2>&1; then item ok "Imagem de $c" "$img"
    else item alerta "Imagem de $c" "$img não está mais no Docker" "Imagem removida (docker image prune?)." "$(sudo_txt)bash ${ROOT}/instalar.sh (baixa ou monta de novo)"; fi
  done
  if [[ "$MODO" == "docker" ]]; then
    rev="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' omniflow/app:local 2>/dev/null || true)"
    cod="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || cat "$ROOT/COMMIT" 2>/dev/null || true)"
    if [[ -n "$rev" && -n "$cod" && "$rev" != "$cod" ]]; then
      item alerta "Imagem x código" "imagem do commit ${rev:0:7}, código ${cod:0:7}" "O código foi trocado sem montar a imagem." "$(sudo_txt)bash ${ROOT}/instalar.sh --atualizar"
    elif [[ -n "$rev" ]]; then item ok "Imagem x código" "a imagem é do código atual (${rev:0:7})"; fi
  fi

  secao "6. Volumes, redes e arquivos montados"
  if [[ "$MODO" == "docker" ]]; then
    for v in omniflow_omniflow-mysql omniflow_omniflow-storage; do
      docker volume inspect "$v" >/dev/null 2>&1 && item ok "Volume $v" "existe" || item falha "Volume $v" "não existe" "Volume removido ou instalação nunca concluída." "Rode o instalador (cria o volume). Se havia dados, restaure um backup (docs/instalacao/backup-e-restauracao.md)."
    done
  fi
  if [[ "$EVO_LIGADA" == "true" ]]; then
    vpg="$(env_get "$EVO_ENV" EVOLUTION_GO_VOLUME_POSTGRES)"
    if [[ -n "$vpg" ]]; then
      docker volume inspect "omniflow_${vpg}" >/dev/null 2>&1 || docker volume inspect "$vpg" >/dev/null 2>&1 \
        && item ok "Volume do PostgreSQL da Evolution Go" "$vpg" || item alerta "Volume do PostgreSQL da Evolution Go" "$vpg ainda não existe"
    else
      dd="$(evo_data_dir)"
      if [[ -d "$dd/postgres" ]]; then
        p="$(stat -c '%a' "$dd/postgres" 2>/dev/null || echo '?')"
        item ok "Pasta de dados da Evolution Go" "${dd} (postgres ${p})"
      else item alerta "Pasta de dados da Evolution Go" "${dd}/postgres não existe" "" "Rode o instalador (cria as pastas)."; fi
    fi
  fi
  rede="$(env_get "$EVO_ENV" OMNIFLOW_NETWORK)"; rede="${rede:-omniflow}"
  if docker network inspect "$rede" >/dev/null 2>&1; then
    fora=()
    for c in "${ESPERADOS[@]}"; do
      [[ "$(saude_conteiner "$c")" != "ausente" ]] || continue
      docker inspect --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$c" 2>/dev/null | tr ' ' '\n' | grep -qx "$rede" || fora+=("$c")
    done
    if (( ${#fora[@]} == 0 )); then item ok "Rede ${rede}" "todos os contêineres ligados"
    else item falha "Rede ${rede}" "fora da rede: ${fora[*]}" "Contêiner criado por outro projeto ou rede recriada." "$(sudo_txt)bash ${ROOT}/instalar.sh (recria os contêineres na rede certa)"; fi
  else
    item falha "Rede ${rede}" "não existe" "" "$(sudo_txt)bash ${ROOT}/instalar.sh"
  fi
  montagens_ruins=0
  for c in "${ESPERADOS[@]}"; do
    while IFS='|' read -r tipo origem destino; do
      [[ "$tipo" == "bind" && -n "$origem" ]] || continue
      if [[ ! -e "$origem" ]]; then
        item falha "Montagem em $c" "${origem} não existe" "O arquivo de origem foi apagado ou a pasta do sistema foi movida." "Rode o instalador na pasta da instalação."
        montagens_ruins=$((montagens_ruins + 1))
      elif [[ -d "$origem" && "$destino" == *.env || -d "$origem" && "$destino" == *.sh ]]; then
        item falha "Montagem em $c" "${origem} é uma PASTA (deveria ser arquivo)" "O Docker criou a pasta quando o arquivo não existia." "Rode o instalador: ele guarda a pasta e recria o arquivo, sem apagar dados."
        montagens_ruins=$((montagens_ruins + 1))
      fi
    done < <(docker inspect --format '{{range .Mounts}}{{.Type}}|{{.Source}}|{{.Destination}}{{"\n"}}{{end}}' "$c" 2>/dev/null)
  done
  (( montagens_ruins > 0 )) || item ok "Arquivos montados (bind mounts)" "todos existem e têm o tipo certo"
fi

# -----------------------------------------------------------------------------
secao "7. Bancos de dados"
if [[ "$MODO" == "docker" && "$DOCKER_OK" == "1" ]]; then
  if [[ "$(saude_conteiner omniflow-mysql)" =~ ^(healthy|running)$ ]]; then
    mysql_testar_senha "$(env_get "$OMNIFLOW_ENV" DB_USERNAME | grep . || echo omniflow)" "$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)"; r=$?
    case "$r" in
      0) item ok "MySQL" "aceita a senha do .env" ;;
      1) item falha "MySQL" "recusa a senha do .env" "O volume omniflow-mysql é de uma instalação anterior, criada com outra senha." "Rode o instalador: ele sincroniza as senhas com o banco existente, sem apagar dados." ;;
      *) item alerta "MySQL" "não deu para testar a conexão" ;;
    esac
  else item falha "MySQL" "contêiner parado" "" "$(sudo_txt)bash ${ROOT}/instalar.sh"; fi
elif [[ "$MODO" == "vps" || "$MODO" == "hospedagem" ]]; then
  if command -v php >/dev/null 2>&1 && OMNI_DB_PASS="$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)" php -r '
      try { new PDO("mysql:host=".$argv[1].";port=".$argv[2].";dbname=".$argv[3], $argv[4], getenv("OMNI_DB_PASS"), [PDO::ATTR_TIMEOUT => 5]); }
      catch (Throwable $e) { fwrite(STDERR, $e->getMessage()); exit(1); }' \
      "$(env_get "$OMNIFLOW_ENV" DB_HOST | grep . || echo 127.0.0.1)" "$(env_get "$OMNIFLOW_ENV" DB_PORT | grep . || echo 3306)" \
      "$(env_get "$OMNIFLOW_ENV" DB_DATABASE)" "$(env_get "$OMNIFLOW_ENV" DB_USERNAME)" 2>/tmp/omniflow-diag-db.$$ \
      < /dev/null; then
    item ok "MySQL/MariaDB" "conectado com o usuário do .env"
  else
    msg="$(redigir </tmp/omniflow-diag-db.$$ 2>/dev/null | head -c 200)"
    case "$msg" in
      *"Access denied"*) item falha "MySQL/MariaDB" "senha recusada" "DB_PASSWORD do .env diferente da senha do usuário no banco." "$(sudo_txt)bash ${ROOT}/instalar.sh (no modo vps recria o usuário com a senha do .env)" ;;
      *) item falha "MySQL/MariaDB" "sem conexão" "${msg:-banco parado}" "sudo systemctl status mariadb" ;;
    esac
  fi
  rm -f /tmp/omniflow-diag-db.$$
fi
if [[ "$EVO_LIGADA" == "true" && "$DOCKER_OK" == "1" ]]; then
  pg="$(evo_container)-postgres"
  if [[ "$(saude_conteiner "$pg")" =~ ^(healthy|running)$ ]]; then
    evo_pg_testar_senha "$pg" "$(env_get "$EVO_ENV" POSTGRES_USER | grep . || echo evolution)" "$(env_get "$EVO_ENV" POSTGRES_PASSWORD)"; r=$?
    case "$r" in
      0) item ok "PostgreSQL da Evolution Go" "aceita a senha do .env" ;;
      1) item falha "PostgreSQL da Evolution Go" "recusa a senha (erro 28P01)" "O volume do PostgreSQL é de uma instalação anterior, criada com outra senha." "$(sudo_txt)bash ${ROOT}/scripts/evolution-go.sh sincronizar-senha  (ou rode o instalador; nada é apagado)" ;;
      *) item alerta "PostgreSQL da Evolution Go" "não deu para testar a conexão" ;;
    esac
  else item falha "PostgreSQL da Evolution Go" "contêiner parado" "$(causa_da_falha "$pg" | cut -d'|' -f1)" "$(sudo_txt)bash ${ROOT}/scripts/evolution-go.sh start"; fi
fi

# -----------------------------------------------------------------------------
if [[ "$EVO_LIGADA" == "true" ]]; then
  secao "8. Evolution Go"
  if [[ "$DOCKER_OK" == "1" ]]; then
    est="$(evo_estado)"
    case "$est" in
      saudavel) item ok "Estado" "$(evo_estado_texto "$est")" ;;
      licenca-pendente) item alerta "Estado" "$(evo_estado_texto "$est")" "A API funciona e espera a ativação da licença da Evolution Foundation." "Abra ${APP_URL}/admin/evolution-go › Ativar licença." ;;
      iniciada) item alerta "Estado" "$(evo_estado_texto "$est")" "" "Espere 1 a 2 minutos e rode o diagnóstico de novo." ;;
      falha-postgres) item falha "Estado" "$(evo_estado_texto "$est")" "A Evolution Go não entra no PostgreSQL dela." "$(sudo_txt)bash ${ROOT}/scripts/evolution-go.sh sincronizar-senha" ;;
      *) item falha "Estado" "$(evo_estado_texto "$est")" "$(causa_da_falha "$(evo_container)" | cut -d'|' -f1)" "$(sudo_txt)bash ${ROOT}/scripts/evolution-go.sh logs" ;;
    esac
    if [[ "$est" == "saudavel" || "$est" == "licenca-pendente" ]]; then
      codigo="$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$(evo_local_url)/manager/login" 2>/dev/null || true)"
      [[ "$codigo" =~ ^(200|301|302|304)$ ]] && item ok "Painel (Manager)" "$(evo_local_url)/manager" || item alerta "Painel (Manager)" "respondeu ${codigo:-nada}"
      if [[ "$MODO" == "docker" ]]; then
        docker exec omniflow-app curl -fsS --max-time 8 -o /dev/null http://evolution-go:4000/server/ok 2>/dev/null \
          && item ok "OmniFlow → Evolution Go" "http://evolution-go:4000 pela rede interna" \
          || item falha "OmniFlow → Evolution Go" "sem resposta pela rede interna" "Contêineres em redes diferentes." "$(sudo_txt)bash ${ROOT}/instalar.sh"
        docker exec "$(evo_container)" wget -q -O /dev/null -T 8 http://omniflow/up 2>/dev/null \
          && item ok "Evolution Go → OmniFlow (webhooks)" "http://omniflow pela rede interna" \
          || item alerta "Evolution Go → OmniFlow (webhooks)" "sem resposta" "O OmniFlow está parado ou fora da rede omniflow." "Confira o item omniflow-app acima."
      else
        curl -fsS --max-time 8 -o /dev/null "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_URL | grep . || evo_local_url)/server/ok" 2>/dev/null \
          && item ok "OmniFlow → Evolution Go" "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_URL)" || item falha "OmniFlow → Evolution Go" "sem resposta" "" "Confira EVOLUTION_GO_URL no .env."
      fi
    fi
    evo_dom="$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN)"
    if [[ -n "$evo_dom" ]]; then
      curl -fsS --max-time 10 -o /dev/null "https://${evo_dom}/server/ok" 2>/dev/null && item ok "Endereço público" "https://${evo_dom}" \
        || item alerta "Endereço público" "https://${evo_dom} sem resposta" "O DNS do subdomínio ainda não aponta para o servidor ou o certificado não saiu." "Sistema › Domínios e SSL › Salvar"
    fi
  fi
fi

# -----------------------------------------------------------------------------
secao "9. Aplicação (Laravel), fila e agendador"
if [[ -n "$APP_URL" ]]; then
  # Responde pelo endereço configurado? Se não, tenta localmente (o endereço público de um servidor na
  # nuvem muitas vezes não é acessível de dentro dele mesmo): aí o site está no ar, só não por fora.
  app_host="${APP_URL#*://}"; app_host="${app_host%%/*}"
  porta_app="$(env_get "$OMNIFLOW_ENV" APP_PORT | grep . || echo 80)"
  if curl -fsS --max-time 10 -o /dev/null "${APP_URL}/up" 2>/dev/null; then item ok "Site" "${APP_URL}/up responde"
  elif curl -fsS --max-time 8 -o /dev/null -H "Host: ${app_host}" "http://127.0.0.1:${porta_app}/up" 2>/dev/null; then
    item alerta "Site" "responde no servidor (127.0.0.1:${porta_app}), mas não em ${APP_URL}" \
      "O endereço configurado não é alcançável deste servidor: DNS, firewall, HTTPS ou endereço público que só funciona de fora." \
      "Abra ${APP_URL} do seu computador. Se não abrir, confira o domínio (Sistema › Domínios e SSL) e as portas 80/443 no provedor."
  elif [[ "$MODO" == "docker" && "$DOCKER_OK" == "1" ]] && docker exec omniflow-app curl -fsS --max-time 8 -o /dev/null http://127.0.0.1/up 2>/dev/null; then
    item alerta "Site" "funciona dentro do contêiner, mas não em ${APP_URL}" "DNS, firewall ou HTTPS ainda não prontos." "Confira o domínio (Sistema › Domínios e SSL) e as portas 80/443 no provedor."
  else item falha "Site" "${APP_URL}/up sem resposta" "" "Veja os itens de contêineres e bancos acima."; fi
fi
if [[ "$MODO" == "docker" && "$DOCKER_OK" != "1" ]]; then
  item interv "Comandos do sistema" "sem acesso ao Docker" "" "Rode o diagnóstico com sudo."
elif run_artisan omniflow:admin --check >/dev/null 2>&1; then
  item ok "Banco e super administrador" "conectado e cadastrado"
  pend="$(run_artisan migrate:status --pending 2>/dev/null | grep -c 'Pending' || true)"
  (( ${pend:-0} == 0 )) && item ok "Migrações" "todas aplicadas" || item alerta "Migrações" "${pend} pendente(s)" "Código novo sem as migrações aplicadas." "$(sudo_txt)bash ${ROOT}/instalar.sh --atualizar"
  filas="$(run_artisan tinker --execute="echo DB::table('jobs')->count().' '.DB::table('failed_jobs')->count();" 2>/dev/null | tail -n 1 || true)"
  if [[ "$filas" =~ ^[0-9]+\ [0-9]+$ ]]; then
    read -r f_pend f_falhas <<<"$filas"
    if (( f_pend > 500 )); then item alerta "Fila" "${f_pend} trabalho(s) esperando, ${f_falhas} com falha" "A fila não está dando conta ou o worker está parado." "Confira o worker abaixo."
    else item ok "Fila" "${f_pend} esperando, ${f_falhas} com falha"; fi
  fi
  [[ "$(env_get "$OMNIFLOW_ENV" APP_DEBUG)" != "true" ]] || item alerta "Modo de depuração" "APP_DEBUG=true" "Mostra detalhes internos nas telas de erro." "Troque para APP_DEBUG=false no .env."
else
  item falha "Banco e super administrador" "sem conexão ou sem super administrador" "Banco parado, senha divergente ou instalação incompleta." "Veja a seção 7 e rode o instalador."
fi
if [[ "$MODO" == "docker" && "$DOCKER_OK" == "1" ]]; then
  for c in omniflow-worker omniflow-scheduler; do
    [[ "$(docker inspect --format '{{.State.Running}}' "$c" 2>/dev/null)" == "true" ]] && item ok "${c#omniflow-}" "rodando" \
      || item falha "${c#omniflow-}" "parado" "$(causa_da_falha "$c" | cut -d'|' -f1)" "docker compose up -d ${c#omniflow-} (na pasta ${ROOT})"
  done
  erros="$(docker logs --tail 300 omniflow-app 2>&1 | grep -ciE 'error|exception|fatal' || true)"
  if docker logs --tail 300 omniflow-app 2>&1 | grep -q 'Pronto. Servindo'; then
    (( ${erros:-0} == 0 )) && item ok "Registro de inicialização" "sem erros" \
      || item alerta "Registro de inicialização" "${erros} linha(s) com erro nas últimas 300" "" "docker logs --tail 80 omniflow-app"
  else
    item alerta "Registro de inicialização" "a aplicação ainda não terminou de iniciar" "" "docker logs --tail 80 omniflow-app"
  fi
elif [[ "$MODO" == "vps" ]]; then
  systemctl is-active --quiet omniflow-worker 2>/dev/null && item ok "Fila (omniflow-worker)" "rodando" || item falha "Fila (omniflow-worker)" "parada" "" "sudo systemctl restart omniflow-worker"
  [[ -f /etc/cron.d/omniflow ]] && item ok "Agendador" "/etc/cron.d/omniflow" || item falha "Agendador" "sem cron" "" "$(sudo_txt)bash ${ROOT}/instalar.sh"
  systemctl is-active --quiet nginx 2>/dev/null && item ok "Nginx" "rodando" || item falha "Nginx" "parado" "" "sudo nginx -t && sudo systemctl restart nginx"
  if [[ "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED)" == "true" ]]; then
    systemctl is-active --quiet omniflow-engine 2>/dev/null && item ok "Motor em Go (omniflow-engine)" "rodando" \
      || item falha "Motor em Go (omniflow-engine)" "parado" "Sem ele a tela volta à consulta periódica." "sudo bash ${ROOT}/scripts/motor.sh status"
    systemctl is-active --quiet redis-server 2>/dev/null && item ok "Redis" "rodando" || item falha "Redis" "parado" "" "sudo systemctl restart redis-server"
  fi
elif [[ "$MODO" == "hospedagem" ]]; then
  crontab -l 2>/dev/null | grep -q 'artisan schedule:run' && item ok "Agendador" "no cron da conta" || item alerta "Agendador" "sem cron" "" "Painel › Trabalhos Cron: * * * * * cd ${ROOT} && php artisan schedule:run"
fi

# -----------------------------------------------------------------------------
secao "10. Portas, disco e HTTPS"
if [[ "$MODO" == "docker" ]]; then
  portas=("$(env_get "$OMNIFLOW_ENV" APP_PORT | grep . || echo 80)")
  [[ "$(env_get "$OMNIFLOW_ENV" COMPOSE_PROFILES)" != *https* ]] || portas=(80 443)
  for p in "${portas[@]}"; do
    dono="$(dono_da_porta "$p")"
    if [[ "$dono" == *omniflow* ]]; then item ok "Porta $p" "$dono"
    elif [[ -n "$dono" ]]; then item falha "Porta $p" "ocupada por ${dono}" "Outro programa usa a porta do OmniFlow." "Desligue-o ou reinstale com --porta OUTRA."
    elif port_in_use "$p"; then item alerta "Porta $p" "ocupada por um programa não identificado"
    else item falha "Porta $p" "ninguém escutando" "O contêiner do OmniFlow (ou do Caddy) não está publicado." "docker compose up -d (na pasta ${ROOT})"; fi
  done
fi
if [[ "$EVO_LIGADA" == "true" ]]; then
  dono="$(dono_da_porta "$(evo_port)")"
  [[ -z "$dono" || "$dono" == *evolution* ]] && item ok "Porta $(evo_port) (Evolution Go)" "${dono:-livre}" || item falha "Porta $(evo_port) (Evolution Go)" "ocupada por ${dono}"
fi
livre="$(disco_livre_mb "$ROOT")"
if (( ${livre:-0} < 1024 )); then item falha "Disco" "${livre} MB livres" "Disco quase cheio: bancos e envios param." "Libere espaço (docker system df; apague backups antigos em storage/app/backups)."
elif (( livre < 3072 )); then item alerta "Disco" "${livre} MB livres"
else item ok "Disco" "${livre} MB livres"; fi
mem="$(memoria_mb)"
(( mem == 0 || mem >= 1800 )) && item ok "Memória" "${mem} MB" || item alerta "Memória" "${mem} MB (recomendado 2 GB ou mais)"
if [[ "$APP_URL" == https://* ]]; then
  host="${APP_URL#https://}"; host="${host%%/*}"
  fim="$(echo | openssl s_client -servername "$host" -connect "${host}:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2 || true)"
  [[ -n "$fim" ]] && item ok "Certificado HTTPS" "válido até ${fim}" || item falha "Certificado HTTPS" "não encontrado para ${host}" "DNS sem apontar para o servidor ou portas 80/443 fechadas." "Sistema › Domínios e SSL › Salvar"
fi

# -----------------------------------------------------------------------------
if [[ -n "$RELATORIO" ]]; then
  secao "Configuração (sem segredos: só valores que não são senhas)"
  for f in "$OMNIFLOW_ENV" "$EVO_ENV"; do
    [[ -f "$f" ]] || continue
    echo "  ${f#"${ROOT}"/}:"
    grep -E '^[A-Z0-9_]+=' "$f" | while IFS='=' read -r k v; do
      case "$k" in
        APP_URL|APP_ENV|APP_DEBUG|APP_PORT|APP_BIND|OMNIFLOW_INSTALL_MODE|OMNIFLOW_LOCAL|OMNIFLOW_TAG|OMNIFLOW_UPDATE_BRANCH|COMPOSE_PROFILES|DB_HOST|DB_PORT|DB_DATABASE|DB_USERNAME|QUEUE_CONNECTION|EVOLUTION_GO_ENABLED|EVOLUTION_GO_URL|EVOLUTION_GO_DOMAIN|EVOLUTION_GO_PUBLIC_URL|EVOLUTION_GO_VERSION|EVOLUTION_GO_SOURCE|EVOLUTION_GO_BIND|EVOLUTION_GO_PORT|EVOLUTION_GO_CONTAINER|EVOLUTION_GO_DATA_DIR|EVOLUTION_GO_VOLUME_*|POSTGRES_USER|EVOGO_*_DB|TZ)
          echo "    ${k}=${v}" ;;
        *) [[ -n "$v" ]] && echo "    ${k}=(definido)" || echo "    ${k}=(vazio)" ;;
      esac
    done
  done
fi

printf '\n%sResumo:%s %s aprovado(s) · %s alerta(s) · %s falha(s) · %s requer(em) intervenção\n' "$C_BOLD" "$C_RESET" "$N_OK" "$N_ALERTA" "$N_FALHA" "$N_INTERV"
if (( N_FALHA + N_INTERV == 0 )); then
  (( N_ALERTA == 0 )) && echo "  Tudo certo." || echo "  Funcionando, com pontos de atenção (veja os ALERTAS acima)."
else
  echo "  Siga a \"Solução segura\" de cada item acima, na ordem. Nenhuma delas apaga dados."
  echo "  Guia: docs/instalacao/diagnostico.md · Erros comuns: docs/instalacao/problemas-comuns.md"
fi
[[ -z "$RELATORIO" ]] || echo "  Relatório para o suporte (sem senhas, tokens nem chaves): ${RELATORIO}"
(( N_FALHA + N_INTERV == 0 ))
