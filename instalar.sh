#!/usr/bin/env bash
# =============================================================================
# OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.
#
# Auto instalador. Basta este arquivo: ele baixa o sistema sozinho.
#
#   VPS com Ubuntu 22.04/24.04 ou Debian 12 (recomendado, inclui o WhatsApp pela Evolution Go):
#       read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
#       curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
#         https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
#       sudo -E bash instalar.sh
#   (o token é o seu, de leitura; com o texto SEU_TOKEN o GitHub responde 404. Sem token: baixe o
#   omniflow.zip em GitHub › Releases pelo navegador e rode o instalar.sh de dentro da pasta.)
#   Ele pergunta o domínio, o nome da empresa e o super administrador e faz o resto: baixa o sistema
#   em /opt/omniflow, instala Docker (ou Nginx + PHP + MariaDB), cria o banco com senha aleatória,
#   configura o domínio com HTTPS (Let's Encrypt), a fila, as tarefas agendadas, a Evolution Go
#   (WhatsApp) já ligada ao sistema e o firewall. Dentro de uma cópia do sistema usa os arquivos dela.
#
#   Sem perguntas (várias VPS, script do provedor):
#       sudo DOMINIO=atendimento.suaempresa.com.br EMPRESA="Sua Empresa" ADMIN_EMAIL=voce@suaempresa.com.br \
#         ADMIN_SENHA='Senha#Forte1' GITHUB_TOKEN=SEU_TOKEN bash instalar.sh -y
#
#   Atualizar uma VPS (backup, código novo e reaplica tudo; o WhatsApp continua conectado):
#       sudo bash /opt/omniflow/instalar.sh --atualizar
#   Conferir se está tudo funcionando:
#       sudo bash /opt/omniflow/instalar.sh --diagnostico
#
#   Hospedagem cPanel (Terminal): cria o banco pela UAPI, ajusta permissões, .htaccess e cron:
#       bash instalar.sh --cpanel
#   Computador com Linux ou macOS (instala o que falta e abre o instalador no navegador):
#       bash instalar.sh --local
#   Windows: dois cliques em instalar-windows.bat.
#
# Opções (todas também podem ser passadas como variáveis, entre parênteses):
#   --modo docker|vps        docker (padrão): tudo em contêineres. vps: Nginx + PHP 8.5 + MariaDB no
#                            servidor e a Evolution Go em Docker ao lado.          (MODO)
#   --dominio DOMINIO        Endereço do sistema, sem http. Vazio = usa o IP, sem HTTPS. (DOMINIO)
#   --empresa NOME           Nome do sistema/empresa mostrado nas telas.           (EMPRESA)
#   --nome NOME              Nome do super administrador.                          (ADMIN_NOME)
#   --email EMAIL            E-mail (login) do super administrador.                (ADMIN_EMAIL)
#   --senha SENHA            Senha do super administrador (vazia = gerada).        (ADMIN_SENHA)
#   --email-ssl EMAIL        E-mail do certificado HTTPS (padrão: o do admin).     (EMAIL_SSL)
#   --porta PORTA            Porta HTTP quando não há domínio (padrão 80).         (PORTA)
#   --evolution-email EMAIL  E-mail da licença da Evolution Go.                    (EVOLUTION_EMAIL)
#   --dominio-evolution DOM  Endereço da Evolution Go no navegador. Padrão:        (DOMINIO_EVOLUTION)
#                            evolution. + o domínio; "nao" = sem endereço próprio.
#   --sem-evolution-go       (modo vps) Não instala a Evolution Go.                (SEM_EVOLUTION_GO=1)
#   --sem-bob                Não instala a API WhatsApp BOB.                       (SEM_BOB=1)
#   --sem-motor              Não instala o motor em Go (tempo real por consulta).  (SEM_MOTOR=1)
#   --destino PASTA          Onde instalar ao baixar o sistema (padrão /opt/omniflow). (DESTINO)
#   --token TOKEN            Token do GitHub (repositório privado).                (GITHUB_TOKEN)
#   --atualizar              Atualiza pelo último código do GitHub, sem perguntas (volta
#                            sozinho para o código anterior se algo falhar).
#   --diagnostico            Confere tudo e marca cada item APROVADO, ALERTA, FALHA ou REQUER
#                            INTERVENÇÃO, com a causa provável e a correção segura.
#     --relatorio [ARQUIVO]  (com --diagnostico) grava um relatório para compartilhar, sem senhas.
#   --desinstalar            Menu de desinstalação (1 contêineres · 2 imagens · 3 arquivos ·
#                            4 dados · 5 completa). Sem perguntas: --nivel N -y. --simular só mostra.
#                            Apagar dados exige digitar APAGAR DADOS (ou --confirmar-apagar-dados).
#   --tempo-limite SEG       Espera máxima pela aplicação ficar pronta (padrão 600). (OMNIFLOW_TEMPO_LIMITE)
#   --tentativas N           Novas tentativas ao subir cada serviço (padrão 2).    (OMNIFLOW_TENTATIVAS)
#   -y, --sim                Não pergunta nada (usa padrões e gera senhas).
#   -h, --ajuda              Mostra esta ajuda.
#
# Se algo falhar, corrija o que a mensagem pedir e rode o mesmo comando de novo: todos os modos podem
# ser repetidos com segurança (mantêm senhas, chaves e dados). Guias: docs/instalacao/README.md
# =============================================================================
set -Eeuo pipefail

REPOSITORIO="${REPOSITORIO:-https://github.com/Edton180/omniflow-connect-pay.git}"
RAMO="${RAMO:-main}"
DESTINO="${DESTINO:-/opt/omniflow}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || pwd)"
ARGS_ORIGINAIS=("$@")

ajuda() { sed -n '2,65p' "${BASH_SOURCE[0]:-$0}" | sed 's/^# \{0,1\}//'; exit 0; }

# -----------------------------------------------------------------------------
# Leitura do teclado: funciona também com "curl ... | sudo bash" (lê de /dev/tty)
# -----------------------------------------------------------------------------
ASSUME_YES="${ASSUME_YES:-0}"
for a in "$@"; do [[ "$a" == "-y" || "$a" == "--sim" ]] && ASSUME_YES=1; done
ENTRADA=""
if [[ -t 0 ]]; then ENTRADA=/dev/stdin
elif (exec </dev/tty) 2>/dev/null; then ENTRADA=/dev/tty
fi
pode_perguntar() { [[ "$ASSUME_YES" != "1" && -n "$ENTRADA" ]]; }

perguntar() { # perguntar VARIAVEL "Pergunta" "padrão" (variável já preenchida não é perguntada)
  local __r=""
  [[ -z "${!1:-}" ]] || return 0
  if pode_perguntar; then read -r -p "  $2${3:+ [$3]}: " __r <"$ENTRADA" || true; fi
  printf -v "$1" '%s' "${__r:-${3:-}}"
}

perguntar_senha() { # perguntar_senha VARIAVEL "Pergunta" (sem mostrar o que é digitado)
  local __r=""
  [[ -z "${!1:-}" ]] || return 0
  if pode_perguntar; then read -r -s -p "  $2: " __r <"$ENTRADA" || true; echo; fi
  printf -v "$1" '%s' "$__r"
}

# -----------------------------------------------------------------------------
# 0. Rodando sozinho (só este arquivo): baixa o sistema e continua pela cópia baixada
# -----------------------------------------------------------------------------
url_com_token() { # o token só vai na URL do comando, nunca fica gravado no .git
  if [[ -n "${GITHUB_TOKEN:-}" ]]; then printf '%s' "${REPOSITORIO/https:\/\//https://x-access-token:${GITHUB_TOKEN}@}"
  else printf '%s' "$REPOSITORIO"; fi
}

# github_acesso [TOKEN] -> imprime o código HTTP do endereço do git do repositório (200 = dá para baixar).
# Usa o mesmo endereço do "git fetch", não a API: a API do GitHub responde 403 depois de 60 consultas
# por hora sem token (o painel e o instalador somam consultas), o que parecia "repositório privado".
github_acesso() {
  local url="${REPOSITORIO%.git}.git/info/refs?service=git-upload-pack" auth=()
  [[ -z "${1:-}" ]] || auth=(-u "x-access-token:$1")
  curl -sS -o /dev/null -w '%{http_code}' --max-time 30 -A 'git/2 (OmniFlow)' ${auth[@]+"${auth[@]}"} "$url" 2>/dev/null || true
}

pedir_token() { # repositório privado sem token: pede (e confere) o token antes de baixar
  [[ "${GITHUB_TOKEN:-}" != "SEU_TOKEN" ]] || GITHUB_TOKEN="" # texto de exemplo dos guias, não é um token
  local tentativa codigo
  if [[ -n "${GITHUB_TOKEN:-}" ]]; then
    [[ "$(github_acesso "$GITHUB_TOKEN")" == "200" ]] && return 0
    if [[ "$(github_acesso)" == "200" ]]; then # token salvo vencido, mas o repositório é público
      echo "  ! O GitHub recusou o token salvo (vencido?), mas o repositório é público: seguindo sem token." >&2
      GITHUB_TOKEN=""; return 0
    fi
  else
    codigo="$(github_acesso)"
    [[ "$codigo" == "200" ]] && return 0 # repositório público
    if [[ "$codigo" == "000" || "$codigo" == 5* ]]; then
      echo "  ✗ Não consegui falar com o GitHub (${REPOSITORIO}). Confira a internet e o DNS desta máquina e tente de novo." >&2
      exit 1
    fi
    echo "  O repositório está privado (o GitHub respondeu ${codigo} sem token): é preciso um token de acesso do GitHub (somente leitura)."
    echo "  Ou deixe o repositório público no GitHub (Settings › General › Change visibility) e rode de novo,"
    echo "  ou salve o token no painel: Super Admin › Atualização › Acesso ao GitHub."
    echo "  Como criar o token: docs/instalacao/antes-de-comecar.md, seção \"Token do GitHub\"."
  fi
  for tentativa in 1 2 3; do
    if [[ -z "${GITHUB_TOKEN:-}" ]]; then
      perguntar_senha GITHUB_TOKEN "Cole o token do GitHub (começa com github_pat_ ou ghp_)"
      [[ -n "${GITHUB_TOKEN:-}" ]] || { echo "  ✗ Sem o token não dá para baixar o sistema. Ou baixe o omniflow.zip pelo navegador (GitHub › Releases)." >&2; exit 1; }
    fi
    [[ "$(github_acesso "$GITHUB_TOKEN")" == "200" ]] && return 0
    echo "  ✗ O GitHub recusou este token (errado, vencido ou sem acesso ao repositório). Tente de novo." >&2
    GITHUB_TOKEN=""
    [[ "$tentativa" -lt 3 ]] || exit 1
  done
}

baixar_codigo() { # baixar_codigo PASTA: baixa (ou atualiza) o código do GitHub na pasta, sem apagar .env e storage
  local pasta="$1"
  command -v git >/dev/null 2>&1 || {
    [[ "$(id -u)" == "0" ]] && command -v apt-get >/dev/null 2>&1 || { echo "  ✗ Instale o git e rode de novo." >&2; exit 1; }
    apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git ca-certificates >/dev/null
  }
  pedir_token
  mkdir -p "$pasta"
  (
    cd "$pasta"
    [[ -d .git ]] || { git init -q && git remote add origin "$REPOSITORIO"; }
    git config --global --add safe.directory "$pasta" 2>/dev/null || true
    GIT_TERMINAL_PROMPT=0 git fetch -q --depth 1 "$(url_com_token)" "$RAMO" \
      || { echo "  ✗ Não deu para baixar o sistema do GitHub. Confira o token (precisa de Contents: Read-only) e a internet." >&2; exit 1; }
    git checkout -q -f -B "$RAMO" FETCH_HEAD
    # Deixa o "git pull"/"git status" da pasta funcionando (o token não fica gravado no .git)
    git update-ref "refs/remotes/origin/$RAMO" FETCH_HEAD 2>/dev/null && git branch -q --set-upstream-to="origin/$RAMO" "$RAMO" 2>/dev/null || true
    git rev-parse HEAD > COMMIT # commit instalado: o painel compara com o GitHub para saber se há código novo
  )
  [[ -f "$pasta/artisan" ]] || { echo "  ✗ O download não trouxe o sistema completo ($pasta/artisan não existe)." >&2; exit 1; }
}

baixar_pacote() { # baixar_pacote PASTA: baixa e extrai o omniflow.zip da última versão publicada (cPanel/computador)
  # Release "codigo-atual": refeita a cada push na main (a "latest" é a última versão marcada, bem mais antiga)
  local pasta="$1" api="https://api.github.com/repos/Edton180/omniflow-connect-pay/releases/tags/codigo-atual" json url zip
  command -v php >/dev/null 2>&1 && command -v unzip >/dev/null 2>&1 || return 1
  local auth=()
  [[ -z "${GITHUB_TOKEN:-}" ]] || auth=(-H "Authorization: Bearer ${GITHUB_TOKEN}")
  json="$(curl -fsSL ${auth[@]+"${auth[@]}"} -H 'Accept: application/vnd.github+json' "$api" 2>/dev/null)" || return 1
  url="$(php -r '$r = json_decode(stream_get_contents(STDIN), true);
    foreach ($r["assets"] ?? [] as $a) { if ($a["name"] === "omniflow.zip") { echo $a["url"]; } }' <<<"$json")"
  [[ -n "$url" ]] || return 1
  zip="$(mktemp /tmp/omniflow.XXXXXX.zip)"
  curl -fsSL ${auth[@]+"${auth[@]}"} -H 'Accept: application/octet-stream' -o "$zip" "$url" || { rm -f "$zip"; return 1; }
  mkdir -p "$pasta" && unzip -qo "$zip" -d "$pasta" && rm -f "$zip"
  [[ -f "$pasta/artisan" ]]
}

# Pasta incompleta (só o instalar.sh, ou o que sobrou de uma pasta apagada): antes de baixar qualquer coisa,
# procura a instalação de verdade. Atualizar, diagnosticar ou desinstalar sempre acontece nela.
instalacao_existente() { # imprime a pasta de uma instalação do OmniFlow já feita nesta máquina (ou nada)
  local c d
  for c in "$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' omniflow-app 2>/dev/null || true)" \
    "$DESTINO" "${OMNIFLOW_PASTA_PADRAO:-/opt/omniflow}" "$PWD/omniflow" "${HOME:-/root}/omniflow" "$PWD"; do
    [[ -n "$c" && -f "$c/instalar.sh" && -f "$c/scripts/lib/evolution-go-common.sh" && -f "$c/.env" ]] || continue
    d="$(cd "$c" && pwd -P)"
    [[ "$d" != "$SCRIPT_DIR" ]] || continue
    grep -qE '^OMNIFLOW_INSTALL_MODE=.+' "$d/.env" && { printf '%s' "$d"; return 0; }
  done
  return 0
}
explicar_pasta_incompleta() { # o que falta nesta pasta para ela ser o OmniFlow
  local f faltam=()
  for f in .git docker-compose.yml Dockerfile artisan scripts/lib/evolution-go-common.sh; do [[ -e "$SCRIPT_DIR/$f" ]] || faltam+=("$f"); done
  printf '  A pasta %s não é uma instalação completa do OmniFlow (faltam: %s).\n' "$SCRIPT_DIR" "${faltam[*]}"
  if [[ -d "$SCRIPT_DIR/infra/evolution-go/.env" ]]; then
    printf '  Ela tem uma PASTA infra/evolution-go/.env: o Docker a criou ao reiniciar um contêiner depois que a pasta\n'
    printf '  original do sistema foi apagada ou movida. Pode ser apagada depois que a instalação estiver funcionando.\n'
  fi
}

if [[ ! -f "$SCRIPT_DIR/scripts/lib/evolution-go-common.sh" ]]; then
  for a in "$@"; do case "$a" in -h|--ajuda|--help) ajuda ;; esac; done
  for a in "$@"; do
    case "$a" in
      --atualizar|--diagnostico|--desinstalar)
        REAL="$(instalacao_existente)"
        explicar_pasta_incompleta
        if [[ -n "$REAL" ]]; then
          printf '  A instalação do OmniFlow está em %s. Continuando por lá.\n\n' "$REAL"
          exec bash "$REAL/instalar.sh" "$@"
        fi
        printf '\n  ✗ Não encontrei nenhuma instalação do OmniFlow nesta máquina (procurei em %s, %s/omniflow,\n' "$DESTINO" "${HOME:-~}"
        printf '    na pasta atual e nos contêineres do Docker). Para instalar: bash instalar.sh (veja docs/instalacao/README.md).\n' >&2
        exit 1 ;;
    esac
  done
  printf '\n\033[1mOmniFlow · baixando o sistema\033[0m\n'
  # Token e destino passados como opção valem já para o download
  prev=""
  for a in "$@"; do
    case "$prev" in --token) GITHUB_TOKEN="$a" ;; --destino) DESTINO="$a" ;; esac
    case "$a" in --token=*) GITHUB_TOKEN="${a#*=}" ;; --destino=*) DESTINO="${a#*=}" ;; esac
    prev="$a"
  done
  COMPUTADOR=0
  for a in "$@"; do [[ "$a" == "--docker" ]] && COMPUTADOR=1; done
  case "${1:-}" in
    --cpanel) PASTA="$SCRIPT_DIR" ;;          # a pasta onde o arquivo foi colocado (ex.: ~/omniflow)
    --local)  PASTA="$PWD/omniflow" ;;
    *) if [[ "$COMPUTADOR" == "1" ]]; then PASTA="$PWD/omniflow"; else
      [[ "$(id -u)" == "0" ]] || { echo "  ✗ Rode como administrador: sudo bash instalar.sh (no computador: bash instalar.sh --local)" >&2; exit 1; }
      PASTA="$DESTINO"; fi ;;
  esac
  pedir_token
  if [[ "${1:-}" == "--cpanel" || "${1:-}" == "--local" ]] && baixar_pacote "$PASTA"; then
    echo "  ✓ Pacote pronto da última versão extraído em $PASTA"
  else
    baixar_codigo "$PASTA"
    echo "  ✓ Sistema baixado em $PASTA"
  fi
  export GITHUB_TOKEN="${GITHUB_TOKEN:-}" DESTINO
  exec bash "$PASTA/instalar.sh" "$@"
fi

ROOT="$SCRIPT_DIR"
# shellcheck source=scripts/lib/evolution-go-common.sh
source "${ROOT}/scripts/lib/evolution-go-common.sh"

# Atualizar, diagnosticar e desinstalar acontecem na instalação de verdade (que pode estar em outra pasta)
ACAO_MANUTENCAO=""
for a in "$@"; do case "$a" in --atualizar|--diagnostico|--desinstalar) ACAO_MANUTENCAO="${a#--}" ;; esac; done
if [[ -n "$ACAO_MANUTENCAO" ]] && ! instalacao_valida "$ROOT"; then
  REAL="$(localizar_instalacoes | grep -vx "$ROOT" | head -n 1 || true)"
  if [[ -n "$REAL" ]]; then
    warn "Esta pasta (${ROOT}) não tem uma instalação do OmniFlow. A instalação está em ${REAL}: continuando por lá."
    exec bash "${REAL}/instalar.sh" "$@"
  fi
  if [[ "$ACAO_MANUTENCAO" != "diagnostico" ]]; then
    erro_explicado "Não há instalação do OmniFlow para ${ACAO_MANUTENCAO}." \
      "A pasta ${ROOT} não tem o arquivo .env de uma instalação e nenhuma outra instalação foi encontrada nesta máquina." \
      "Para instalar: $([[ "$(id -u)" == 0 ]] && echo 'sudo ')bash ${ROOT}/instalar.sh  (veja docs/instalacao/README.md)." 0
    exit 1
  fi
fi
case "$ACAO_MANUTENCAO" in
  diagnostico)
    args=(); for a in "$@"; do [[ "$a" == "--diagnostico" ]] || args+=("$a"); done
    exec bash "${ROOT}/scripts/diagnostico.sh" ${args[@]+"${args[@]}"} ;;
  desinstalar)
    args=(); for a in "$@"; do [[ "$a" == "--desinstalar" ]] || args+=("$a"); done
    exec bash "${ROOT}/scripts/desinstalar.sh" ${args[@]+"${args[@]}"} ;;
  atualizar)
    # Hospedagem (cPanel) e computador sem Docker: o pacote do último código, com backup e volta automática
    if [[ "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE)" == "hospedagem" ]]; then
      # shellcheck source=scripts/lib/instalar-hospedagem.sh
      source "${ROOT}/scripts/lib/instalar-hospedagem.sh"
      atualizar_hospedagem
      exit $?
    fi ;;
esac

# Computador e cPanel: instalação sem root, terminada pelo instalador do navegador
case "${1:-}" in
  --local|--cpanel)
    # shellcheck source=scripts/lib/instalar-hospedagem.sh
    source "${ROOT}/scripts/lib/instalar-hospedagem.sh"
    if [[ "$1" == "--local" ]]; then instalar_local; else instalar_cpanel; fi
    exit 0 ;;
esac

# -----------------------------------------------------------------------------
# Opções
# -----------------------------------------------------------------------------
MODO="${MODO:-}"; DOMINIO="${DOMINIO:-}"; EMPRESA="${EMPRESA:-}"; ADMIN_NOME="${ADMIN_NOME:-}"
ADMIN_EMAIL="${ADMIN_EMAIL:-}"; ADMIN_SENHA="${ADMIN_SENHA:-}"; EMAIL_SSL="${EMAIL_SSL:-}"; PORTA="${PORTA:-}"
EVOLUTION_EMAIL="${EVOLUTION_EMAIL:-}"; SEM_EVOLUTION_GO="${SEM_EVOLUTION_GO:-0}"; GITHUB_TOKEN="${GITHUB_TOKEN:-}"
DOMINIO_EVOLUTION="${DOMINIO_EVOLUTION:-}"; SEM_BOB="${SEM_BOB:-0}"; SEM_MOTOR="${SEM_MOTOR:-0}"
UPDATE=0; LOCAL="${LOCAL:-0}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --modo)              MODO="${2:-}"; shift 2 ;;            --modo=*)            MODO="${1#*=}"; shift ;;
    --dominio)           DOMINIO="${2:-}"; shift 2 ;;         --dominio=*)         DOMINIO="${1#*=}"; shift ;;
    --empresa)           EMPRESA="${2:-}"; shift 2 ;;         --empresa=*)         EMPRESA="${1#*=}"; shift ;;
    --nome)              ADMIN_NOME="${2:-}"; shift 2 ;;      --nome=*)            ADMIN_NOME="${1#*=}"; shift ;;
    --email)             ADMIN_EMAIL="${2:-}"; shift 2 ;;     --email=*)           ADMIN_EMAIL="${1#*=}"; shift ;;
    --senha)             ADMIN_SENHA="${2:-}"; shift 2 ;;     --senha=*)           ADMIN_SENHA="${1#*=}"; shift ;;
    --email-ssl)         EMAIL_SSL="${2:-}"; shift 2 ;;       --email-ssl=*)       EMAIL_SSL="${1#*=}"; shift ;;
    --porta)             PORTA="${2:-}"; shift 2 ;;           --porta=*)           PORTA="${1#*=}"; shift ;;
    --evolution-email)   EVOLUTION_EMAIL="${2:-}"; shift 2 ;; --evolution-email=*) EVOLUTION_EMAIL="${1#*=}"; shift ;;
    --dominio-evolution) DOMINIO_EVOLUTION="${2:-}"; shift 2 ;; --dominio-evolution=*) DOMINIO_EVOLUTION="${1#*=}"; shift ;;
    --token)             GITHUB_TOKEN="${2:-}"; shift 2 ;;    --token=*)           GITHUB_TOKEN="${1#*=}"; shift ;;
    --destino)           shift 2 ;;                           --destino=*)         shift ;;
    --sem-evolution-go)  SEM_EVOLUTION_GO=1; shift ;;
    --sem-bob)           SEM_BOB=1; shift ;;
    --sem-motor)         SEM_MOTOR=1; shift ;;
    --docker)            LOCAL=1; shift ;;
    --atualizar)         UPDATE=1; ASSUME_YES=1; shift ;;
    --tempo-limite)      OMNIFLOW_TEMPO_LIMITE="${2:-600}"; shift 2 ;; --tempo-limite=*) OMNIFLOW_TEMPO_LIMITE="${1#*=}"; shift ;;
    --tentativas)        OMNIFLOW_TENTATIVAS="${2:-2}"; shift 2 ;;   --tentativas=*)   OMNIFLOW_TENTATIVAS="${1#*=}"; shift ;;
    -y|--sim)            ASSUME_YES=1; shift ;;
    -h|--ajuda|--help)   ajuda ;;
    *) fail "Opção desconhecida: $1 (use --ajuda)" ;;
  esac
done

ETAPA="início"
ETAPA_ANTERIOR="$(etapa_interrompida || true)" # instalação anterior que não terminou (lida antes de marcar esta)
etapa() { ETAPA="$*"; info "$*"; marcar_em_andamento "$*"; relatorio_etapa ETAPA "$*"; }
ATUALIZANDO="${OMNIFLOW_ATUALIZANDO:-0}"

# Volta o código de uma instalação por pacote (sem git) para a cópia feita antes da atualização
restaurar_pacote() { # restaurar_pacote ARQUIVO.tar.gz
  local snap="$1" lista
  [[ -f "$snap" ]] || return 1
  lista="$(mktemp)"
  tar -tzf "$snap" | sed 's#^\./##; s#/$##' | sort -u >"$lista" || { rm -f "$lista"; return 1; }
  # arquivos que só existem no código novo saem (uma migração nova não pode rodar no código antigo)
  if [[ -d "$ROOT/.git" ]]; then
    git -C "$ROOT" ls-files 2>/dev/null | sort -u | comm -13 "$lista" - | while IFS= read -r f; do rm -f "${ROOT:?}/$f"; done
  fi
  tar -xzf "$snap" -C "$ROOT" || { rm -f "$lista"; return 1; }
  grep -qx '.git' "$lista" || rm -rf "${ROOT:?}/.git" # era uma instalação por pacote: continua sendo
  rm -f "$lista"
}

falhou() {
  local codigo=$? linha="${1:-?}"
  # Dentro de um $(...) o erro só encerra o subshell: quem decide e explica é o instalador principal
  if (( BASH_SUBSHELL > 0 )); then exit "$codigo"; fi
  trap - ERR
  [[ "$codigo" != "0" ]] || codigo=1
  printf '\n%s ✗ A %s parou na etapa "%s" (código %s, linha %s).%s\n' "$C_RED" \
    "$([[ "$ATUALIZANDO" == "1" ]] && echo atualização || echo instalação)" "$ETAPA" "$codigo" "$linha" "$C_RESET" >&2
  relatorio_etapa FALHA "Parou na etapa \"${ETAPA}\" (código ${codigo}, linha ${linha})"
  # A volta para o código anterior também falhou: avisa com franqueza, sem prometer o que não aconteceu
  if [[ -n "${OMNIFLOW_FALHA_ETAPA:-}" ]]; then
    gravar_relatorio "atualizacao-falhou-sem-reverter"
    # Última tentativa de deixar o site no ar: a imagem que funcionava antes da atualização
    if [[ "$(install_mode)" == "docker" ]] && docker tag omniflow/app:anterior omniflow/app:local 2>/dev/null; then
      compose up -d --no-deps omniflow worker scheduler >/dev/null 2>&1 && printf '   Imagem anterior religada.\n' >&2
    fi
    garantir_no_ar >&2 || true
    erro_explicado "A atualização falhou e a volta automática para o código anterior também falhou." \
      "A atualização parou em \"${OMNIFLOW_FALHA_ETAPA}\" e a reinstalação do código anterior parou em \"${ETAPA}\"." \
      "O sistema pode estar fora do ar. Rode o diagnóstico (abaixo) e siga docs/instalacao/recuperacao.md. Backup do banco e dos .env: ${OMNIFLOW_BACKUP_ATUALIZACAO:-storage/app/backups}."
    exit "$codigo"
  fi
  # Atualização que falhou: volta para o código que estava funcionando e reaplica, sem perder dados
  local anterior="${OMNIFLOW_CODIGO_ANTERIOR:-}" pacote="${OMNIFLOW_CODIGO_ANTERIOR_TAR:-}"
  if [[ -n "$anterior" ]] && git -C "$ROOT" cat-file -e "${anterior}^{commit}" 2>/dev/null; then
    printf '   Voltando para o código anterior (%s) para o sistema seguir no ar...\n' "${anterior:0:7}" >&2
    # Docker: a imagem que estava no ar volta na hora (sem montar de novo nem depender da internet)
    if [[ "$(install_mode)" == "docker" ]] \
      && [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' omniflow/app:anterior 2>/dev/null)" == "$anterior" ]] \
      && docker tag omniflow/app:anterior omniflow/app:local; then
      compose up -d --no-deps omniflow worker scheduler >/dev/null 2>&1 \
        && printf '   Imagem anterior religada (%s): o site volta enquanto o instalador termina de conferir.\n' "${anterior:0:7}" >&2
    fi
    git -C "$ROOT" checkout -q -f "$anterior" && git -C "$ROOT" rev-parse HEAD > "${ROOT}/COMMIT"
    exec env GITHUB_TOKEN="${GITHUB_TOKEN:-}" OMNIFLOW_CODIGO_ANTERIOR="" OMNIFLOW_CODIGO_ANTERIOR_TAR="" OMNIFLOW_FALHA_ETAPA="$ETAPA" \
      OMNIFLOW_ATUALIZANDO=1 bash "${ROOT}/instalar.sh" -y
  elif [[ -n "$pacote" ]] && restaurar_pacote "$pacote"; then
    printf '   Código anterior restaurado da cópia %s; reaplicando para o sistema seguir no ar...\n' "${pacote##*/}" >&2
    exec env GITHUB_TOKEN="${GITHUB_TOKEN:-}" OMNIFLOW_CODIGO_ANTERIOR="" OMNIFLOW_CODIGO_ANTERIOR_TAR="" OMNIFLOW_FALHA_ETAPA="$ETAPA" \
      OMNIFLOW_ATUALIZANDO=1 bash "${ROOT}/instalar.sh" -y
  fi
  if [[ "$ATUALIZANDO" == "1" ]]; then
    gravar_relatorio "atualizacao-falhou-sem-reverter"
    garantir_no_ar >&2 || true
    printf '   Não houve volta automática: não existe uma cópia do código anterior para restaurar.\n' >&2
    printf '   Os dados (bancos, volumes e .env) não foram tocados. Backup: %s\n' "${OMNIFLOW_BACKUP_ATUALIZACAO:-storage/app/backups}" >&2
  else
    gravar_relatorio "instalacao-interrompida"
    printf '   Corrija o que a mensagem acima indicar e rode o mesmo comando de novo: ele continua de onde parou\n' >&2
    printf '   e não apaga senhas, chaves nem dados.\n' >&2
  fi
  printf '   Ajuda: docs/instalacao/problemas-comuns.md · Relatório: %s\n' "${RELATORIO_ARQUIVO:-storage/logs/instalador}" >&2
  printf '   Diagnóstico: %sbash %s/instalar.sh --diagnostico\n' "$([[ "$(id -u)" == 0 ]] && echo 'sudo ')" "$ROOT" >&2
  exit "$codigo"
}
trap 'falhou $LINENO' ERR
# Um erro explicado (fail) também passa por falhou: relatório, volta do código na atualização e orientação
fail() { printf '%s ✗ %s%s\n' "${C_RED}" "$*" "${C_RESET}" >&2; (exit 1) || falhou "${BASH_LINENO[0]:-?}"; }

confirmar() { # confirmar "Pergunta" -> sim (padrão) ou não; sem terminal (ou com -y) responde não
  local r=""
  pode_perguntar || return 1
  read -r -p "  $1 [S/n]: " r <"$ENTRADA" || return 1
  [[ -z "$r" || "$r" =~ ^[sSyY] ]]
}

sudo_ok() { # dá para usar o sudo? (pede a senha no terminal; com -y, só se não pedir senha)
  command -v sudo >/dev/null 2>&1 || return 1
  if pode_perguntar; then sudo -v <"$ENTRADA"; else sudo -n true 2>/dev/null; fi
}

com_grupo_docker() { # o usuário entrou no grupo docker, mas esta sessão ainda não: continua com o grupo, sem sair da sessão
  [[ "${OMNIFLOW_SG:-0}" != "1" ]] || fail "$(docker_explicar sem-permissao)"
  command -v sg >/dev/null 2>&1 || fail "Seu usuário já está no grupo docker, mas esta sessão ainda não. Rode: newgrp docker  e depois o mesmo comando (ou saia e entre de novo na sessão)."
  info "Continuando com o grupo docker nesta sessão (não precisa sair e entrar de novo)"
  exec sg docker -c "$(printf '%q ' env OMNIFLOW_SG=1 bash "${ROOT}/instalar.sh" "${ARGS_ORIGINAIS[@]}")"
}

docker_desktop_esperar() { # Docker Desktop (macOS/WSL): abre e espera até 2 minutos
  [[ "$(uname -s)" != "Darwin" ]] || open -a Docker >/dev/null 2>&1 || true
  info "Esperando o Docker Desktop ficar pronto (até 2 minutos)"
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && return 0; sleep 2; done
  return 1
}

preparar_docker_local() { # computador: confere o Docker e resolve o que der (serviço parado, grupo docker), explicando
  local estado wsl=0 usuario
  usuario="$(id -un)"
  grep -qi microsoft /proc/version 2>/dev/null && wsl=1
  estado="$(docker_estado)"
  if [[ "$estado" == "sem-docker" && "$(uname -s)" == "Linux" && "$wsl" == "0" ]] && command -v apt-get >/dev/null 2>&1; then
    warn "$(docker_explicar sem-docker)"
    if confirmar "Instalar o Docker agora? (usa o instalador oficial e pede a senha do sudo)" && sudo_ok; then
      curl -fsSL https://get.docker.com | sudo sh || fail "O Docker não instalou. Veja a mensagem acima e https://docs.docker.com/engine/install/"
      sudo systemctl enable --now docker >/dev/null 2>&1 || true
      [[ "$(id -u)" == "0" ]] || sudo usermod -aG docker "$usuario"
      estado="$(docker_estado)"
    fi
  fi
  if [[ "$estado" == "parado" ]]; then
    if [[ "$(uname -s)" == "Darwin" || "$wsl" == "1" ]]; then
      docker_desktop_esperar && estado="$(docker_estado)"
    elif command -v systemctl >/dev/null 2>&1; then
      warn "O serviço do Docker está parado."
      if [[ "$(id -u)" == "0" ]]; then systemctl enable --now docker >/dev/null 2>&1 || true
      elif confirmar "Ligar o Docker agora (sudo systemctl enable --now docker)?" && sudo_ok; then
        sudo systemctl enable --now docker >/dev/null 2>&1 || true
      fi
      for _ in $(seq 1 15); do [[ "$(docker_estado)" == "parado" ]] || break; sleep 2; done
      estado="$(docker_estado)"
    fi
  fi
  if [[ "$estado" == "sem-permissao" ]]; then
    if id -nG "$usuario" 2>/dev/null | tr ' ' '\n' | grep -qx docker \
      || getent group docker 2>/dev/null | cut -d: -f4 | tr ',' '\n' | grep -qx "$usuario"; then
      com_grupo_docker
    fi
    warn "$(docker_explicar sem-permissao)"
    if confirmar "Colocar o usuário ${usuario} no grupo docker agora? (pede a senha do sudo)" && sudo_ok; then
      sudo groupadd -f docker && sudo usermod -aG docker "$usuario" && ok "Usuário ${usuario} adicionado ao grupo docker"
      com_grupo_docker
    fi
    fail "Sem acesso ao Docker. Faça um dos jeitos acima e rode o mesmo comando de novo."
  fi
  [[ "$estado" == "ok" ]] || fail "$(docker_explicar "$estado")"
  ok "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null) · Compose $(docker compose version --short 2>/dev/null)"
}

[[ "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_LOCAL)" != "1" ]] || LOCAL=1
if [[ "$LOCAL" == "1" ]]; then
  # Computador (Linux, macOS ou WSL) com Docker: tudo em contêineres, sem mexer no sistema operacional
  preparar_docker_local
else
  [[ "$(id -u)" == "0" ]] || fail "Rode como administrador: sudo bash instalar.sh (no computador: bash instalar.sh --docker ou --local)"
fi

if [[ "$ATUALIZANDO" == "1" && "$UPDATE" != "1" ]]; then title "OmniFlow · aplicando a atualização"
elif [[ "$UPDATE" == "1" ]]; then title "OmniFlow · atualização"
elif [[ "$LOCAL" == "1" ]]; then title "OmniFlow · instalação completa no computador (Docker)"; else title "OmniFlow · instalação no servidor"; fi
iniciar_registro "$([[ "$ATUALIZANDO" == "1" || "$UPDATE" == "1" ]] && echo atualizacao || echo instalacao)"
[[ -z "${OMNIFLOW_REGISTRO:-}" ]] || info "Registro desta execução, sem senhas: ${OMNIFLOW_REGISTRO#"${ROOT}"/}"

# Estruturas erradas deixadas pelo Docker (uma PASTA no lugar do .env) são corrigidas antes de tudo,
# senão nenhum comando do Docker Compose funciona nesta pasta. A pasta errada é guardada, nunca apagada.
for arq_cfg in "$OMNIFLOW_ENV" "$EVO_ENV"; do
  case "$(tipo_caminho "$arq_cfg")" in
    pasta|link-quebrado|outro)
      etapa "Corrigindo ${arq_cfg#"${ROOT}"/}"
      r_cfg=0
      if [[ "$arq_cfg" == "$OMNIFLOW_ENV" ]]; then preparar_arquivo_config "$arq_cfg" "${ROOT}/.env.example" || r_cfg=$?
      else preparar_arquivo_config "$arq_cfg" "$EVO_ENV_EXAMPLE" || r_cfg=$?; fi
      [[ "$r_cfg" == "0" || "$r_cfg" == "10" ]] || fail "Não deu para corrigir ${arq_cfg#"${ROOT}"/} (veja acima)."
      [[ "$r_cfg" != "10" ]] || recuperar_credenciais_docker
      relatorio_etapa OK "${arq_cfg#"${ROOT}"/} era uma pasta criada pelo Docker: guardada e recriada como arquivo" ;;
  esac
done

# -----------------------------------------------------------------------------
# 1. Servidor
# -----------------------------------------------------------------------------
if [[ "$LOCAL" == "1" ]]; then
  MEM_MB=0
  etapa "Conferindo o computador"
  ok "Sistema: $(uname -s) $(uname -r) · arquitetura $(uname -m)"
  case "$(uname -m)" in x86_64|amd64|aarch64|arm64) ;; *) fail "Arquitetura $(uname -m) não suportada pelas imagens do OmniFlow (use x86_64 ou arm64)." ;; esac
  conferir_recursos || fail "Espaço em disco insuficiente (veja acima)."
else
etapa "Conferindo o servidor"
if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    ubuntu) case "${VERSION_ID:-}" in 22.04|24.04) ok "Sistema: ${PRETTY_NAME}" ;; *) warn "${PRETTY_NAME}: testado no Ubuntu 22.04 e 24.04. Continuando." ;; esac ;;
    debian) case "${VERSION_ID:-}" in 12|13) ok "Sistema: ${PRETTY_NAME}" ;; *) warn "${PRETTY_NAME}: testado no Debian 12. Continuando." ;; esac ;;
    *) fail "Sistema ${PRETTY_NAME:-desconhecido}: o instalador automático é para Ubuntu 22.04/24.04 ou Debian 12. Em hospedagem use --cpanel; no computador, --local." ;;
  esac
fi
command -v apt-get >/dev/null 2>&1 || fail "apt-get não encontrado: use Ubuntu ou Debian."
case "$(uname -m)" in x86_64|amd64|aarch64|arm64) ok "Arquitetura: $(uname -m)" ;; *) fail "Arquitetura $(uname -m) não suportada (use x86_64 ou arm64)." ;; esac
FALTAM=()
for bin in curl openssl git ss crontab; do command -v "$bin" >/dev/null 2>&1 || FALTAM+=("$bin"); done
if (( ${#FALTAM[@]} > 0 )); then
  apt-get update -qq
  apt_install curl openssl git iproute2 cron ca-certificates
fi
MEM_MB="$(memoria_mb)"
conferir_recursos || fail "Espaço em disco insuficiente (veja acima)."
fi

PREV_MODE="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE)"
[[ "$PREV_MODE" == "docker" || "$PREV_MODE" == "vps" ]] || PREV_MODE=""
# Token para repositório privado: o da linha de comando, o salvo no painel (Acesso ao GitHub) ou o do .env
if [[ -z "$GITHUB_TOKEN" && -n "$PREV_MODE" ]]; then
  GITHUB_TOKEN="$(token_github)"
  [[ -z "$GITHUB_TOKEN" || "$GITHUB_TOKEN" == "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_TOKEN)" ]] || export OMNIFLOW_TOKEN_DO_PAINEL=1
fi
[[ -n "$GITHUB_TOKEN" ]] || GITHUB_TOKEN="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_TOKEN)"
# Ramo que as atualizações acompanham (o mesmo do painel): OMNIFLOW_UPDATE_BRANCH no .env, padrão main
if [[ "$RAMO" == "main" ]]; then RAMO="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_BRANCH | grep . || echo main)"; fi

# Cópia dentro de /root ou /home (ex.: zip extraído ali): o servidor web não lê essas pastas.
# A primeira instalação copia o sistema para $DESTINO e continua de lá.
if [[ "$LOCAL" != "1" && -z "$PREV_MODE" && "$ROOT" != "$DESTINO" && ( "$ROOT" == /root/* || "$ROOT" == /home/* ) ]]; then
  [[ ! -f "$DESTINO/.env" ]] || fail "Já existe uma instalação em $DESTINO. Para atualizá-la: sudo bash $DESTINO/instalar.sh --atualizar"
  etapa "Copiando o sistema para $DESTINO"
  mkdir -p "$DESTINO"
  (cd "$ROOT" && tar --exclude=./node_modules --exclude=./vendor -cf - .) | (cd "$DESTINO" && tar -xf -)
  ok "Sistema copiado para $DESTINO (a pasta $ROOT pode ser apagada depois)"
  trap - ERR
  exec env GITHUB_TOKEN="$GITHUB_TOKEN" bash "$DESTINO/instalar.sh" "${ARGS_ORIGINAIS[@]}"
fi

# -----------------------------------------------------------------------------
# Atualização: backup, código novo e reaplica tudo com a versão nova do instalador
# -----------------------------------------------------------------------------
# backup_banco_atualizacao PASTA -> backup do banco antes de atualizar (pelo sistema; se não der, mysqldump)
backup_banco_atualizacao() {
  local pasta="$1" arq
  if run_artisan omniflow:backup >/dev/null 2>&1; then ok "Backup do banco feito pelo sistema (Backup/Restore no painel)"; return 0; fi
  arq="${pasta}/banco-$(agora).sql.gz"
  if [[ "$PREV_MODE" == "docker" ]]; then
    docker exec -i omniflow-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --routines --triggers "$MYSQL_DATABASE"' 2>/dev/null | gzip >"$arq"
  else
    MYSQL_PWD="$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)" mysqldump -h 127.0.0.1 -u "$(env_get "$OMNIFLOW_ENV" DB_USERNAME)" \
      --single-transaction --routines --triggers "$(env_get "$OMNIFLOW_ENV" DB_DATABASE)" 2>/dev/null | gzip >"$arq"
  fi
  if [[ -s "$arq" ]] && (( $(gzip -dc "$arq" 2>/dev/null | head -c 4096 | wc -c) > 100 )); then
    chmod 600 "$arq"; ok "Backup do banco feito com mysqldump: ${arq#"${ROOT}"/}"; return 0
  fi
  rm -f "$arq"; return 1
}

if [[ "$UPDATE" == "1" ]]; then
  ATUALIZANDO=1
  if [[ -z "$PREV_MODE" ]]; then
    erro_explicado "Nada para atualizar em ${ROOT}." \
      "Esta pasta tem o código, mas o .env não registra uma instalação concluída (OMNIFLOW_INSTALL_MODE vazio)." \
      "Se a instalação parou no meio, rode sem --atualizar para terminá-la: sudo bash ${ROOT}/instalar.sh" 1
    exit 1
  fi
  METODO="$(metodo_atualizacao "$ROOT")"
  ok "Instalação encontrada em ${ROOT} (modo ${PREV_MODE}, $([[ "$METODO" == git ]] && echo "código pelo git, commit $(git -C "$ROOT" rev-parse --short HEAD)" || echo 'instalada por pacote, sem git'))"
  [[ "$PREV_MODE" != "docker" ]] || [[ -f "${ROOT}/docker-compose.yml" ]] || fail "Falta ${ROOT}/docker-compose.yml: a pasta está incompleta (rode o diagnóstico)."
  BACKUP_ATUALIZACAO="$(pasta_backups)/atualizacao-$(agora)"
  mkdir -p "$BACKUP_ATUALIZACAO" && chmod 700 "$BACKUP_ATUALIZACAO"
  etapa "Backup antes de atualizar (banco e configurações)"
  cp -a "$OMNIFLOW_ENV" "${BACKUP_ATUALIZACAO}/omniflow.env" 2>/dev/null || true
  [[ ! -f "$EVO_ENV" ]] || cp -a "$EVO_ENV" "${BACKUP_ATUALIZACAO}/evolution-go.env" 2>/dev/null || true
  ok "Arquivos .env copiados para ${BACKUP_ATUALIZACAO#"${ROOT}"/}"
  if ! backup_banco_atualizacao "$BACKUP_ATUALIZACAO"; then
    if [[ "${OMNIFLOW_ATUALIZAR_SEM_BACKUP:-0}" == "1" ]]; then
      warn "Sem backup do banco (OMNIFLOW_ATUALIZAR_SEM_BACKUP=1): seguindo por sua conta."
    else
      erro_explicado "A atualização não começou: não foi possível fazer o backup do banco." \
        "Nem o backup do sistema nem o mysqldump funcionaram (banco parado ou sem acesso). Atualizar sem backup arriscaria os seus dados." \
        "Rode o diagnóstico para ver o que está parado. Para atualizar mesmo assim: sudo OMNIFLOW_ATUALIZAR_SEM_BACKUP=1 bash ${ROOT}/instalar.sh --atualizar"
      gravar_relatorio "atualizacao-nao-iniciada"
      exit 1
    fi
  fi
  antes="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)"; SNAPSHOT=""
  if [[ "$METODO" == "pacote" ]]; then
    # Sem git não há "commit anterior": guarda uma cópia do código para poder voltar de verdade se falhar
    SNAPSHOT="${BACKUP_ATUALIZACAO}/codigo-anterior.tar.gz"
    tar -czf "$SNAPSHOT" -C "$ROOT" --exclude=./vendor --exclude=./node_modules --exclude=./storage \
      --exclude=./.env --exclude=./infra/evolution-go/.env --exclude=./infra/whatsapp-bob/.env . 2>/dev/null \
      && ok "Cópia do código atual guardada (para voltar se algo falhar)" || { SNAPSHOT=""; warn "Não deu para copiar o código atual: se a atualização falhar, não haverá volta automática."; }
  fi
  etapa "Baixando o último código do GitHub (ramo ${RAMO})"
  baixar_codigo "$ROOT"
  if [[ -n "$antes" && "$antes" == "$(git -C "$ROOT" rev-parse HEAD)" ]]; then
    ok "Código já é o mais recente do GitHub (${antes:0:7}); reaplicando a configuração"
  else
    ok "Código: ${antes:0:7}${antes:+ → }$(git -C "$ROOT" log -1 --format='%h %s')"
  fi
  trap - ERR
  # Se algo falhar daqui em diante, o instalador volta sozinho para o código anterior (veja falhou)
  exec env GITHUB_TOKEN="$GITHUB_TOKEN" OMNIFLOW_CODIGO_ANTERIOR="$antes" OMNIFLOW_CODIGO_ANTERIOR_TAR="$SNAPSHOT" \
    OMNIFLOW_ATUALIZANDO=1 OMNIFLOW_BACKUP_ATUALIZACAO="$BACKUP_ATUALIZACAO" OMNIFLOW_ATUALIZACAO_DE="${antes:-pacote}" \
    bash "${ROOT}/instalar.sh" -y
fi

# -----------------------------------------------------------------------------
# 2. Perguntas (só na primeira instalação; depois os dados vêm do .env)
# -----------------------------------------------------------------------------
CURRENT_URL="$(env_get "$OMNIFLOW_ENV" APP_URL)"
# Instalação completa = modo gravado + super administrador no banco. Uma instalação que parou no meio
# volta a perguntar (com as respostas anteriores como padrão) e continua de onde parou.
FIRST_INSTALL=1
if [[ -n "$PREV_MODE" ]] && run_artisan omniflow:admin --check >/dev/null 2>&1; then FIRST_INSTALL=0; fi

# O que está acontecendo nesta pasta: primeira instalação, reinstalação, instalação interrompida...
SITUACAO="$(situacao_instalacao "$([[ "$FIRST_INSTALL" == "0" ]] && echo 1 || echo 0)" "$ETAPA_ANTERIOR")"
PASTA_CONTEINERES="$(pasta_dos_conteineres)"
case "$SITUACAO" in
  primeira)     ok "Primeira instalação nesta pasta" ;;
  reinstalacao) ok "Instalação existente: $([[ "$ATUALIZANDO" == "1" ]] && echo 'aplicando a atualização' || echo 'reaplicando a configuração') (senhas, chaves e dados mantidos)" ;;
  interrompida)
    warn "A instalação anterior não terminou${ETAPA_ANTERIOR:+ (parou em \"${ETAPA_ANTERIOR}\")}. Continuando de onde parou, com as mesmas senhas." ;;
  volumes-sem-config)
    warn "Há volumes do Docker de uma instalação anterior do OmniFlow, mas esta pasta não tem a configuração dela."
    warn "  Os volumes NÃO serão apagados. As senhas novas serão sincronizadas com os bancos que já existem." ;;
  conteineres-de-outra-pasta)
    if instalacao_valida "$PASTA_CONTEINERES"; then
      erro_explicado "Já existe uma instalação do OmniFlow em ${PASTA_CONTEINERES}." \
        "Os contêineres do OmniFlow desta máquina foram criados a partir daquela pasta, e duas instalações não podem usar os mesmos contêineres." \
        "Para atualizá-la: $([[ "$(id -u)" == 0 ]] && echo 'sudo ')bash ${PASTA_CONTEINERES}/instalar.sh --atualizar  (ou desinstale-a antes: --desinstalar)." 1
      exit 1
    fi
    warn "Os contêineres do OmniFlow foram criados a partir de ${PASTA_CONTEINERES}, que não existe mais ou está incompleta."
    warn "  Esta pasta (${ROOT}) assume a instalação: os contêineres são recriados daqui e os volumes (bancos, sessões) são mantidos." ;;
esac
relatorio_etapa OK "Situação: ${SITUACAO}"

if [[ "$LOCAL" == "1" ]]; then
  MODO=docker
  cat <<TXT

  Instala o sistema completo no seu computador: OmniFlow, MySQL, fila, tarefas agendadas e a
  Evolution Go (WhatsApp), tudo em contêineres do Docker. Abre em http://localhost:${PORTA:-8080}

TXT
elif [[ "$FIRST_INSTALL" == "1" ]]; then
  cat <<TXT

  Antes de continuar: no painel do seu domínio, crie um registro A apontando o endereço do
  sistema (ex.: atendimento.suaempresa.com.br) para o IP desta VPS. Sem domínio, o sistema
  fica no IP, sem HTTPS (dá para colocar o domínio depois em Sistema › Domínios e SSL).

  Tipo de instalação:
    1) Docker (recomendado): tudo em contêineres, isolado e fácil de atualizar
    2) Direto no servidor: Nginx + PHP 8.5 + MariaDB (a Evolution Go fica em Docker ao lado)

TXT
  if [[ -z "$MODO" && -z "$PREV_MODE" ]]; then perguntar MODO "Escolha 1 ou 2" "1"; fi
fi
case "${MODO:-$PREV_MODE}" in 1|docker|"") MODO=docker ;; 2|vps) MODO=vps ;; *) fail "--modo deve ser docker ou vps" ;; esac
if [[ -n "$PREV_MODE" && "$PREV_MODE" != "$MODO" ]]; then
  fail "Este servidor já está instalado no modo ${PREV_MODE}. Para trocar, faça backup e instale em outra VPS (ou outra pasta com --destino)."
fi
[[ "$MODO" == "docker" ]] && SEM_EVOLUTION_GO=0

if [[ -z "$DOMINIO" && "$CURRENT_URL" == https://* ]]; then DOMINIO="${CURRENT_URL#https://}"; fi
if [[ "$FIRST_INSTALL" == "1" && "$LOCAL" != "1" ]]; then
  perguntar DOMINIO "Domínio do sistema, sem http (Enter = usar o IP, sem HTTPS)" ""
fi
DOMINIO="${DOMINIO#http://}"; DOMINIO="${DOMINIO#https://}"; DOMINIO="${DOMINIO%%/*}"
DOMINIO="$(printf '%s' "$DOMINIO" | tr 'A-Z' 'a-z')"
[[ -z "$DOMINIO" ]] || valid_domain "$DOMINIO" || fail "Domínio inválido: '$DOMINIO'. Exemplo: atendimento.suaempresa.com.br"

if [[ "$FIRST_INSTALL" == "1" ]]; then
  perguntar EMPRESA "Nome da empresa/sistema (aparece nas telas)" "OmniFlow"
  EMPRESA="${EMPRESA//[\"\\\$\`]/}"
  if ! run_artisan omniflow:admin --check >/dev/null 2>&1; then
    perguntar ADMIN_NOME "Seu nome (super administrador)" "Administrador"
    perguntar ADMIN_EMAIL "Seu e-mail (é o login do sistema)" ""
    [[ -n "$ADMIN_EMAIL" ]] || ADMIN_EMAIL="admin@${DOMINIO:-omniflow.local}"
    [[ "$ADMIN_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || fail "E-mail inválido: '$ADMIN_EMAIL'."
    perguntar_senha ADMIN_SENHA "Senha de acesso (mínimo 8 caracteres; Enter gera uma forte)"
    if [[ -z "$ADMIN_SENHA" ]]; then ADMIN_SENHA="$(random_secret 6)Of!"; SENHA_GERADA=1; fi
    [[ ${#ADMIN_SENHA} -ge 8 ]] || fail "A senha precisa ter pelo menos 8 caracteres."
  fi
  if [[ -n "$DOMINIO" && "$LOCAL" != "1" ]]; then
    perguntar EMAIL_SSL "E-mail para o certificado HTTPS" "${ADMIN_EMAIL:-}"
  fi
  if [[ "$MODO" == "vps" && "$SEM_EVOLUTION_GO" != "1" ]]; then
    RESP=""; perguntar RESP "Instalar a Evolution Go (WhatsApp por QR Code)? (S/n)" "s"
    [[ "$RESP" == [nN]* ]] && SEM_EVOLUTION_GO=1
  fi
  if [[ "$SEM_EVOLUTION_GO" != "1" ]]; then
    perguntar EVOLUTION_EMAIL "E-mail da licença da Evolution Go (Enter para ativar depois no painel)" ""
  fi
fi

# Endereço próprio da Evolution Go (para abrir o Manager no navegador): subdomínio com HTTPS
if [[ "$SEM_EVOLUTION_GO" == "1" || "$LOCAL" == "1" || -z "$DOMINIO" ]]; then
  [[ "$DOMINIO_EVOLUTION" == [nN]* || "$LOCAL" == "1" || "$SEM_EVOLUTION_GO" == "1" ]] && DOMINIO_EVOLUTION=""
else
  [[ -n "$DOMINIO_EVOLUTION" ]] || DOMINIO_EVOLUTION="$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN 2>/dev/null || true)"
  if [[ -z "$DOMINIO_EVOLUTION" && "$FIRST_INSTALL" == "1" ]]; then
    DOMINIO_EVOLUTION="$(sugerir_dominio_evolution "$DOMINIO")"
    perguntar DOMINIO_EVOLUTION "Endereço da Evolution Go, para abrir o painel dela (\"nao\" = sem endereço próprio)" "$DOMINIO_EVOLUTION"
  fi
  DOMINIO_EVOLUTION="${DOMINIO_EVOLUTION#http://}"; DOMINIO_EVOLUTION="${DOMINIO_EVOLUTION#https://}"; DOMINIO_EVOLUTION="${DOMINIO_EVOLUTION%%/*}"
  DOMINIO_EVOLUTION="$(printf '%s' "$DOMINIO_EVOLUTION" | tr 'A-Z' 'a-z')"
  [[ "$DOMINIO_EVOLUTION" == n* && "$DOMINIO_EVOLUTION" != *.* ]] && DOMINIO_EVOLUTION=""
  [[ -z "$DOMINIO_EVOLUTION" ]] || valid_domain "$DOMINIO_EVOLUTION" || fail "Endereço da Evolution Go inválido: '$DOMINIO_EVOLUTION'. Exemplo: evolution.suaempresa.com.br"
  [[ "$DOMINIO_EVOLUTION" != "$DOMINIO" ]] || fail "O endereço da Evolution Go precisa ser diferente do domínio do sistema (ex.: evolution.${DOMINIO#*.})."
fi
EMAIL_SSL="${EMAIL_SSL:-${ADMIN_EMAIL:-$(env_get "$OMNIFLOW_ENV" ACME_EMAIL)}}"
[[ "$LOCAL" != "1" ]] || { DOMINIO=""; PORTA="${PORTA:-$(env_get "$OMNIFLOW_ENV" APP_PORT | grep -v '^80$' || true)}"; PORTA="${PORTA:-8080}"; }
if [[ -z "$PORTA" ]]; then # porta própria só sem domínio (com domínio o HTTPS usa 80 e 443)
  [[ -n "$DOMINIO" || "$(env_get "$OMNIFLOW_ENV" APP_BIND)" == "127.0.0.1" ]] || PORTA="$(env_get "$OMNIFLOW_ENV" APP_PORT)"
  PORTA="${PORTA:-80}"
fi

IP_SERVIDOR=""
[[ "$LOCAL" == "1" ]] || IP_SERVIDOR="$(curl -fsS4 --max-time 6 https://api.ipify.org 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || true)"
if [[ "$LOCAL" == "1" ]]; then
  APP_URL="http://localhost$([[ "$PORTA" == "80" ]] || echo ":${PORTA}")"
elif [[ -n "$DOMINIO" ]]; then
  APP_URL="https://${DOMINIO}"
elif [[ -n "$CURRENT_URL" && "$CURRENT_URL" != https://* ]]; then
  APP_URL="$CURRENT_URL"
else
  APP_URL="http://${IP_SERVIDOR:-localhost}$([[ "$PORTA" == "80" ]] || echo ":${PORTA}")"
fi

if [[ "$FIRST_INSTALL" == "1" ]]; then
  cat <<TXT

  Resumo
    Modo ............. ${MODO}
    Endereço ......... ${APP_URL}
    Empresa .......... ${EMPRESA}
    Administrador .... ${ADMIN_EMAIL:-(já existe)}
    Evolution Go ..... $([[ "$SEM_EVOLUTION_GO" == "1" ]] && echo "não" || echo "sim${DOMINIO_EVOLUTION:+, em https://${DOMINIO_EVOLUTION}}")
    Pasta ............ ${ROOT}

TXT
  RESP=""; perguntar RESP "Tudo certo? Começar a instalação (S/n)" "s"
  [[ "$RESP" != [nN]* ]] || fail "Cancelado. Nada foi alterado."
fi

# -----------------------------------------------------------------------------
# 3. Preparação: memória, DNS e portas
# -----------------------------------------------------------------------------
DNS_OK=1
if [[ "$LOCAL" != "1" ]]; then
etapa "Preparando o servidor"
if (( MEM_MB > 0 && MEM_MB < 3800 )) && ! swapon --show 2>/dev/null | grep -q . && [[ ! -f /swapfile ]]; then
  # Compilar a interface e subir a Evolution Go passa de 1-2 GB: sem swap a instalação morre por falta de memória
  if fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none; then
    chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile 2>/dev/null \
      && { grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab; } \
      && ok "Memória de troca (swap) de 2 GB criada" || { rm -f /swapfile; warn "Não deu para criar a swap (seguindo mesmo assim)"; }
  fi
else
  ok "Memória suficiente"
fi

conferir_dns() { # conferir_dns dominio -> 0 se aponta para esta VPS
  local d="$1" ip_dominio
  ip_dominio="$(getent ahostsv4 "$d" 2>/dev/null | awk 'NR==1{print $1}' || true)"
  if [[ -z "$ip_dominio" ]]; then
    warn "O domínio ${d} ainda não aponta para nenhum IP. Crie o registro A para ${IP_SERVIDOR:-o IP desta VPS}."; return 1
  elif [[ -n "$IP_SERVIDOR" && "$ip_dominio" != "$IP_SERVIDOR" ]]; then
    warn "O domínio ${d} aponta para ${ip_dominio}, mas esta VPS é ${IP_SERVIDOR}. Confira o registro A (com Cloudflare, deixe a nuvem cinza durante a instalação)."; return 1
  fi
  ok "Domínio ${d} aponta para esta VPS (${IP_SERVIDOR})"
}
if [[ -n "$DOMINIO" ]]; then
  conferir_dns "$DOMINIO" || DNS_OK=0
  [[ -z "$DOMINIO_EVOLUTION" ]] || conferir_dns "$DOMINIO_EVOLUTION" || DNS_OK=0
  [[ "$DNS_OK" == "1" ]] || warn "A instalação continua; o HTTPS sai sozinho quando o DNS propagar (ou em Sistema › Domínios e SSL)."
fi

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp >/dev/null
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  [[ "$PORTA" == "80" ]] || ufw allow "${PORTA}/tcp" >/dev/null
  [[ -n "$DOMINIO" || "$SEM_EVOLUTION_GO" == "1" || "$FIRST_INSTALL" != "1" ]] || ufw allow 4000/tcp >/dev/null
  ok "Firewall (ufw) liberado para SSH, HTTP e HTTPS"
fi
fi

# -----------------------------------------------------------------------------
# 4. .env do OmniFlow
# -----------------------------------------------------------------------------
etapa "Preparando a configuração (.env)"
r_env=0
preparar_arquivo_config "$OMNIFLOW_ENV" "${ROOT}/.env.example" || r_env=$?
if [[ "$r_env" == "10" ]]; then
  ok ".env criado a partir do .env.example"
  # Pasta nova com contêineres antigos (pasta apagada e baixada de novo): mesmas chaves e senhas dos bancos
  recuperar_credenciais_docker
elif [[ "$r_env" != "0" ]]; then
  fail "Não deu para preparar o .env (veja acima)."
else
  copia_env="$(guardar_copia "$OMNIFLOW_ENV" || true)"
  [[ -z "$copia_env" ]] || ok "Cópia do .env antes das alterações: ${copia_env#"${ROOT}"/}"
  [[ ! -f "$EVO_ENV" ]] || guardar_copia "$EVO_ENV" >/dev/null || true
  # guarda só as 20 cópias mais recentes de cada arquivo
  for prefixo_copia in .env- infra_evolution-go_.env-; do
    # shellcheck disable=SC2012
    { ls -1t "$(pasta_backups)/${prefixo_copia}"* 2>/dev/null || true; } | tail -n +21 | while IFS= read -r velho; do rm -f "$velho"; done
  done
  added=0
  while IFS= read -r line; do
    [[ "$line" =~ ^([A-Z0-9_]+)= ]] || continue
    grep -qE "^${BASH_REMATCH[1]}=" "$OMNIFLOW_ENV" || { printf '%s\n' "$line" >> "$OMNIFLOW_ENV"; added=$((added + 1)); }
  done < "${ROOT}/.env.example"
  ok ".env mantido (${added} variáveis novas acrescentadas)"
fi
chmod 600 "$OMNIFLOW_ENV"

env_set "$OMNIFLOW_ENV" OMNIFLOW_INSTALL_MODE "$MODO"
env_set "$OMNIFLOW_ENV" OMNIFLOW_LOCAL "$([[ "$LOCAL" == "1" ]] && echo 1 || echo "")"
env_set "$OMNIFLOW_ENV" APP_URL "$APP_URL"
env_set "$OMNIFLOW_ENV" APP_ENV production
env_set "$OMNIFLOW_ENV" APP_DEBUG false
[[ -z "$EMPRESA" ]] || env_set "$OMNIFLOW_ENV" APP_NAME "\"${EMPRESA}\""
[[ -n "$(env_get "$OMNIFLOW_ENV" APP_KEY)" ]] || env_set "$OMNIFLOW_ENV" APP_KEY "base64:$(openssl rand -base64 32)"
[[ -n "$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)" ]] || env_set "$OMNIFLOW_ENV" DB_PASSWORD "$(random_secret 20)"
[[ -n "$(env_get "$OMNIFLOW_ENV" DB_ROOT_PASSWORD)" ]] || env_set "$OMNIFLOW_ENV" DB_ROOT_PASSWORD "$(random_secret 20)"
if [[ -n "$DOMINIO" ]]; then env_set "$OMNIFLOW_ENV" SESSION_SECURE_COOKIE true; else env_set "$OMNIFLOW_ENV" SESSION_SECURE_COOKIE ""; fi
[[ -z "$EMAIL_SSL" ]] || env_set "$OMNIFLOW_ENV" ACME_EMAIL "$EMAIL_SSL"
# atualizações pelo painel e pelo --atualizar (o token salvo no painel fica só no banco, criptografado)
[[ -z "$GITHUB_TOKEN" || "${OMNIFLOW_TOKEN_DO_PAINEL:-0}" == "1" ]] || env_set "$OMNIFLOW_ENV" OMNIFLOW_UPDATE_TOKEN "$GITHUB_TOKEN"
# Pasta de verdade no servidor: o painel mostra os comandos com ela (no Docker o código fica em /var/www/html)
env_set "$OMNIFLOW_ENV" OMNIFLOW_PASTA_SERVIDOR "$ROOT"
env_set "$OMNIFLOW_ENV" QUEUE_CONNECTION database
env_set "$OMNIFLOW_ENV" QUEUE_WORKER_DAEMON true
ok "Chave da aplicação e senhas do banco prontas"

# -----------------------------------------------------------------------------
# 5. Evolution Go: .env próprio e a mesma chave nos dois lados
# -----------------------------------------------------------------------------
if [[ "$SEM_EVOLUTION_GO" != "1" ]]; then
  etapa "Preparando a Evolution Go"
  evo_prepare_env
  [[ -z "$EVOLUTION_EMAIL" ]] || env_set "$EVO_ENV" EVOLUTION_OPERATOR_EMAIL "$EVOLUTION_EMAIL"
  env_set "$EVO_ENV" EVOLUTION_GO_VERSION "$(env_get "$EVO_ENV" EVOLUTION_GO_VERSION | grep . || pinned_version)"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED true
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_API_KEY "$(env_get "$EVO_ENV" GLOBAL_API_KEY)"
  ok "GLOBAL_API_KEY sincronizada em infra/evolution-go/.env e no .env do OmniFlow"
  # Endereço para abrir a Evolution Go no navegador
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN "$DOMINIO_EVOLUTION"
  if [[ -n "$DOMINIO_EVOLUTION" ]]; then
    EVO_URL_PUBLICA="https://${DOMINIO_EVOLUTION}"
    env_set "$EVO_ENV" EVOLUTION_GO_BIND 127.0.0.1 # o Caddy/Nginx publica com HTTPS
  elif [[ "$LOCAL" == "1" ]]; then
    EVO_URL_PUBLICA="http://localhost:$(evo_port)"
  else # sem domínio: pelo IP do servidor, na porta da Evolution Go
    [[ "$FIRST_INSTALL" != "1" ]] || env_set "$EVO_ENV" EVOLUTION_GO_BIND 0.0.0.0
    if [[ "$(env_get "$EVO_ENV" EVOLUTION_GO_BIND)" == "0.0.0.0" ]]; then
      EVO_URL_PUBLICA="http://${IP_SERVIDOR:-localhost}:$(evo_port)"
    else
      EVO_URL_PUBLICA="http://127.0.0.1:$(evo_port)"
    fi
  fi
  env_set "$EVO_ENV" PASSKEY_PUBLIC_URL "${DOMINIO_EVOLUTION:+https://${DOMINIO_EVOLUTION}}"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_PUBLIC_URL "$EVO_URL_PUBLICA"
  ok "Evolution Go no endereço ${EVO_URL_PUBLICA}"
else
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_ENABLED false
fi

# Super administrador: criado quando ainda não existe nenhum
ADMIN_CREATED=0
ensure_admin() { # ensure_admin comando-artisan...
  "$@" omniflow:admin --check >/dev/null 2>&1 && { ok "Super administrador já cadastrado (mantido)"; return 0; }
  [[ -n "$ADMIN_EMAIL" ]] || ADMIN_EMAIL="admin@${DOMINIO:-omniflow.local}"
  if [[ -z "$ADMIN_SENHA" ]]; then ADMIN_SENHA="$(random_secret 6)Of!"; SENHA_GERADA=1; fi
  "$@" omniflow:admin "$ADMIN_EMAIL" --password="$ADMIN_SENHA" --name="${ADMIN_NOME:-Administrador}"
  ADMIN_CREATED=1
}

# =============================================================================
# MODO DOCKER
# =============================================================================
garantir_arquivos_docker() { # a imagem é montada do código: o omniflow.zip (cPanel) não traz Dockerfile, docker/ nem src/
  local faltam=() f
  for f in Dockerfile docker/entrypoint.sh docker/apache.conf docker/php.ini package.json package-lock.json src index.html \
    vite.config.ts composer.json composer.lock infra/evolution-go/docker-compose.yml infra/evolution-go/postgres/init-databases.sh \
    infra/omniflow-engine/Dockerfile infra/omniflow-engine/go.mod; do
    [[ -e "${ROOT}/${f}" ]] || faltam+=("$f")
  done
  [[ ${#faltam[@]} -gt 0 ]] || return 0
  warn "Faltam arquivos para montar a imagem Docker: ${faltam[*]}. O pacote omniflow.zip é só para cPanel e computador sem Docker."
  info "Completando a pasta com o código do GitHub (o .env, a pasta storage e os dados são mantidos)"
  baixar_codigo "$ROOT"
  for f in "${faltam[@]}"; do [[ -e "${ROOT}/${f}" ]] || fail "Ainda falta ${f}. Baixe o código completo (GitHub › Code › Download ZIP ou git clone) e rode de novo."; done
  ok "Código completo para o Docker"
}

install_docker_mode() {
  if [[ "$LOCAL" != "1" ]]; then
    etapa "Instalando o Docker"
    ensure_docker
  fi

  etapa "Configurando endereço e portas"
  if [[ -n "$DOMINIO" ]]; then
    env_set "$OMNIFLOW_ENV" COMPOSE_PROFILES https
    env_set "$OMNIFLOW_ENV" OMNIFLOW_DOMAIN "$DOMINIO"
    write_caddyfile "$DOMINIO" "$(env_get "$OMNIFLOW_ENV" EVOLUTION_GO_DOMAIN)" "$EMAIL_SSL"
    # O Caddy fica com 80/443 e emite o certificado; o OmniFlow responde só para ele
    env_set "$OMNIFLOW_ENV" APP_BIND 127.0.0.1
    env_set "$OMNIFLOW_ENV" APP_PORT 8080
  else
    env_set "$OMNIFLOW_ENV" COMPOSE_PROFILES ""
    env_set "$OMNIFLOW_ENV" APP_BIND 0.0.0.0
    env_set "$OMNIFLOW_ENV" APP_PORT "$PORTA"
  fi
  env_set "$OMNIFLOW_ENV" DB_HOST mysql
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_URL "http://evolution-go:4000"
  env_set "$OMNIFLOW_ENV" EVOLUTION_GO_WEBHOOK_BASE_URL "http://omniflow"

  local running ports=() p holder
  running="$(docker ps --filter "label=com.docker.compose.project=omniflow" --format '{{.Names}}' 2>/dev/null || true)"
  if [[ -n "$DOMINIO" ]]; then ports=(80 443); else ports=("$PORTA"); fi
  ports+=("$(evo_port)")
  for p in "${ports[@]}"; do
    if port_in_use "$p"; then
      holder="$(docker ps --filter "publish=${p}" --format '{{.Names}}' | head -n 1)"
      if [[ -n "$holder" && "$running" == *"$holder"* ]]; then
        ok "Porta ${p} já é do OmniFlow (reinstalação)"
      elif [[ "$p" == "$(evo_port)" ]]; then
        erro_explicado "A porta ${p} da Evolution Go está ocupada." "Em uso por $(dono_da_porta "$p" | grep . || echo 'outro programa')." \
          "Libere a porta ou escolha outra em infra/evolution-go/.env (EVOLUTION_GO_PORT=4001) e rode de novo."
        fail "Porta ${p} ocupada."
      else
        erro_explicado "A porta ${p} está ocupada." "Em uso por $(dono_da_porta "$p" | grep . || echo 'outro programa')." \
          "Desligue o programa (ex.: sudo systemctl disable --now nginx apache2) ou instale em outra porta: --porta 8081."
        fail "Porta ${p} ocupada."
      fi
    else
      ok "Porta ${p} livre"
    fi
  done

  # Evolution Go instalada antes, sozinha: passa a fazer parte do projeto completo (dados mantidos)
  if docker ps -a --filter "label=com.docker.compose.project=omniflow-evolution-go" --format '{{.Names}}' | grep -q .; then
    info "Integrando a Evolution Go já instalada ao projeto completo (dados mantidos)"
    docker compose -p omniflow-evolution-go down >/dev/null 2>&1 || true
  fi

  local data_dir evo_image evo_version
  if [[ "$LOCAL" == "1" ]]; then
    # Docker Desktop: volumes do Docker (pastas do Windows/macOS quebram as permissões do PostgreSQL)
    env_set "$EVO_ENV" EVOLUTION_GO_VOLUME_SESSOES evolution-go-sessoes
    env_set "$EVO_ENV" EVOLUTION_GO_VOLUME_LOGS evolution-go-logs
    env_set "$EVO_ENV" EVOLUTION_GO_VOLUME_POSTGRES evolution-go-postgres
  else
    data_dir="$(evo_data_dir)"
    mkdir -p "${data_dir}/app" "${data_dir}/logs" "${data_dir}/postgres" "${data_dir}/backups"
    chmod 700 "${data_dir}/postgres" "${data_dir}/backups"
  fi
  evo_image="$(env_get "$EVO_ENV" EVOLUTION_GO_IMAGE)"; evo_image="${evo_image:-evoapicloud/evolution-go}"
  evo_version="$(env_get "$EVO_ENV" EVOLUTION_GO_VERSION)"
  local evo_compilada=0
  if docker image inspect "omniflow/evolution-go:${evo_version}-local" >/dev/null 2>&1; then
    export EVO_USE_BUILD=1; evo_compilada=1 # já compilada (ex.: atualizada pelo código oficial): reaproveita
  elif ! docker image inspect "${evo_image}:${evo_version}" >/dev/null 2>&1 && ! image_tag_exists "$evo_image" "$evo_version"; then
    warn "A imagem ${evo_image}:${evo_version} não está no Docker Hub. Vou compilar do código oficial."
    export EVO_USE_BUILD=1
  fi

  etapa "Conferindo arquivos, volumes e redes"
  conferir_montagens || fail "Há arquivos de configuração com o tipo errado (veja acima). Rode o instalador de novo: ele corrige sem apagar nada."
  ok "Arquivos montados nos contêineres conferidos (arquivo é arquivo, pasta é pasta)"
  local erro_cfg
  if ! erro_cfg="$(compose config -q 2>&1)"; then
    erro_explicado "A configuração do Docker Compose é inválida." "$(printf '%s' "$erro_cfg" | redigir | tail -n 3 | tr '\n' ' ')" \
      "Confira os .env (valores com espaço precisam de aspas) e rode o instalador de novo."
    fail "docker-compose.yml inválido com os .env atuais"
  fi
  ok "Docker Compose válido ($(docker volume ls -q --filter label=com.docker.compose.project=omniflow 2>/dev/null | wc -l | tr -d ' ') volume(s) do OmniFlow já existentes, mantidos)"
  local rede_proj
  rede_proj="$(docker network inspect "$(env_get "$EVO_ENV" OMNIFLOW_NETWORK | grep . || echo omniflow)" --format '{{index .Labels "com.docker.compose.project"}}' 2>/dev/null || true)"
  if [[ -n "$rede_proj" && "$rede_proj" != "omniflow" ]]; then
    info "A rede omniflow foi criada pelo projeto ${rede_proj}: passa a ser do projeto completo (os contêineres dela continuam ligados)"
  fi
  local app_tag commit_codigo commit_imagem
  app_tag="$(env_get "$OMNIFLOW_ENV" OMNIFLOW_TAG)"
  if [[ -z "$app_tag" || "$app_tag" == "local" ]]; then
    garantir_arquivos_docker
    commit_codigo="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || cat "${ROOT}/COMMIT" 2>/dev/null || true)"
    commit_imagem="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "omniflow/app:local" 2>/dev/null || true)"
    export OMNIFLOW_COMMIT="$commit_codigo"
    if [[ -n "$commit_codigo" && "$commit_codigo" == "$commit_imagem" && "${OMNIFLOW_REMONTAR:-0}" != "1" ]]; then
      ok "A imagem do OmniFlow já é deste código (${commit_codigo:0:7}): não precisa montar de novo"
    else
      # Guarda a imagem que está no ar: se a atualização falhar, ela volta na hora, sem montar nada de novo
      if [[ "$ATUALIZANDO" == "1" && -z "${OMNIFLOW_FALHA_ETAPA:-}" ]] && docker image inspect omniflow/app:local >/dev/null 2>&1; then
        docker tag omniflow/app:local omniflow/app:anterior && ok "Imagem atual guardada como omniflow/app:anterior${commit_imagem:+ (${commit_imagem:0:7})}"
      fi
      etapa "Montando a imagem do OmniFlow (na primeira vez leva de 5 a 15 minutos)"
      compose build --pull omniflow
    fi
  else
    etapa "Usando a imagem pronta $(env_get "$OMNIFLOW_ENV" OMNIFLOW_IMAGE):${app_tag}"
    docker image inspect "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_IMAGE):${app_tag}" >/dev/null 2>&1 || compose pull omniflow
  fi
  if [[ "${EVO_USE_BUILD:-0}" == "1" && "$evo_compilada" != "1" ]]; then compose build --pull evolution-go; fi
  etapa "Baixando MySQL, Evolution Go e PostgreSQL"
  compose pull --quiet --ignore-buildable 2>/dev/null || compose pull --quiet mysql postgres
  # Subida em ordem: banco principal (crítico) → PostgreSQL e Evolution Go (opcionais: se falharem, o
  # sistema sobe sem o WhatsApp por QR Code) → aplicação (crítica) → fila, agendador e HTTPS.
  etapa "Subindo o banco de dados (MySQL)"
  subir_servico mysql omniflow-mysql "$OMNIFLOW_TEMPO_BANCO" critico "Banco de dados (MySQL)" || fail "O MySQL não ficou saudável (veja acima)."
  mysql_sincronizar || fail "O MySQL não aceitou as senhas do .env (veja acima)."
  EVO_OK=1
  etapa "Subindo o PostgreSQL e a Evolution Go (WhatsApp)"
  if subir_servico postgres "$(evo_container)-postgres" "$OMNIFLOW_TEMPO_BANCO" opcional "PostgreSQL da Evolution Go" \
    && [[ "$(saude_conteiner "$(evo_container)-postgres")" == "healthy" ]] && evo_pg_sincronizar; then
    subir_servico evolution-go "$(evo_container)" "$OMNIFLOW_TEMPO_EVOLUTION" opcional "Evolution Go" || true
    [[ "$(saude_conteiner "$(evo_container)")" == "healthy" ]] || EVO_OK=0
  else
    EVO_OK=0
    warn "A Evolution Go fica parada até o PostgreSQL dela funcionar. O restante do sistema sobe normalmente."
  fi
  if [[ "$SEM_MOTOR" == "1" ]]; then
    env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED false
  else
    etapa "Subindo o Redis (tempo real e fila de webhooks do motor)"
    # Com o Redis no ar o motor em Go é ligado (o .env.example vem com ele desligado, para o cPanel)
    if subir_servico redis omniflow-redis 90 opcional "Redis"; then
      env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED true
    else
      env_set "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED false; warn "Sem Redis o motor em Go fica desligado; a tela usa a consulta periódica."
    fi
  fi
  etapa "Subindo o OmniFlow (migrações e caches; na primeira vez pode levar alguns minutos)"
  subir_servico omniflow omniflow-app "$OMNIFLOW_TEMPO_LIMITE" critico "OmniFlow (aplicação)" || fail "O OmniFlow não ficou saudável (veja acima)."
  etapa "Subindo a fila, o agendador$([[ -n "$DOMINIO" ]] && echo ' e o HTTPS')"
  local extras=(worker scheduler) nomes_extras=(omniflow-worker omniflow-scheduler) s_extra
  [[ "$(env_get "$OMNIFLOW_ENV" OMNIFLOW_ENGINE_ENABLED)" == "false" ]] || { extras+=(engine); nomes_extras+=(omniflow-engine); }
  [[ -z "$DOMINIO" ]] || { extras+=(caddy); nomes_extras+=(omniflow-caddy); }
  compose up -d --no-deps --remove-orphans "${extras[@]}"
  for s_extra in "${nomes_extras[@]}"; do
    esperar_saudavel "$s_extra" 90 && ok "${s_extra} rodando" || { relatorio_etapa ALERTA "${s_extra} não ficou saudável"; explicar_conteiner "$s_extra" "O contêiner ${s_extra} não ficou saudável."; }
  done

  etapa "Criando o super administrador"
  ensure_admin compose exec -T -u www-data omniflow php artisan
  if [[ "$EVO_OK" == "1" ]]; then
    etapa "Ligando a Evolution Go ao sistema (instância padrão e webhook interno)"
    compose exec -T -u www-data omniflow php artisan evolution-go:provision || warn "Provisionamento pendente: ative a licença no painel (ele termina sozinho em até 5 minutos)"
  else
    warn "Ligação da Evolution Go ao sistema adiada: ela não está saudável (o agendador tenta de novo a cada 5 minutos)."
  fi
}

# =============================================================================
# MODO VPS (Nginx + PHP + MariaDB direto no servidor)
# =============================================================================
install_vps_mode() {
  local php=8.5
  etapa "Instalando Nginx, PHP ${php}, MariaDB e Composer (alguns minutos)"
  if systemctl is-active --quiet apache2 2>/dev/null; then
    fail "O Apache está ligado e ocupa a porta 80. Este modo usa o Nginx: desligue-o (systemctl disable --now apache2) e rode de novo, ou use --modo docker."
  fi
  apt-get update -qq
  apt_install software-properties-common ca-certificates curl gnupg unzip git lsb-release cron rsync
  if ! apt-cache policy "php${php}-fpm" 2>/dev/null | grep -q 'Candidate: [0-9]'; then
    if [[ "${ID:-}" == "ubuntu" ]]; then
      add-apt-repository -y ppa:ondrej/php >/dev/null
    else
      install -m 0755 -d /etc/apt/keyrings
      curl -fsSL https://packages.sury.org/php/apt.gpg -o /etc/apt/keyrings/sury-php.gpg
      echo "deb [signed-by=/etc/apt/keyrings/sury-php.gpg] https://packages.sury.org/php/ ${VERSION_CODENAME} main" > /etc/apt/sources.list.d/sury-php.list
    fi
    apt-get update -qq
  fi
  apt_install nginx "php${php}-fpm" "php${php}-cli" "php${php}-mysql" "php${php}-intl" "php${php}-zip" \
    "php${php}-gd" "php${php}-bcmath" "php${php}-mbstring" "php${php}-xml" "php${php}-curl"
  update-alternatives --set php "/usr/bin/php${php}" >/dev/null 2>&1 || true
  if ! command -v mysql >/dev/null 2>&1 && ! command -v mariadb >/dev/null 2>&1; then
    apt_install mariadb-server
  fi
  local db_service
  for db_service in mariadb mysql; do systemctl enable --now "$db_service" >/dev/null 2>&1 && break; done
  systemctl enable --now "php${php}-fpm" cron >/dev/null 2>&1 || true
  if ! command -v composer >/dev/null 2>&1; then
    local esperado atual
    esperado="$(curl -fsSL https://composer.github.io/installer.sig)"
    curl -fsSL https://getcomposer.org/installer -o /tmp/composer-setup.php
    atual="$(php -r "echo hash_file('sha384', '/tmp/composer-setup.php');")"
    [[ "$esperado" == "$atual" ]] || fail "A assinatura do instalador do Composer não confere (tente de novo em alguns minutos)."
    php /tmp/composer-setup.php --quiet --install-dir=/usr/local/bin --filename=composer
    rm -f /tmp/composer-setup.php
  fi
  # Limites do PHP: anexos de até 64 MB e rotinas longas (backup, importação)
  local ini
  for ini in "/etc/php/${php}/fpm/conf.d" "/etc/php/${php}/cli/conf.d"; do
    [[ -d "$ini" ]] && printf 'upload_max_filesize=64M\npost_max_size=70M\nmemory_limit=512M\nmax_execution_time=300\n' > "${ini}/99-omniflow.ini"
  done
  systemctl restart "php${php}-fpm"
  if [[ ! -f "${ROOT}/public/build/index.html" || -d "${ROOT}/.git" ]]; then
    if ! command -v npm >/dev/null 2>&1 || (( $(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0) < 22 )); then
      curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
      apt_install nodejs
    fi
  fi
  ok "PHP $(php -r 'echo PHP_VERSION;'), Nginx, $(mysql --version 2>/dev/null | grep -o 'MariaDB\|Distrib [0-9.]*' | head -n1 || echo MySQL) e Composer"

  etapa "Criando o banco de dados"
  local db user pass
  db="$(env_get "$OMNIFLOW_ENV" DB_DATABASE)"; db="${db:-omniflow}"
  user="$(env_get "$OMNIFLOW_ENV" DB_USERNAME)"; user="${user:-omniflow}"
  pass="$(env_get "$OMNIFLOW_ENV" DB_PASSWORD)"
  mysql -uroot -e 'SELECT 1' >/dev/null 2>&1 || fail "Não foi possível entrar no banco como root (sudo mysql). Se o MySQL já existia com senha de root, crie o banco e o usuário à mão (docs/instalacao/vps.md, passo manual)."
  # Usuário para localhost (socket) e 127.0.0.1 (TCP): são contas diferentes. Usuários anônimos causam "Access denied".
  mysql -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
DROP USER IF EXISTS ''@'localhost';
DROP USER IF EXISTS ''@'$(hostname)';
CREATE USER IF NOT EXISTS '${user}'@'localhost' IDENTIFIED BY '${pass}';
CREATE USER IF NOT EXISTS '${user}'@'127.0.0.1' IDENTIFIED BY '${pass}';
ALTER USER '${user}'@'localhost' IDENTIFIED BY '${pass}';
ALTER USER '${user}'@'127.0.0.1' IDENTIFIED BY '${pass}';
GRANT ALL PRIVILEGES ON \`${db}\`.* TO '${user}'@'localhost';
GRANT ALL PRIVILEGES ON \`${db}\`.* TO '${user}'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
  mysql -h 127.0.0.1 -u "$user" -p"$pass" -e 'SELECT 1' "$db" >/dev/null 2>&1 \
    || fail "O usuário ${user} foi criado mas não entra no banco por 127.0.0.1. Confira: sudo mysql -e \"SELECT user,host FROM mysql.user\""
  env_set "$OMNIFLOW_ENV" DB_HOST 127.0.0.1
  env_set "$OMNIFLOW_ENV" DB_DATABASE "$db"
  env_set "$OMNIFLOW_ENV" DB_USERNAME "$user"
  ok "Banco ${db} e usuário ${user} (conexão testada)"

  etapa "Instalando as bibliotecas e montando a interface"
  chown -R www-data:www-data "$ROOT"
  git config --system --add safe.directory "$ROOT" 2>/dev/null || true
  runuser -u www-data -- env COMPOSER_HOME=/tmp/omniflow-composer COMPOSER_MEMORY_LIMIT=-1 composer install --no-dev --prefer-dist \
    --optimize-autoloader --no-interaction --no-progress --working-dir="$ROOT" >/dev/null \
    || fail "O Composer não instalou as bibliotecas. Confira a internet e a memória e rode de novo."
  if [[ ! -f "${ROOT}/public/build/index.html" || -d "${ROOT}/.git" ]]; then
    (cd "$ROOT" && runuser -u www-data -- env npm_config_cache=/tmp/omniflow-npm npm ci --no-audit --no-fund --loglevel=error >/dev/null) \
      && montar_interface "$ROOT" runuser -u www-data -- env npm_config_cache=/tmp/omniflow-npm >/dev/null \
      || fail "A interface não compilou (pouca memória?). Rode de novo; com 1 GB de memória o instalador cria swap."
  fi
  [[ -f "${ROOT}/public/build/index.html" ]] || fail "Falta a interface compilada (public/build/index.html)."
  local artisan=(runuser -u www-data -- php "${ROOT}/artisan")
  # Sem optimize:clear aqui: ele limpa o cache no banco, e na primeira vez a tabela cache ainda não existe
  "${artisan[@]}" config:clear >/dev/null
  "${artisan[@]}" route:clear >/dev/null
  "${artisan[@]}" view:clear >/dev/null
  "${artisan[@]}" migrate --force --no-interaction
  "${artisan[@]}" db:seed --force --no-interaction
  ensure_admin "${artisan[@]}"
  "${artisan[@]}" storage:link --force >/dev/null 2>&1 || true
  "${artisan[@]}" config:cache >/dev/null
  "${artisan[@]}" route:cache >/dev/null
  ok "Tabelas, dados padrão e caches"

  etapa "Configurando o Nginx"
  local server_name="${DOMINIO:-_}" listen="$PORTA" ipv6=""
  [[ -n "$DOMINIO" ]] && listen=80
  [[ -s /proc/net/if_inet6 ]] && ipv6="    listen [::]:${listen};"
  cat > /etc/nginx/sites-available/omniflow <<NGINX
# OmniFlow (gerado por instalar.sh)
server {
    listen ${listen};
${ipv6}
    server_name ${server_name};
    root ${ROOT}/public;
    index index.php;
    client_max_body_size 70M;
    charset utf-8;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Frame-Options "SAMEORIGIN" always;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml application/javascript application/json application/xml image/svg+xml;

    location /build/assets/ {
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files \$uri =404;
    }

    # Motor em Go (scripts/motor.sh): WebSocket da tela e entrada rápida de webhooks.
    # Sem o motor, a tela usa a consulta periódica e /ws apenas falha (sem efeito para o usuário).
    location = /ws {
        proxy_pass http://127.0.0.1:8090;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location /go-webhooks/ {
        proxy_pass http://127.0.0.1:8090;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        client_max_body_size 20M;
    }

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php${php}-fpm.sock;
        fastcgi_param SCRIPT_FILENAME \$realpath_root\$fastcgi_script_name;
        include fastcgi_params;
        fastcgi_hide_header X-Powered-By;
        fastcgi_read_timeout 300;
    }

    location ~ /\.(?!well-known).* { deny all; }
}
NGINX
  ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/omniflow
  [[ "$listen" == "80" ]] && rm -f /etc/nginx/sites-enabled/default
  nginx -t >/dev/null 2>&1 || { nginx -t || true; fail "Configuração do Nginx inválida (veja acima)."; }
  systemctl enable nginx >/dev/null 2>&1 || true
  systemctl reload nginx 2>/dev/null || systemctl restart nginx
  ok "Nginx servindo ${ROOT}/public"

  if [[ -n "$DOMINIO" ]]; then
    etapa "Emitindo o certificado HTTPS (Let's Encrypt)"
    apt_install certbot python3-certbot-nginx
    local cb_mail=(--register-unsafely-without-email)
    [[ -z "$EMAIL_SSL" ]] || cb_mail=(-m "$EMAIL_SSL")
    if certbot --nginx -d "$DOMINIO" --non-interactive --agree-tos "${cb_mail[@]}" --redirect --keep-until-expiring >/dev/null 2>&1; then
      ok "HTTPS ativo em https://${DOMINIO} (renovação automática)"
    else
      # Sem certificado o sistema fica em http até o DNS propagar (com https no .env o login falharia)
      APP_URL="http://${DOMINIO}"
      env_set "$OMNIFLOW_ENV" APP_URL "$APP_URL"
      env_set "$OMNIFLOW_ENV" SESSION_SECURE_COOKIE ""
      "${artisan[@]}" config:cache >/dev/null
      warn "O certificado ainda não saiu (o domínio aponta para esta VPS? portas 80/443 liberadas no provedor?)."
      warn "O sistema fica em ${APP_URL} por enquanto. Depois: Sistema › Domínios e SSL › Salvar (ou rode este instalador de novo)."
    fi
  fi

  etapa "Fila (systemd) e tarefas agendadas (cron)"
  cat > /etc/systemd/system/omniflow-worker.service <<UNIT
[Unit]
Description=OmniFlow - fila de envios e webhooks
After=network.target mysql.service mariadb.service

[Service]
User=www-data
Group=www-data
Restart=always
RestartSec=5
ExecStart=/usr/bin/php ${ROOT}/artisan queue:work --sleep=1 --tries=3 --backoff=10 --max-time=3600 --memory=256

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable omniflow-worker >/dev/null 2>&1
  systemctl restart omniflow-worker
  echo "* * * * * www-data cd ${ROOT} && php artisan schedule:run >> /dev/null 2>&1" > /etc/cron.d/omniflow
  chmod 644 /etc/cron.d/omniflow
  ok "omniflow-worker ativo e agendador a cada minuto"

  if [[ "$SEM_MOTOR" != "1" ]]; then
    etapa "Motor em Go (tempo real, webhooks, disparos e IA)"
    bash "${ROOT}/scripts/motor.sh" instalar \
      || warn "O motor em Go não subiu agora; o sistema segue com a consulta periódica. Depois: sudo bash ${ROOT}/scripts/motor.sh instalar"
  fi

  if [[ "$SEM_EVOLUTION_GO" != "1" ]]; then
    etapa "Instalando a Evolution Go (WhatsApp)"
    bash "${ROOT}/scripts/install-evolution-go.sh" ${EVOLUTION_EMAIL:+--email "$EVOLUTION_EMAIL"} \
      --bind "$(env_get "$EVO_ENV" EVOLUTION_GO_BIND | grep . || echo 127.0.0.1)"
    if [[ -n "$DOMINIO_EVOLUTION" ]]; then
      etapa "Publicando a Evolution Go em ${DOMINIO_EVOLUTION}"
      nginx_site_evolution "$DOMINIO_EVOLUTION"
      nginx -t >/dev/null 2>&1 || { nginx -t || true; fail "Configuração do Nginx inválida (Evolution Go)."; }
      systemctl reload nginx
      local cb_evo=(--register-unsafely-without-email)
      [[ -z "$EMAIL_SSL" ]] || cb_evo=(-m "$EMAIL_SSL")
      if certbot --nginx -d "$DOMINIO_EVOLUTION" --non-interactive --agree-tos "${cb_evo[@]}" --redirect --keep-until-expiring >/dev/null 2>&1; then
        ok "Evolution Go com HTTPS em https://${DOMINIO_EVOLUTION}"
      else
        EVO_URL_PUBLICA="http://${DOMINIO_EVOLUTION}"
        warn "O certificado da Evolution Go ainda não saiu: fica em ${EVO_URL_PUBLICA} até o DNS apontar para esta VPS."
        warn "Depois: Sistema › Domínios e SSL › Salvar (ou rode este instalador de novo)."
      fi
    fi
    chown www-data:www-data "$OMNIFLOW_ENV"
    "${artisan[@]}" config:cache >/dev/null
    systemctl restart omniflow-worker
  fi
  chown www-data:www-data "$OMNIFLOW_ENV"
  chmod 640 "$OMNIFLOW_ENV"
}

if [[ "$MODO" == "docker" ]]; then install_docker_mode; else install_vps_mode; fi

# API WhatsApp BOB: instalada junto, ao lado da Evolution Go (a chave sai no fim e fica no painel)
BOB_OK=0
if [[ "$SEM_BOB" != "1" ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    warn "Sem Docker neste servidor: a API WhatsApp BOB não foi instalada (depois: sudo bash ${ROOT}/scripts/whatsapp-bob.sh instalar)"
  elif [[ -s "${ROOT}/infra/whatsapp-bob/.env" ]] && [[ -n "$(env_get "${ROOT}/infra/whatsapp-bob/.env" WHATSAPP_BOB_COMMIT)" ]]; then
    etapa "Ligando a API WhatsApp BOB já instalada ao OmniFlow"
    if bash "${ROOT}/scripts/whatsapp-bob.sh" start && bash "${ROOT}/scripts/whatsapp-bob.sh" ligar; then BOB_OK=1
    else warn "A BOB não respondeu. Veja: bash ${ROOT}/scripts/whatsapp-bob.sh status"; fi
  else
    etapa "Instalando a API WhatsApp BOB (compila na primeira vez: alguns minutos)"
    if bash "${ROOT}/scripts/whatsapp-bob.sh" instalar; then BOB_OK=1
    else warn "A API WhatsApp BOB não foi instalada agora. Rode depois: sudo bash ${ROOT}/scripts/whatsapp-bob.sh instalar"; fi
  fi
fi

if [[ "$LOCAL" != "1" ]]; then
  etapa "Agente de domínios e SSL (Sistema › Domínios e SSL)"
  bash "${ROOT}/scripts/dominios.sh" --instalar-cron
fi
if command -v crontab >/dev/null 2>&1 && [[ "$(id -u)" == "0" || "$LOCAL" == "1" ]]; then
  etapa "Agente de atualização (botões Atualizar do painel)"
  # Rodando à mão (não pelo agente): um agente antigo preso no meio de uma atualização segura a trava e
  # nenhum pedido do painel é aplicado. Encerra o que estiver preso; o cron o roda de novo em 1 minuto.
  if [[ "${OMNIFLOW_PELO_AGENTE:-0}" != "1" ]] && command -v pkill >/dev/null 2>&1; then
    pkill -f "${ROOT}/scripts/atualizador.sh" 2>/dev/null && info "Agente de atualização preso encerrado (volta sozinho em 1 minuto)" || true
  fi
  bash "${ROOT}/scripts/atualizador.sh" --instalar-cron
fi

etapa "Testes de funcionamento"
if ! testes_basicos "$APP_URL"; then
  if [[ "$ATUALIZANDO" == "1" && -z "${OMNIFLOW_FALHA_ETAPA:-}" ]]; then
    fail "Os testes depois da atualização falharam (site ou banco sem resposta)."
  fi
  TESTES_COM_FALHA=1
fi
trap - ERR
limpar_marcador
# Atualização feita à mão no servidor: um pedido do painel que ficou "em andamento" ou "falhou" (por exemplo,
# o agente encerrado acima no meio da execução) não pode continuar mostrando erro com o sistema já atualizado.
if [[ "$ATUALIZANDO" == "1" && "${OMNIFLOW_PELO_AGENTE:-0}" != "1" ]]; then
  if run_artisan omniflow:atualizacao --estado 2>/dev/null | grep -Eq '"state":"(running|error)","target":"sistema"'; then
    run_artisan omniflow:atualizacao --status=done --mensagem="Atualizado no servidor (instalar.sh --atualizar) em $(date '+%d/%m/%Y %H:%M')." >/dev/null 2>&1 || true
  fi
fi

# -----------------------------------------------------------------------------
# Resumo e credenciais
# -----------------------------------------------------------------------------
CRED=/root/omniflow-credenciais.txt
[[ "$LOCAL" != "1" ]] || CRED="${HOME:-$ROOT}/omniflow-credenciais.txt"
if [[ "$ADMIN_CREATED" == "1" || ! -f "$CRED" ]]; then
  umask 077
  {
    echo "OmniFlow - instalado em $(date '+%d/%m/%Y %H:%M') (modo ${MODO})"
    echo "Endereço do sistema:  ${APP_URL}"
    [[ "$ADMIN_CREATED" == "1" ]] && echo "Login:                ${ADMIN_EMAIL}" && echo "Senha:                ${ADMIN_SENHA}"
    echo "Pasta:                ${ROOT}"
    echo "Banco:                $(env_get "$OMNIFLOW_ENV" DB_DATABASE) / usuário $(env_get "$OMNIFLOW_ENV" DB_USERNAME) / senha $(env_get "$OMNIFLOW_ENV" DB_PASSWORD)"
    if [[ "$SEM_EVOLUTION_GO" != "1" ]]; then
      echo "Evolution Go:         ${EVO_URL_PUBLICA:-}/manager"
      echo "Chave da Evolution:   $(env_get "$EVO_ENV" GLOBAL_API_KEY)  (GLOBAL_API_KEY, entra no Manager)"
    fi
    if [[ "$BOB_OK" == "1" ]]; then
      echo "API WhatsApp BOB:     http://127.0.0.1:$(env_get "${ROOT}/infra/whatsapp-bob/.env" WHATSAPP_BOB_PORT | grep . || echo 4100)/painel/"
      echo "Chave da BOB:         $(env_get "${ROOT}/infra/whatsapp-bob/.env" GLOBAL_API_KEY)  (GLOBAL_API_KEY, entra no painel da BOB)"
    fi
  } > "$CRED"
fi

if [[ -n "${OMNIFLOW_FALHA_ETAPA:-}" ]]; then RESULTADO="atualizacao-falhou-revertida"
elif [[ "$ATUALIZANDO" == "1" ]]; then RESULTADO="atualizado"
else RESULTADO="instalado"; fi
[[ "${TESTES_COM_FALHA:-0}" != "1" ]] || RESULTADO="${RESULTADO}-com-alertas"
gravar_relatorio "$RESULTADO"

if [[ "$ATUALIZANDO" == "1" && -z "${OMNIFLOW_FALHA_ETAPA:-}" ]]; then
  title "OmniFlow atualizado"
  echo "  Código ............. ${OMNIFLOW_ATUALIZACAO_DE:0:7} → $(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || cut -c1-7 "${ROOT}/COMMIT" 2>/dev/null)"
  echo "  Backup ............. ${OMNIFLOW_BACKUP_ATUALIZACAO:-storage/app/backups} (banco e .env de antes da atualização)"
elif [[ -n "${OMNIFLOW_FALHA_ETAPA:-}" ]]; then
  title "OmniFlow de volta ao código anterior"
else
  title "OmniFlow instalado"
fi
cat <<EOF
  Endereço ........... ${APP_URL}
  Modo ............... ${MODO}
EOF
if [[ "$SEM_EVOLUTION_GO" != "1" ]]; then
  echo "  Evolution Go ....... $(evo_estado_texto "$(evo_estado)")"
fi
if [[ "$ADMIN_CREATED" == "1" ]]; then
  cat <<EOF
  Login .............. ${ADMIN_EMAIL}
  Senha .............. $( [[ "${SENHA_GERADA:-0}" == "1" ]] && echo "${ADMIN_SENHA}  (gerada agora: anote)" || echo "a que você digitou")
EOF
fi
cat <<EOF
  Credenciais ........ ${CRED} (só a sua conta lê)
  Diagnóstico ........ $([[ "$LOCAL" == "1" ]] || echo "sudo ")bash ${ROOT}/instalar.sh --diagnostico
  Atualizar .......... $([[ "$LOCAL" == "1" ]] || echo "sudo ")bash ${ROOT}/instalar.sh --atualizar
  Desinstalar ........ $([[ "$LOCAL" == "1" ]] || echo "sudo ")bash ${ROOT}/instalar.sh --desinstalar  (pergunta o que remover)
  Relatório .......... ${RELATORIO_ARQUIVO:-storage/logs/instalador} (sem senhas)
EOF
if [[ "$SEM_EVOLUTION_GO" != "1" && -n "${EVO_URL_PUBLICA:-}" ]]; then
  echo "  Evolution Go ....... ${EVO_URL_PUBLICA}/manager (chave GLOBAL_API_KEY nas credenciais)"
fi
if [[ "$BOB_OK" == "1" ]]; then
  echo "  API WhatsApp BOB ... http://127.0.0.1:$(env_get "${ROOT}/infra/whatsapp-bob/.env" WHATSAPP_BOB_PORT | grep . || echo 4100)/painel/"
  echo "  Chave da BOB ....... $(env_get "${ROOT}/infra/whatsapp-bob/.env" GLOBAL_API_KEY)"
  echo "                       (também em Super Admin › API WhatsApp BOB; de novo: bash scripts/whatsapp-bob.sh chave)"
fi
if [[ "$LOCAL" == "1" ]]; then
  echo "  Parar / ligar ...... cd ${ROOT} && docker compose stop  |  docker compose start"
fi
if [[ "$MODO" == "docker" ]]; then
  echo "  Registros .......... cd ${ROOT} && docker compose logs -f omniflow"
else
  echo "  Registros .......... ${ROOT}/storage/logs · systemctl status omniflow-worker"
fi
echo
echo "  Próximos passos:"
echo "    1. Entre em ${APP_URL} com o login acima."
if [[ "$SEM_EVOLUTION_GO" != "1" ]]; then
  echo "    2. Menu Sistema › Evolution Go › Ativar licença (uma vez). O WhatsApp fica pronto sozinho."
  echo "    3. Canais › WhatsApp (Evolution Go) › ler o QR Code com o celular."
fi
echo "    $([[ "$SEM_EVOLUTION_GO" != "1" ]] && echo 4 || echo 2). E-mail para recuperação de senha e avisos: preencha MAIL_* em ${ROOT}/.env (docs/instalacao/depois-de-instalar.md)."
[[ "$DNS_OK" == "1" ]] || echo "    ! Quando o DNS apontar para esta VPS, o HTTPS sai sozinho (Docker) ou em Sistema › Domínios e SSL › Salvar."
echo
if [[ "$LOCAL" == "1" ]]; then
  { command -v xdg-open >/dev/null && xdg-open "$APP_URL" || open "$APP_URL"; } >/dev/null 2>&1 || true
fi
if [[ -n "${OMNIFLOW_FALHA_ETAPA:-}" ]]; then
  # Só chega aqui se o código anterior foi reinstalado e passou nos testes: a volta aconteceu de verdade
  warn "A atualização falhou na etapa \"${OMNIFLOW_FALHA_ETAPA}\" e o sistema voltou para o código anterior,"
  warn "que foi reinstalado e passou nos testes de funcionamento. Bancos, volumes e .env não foram apagados."
  warn "Backup feito antes de atualizar: ${OMNIFLOW_BACKUP_ATUALIZACAO:-storage/app/backups}. Veja o erro acima e tente de novo."
  exit 1
fi
