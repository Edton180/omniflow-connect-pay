#!/usr/bin/env bash
# =============================================================================
# OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.
#
# Funções do instalador, da atualização, do diagnóstico e da desinstalação:
#   - arquivos de configuração (.env que virou pasta, permissões, recuperação de credenciais)
#   - localização da instalação real (git ou pacote, pasta, arquivo Compose)
#   - situação da pasta (primeira instalação, reinstalação, interrompida, volumes antigos...)
#   - subida em ordem dos contêineres, com tempo limite, novas tentativas e explicação da falha
#   - sincronização das senhas do MySQL e do PostgreSQL com os volumes que já existem
#   - registro (log) sem segredos e relatório da instalação
# Carregado depois de scripts/lib/evolution-go-common.sh (ok, warn, fail, env_get, env_set, compose).
# Nada aqui apaga volumes, bancos ou arquivos .env.
# =============================================================================

# Tempo limite (segundos) e novas tentativas: podem ser trocados por variável de ambiente
OMNIFLOW_TEMPO_LIMITE="${OMNIFLOW_TEMPO_LIMITE:-600}"   # aplicação (migrações na 1ª vez)
OMNIFLOW_TEMPO_BANCO="${OMNIFLOW_TEMPO_BANCO:-180}"     # MySQL e PostgreSQL
OMNIFLOW_TEMPO_EVOLUTION="${OMNIFLOW_TEMPO_EVOLUTION:-240}"
OMNIFLOW_TENTATIVAS="${OMNIFLOW_TENTATIVAS:-2}"

# Projetos do Docker Compose que pertencem ao OmniFlow (desinstalação e diagnóstico só mexem neles)
# shellcheck disable=SC2034 # usado por scripts/desinstalar.sh e scripts/diagnostico.sh
OMNIFLOW_PROJETOS=(omniflow omniflow-evolution-go omniflow-whatsapp-bob)

agora() { date '+%Y%m%d-%H%M%S'; }

# -----------------------------------------------------------------------------
# Mensagens de erro explicadas (sem erro bruto do Bash, do Docker ou do PostgreSQL)
# -----------------------------------------------------------------------------
# erro_explicado "O que falhou" "Causa identificada" "Ação recomendada" [preservado=1]
erro_explicado() {
  local titulo="$1" causa="$2" acao="$3" preservado="${4:-1}"
  {
    printf '\n%sERRO: %s%s\n\n' "${C_RED}" "$titulo" "${C_RESET}"
    printf '  Causa identificada: %s\n\n' "$causa"
    printf '  Ação recomendada: %s\n\n' "$acao"
    [[ "$preservado" != "1" ]] || printf '  Os dados existentes foram preservados.\n\n'
    printf '  Consulte o relatório de diagnóstico para obter mais informações:\n'
    printf '    %sbash %s/instalar.sh --diagnostico --relatorio\n\n' "$([[ "$(id -u)" == 0 ]] && echo 'sudo ' || true)" "${OMNIFLOW_ROOT}"
  } >&2
}

# -----------------------------------------------------------------------------
# Registro (log) da instalação, sem senhas, tokens nem chaves
# -----------------------------------------------------------------------------
# Esconde segredos de um texto (entrada padrão). Usado no log e no relatório de diagnóstico.
SED_SEM_BUFFER=""
sed -u -n '' </dev/null >/dev/null 2>&1 && SED_SEM_BUFFER="-u" # GNU sed; o do macOS não tem -u
redigir() {
  sed ${SED_SEM_BUFFER:+"$SED_SEM_BUFFER"} -E \
    -e 's#(x-access-token:)[^@[:space:]]+@#\1***@#g' \
    -e 's#(github_pat_|ghp_|gho_|ghs_)[A-Za-z0-9_]+#\1***#g' \
    -e 's#(Bearer|Authorization:|token) [A-Za-z0-9._~+/=-]{8,}#\1 ***#g' \
    -e 's#((PASSWORD|PASSWD|SENHA|SECRET|TOKEN|API_KEY|APP_KEY|ACCESS_KEY|PRIVATE_KEY|_KEY)[A-Za-z0-9_]*[=:][[:space:]]*)("[^"]*"|[^[:space:]]+)#\1***#g' \
    -e 's#(postgres(ql)?://[^:/@[:space:]]+:)[^@[:space:]]+@#\1***@#g' \
    -e 's#(mysql://[^:/@[:space:]]+:)[^@[:space:]]+@#\1***@#g' \
    -e 's#^([[:space:]]*(Senha|Chave da Evolution|Chave)[^:]*[ .]{2,}).*#\1***#' \
    -e 's#^([[:space:]]*(Senha|Chave|Token)[^:]*:[[:space:]]*).+#\1***#' \
    -e 's#(base64:)[A-Za-z0-9+/=]{16,}#\1***#g'
}

# iniciar_registro NOME -> grava tudo o que aparece na tela em storage/logs/instalador/NOME-DATA.log (sem segredos)
iniciar_registro() {
  [[ -z "${OMNIFLOW_REGISTRO:-}" ]] || return 0 # já está gravando (o instalador se reabre em alguns casos)
  local dir="${OMNIFLOW_ROOT}/storage/logs/instalador"
  mkdir -p "$dir" 2>/dev/null || dir="${TMPDIR:-/tmp}"
  OMNIFLOW_REGISTRO="${dir}/${1:-instalador}-$(agora).log"
  if ! : >"$OMNIFLOW_REGISTRO" 2>/dev/null; then OMNIFLOW_REGISTRO=""; return 0; fi
  chmod 600 "$OMNIFLOW_REGISTRO" 2>/dev/null || true
  export OMNIFLOW_REGISTRO
  exec > >(tee >(redigir >>"$OMNIFLOW_REGISTRO")) 2> >(tee >(redigir >>"$OMNIFLOW_REGISTRO") >&2)
}

# -----------------------------------------------------------------------------
# Relatório da instalação (etapas e resultado, sem segredos)
# -----------------------------------------------------------------------------
RELATORIO_ETAPAS=()
relatorio_etapa() { RELATORIO_ETAPAS+=("$(date '+%H:%M:%S') [$1] $2"); } # relatorio_etapa OK|ALERTA|FALHA "texto"

# gravar_relatorio RESULTADO -> storage/logs/instalador/relatorio-*.txt e ultimo-resultado.txt
gravar_relatorio() {
  local resultado="$1" dir="${OMNIFLOW_ROOT}/storage/logs/instalador" arq e
  mkdir -p "$dir" 2>/dev/null || return 0
  arq="${dir}/relatorio-$(agora).txt"
  {
    echo "OmniFlow · relatório do instalador ($(date '+%d/%m/%Y %H:%M'))"
    echo "Resultado: ${resultado}"
    echo "Pasta: ${OMNIFLOW_ROOT}"
    echo "Modo: $(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE)"
    echo "Código: $(cat "${OMNIFLOW_ROOT}/COMMIT" 2>/dev/null | cut -c1-12) · versão $(grep -o "'version' => '[0-9.]*'" "${OMNIFLOW_ROOT}/config/app.php" 2>/dev/null | grep -o '[0-9][0-9.]*' || echo '?')"
    echo "Sistema: $(uname -srm)"
    command -v docker >/dev/null 2>&1 && echo "Docker: $(docker version --format '{{.Server.Version}}' 2>/dev/null || echo 'sem acesso') · Compose $(docker compose version --short 2>/dev/null || echo '?')"
    echo "Registro completo: ${OMNIFLOW_REGISTRO:-não gravado}"
    echo
    echo "Etapas:"
    for e in "${RELATORIO_ETAPAS[@]+"${RELATORIO_ETAPAS[@]}"}"; do echo "  $e"; done
  } | redigir >"$arq" 2>/dev/null || return 0
  chmod 600 "$arq" 2>/dev/null || true
  printf '%s\n' "$resultado" >"${dir}/ultimo-resultado.txt" 2>/dev/null || true
  # shellcheck disable=SC2034 # lido pelo instalar.sh no resumo
  RELATORIO_ARQUIVO="$arq"
}

# -----------------------------------------------------------------------------
# Marcador de instalação em andamento (para reconhecer uma instalação interrompida)
# -----------------------------------------------------------------------------
MARCADOR_INSTALACAO="${OMNIFLOW_ROOT}/storage/app/instalacao-em-andamento"
marcar_em_andamento() { mkdir -p "$(dirname "$MARCADOR_INSTALACAO")" 2>/dev/null && printf '%s\n%s\n' "$(date '+%F %T')" "$1" >"$MARCADOR_INSTALACAO" 2>/dev/null || true; }
etapa_interrompida() { [[ -f "$MARCADOR_INSTALACAO" ]] && sed -n 2p "$MARCADOR_INSTALACAO"; return 0; }
limpar_marcador() { rm -f "$MARCADOR_INSTALACAO" 2>/dev/null || true; }

# -----------------------------------------------------------------------------
# Cópias de segurança de arquivos de configuração (antes de qualquer alteração)
# -----------------------------------------------------------------------------
pasta_backups() { # pasta das cópias do instalador (fora do Git, só o dono lê)
  local d="${OMNIFLOW_BACKUP_DIR:-${OMNIFLOW_ROOT}/storage/app/backups/instalador}"
  mkdir -p "$d" 2>/dev/null && chmod 700 "$d" 2>/dev/null
  printf '%s' "$d"
}

# guardar_copia CAMINHO -> copia arquivo ou pasta para a pasta de backups e imprime onde ficou
guardar_copia() {
  local origem="$1" destino
  [[ -e "$origem" || -L "$origem" ]] || return 0
  destino="$(pasta_backups)/$(echo "${origem#"${OMNIFLOW_ROOT}"/}" | tr '/' '_')-$(agora)"
  cp -a "$origem" "$destino" 2>/dev/null || return 1
  printf '%s' "$destino"
}

# -----------------------------------------------------------------------------
# Arquivos de configuração: arquivo é arquivo, pasta é pasta
# -----------------------------------------------------------------------------
# tipo_caminho CAMINHO -> arquivo | pasta | link-quebrado | ausente | outro
tipo_caminho() {
  local p="$1"
  if [[ -L "$p" && ! -e "$p" ]]; then echo link-quebrado
  elif [[ -f "$p" ]]; then echo arquivo
  elif [[ -d "$p" ]]; then echo pasta
  elif [[ -e "$p" ]]; then echo outro
  else echo ausente
  fi
}

# Uma pasta no lugar de um .env foi criada pelo Docker: um contêiner com o .env montado foi
# (re)iniciado quando o arquivo não existia (pasta do sistema apagada, movida ou baixada de novo).
# A pasta é guardada (nunca apagada) e um .env válido que estiver dentro dela é aproveitado.
# corrigir_env_pasta CAMINHO -> 0 corrigido (o arquivo pode ter sido recuperado de dentro da pasta)
corrigir_env_pasta() {
  local p="$1" guardada candidato
  guardada="${p}.pasta-criada-pelo-docker-$(agora)"
  mv "$p" "$guardada" || return 1
  warn "${p#"${OMNIFLOW_ROOT}"/} era uma PASTA, não um arquivo (o Docker cria a pasta quando um contêiner"
  warn "  sobe sem o arquivo existir). A pasta foi guardada em ${guardada#"${OMNIFLOW_ROOT}"/} (nada foi apagado)."
  # Um .env de verdade dentro da pasta (cópia de uma tentativa anterior): aproveita
  for candidato in "$guardada/.env" "$guardada"/*.env "$guardada/.env.example"; do
    [[ -f "$candidato" ]] || continue
    if grep -qE '^[A-Z0-9_]+=' "$candidato" 2>/dev/null; then
      cp "$candidato" "$p" && ok "Configuração aproveitada de dentro da pasta (${candidato##*/})" && return 0
    fi
  done
  return 0
}

# preparar_arquivo_config CAMINHO MODELO -> garante um arquivo regular, legível e gravável
#   0 = arquivo pronto (já existia ou foi recuperado) · 10 = criado agora a partir do modelo
preparar_arquivo_config() {
  local p="$1" modelo="$2" rotulo
  rotulo="${p#"${OMNIFLOW_ROOT}"/}"
  case "$(tipo_caminho "$p")" in
    arquivo) ;;
    pasta) corrigir_env_pasta "$p" || { erro_explicado "Não foi possível corrigir ${rotulo}." \
        "Existe uma pasta no lugar do arquivo e ela não pôde ser renomeada (permissão negada)." \
        "Rode o mesmo comando com sudo ou mude o dono da pasta do sistema para o seu usuário."; return 1; } ;;
    link-quebrado)
      local alvo; alvo="$(readlink "$p")"
      mv "$p" "${p}.link-quebrado-$(agora)" || return 1
      warn "${rotulo} apontava para ${alvo}, que não existe. O link foi guardado e um arquivo novo será criado." ;;
    outro)
      erro_explicado "${rotulo} não é um arquivo comum." "O caminho existe mas é de outro tipo (soquete, dispositivo...)." \
        "Renomeie-o (mv ${p} ${p}.antigo) e rode o instalador de novo."
      return 1 ;;
  esac
  local criado=0
  if [[ ! -f "$p" ]]; then
    [[ -f "$modelo" ]] || { erro_explicado "Falta o modelo ${modelo#"${OMNIFLOW_ROOT}"/}." \
      "A pasta do sistema está incompleta (código baixado pela metade ou pasta errada)." \
      "Rode o instalador a partir da pasta completa do OmniFlow (veja o diagnóstico)."; return 1; }
    cp "$modelo" "$p" || return 1
    criado=1
  fi
  if [[ ! -r "$p" || ! -w "$p" ]]; then
    if [[ "$(id -u)" == "0" ]]; then chmod u+rw "$p"
    else
      erro_explicado "Sem permissão para ler ou gravar ${rotulo}." \
        "O arquivo pertence a $(stat -c '%U' "$p" 2>/dev/null || echo 'outro usuário') e o seu usuário é $(id -un)." \
        "Rode: sudo chown $(id -un) ${p}  e depois o mesmo comando de novo."
      return 1
    fi
  fi
  [[ "$criado" == "0" ]] || return 10
  return 0
}

# Arquivos e pastas montados nos contêineres: confere o tipo antes de subir (arquivo é arquivo, pasta é pasta)
# conferir_montagens -> imprime problemas; 0 se tudo certo
conferir_montagens() {
  local problemas=0 item caminho tipo esperado
  for item in \
    "arquivo:.env" \
    "arquivo:infra/evolution-go/.env" \
    "arquivo:infra/evolution-go/postgres/init-databases.sh" \
    "arquivo:docker-compose.yml" \
    "arquivo:infra/evolution-go/docker-compose.yml"; do
    esperado="${item%%:*}"; caminho="${OMNIFLOW_ROOT}/${item#*:}"
    tipo="$(tipo_caminho "$caminho")"
    if [[ "$tipo" != "$esperado" ]]; then
      warn "${item#*:}: esperado ${esperado}, encontrado ${tipo}"
      problemas=$((problemas + 1))
    fi
  done
  if [[ "$(env_get "$OMNIFLOW_ENV" COMPOSE_PROFILES)" == *https* ]]; then
    [[ "$(tipo_caminho "${OMNIFLOW_ROOT}/infra/caddy")" == pasta ]] || { warn "infra/caddy: esperado pasta"; problemas=$((problemas + 1)); }
    [[ "$(tipo_caminho "${OMNIFLOW_ROOT}/infra/caddy/Caddyfile")" == arquivo ]] || { warn "infra/caddy/Caddyfile: esperado arquivo"; problemas=$((problemas + 1)); }
  fi
  (( problemas == 0 ))
}

# -----------------------------------------------------------------------------
# Recuperação de credenciais de contêineres que já existem (pasta apagada e baixada de novo)
# -----------------------------------------------------------------------------
# env_do_conteiner CONTEINER VARIAVEL -> valor gravado no contêiner (vazio se não existir)
env_do_conteiner() {
  command -v docker >/dev/null 2>&1 || return 0
  { docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$1" 2>/dev/null || true; } \
    | sed -n "s/^$2=//p" | head -n 1
}

# recuperar_credenciais_docker -> preenche no .env o que estiver vazio com o que os contêineres usam.
# Evita a senha "nova" que o volume antigo do banco não aceita (erro 28P01 / Access denied).
recuperar_credenciais_docker() {
  command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 || return 0
  local recuperadas=0 var valor conteiner pg
  pg="$(evo_container)-postgres"
  # .env do OmniFlow: chave da aplicação (dados criptografados!) e senhas do MySQL
  for var in APP_KEY DB_PASSWORD DB_ROOT_PASSWORD DB_USERNAME DB_DATABASE OMNIFLOW_UPDATE_TOKEN; do
    [[ -z "$(env_get "$OMNIFLOW_ENV" "$var")" ]] || continue
    valor=""
    case "$var" in
      DB_PASSWORD)      valor="$(env_do_conteiner omniflow-mysql MYSQL_PASSWORD)" ;;
      DB_ROOT_PASSWORD) valor="$(env_do_conteiner omniflow-mysql MYSQL_ROOT_PASSWORD)" ;;
      DB_USERNAME)      valor="$(env_do_conteiner omniflow-mysql MYSQL_USER)" ;;
      DB_DATABASE)      valor="$(env_do_conteiner omniflow-mysql MYSQL_DATABASE)" ;;
    esac
    for conteiner in omniflow-app omniflow-worker omniflow-scheduler; do
      [[ -z "$valor" ]] || break
      valor="$(env_do_conteiner "$conteiner" "$var")"
    done
    if [[ -n "$valor" ]]; then env_set "$OMNIFLOW_ENV" "$var" "$valor"; recuperadas=$((recuperadas + 1)); fi
  done
  # .env da Evolution Go: senha do PostgreSQL e chave da API
  if [[ -f "$EVO_ENV" ]]; then
    if [[ -z "$(env_get "$EVO_ENV" POSTGRES_PASSWORD)" ]]; then
      valor="$(env_do_conteiner "$pg" POSTGRES_PASSWORD)"
      [[ -z "$valor" ]] || { env_set "$EVO_ENV" POSTGRES_PASSWORD "$valor"; recuperadas=$((recuperadas + 1)); }
    fi
    if [[ -z "$(env_get "$EVO_ENV" GLOBAL_API_KEY)" ]]; then
      valor="$(env_do_conteiner "$(evo_container)" GLOBAL_API_KEY)"
      [[ -n "$valor" ]] || valor="$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_API_KEY)"
      [[ -z "$valor" ]] || { env_set "$EVO_ENV" GLOBAL_API_KEY "$valor"; recuperadas=$((recuperadas + 1)); }
    fi
  fi
  (( recuperadas == 0 )) || ok "${recuperadas} credencial(is) recuperada(s) dos contêineres que já existiam (mesmas senhas dos bancos)"
}

# -----------------------------------------------------------------------------
# Instalação real: pasta, método (git ou pacote) e arquivo Compose
# -----------------------------------------------------------------------------
# pasta_completa PASTA -> lista (uma por linha) o que falta para ser uma pasta do OmniFlow
faltas_da_pasta() {
  local d="$1" f
  for f in artisan composer.json config/app.php scripts/lib/evolution-go-common.sh; do
    [[ -e "$d/$f" ]] || echo "$f"
  done
}

# instalacao_valida PASTA -> 0 se a pasta tem o sistema e um .env (arquivo) com modo de instalação
instalacao_valida() {
  local d="$1"
  [[ -f "$d/artisan" && -f "$d/.env" ]] && grep -qE '^OMNIFLOW_INSTALL_MODE=.+' "$d/.env" 2>/dev/null
}

# metodo_atualizacao PASTA -> git | pacote
metodo_atualizacao() { if [[ -d "$1/.git" ]] && git -C "$1" rev-parse HEAD >/dev/null 2>&1; then echo git; else echo pacote; fi; }

# pasta_dos_conteineres -> pasta de onde os contêineres do OmniFlow foram criados (rótulo do Compose)
pasta_dos_conteineres() {
  command -v docker >/dev/null 2>&1 || return 0
  local c d
  for c in omniflow-app omniflow-mysql "$(evo_container 2>/dev/null || echo omniflow-evolution-go)"; do
    d="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$c" 2>/dev/null || true)"
    if [[ -n "$d" ]]; then
      # a Evolution Go incluída pelo Compose da raiz guarda a pasta infra/evolution-go
      d="${d%/infra/evolution-go}"
      printf '%s' "$d"; return 0
    fi
  done
}

# localizar_instalacoes -> pastas candidatas com uma instalação válida (uma por linha, sem repetir)
localizar_instalacoes() {
  local c vistos=" " d
  # OMNIFLOW_PASTA_PADRAO e OMNIFLOW_CRON_ARQUIVO existem para os testes nunca acharem a instalação real da máquina
  local padrao="${OMNIFLOW_PASTA_PADRAO:-/opt/omniflow}" cron="${OMNIFLOW_CRON_ARQUIVO:-/etc/cron.d/omniflow}"
  for c in "${OMNIFLOW_ROOT:-}" "$(pasta_dos_conteineres)" "${DESTINO:-$padrao}" "$padrao" \
    "${HOME:-/root}/omniflow" "${SUDO_USER:+$(getent passwd "$SUDO_USER" 2>/dev/null | cut -d: -f6)/omniflow}" \
    "$(sed -n 's#.*cd \([^ ]*\) && php artisan schedule:run.*#\1#p' "$cron" 2>/dev/null | head -n 1)"; do
    [[ -n "$c" && -d "$c" ]] || continue
    d="$(cd "$c" && pwd -P)"
    [[ "$vistos" != *" $d "* ]] || continue
    vistos+="$d "
    instalacao_valida "$d" && echo "$d"
  done
}

# -----------------------------------------------------------------------------
# Situação da pasta antes de instalar
# -----------------------------------------------------------------------------
# situacao_instalacao -> primeira | reinstalacao | interrompida | conteineres-de-outra-pasta | volumes-sem-config
situacao_instalacao() { # situacao_instalacao ADMIN_OK(1|0) [ETAPA_INTERROMPIDA]
  local modo admin_ok="$1" interrompida="${2:-}" pasta_c
  modo="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE 2>/dev/null || true)"
  if [[ -n "$interrompida" ]]; then echo interrompida; return; fi
  pasta_c="$(pasta_dos_conteineres)"
  if [[ -n "$pasta_c" && "$pasta_c" != "$OMNIFLOW_ROOT" ]]; then echo conteineres-de-outra-pasta; return; fi
  if [[ -n "$modo" && "$admin_ok" == "1" ]]; then echo reinstalacao; return; fi
  if [[ -n "$modo" ]]; then echo interrompida; return; fi
  if command -v docker >/dev/null 2>&1 && docker volume ls -q --filter label=com.docker.compose.project=omniflow 2>/dev/null | grep -q .; then
    echo volumes-sem-config; return
  fi
  echo primeira
}

# -----------------------------------------------------------------------------
# Docker: espera, explicação de falhas e subida em ordem
# -----------------------------------------------------------------------------
# montar_interface PASTA [PREFIXO...] -> compila a interface em public/build.novo e só troca no fim: durante a
#   compilação (e se ela falhar, por exemplo por falta de memória) o site segue com a interface anterior.
#   PREFIXO: comando para rodar o npm como outro usuário (ex.: runuser -u www-data -- env ...)
montar_interface() {
  local pasta="$1"; shift
  rm -rf "${pasta:?}/public/build.novo"
  if ! (cd "$pasta" && "$@" npm run build -- --outDir public/build.novo --emptyOutDir) || [[ ! -f "$pasta/public/build.novo/index.html" ]]; then
    rm -rf "${pasta:?}/public/build.novo"
    return 1
  fi
  rm -rf "${pasta:?}/public/build.antigo"
  [[ ! -d "$pasta/public/build" ]] || mv "$pasta/public/build" "$pasta/public/build.antigo"
  mv "$pasta/public/build.novo" "$pasta/public/build" || { mv "$pasta/public/build.antigo" "$pasta/public/build"; return 1; }
  rm -rf "${pasta:?}/public/build.antigo"
}

# garantir_no_ar -> depois de atualizar (dando certo ou não), nada do sistema fica parado: religa o que caiu
garantir_no_ar() {
  local c s
  if [[ "$(install_mode)" == "docker" ]]; then
    for c in omniflow-mysql omniflow-redis omniflow-app omniflow-worker omniflow-scheduler omniflow-engine omniflow-caddy; do
      s="$(docker inspect --format '{{.State.Status}}' "$c" 2>/dev/null || true)"
      [[ -z "$s" || "$s" == "running" || "$s" == "restarting" ]] || { docker start "$c" >/dev/null 2>&1 && info "${c} estava ${s}: religado"; }
    done
  elif [[ "$(id -u)" == "0" ]] && command -v systemctl >/dev/null 2>&1; then
    for s in mariadb mysql redis-server $(systemctl list-unit-files 'php*-fpm.service' --no-legend 2>/dev/null | awk '{print $1}') nginx omniflow-worker omniflow-engine; do
      systemctl is-enabled --quiet "$s" 2>/dev/null && ! systemctl is-active --quiet "$s" 2>/dev/null || continue
      systemctl restart "$s" >/dev/null 2>&1 && info "${s} estava parado: religado"
    done
  fi
  return 0
}

# saude_conteiner NOME -> healthy | unhealthy | starting | running | restarting | exited | ausente
saude_conteiner() {
  local s
  s="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$1" 2>/dev/null || true)"
  if [[ -z "$s" ]]; then echo ausente; return; fi
  # reiniciando em laço aparece como "starting"/"unhealthy": o estado real tem prioridade
  [[ "$(docker inspect --format '{{.State.Restarting}}' "$1" 2>/dev/null)" != "true" ]] || s=restarting
  echo "$s"
}

# esperar_saudavel NOME SEGUNDOS -> 0 healthy; 1 não ficou; 2 parou/reiniciando em laço
esperar_saudavel() {
  local nome="$1" limite="${2:-180}" inicio estado reinicios=0
  inicio="$(date +%s)"
  while true; do
    estado="$(saude_conteiner "$nome")"
    case "$estado" in
      healthy) return 0 ;;
      running) [[ -n "$(docker inspect --format '{{.State.Health}}' "$nome" 2>/dev/null | grep -v '<nil>')" ]] || return 0 ;;
      exited|dead|ausente) return 2 ;;
      restarting) reinicios=$((reinicios + 1)); (( reinicios < 6 )) || return 2 ;;
    esac
    (( $(date +%s) - inicio < limite )) || return 1
    sleep 3
  done
}

# causa_da_falha NOME -> explica, em português, por que o contêiner não sobe (lê o estado e os registros)
#   imprime "CAUSA|AÇÃO" ou nada se não reconheceu
causa_da_falha() {
  local nome="$1" logs erro
  erro="$(docker inspect --format '{{.State.Error}}' "$nome" 2>/dev/null || true)"
  logs="$(docker logs --tail 200 "$nome" 2>&1 | tail -n 200 || true)"
  local tudo="${erro}"$'\n'"${logs}"
  case "$tudo" in
    *"not a directory"*|*"Are you trying to mount a directory onto a file"*|*"is a directory"*)
      echo "Um arquivo montado no contêiner virou pasta (o Docker cria a pasta quando o arquivo não existe).|Rode o instalador de novo: ele guarda a pasta errada e recria o arquivo, sem apagar dados." ;;
    *"bind source path does not exist"*)
      echo "Falta um arquivo de configuração montado no contêiner (provavelmente um .env).|Rode o instalador de novo na pasta da instalação: ele recria o arquivo a partir do modelo." ;;
    *"password authentication failed"*|*"28P01"*)
      echo "O PostgreSQL não aceitou a senha configurada: o volume do banco foi criado por uma instalação anterior, com outra senha.|Rode o instalador de novo: ele sincroniza a senha com o banco existente, sem apagar nenhum dado." ;;
    *"Access denied for user"*|*"SQLSTATE[HY000] [1045]"*)
      echo "O MySQL não aceitou a senha do .env: o volume do banco foi criado por uma instalação anterior, com outra senha.|Rode o instalador de novo: ele sincroniza as senhas com o banco existente, sem apagar nenhum dado." ;;
    *"Connection refused"*postgres*|*"dial tcp"*"5432"*|*"no such host"*postgres*)
      echo "A Evolution Go não alcança o PostgreSQL (contêiner parado ou fora da rede omniflow).|Confira: docker ps -a | grep postgres  e rode o instalador de novo." ;;
    *"Banco de dados não respondeu"*|*"Connection refused"*|*"getaddrinfo"*mysql*)
      echo "O OmniFlow não alcança o MySQL.|Confira se o contêiner omniflow-mysql está saudável (docker ps) e rode o instalador de novo." ;;
    *"APP_KEY não definida"*)
      echo "Falta a chave da aplicação (APP_KEY) no .env.|Rode o instalador de novo: ele gera a chave (ou recupera a dos contêineres antigos)." ;;
    *"port is already allocated"*|*"address already in use"*)
      echo "Uma porta usada pelo OmniFlow já está ocupada por outro programa.|Libere a porta ou instale com outra: bash instalar.sh --porta 8081" ;;
    *"no space left on device"*)
      echo "O disco está cheio.|Libere espaço (docker system df mostra o que o Docker usa) e rode o instalador de novo." ;;
    *"exec format error"*)
      echo "A imagem não é da arquitetura deste computador ($(uname -m)).|Rode o instalador de novo para compilar a imagem neste computador." ;;
    *"SQLSTATE"*|*"Migration"*|*"migrat"*"failed"*)
      echo "As migrações do banco falharam ao iniciar o OmniFlow.|Veja o erro em: docker logs --tail 80 omniflow-app  (o backup do banco é feito antes de cada atualização)." ;;
    *"license"*"inactive"*|*"licen"*"pend"*)
      echo "A Evolution Go está aguardando a ativação da licença (isso não é falha da instalação).|Ative em Sistema › Evolution Go › Ativar licença." ;;
  esac
}

# explicar_conteiner NOME "O que falhou" [critico=1]
explicar_conteiner() {
  local nome="$1" titulo="$2" causa acao linha
  linha="$(causa_da_falha "$nome")"
  if [[ -n "$linha" ]]; then causa="${linha%%|*}"; acao="${linha#*|}"
  else
    causa="O contêiner ${nome} ficou no estado \"$(saude_conteiner "$nome")\" e o motivo não foi reconhecido automaticamente."
    acao="Veja as últimas linhas: docker logs --tail 80 ${nome}"
  fi
  erro_explicado "$titulo" "$causa" "$acao"
  printf '  Últimas linhas do contêiner %s (sem senhas):\n' "$nome" >&2
  docker logs --tail 15 "$nome" 2>&1 | redigir | sed 's/^/    /' >&2 || true
  echo >&2
}

# subir_servico SERVICO CONTEINER SEGUNDOS critico|opcional "Nome amigável"
#   Sobe e espera ficar saudável, com novas tentativas. Opcional que falha só avisa.
subir_servico() {
  local servico="$1" conteiner="$2" limite="$3" tipo="$4" nome="$5" tentativa r
  for (( tentativa = 1; tentativa <= OMNIFLOW_TENTATIVAS; tentativa++ )); do
    compose up -d --no-deps "$servico" >/dev/null 2>&1 || compose up -d --no-deps "$servico" || true
    esperar_saudavel "$conteiner" "$limite" && r=0 || r=$?
    if [[ "$r" == "0" ]]; then ok "${nome} saudável"; relatorio_etapa OK "${nome} saudável"; return 0; fi
    # Causa conhecida que não se resolve repetindo: não insiste
    case "$(causa_da_falha "$conteiner")" in
      *"virou pasta"*|*"Falta um arquivo"*|*"porta"*|*"disco"*|*"arquitetura"*|*"APP_KEY"*) break ;;
    esac
    (( tentativa < OMNIFLOW_TENTATIVAS )) && warn "${nome} ainda não ficou saudável (tentativa ${tentativa} de ${OMNIFLOW_TENTATIVAS}); tentando de novo"
    docker restart "$conteiner" >/dev/null 2>&1 || true
  done
  if [[ "$tipo" == "critico" ]]; then
    relatorio_etapa FALHA "${nome} não ficou saudável"
    explicar_conteiner "$conteiner" "Não foi possível iniciar: ${nome}."
    return 1
  fi
  relatorio_etapa ALERTA "${nome} não ficou saudável (componente opcional: o sistema segue sem ele)"
  explicar_conteiner "$conteiner" "${nome} não ficou saudável. O OmniFlow continua funcionando sem este componente."
  return 0
}

# -----------------------------------------------------------------------------
# Senhas dos bancos x volumes que já existem (sem apagar nada)
# -----------------------------------------------------------------------------
# sql_texto VALOR -> valor seguro dentro de aspas simples no SQL
sql_texto() { local v="${1//\\/\\\\}"; printf '%s' "${v//\'/\'\'}"; }

# evo_pg_testar_senha CONTEINER USUARIO SENHA -> 0 aceita · 1 recusada · 2 sem conexão
# Testa pela rede (o socket local do contêiner confia em qualquer senha e não serviria de teste).
# A senha vai pela entrada padrão: não aparece em "ps" nem no registro.
evo_pg_testar_senha() {
  local saida
  saida="$(printf '%s\n' "$3" | docker exec -i -e PGUSER="$2" "$1" sh -c \
    'IFS= read -r PGPASSWORD; export PGPASSWORD; ip="$(hostname -i 2>/dev/null | cut -d" " -f1)"; psql -h "${ip:-127.0.0.1}" -d postgres -tAc "select 1" 2>&1' 2>&1 || true)"
  case "$saida" in
    *1) return 0 ;;
    *"password authentication failed"*|*28P01*|*"no pg_hba.conf entry"*) return 1 ;;
    *) return 2 ;;
  esac
}

# pg_sincronizar CONTEINER ARQUIVO_ENV NOME USUARIO_PADRAO BANCO_AUTH_PADRAO BANCO_USERS_PADRAO
#   Deixa a senha do PostgreSQL igual à do .env informado e cria os bancos que faltarem. Volume criado por
#   outra instalação (outra senha): troca a senha do usuário pelo socket local do contêiner (confiável por
#   padrão na imagem oficial). Nenhum dado é apagado. Vale para a Evolution Go e para a API WhatsApp BOB.
pg_sincronizar() {
  local pg="$1" arquivo="$2" nome="$3" user senha r sql rotulo
  rotulo="${arquivo#"${OMNIFLOW_ROOT:-}"/}"
  user="$(env_get "$arquivo" POSTGRES_USER)"; user="${user:-$4}"
  senha="$(env_get "$arquivo" POSTGRES_PASSWORD)"
  [[ -n "$senha" ]] || { warn "POSTGRES_PASSWORD vazia em ${rotulo}"; return 1; }
  esperar_saudavel "$pg" "${OMNIFLOW_TEMPO_BANCO:-180}" || {
    relatorio_etapa FALHA "PostgreSQL da ${nome} não ficou pronto"
    explicar_conteiner "$pg" "O PostgreSQL da ${nome} não ficou pronto."
    return 1
  }
  evo_pg_testar_senha "$pg" "$user" "$senha" && r=0 || r=$?
  if [[ "$r" == "1" ]]; then
    warn "O PostgreSQL da ${nome} recusou a senha do ${rotulo}: o volume é de uma instalação anterior."
    info "Sincronizando a senha do usuário ${user} com o banco existente (os dados são mantidos)"
    sql="DO \$\$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$(sql_texto "$user")') THEN
    EXECUTE format('ALTER ROLE %I WITH LOGIN PASSWORD %L', '$(sql_texto "$user")', '$(sql_texto "$senha")');
  ELSE
    EXECUTE format('CREATE ROLE %I WITH LOGIN SUPERUSER PASSWORD %L', '$(sql_texto "$user")', '$(sql_texto "$senha")');
  END IF;
END \$\$;"
    local super
    for super in "$user" "$(docker exec "$pg" sh -c 'echo "$POSTGRES_USER"' 2>/dev/null)" "$4" evolution bob postgres; do
      [[ -n "$super" ]] || continue
      if printf '%s\n' "$sql" | docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U "$super" -d postgres -q >/dev/null 2>&1; then
        r=0; break
      fi
    done
    if [[ "$r" != "0" ]] || ! evo_pg_testar_senha "$pg" "$user" "$senha"; then
      relatorio_etapa FALHA "Senha do PostgreSQL da ${nome} divergente e não sincronizada"
      erro_explicado "Não foi possível iniciar a ${nome}." \
        "O PostgreSQL não aceitou as credenciais configuradas e a troca automática da senha não foi permitida (o banco não confia no acesso local)." \
        "Coloque em ${rotulo} (POSTGRES_PASSWORD) a senha da instalação anterior, guardada no backup do .env ou no arquivo de credenciais, e rode o instalador de novo. Não apague o volume: ele guarda as sessões do WhatsApp."
      return 1
    fi
    ok "Senha do PostgreSQL da ${nome} sincronizada com o volume existente (nenhum dado apagado)"
    relatorio_etapa OK "Senha do PostgreSQL da ${nome} sincronizada com o volume existente"
  elif [[ "$r" == "2" ]]; then
    warn "Não deu para testar a senha do PostgreSQL da ${nome} agora (seguindo; o diagnóstico confere depois)"
  else
    ok "PostgreSQL da ${nome} aceita a senha configurada"
  fi
  # Bancos (o script de criação só roda com o volume vazio): cria os que faltarem
  local db
  for db in "$(env_get "$arquivo" EVOGO_AUTH_DB | grep . || echo "$5")" "$(env_get "$arquivo" EVOGO_USERS_DB | grep . || echo "$6")"; do
    if [[ "$(docker exec "$pg" psql -U "$user" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$(sql_texto "$db")'" 2>/dev/null | tr -d '[:space:]')" != "1" ]]; then
      docker exec "$pg" psql -U "$user" -d postgres -q -c "CREATE DATABASE \"${db//\"/}\" OWNER \"${user//\"/}\"" >/dev/null 2>&1 \
        && ok "Banco ${db} criado no PostgreSQL da ${nome}" || warn "Não deu para criar o banco ${db} no PostgreSQL da ${nome}"
    fi
  done
  return 0
}

# evo_pg_sincronizar -> pg_sincronizar da Evolution Go (infra/evolution-go/.env)
evo_pg_sincronizar() { pg_sincronizar "$(evo_container)-postgres" "$EVO_ENV" "Evolution Go" evolution evogo_auth evogo_users; }

# mysql_testar_senha USUARIO SENHA -> 0 aceita · 1 recusada · 2 sem conexão (senha pela entrada padrão)
mysql_testar_senha() {
  local saida
  saida="$(printf '%s\n' "$2" | docker exec -i -e U="$1" omniflow-mysql sh -c \
    'IFS= read -r MYSQL_PWD; export MYSQL_PWD; mysql -h 127.0.0.1 -u "$U" -N -e "select 1" 2>&1' 2>&1 || true)"
  case "$saida" in
    *1) return 0 ;;
    *"Access denied"*) return 1 ;;
    *) return 2 ;;
  esac
}

# mysql_sincronizar -> confere se o MySQL aceita as senhas do .env. Volume de outra instalação, sem a senha
#   antiga recuperável: troca as senhas com o servidor em modo de manutenção (sem rede, sem apagar dados).
mysql_sincronizar() {
  local user senha root_senha db volume imagem tmp r1 r2
  user="$(env_get "$OMNIFLOW_ENV" DB_USERNAME)"; user="${user:-omniflow}"
  senha="$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)"
  root_senha="$(env_get "$OMNIFLOW_ENV" DB_ROOT_PASSWORD)"
  db="$(env_get "$OMNIFLOW_ENV" DB_DATABASE)"; db="${db:-omniflow}"
  mysql_testar_senha "$user" "$senha" && r1=0 || r1=$?
  if [[ "$r1" == "0" ]]; then ok "MySQL aceita a senha configurada"; return 0; fi
  if [[ "$r1" == "2" ]]; then warn "Não deu para testar a senha do MySQL agora (seguindo; o diagnóstico confere depois)"; return 0; fi
  mysql_testar_senha root "$root_senha" && r2=0 || r2=$?
  local sql
  sql="CREATE DATABASE IF NOT EXISTS \`${db//\`/}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$(sql_texto "$user")'@'%' IDENTIFIED BY '$(sql_texto "$senha")';
ALTER USER '$(sql_texto "$user")'@'%' IDENTIFIED BY '$(sql_texto "$senha")';
GRANT ALL PRIVILEGES ON \`${db//\`/}\`.* TO '$(sql_texto "$user")'@'%';"
  warn "O MySQL recusou a senha do .env: o volume do banco é de uma instalação anterior."
  if [[ "$r2" == "0" ]]; then
    printf '%s\n%s\nFLUSH PRIVILEGES;\n' "$root_senha" "$sql" | docker exec -i omniflow-mysql sh -c \
      'IFS= read -r MYSQL_PWD; export MYSQL_PWD; mysql -h 127.0.0.1 -uroot' >/dev/null 2>&1 \
      && mysql_testar_senha "$user" "$senha" && { ok "Senha do usuário ${user} sincronizada no MySQL (dados mantidos)"; relatorio_etapa OK "Senha do MySQL sincronizada"; return 0; }
  fi
  # Nem a senha de root confere: modo de manutenção (sem rede e sem checar senhas) só para trocar as senhas
  volume="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/mysql"}}{{.Name}}{{end}}{{end}}' omniflow-mysql 2>/dev/null || true)"
  imagem="$(docker inspect --format '{{.Config.Image}}' omniflow-mysql 2>/dev/null || true)"
  [[ -n "$volume" && -n "$imagem" ]] || return 1
  info "Trocando as senhas do MySQL em modo de manutenção (o banco fica parado alguns segundos; nada é apagado)"
  tmp="omniflow-mysql-manutencao"
  docker stop omniflow-mysql >/dev/null 2>&1 || true
  docker rm -f "$tmp" >/dev/null 2>&1 || true
  docker run -d --name "$tmp" -v "${volume}:/var/lib/mysql" "$imagem" --skip-grant-tables --skip-networking >/dev/null 2>&1 || { docker start omniflow-mysql >/dev/null 2>&1; return 1; }
  local ok_sql=0
  for _ in $(seq 1 40); do
    docker exec "$tmp" mysql -uroot -e 'select 1' >/dev/null 2>&1 && break
    sleep 2
  done
  printf 'FLUSH PRIVILEGES;\nALTER USER IF EXISTS '\''root'\''@'\''%%'\'' IDENTIFIED BY '\''%s'\'';\nALTER USER IF EXISTS '\''root'\''@'\''localhost'\'' IDENTIFIED BY '\''%s'\'';\n%s\nFLUSH PRIVILEGES;\n' \
    "$(sql_texto "$root_senha")" "$(sql_texto "$root_senha")" "$sql" | docker exec -i "$tmp" mysql -uroot >/dev/null 2>&1 && ok_sql=1
  docker stop "$tmp" >/dev/null 2>&1 || true
  docker rm -f "$tmp" >/dev/null 2>&1 || true
  docker start omniflow-mysql >/dev/null 2>&1 || true
  esperar_saudavel omniflow-mysql "$OMNIFLOW_TEMPO_BANCO" || true
  local rf=2
  for _ in $(seq 1 40); do # o servidor demora alguns segundos para aceitar conexões depois de ligar
    mysql_testar_senha "$user" "$senha" && rf=0 || rf=$?
    [[ "$rf" == "2" ]] || break
    sleep 2
  done
  if [[ "$ok_sql" == "1" && "$rf" == "0" ]]; then
    ok "Senhas do MySQL sincronizadas com o volume existente (nenhum dado apagado)"
    relatorio_etapa OK "Senhas do MySQL sincronizadas com o volume existente"
    return 0
  fi
  relatorio_etapa FALHA "Senha do MySQL divergente e não sincronizada"
  erro_explicado "O OmniFlow não consegue entrar no banco MySQL." \
    "O volume omniflow-mysql é de uma instalação anterior e não aceitou as senhas do .env." \
    "Coloque no .env (DB_PASSWORD e DB_ROOT_PASSWORD) as senhas da instalação anterior (backup do .env em storage/app/backups/instalador ou arquivo omniflow-credenciais.txt) e rode o instalador de novo."
  return 1
}

# -----------------------------------------------------------------------------
# Requisitos: sistema, arquitetura, memória, disco e portas
# -----------------------------------------------------------------------------
memoria_mb() { if [[ -r /proc/meminfo ]]; then awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo; elif command -v sysctl >/dev/null 2>&1; then echo $(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1048576 )); else echo 0; fi; }
disco_livre_mb() { df -Pm "${1:-$OMNIFLOW_ROOT}" 2>/dev/null | awk 'NR==2{print $4}'; }

# conferir_recursos MODO -> avisa (ou para) conforme memória e disco
conferir_recursos() {
  local mem disco
  mem="$(memoria_mb)"; disco="$(disco_livre_mb "$OMNIFLOW_ROOT")"
  if (( mem > 0 && mem < 1800 )); then warn "Memória: ${mem} MB. O mínimo recomendado é 2 GB (4 GB com a Evolution Go); o instalador cria swap no servidor."
  elif (( mem > 0 )); then ok "Memória: ${mem} MB"; fi
  if (( ${disco:-0} < 3000 )); then
    erro_explicado "Pouco espaço em disco para instalar." "Há só ${disco:-0} MB livres em ${OMNIFLOW_ROOT} (mínimo 3 GB, recomendado 20 GB)." \
      "Libere espaço (docker system df mostra o que o Docker usa) e rode o mesmo comando de novo." 0
    return 1
  fi
  (( disco >= 10000 )) && ok "Disco livre: ${disco} MB" || warn "Disco livre: ${disco} MB (recomendado 20 GB)"
}

# dono_da_porta PORTA -> nome do programa ou contêiner que ocupa a porta (vazio se livre ou não identificado)
dono_da_porta() {
  local p="$1" c
  c="$(docker ps --filter "publish=${p}" --format '{{.Names}}' 2>/dev/null | head -n 1 || true)"
  if [[ -n "$c" ]]; then printf 'contêiner %s' "$c"; return; fi
  command -v ss >/dev/null 2>&1 && ss -ltnpH "( sport = :$p )" 2>/dev/null | grep -o 'users:(("[^"]*' | head -n1 | sed 's/users:(("/programa /'
}

# -----------------------------------------------------------------------------
# Estado da Evolution Go (a licença pendente NÃO é falha: a API funciona e espera a ativação)
# -----------------------------------------------------------------------------
# evo_estado -> nao-instalada | instalada | iniciada | saudavel | licenca-pendente | indisponivel | falha-postgres
evo_estado() {
  local c pg estado logs
  c="$(evo_container)"; pg="${c}-postgres"
  command -v docker >/dev/null 2>&1 || { echo nao-instalada; return; }
  estado="$(saude_conteiner "$c")"
  if [[ "$estado" == "ausente" ]]; then
    docker image inspect "$(env_get "$EVO_ENV" EVOLUTION_GO_IMAGE | grep . || echo evoapicloud/evolution-go):$(env_get "$EVO_ENV" EVOLUTION_GO_VERSION | grep . || echo 0)" >/dev/null 2>&1 \
      && echo instalada || echo nao-instalada
    return
  fi
  logs="$(docker logs --tail 80 "$c" 2>&1 || true)"
  if [[ "$logs" == *"password authentication failed"* || "$logs" == *"28P01"* ]] \
    || [[ "$(saude_conteiner "$pg")" =~ ^(ausente|exited|dead|restarting|unhealthy)$ ]]; then
    [[ "$estado" == "healthy" ]] || { echo falha-postgres; return; }
  fi
  case "$estado" in
    healthy)
      case "$(license_status)" in inactive) echo licenca-pendente ;; *) echo saudavel ;; esac ;;
    starting) echo iniciada ;;
    exited|dead|created) echo instalada ;;
    *) echo indisponivel ;;
  esac
}

# evo_estado_texto ESTADO -> frase para o resumo e o diagnóstico
evo_estado_texto() {
  case "$1" in
    nao-instalada)    echo "não instalada" ;;
    instalada)        echo "instalada, mas parada (bash scripts/evolution-go.sh start)" ;;
    iniciada)         echo "iniciada, ainda ficando pronta" ;;
    saudavel)         echo "saudável e com licença ativa" ;;
    licenca-pendente) echo "saudável · licença pendente: ative em Sistema › Evolution Go › Ativar licença (não é falha)" ;;
    indisponivel)     echo "indisponível: a API não responde (bash scripts/evolution-go.sh logs)" ;;
    falha-postgres)   echo "sem conexão com o PostgreSQL (rode o instalador de novo: ele sincroniza a senha sem apagar dados)" ;;
    *)                echo "$1" ;;
  esac
}

# -----------------------------------------------------------------------------
# Testes básicos depois de instalar ou atualizar
# -----------------------------------------------------------------------------
# testes_basicos URL -> confere site, banco + administrador, fila, agendador e Evolution Go; 0 se o essencial passou
testes_basicos() {
  local url="$1" falhas=0 modo
  modo="$(install_mode)"
  local host="${url#*://}"; host="${host%%/*}"; host="${host%%:*}"
  if curl -fsS --max-time 15 -o /dev/null "${url}/up" 2>/dev/null \
    || { [[ "$modo" == "docker" ]] && docker exec omniflow-app curl -fsS --max-time 10 -o /dev/null http://127.0.0.1/up 2>/dev/null; } \
    || { [[ "$modo" == "vps" ]] && curl -fsS --max-time 10 -o /dev/null -H "Host: ${host}" "http://127.0.0.1:$(env_get "$OMNIFLOW_ENV" APP_PORT | grep . || echo 80)/up" 2>/dev/null; }; then
    ok "Teste: o site responde (/up)"; relatorio_etapa OK "Site respondendo"
  else warn "Teste: o site não respondeu em ${url}/up"; relatorio_etapa FALHA "Site sem resposta em /up"; falhas=$((falhas + 1)); fi
  if run_artisan omniflow:admin --check >/dev/null 2>&1; then ok "Teste: banco conectado e super administrador cadastrado"; relatorio_etapa OK "Banco e administrador"
  else warn "Teste: banco sem conexão ou sem super administrador"; relatorio_etapa FALHA "Banco ou administrador"; falhas=$((falhas + 1)); fi
  if [[ "$modo" == "docker" ]]; then
    local s
    for s in omniflow-worker omniflow-scheduler; do
      [[ "$(docker inspect --format '{{.State.Running}}' "$s" 2>/dev/null)" == "true" ]] && ok "Teste: ${s} rodando" \
        || { warn "Teste: ${s} parado"; relatorio_etapa ALERTA "${s} parado"; }
    done
  elif command -v systemctl >/dev/null 2>&1; then
    systemctl is-active --quiet omniflow-worker && ok "Teste: fila (omniflow-worker) rodando" || { warn "Teste: fila parada (systemctl status omniflow-worker)"; relatorio_etapa ALERTA "Fila parada"; }
  fi
  if [[ "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED)" == "true" ]]; then
    local e; e="$(evo_estado)"
    case "$e" in saudavel|licenca-pendente) ok "Teste: Evolution Go $(evo_estado_texto "$e")" ;; *) warn "Teste: Evolution Go $(evo_estado_texto "$e")" ;; esac
    relatorio_etapa "$([[ "$e" == saudavel || "$e" == licenca-pendente ]] && echo OK || echo ALERTA)" "Evolution Go: $(evo_estado_texto "$e")"
  fi
  (( falhas == 0 ))
}
