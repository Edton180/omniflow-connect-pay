#!/usr/bin/env bash
# OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
#
# Modos do instalar.sh que não mexem no sistema operacional:
#   bash instalar.sh --local    computador com Linux ou macOS (abre o instalador no navegador)
#   bash instalar.sh --cpanel   Terminal do cPanel (cria o banco pela UAPI, permissões e cron)
# Carregado pelo instalar.sh, que já leu scripts/lib/evolution-go-common.sh (ok, warn, fail...).

PHP_MIN="8.3"
EXTENSOES=(pdo_mysql mbstring openssl tokenizer xml ctype json fileinfo gd zip curl dom zlib)
COMPOSER="composer"

conferir_php() {
  command -v php >/dev/null || fail "PHP não encontrado. Veja docs/instalacao/computador.md para instalar o PHP ${PHP_MIN} ou mais novo."
  php -r "exit(version_compare(PHP_VERSION, '${PHP_MIN}.0', '>=') ? 0 : 1);" \
    || fail "É preciso o PHP ${PHP_MIN} ou mais novo (encontrado: $(php -r 'echo PHP_VERSION;'))."
  local faltando=() modulos ext
  modulos="$(php -m)"
  for ext in "${EXTENSOES[@]}"; do
    grep -qix "$ext" <<<"$modulos" || faltando+=("$ext")
  done
  [[ ${#faltando[@]} -eq 0 ]] || fail "Extensões do PHP faltando: ${faltando[*]}. Ative-as e rode o comando de novo."
  ok "PHP $(php -r 'echo PHP_VERSION;') com as extensões obrigatórias"
}

aplicar_permissoes() { # aplicar_permissoes MODO_DO_ENV
  mkdir -p "$ROOT"/storage/{app/public,logs,framework/{cache/data,sessions,views}} "$ROOT/bootstrap/cache"
  chmod -R 755 "$ROOT/storage" "$ROOT/bootstrap/cache"
  [[ ! -f "$ROOT/.env" ]] || chmod "${1:-644}" "$ROOT/.env"
  ok "Permissões: storage e bootstrap/cache 755, .env ${1:-644}"
}

preparar_env() {
  if [[ ! -f "$ROOT/.env" ]]; then
    cp "$ROOT/.env.example" "$ROOT/.env"
    ok "Arquivo .env criado a partir do .env.example"
  fi
  if ! grep -q '^APP_KEY=base64:' "$ROOT/.env"; then
    (cd "$ROOT" && php artisan key:generate --force --quiet) || fail "Não foi possível gerar a chave do sistema (APP_KEY)."
    ok "Chave do sistema gerada"
  fi
}

garantir_bibliotecas() { # baixa o Composer se preciso e instala vendor/ (--forcar: instala de novo, na atualização)
  if [[ "${1:-}" != "--forcar" && -f "$ROOT/vendor/autoload.php" ]]; then
    ok "Bibliotecas PHP presentes"
    return
  fi
  if ! command -v composer >/dev/null; then
    warn "Composer não encontrado: baixando uma cópia só para esta pasta"
    (cd "$ROOT" && php -r "copy('https://getcomposer.org/installer', 'composer-setup.php');" && php composer-setup.php --quiet; rm -f composer-setup.php) || true
    COMPOSER="php $ROOT/composer.phar"
  fi
  export COMPOSER_MEMORY_LIMIT=-1 COMPOSER_NO_INTERACTION=1
  if (cd "$ROOT" && $COMPOSER install --no-dev --prefer-dist --optimize-autoloader --no-interaction); then
    ok "Bibliotecas PHP instaladas"
  elif [[ -f "$ROOT/vendor/autoload.php" ]]; then
    warn "Não deu para atualizar as bibliotecas (sem internet?). Seguindo com as que já estão instaladas."
  else
    fail "As bibliotecas não foram instaladas. Confira a internet ou use o pacote pronto omniflow.zip (já vem com elas)."
  fi
}

garantir_interface() { # public/build: vem pronto no omniflow.zip; numa cópia do Git, compila com o Node
  if [[ -f "$ROOT/public/build/index.html" ]]; then
    ok "Interface compilada presente"
    return
  fi
  command -v npm >/dev/null || fail "Falta a interface compilada (public/build) e o Node.js não está instalado. Use o pacote pronto omniflow.zip (GitHub › Actions › Pacote para instalação › Run workflow) ou instale o Node.js 22+ e rode de novo."
  info "Compilando a interface (alguns minutos na primeira vez)"
  { (cd "$ROOT" && npm ci --no-audit --no-fund) && montar_interface "$ROOT"; } || fail "A interface não compilou. Veja a mensagem acima."
  ok "Interface compilada"
}

# ------------------------------------------------------------------ computador (localhost)

criar_banco_local() { # cria o banco "omniflow" e um usuário no MySQL/MariaDB do computador, se der para entrar como root
  [[ ! -f "$ROOT/storage/app/installed.json" ]] || return 0
  local cliente="" entrar=() senha
  for cliente in mariadb mysql; do command -v "$cliente" >/dev/null && break; cliente=""; done
  if [[ -z "$cliente" ]]; then
    warn "MySQL/MariaDB não encontrado neste computador. Instale-o (docs/instalacao/computador.md) ou use um banco de outro servidor no instalador."
    return 0
  fi
  local hosts="'localhost' '127.0.0.1'"
  if "$cliente" -uroot -e 'SELECT 1' >/dev/null 2>&1; then entrar=("$cliente" -uroot)
  elif "$cliente" -uroot -h127.0.0.1 -e 'SELECT 1' >/dev/null 2>&1; then
    entrar=("$cliente" -uroot -h127.0.0.1)
    hosts="$hosts '%'" # MySQL em Docker no computador: a conexão chega pelo IP da rede do Docker
  elif sudo -n true 2>/dev/null && sudo -n "$cliente" -e 'SELECT 1' >/dev/null 2>&1; then entrar=(sudo -n "$cliente")
  elif [[ -t 0 ]] && command -v sudo >/dev/null; then
    info "Para criar o banco sozinho é preciso a senha do sudo (Enter vazio pula: você cria o banco à mão)"
    sudo -v 2>/dev/null && sudo -n "$cliente" -e 'SELECT 1' >/dev/null 2>&1 && entrar=(sudo -n "$cliente")
  fi
  if [[ ${#entrar[@]} -eq 0 ]]; then
    warn "Não deu para entrar no banco como root: crie o banco omniflow à mão (docs/instalacao/computador.md) e informe no instalador."
    return 0
  fi
  senha="$(random_secret 12)"
  local sql="CREATE DATABASE IF NOT EXISTS omniflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" h
  for h in $hosts; do
    sql+=" CREATE USER IF NOT EXISTS 'omniflow'@${h} IDENTIFIED BY '${senha}'; ALTER USER 'omniflow'@${h} IDENTIFIED BY '${senha}';"
    sql+=" GRANT ALL PRIVILEGES ON omniflow.* TO 'omniflow'@${h};"
  done
  "${entrar[@]}" -e "${sql} FLUSH PRIVILEGES;" \
    || { warn "Não deu para criar o banco automaticamente; crie à mão e informe no instalador."; return 0; }
  env_set "$ROOT/.env" DB_HOST 127.0.0.1
  env_set "$ROOT/.env" DB_PORT 3306
  env_set "$ROOT/.env" DB_DATABASE omniflow
  env_set "$ROOT/.env" DB_USERNAME omniflow
  env_set "$ROOT/.env" DB_PASSWORD "$senha"
  BANCO_CRIADO="$senha"
  ok "Banco omniflow e usuário omniflow criados (senha gravada no .env)"
}

instalar_local() {
  [[ "$(id -u)" -ne 0 ]] || warn "Rodando como root no modo --local: nada do sistema (Nginx, MySQL, cron) é alterado; prefira rodar sem sudo."
  title "OmniFlow · instalação no computador"
  conferir_php
  garantir_bibliotecas
  garantir_interface
  preparar_env
  BANCO_CRIADO=""
  criar_banco_local
  aplicar_permissoes 644
  (cd "$ROOT" && php artisan config:clear --quiet && php artisan route:clear --quiet && php artisan view:clear --quiet) || warn "Não deu para limpar os caches (seguindo mesmo assim)"
  [[ ! -f "$ROOT/storage/app/installed.json" ]] || ok "Sistema já instalado: o navegador abre direto na tela de acesso"

  local porta="${PORTA:-8000}"
  while (echo >"/dev/tcp/127.0.0.1/$porta") 2>/dev/null; do
    warn "Porta $porta ocupada, tentando a $((porta + 1))"
    porta=$((porta + 1))
    [[ "$porta" -lt 8100 ]] || fail "Nenhuma porta livre entre 8000 e 8099. Rode: PORTA=9000 bash instalar.sh --local"
  done
  title "Pronto! Abrindo http://127.0.0.1:$porta"
  if [[ -n "$BANCO_CRIADO" ]]; then
    echo "  No passo \"Banco de dados\" do instalador use: servidor 127.0.0.1, porta 3306, banco omniflow,"
    echo "  usuário omniflow e a senha: $BANCO_CRIADO (ou deixe a senha em branco: o instalador usa a gravada)"
  else
    echo "  O instalador pede os dados do banco MySQL ou MariaDB do seu computador."
  fi
  echo "  WhatsApp pela Evolution Go no computador: veja docs/instalacao/docker.md (Docker ou WSL no Windows)."
  echo "  As tarefas agendadas (fila de envios, e-mail, pagamentos) rodam junto com este servidor."
  echo "  Para parar, aperte Ctrl+C. Para abrir de novo: bash instalar.sh --local"
  (sleep 2 && { command -v xdg-open >/dev/null && xdg-open "http://127.0.0.1:$porta" || open "http://127.0.0.1:$porta"; } >/dev/null 2>&1 || true) &
  trap - ERR
  set +e
  cd "$ROOT" || exit 1
  # Agendador (fila, IMAP, pagamentos) enquanto o servidor estiver aberto
  (while :; do [[ -f storage/app/installed.json ]] && php artisan schedule:run >/dev/null 2>&1; sleep 60; done) &
  local agendador=$!
  # Servidor embutido do PHP com o roteador server.php (limites de memória e tempo). Não usa "artisan serve":
  # ele congela o .env antigo e reinicia ao gravar o .env, derrubando a instalação no meio.
  export PHP_CLI_SERVER_WORKERS="${PHP_CLI_SERVER_WORKERS:-4}"
  trap 'printf "\n"; kill $agendador 2>/dev/null; ok "Sistema parado. Para abrir de novo: bash instalar.sh --local"; exit 0' INT TERM
  local quedas=0 inicio codigo
  while :; do
    inicio=$SECONDS
    php -S "127.0.0.1:$porta" -t public server.php
    codigo=$?
    [[ $((SECONDS - inicio)) -gt 60 ]] && quedas=0
    quedas=$((quedas + 1))
    if [[ "$quedas" -ge 5 ]]; then
      kill $agendador 2>/dev/null
      fail "O servidor caiu 5 vezes seguidas (código $codigo). Veja o motivo em storage/logs/laravel.log"
    fi
    warn "O servidor parou (código $codigo). Reiniciando em 3 segundos; se a instalação estava rodando, abra http://127.0.0.1:$porta e clique em Instalar de novo."
    sleep 3
  done
}

# ------------------------------------------------------------------ hospedagem cPanel (Terminal)

uapi_json() { # uapi_json Modulo funcao chave=valor...: devolve "ok" ou a mensagem de erro
  local saida
  saida="$(uapi --output=json "$@" 2>&1)" || { printf '%s' "${saida:-falha ao rodar uapi}"; return 0; }
  php -r '$r = json_decode(stream_get_contents(STDIN), true);
    $res = $r["result"] ?? null;
    if (!is_array($res)) { echo "resposta inesperada da UAPI"; exit; }
    echo !empty($res["status"]) ? "ok" : implode(" ", (array) ($res["errors"] ?? ["erro sem detalhe"]));' <<<"$saida"
}

instalar_cpanel() {
  [[ "$(id -u)" -ne 0 ]] || fail "No cPanel rode sem sudo, com o usuário da própria conta: bash instalar.sh --cpanel"
  title "OmniFlow · instalação no cPanel"
  cd "$ROOT" || exit 1

  # O "php" do Terminal do cPanel pode ser mais antigo que o do site: procura o PHP 8.3+ do EasyApache.
  if ! php -r "exit(version_compare(PHP_VERSION, '${PHP_MIN}.0', '>=') ? 0 : 1);" 2>/dev/null; then
    local candidato
    for candidato in /opt/cpanel/ea-php8{5,4,3}/root/usr/bin/php /usr/local/bin/ea-php8{5,4,3} /usr/bin/php8.{5,4,3}; do
      if [[ -x "$candidato" ]]; then
        mkdir -p "$HOME/.omniflow-bin" && ln -sf "$candidato" "$HOME/.omniflow-bin/php"
        PATH="$HOME/.omniflow-bin:$PATH"
        warn "Usando o PHP em $candidato"
        break
      fi
    done
  fi
  conferir_php
  local php_caminho
  php_caminho="$(command -v php)"
  [[ "$php_caminho" != "$HOME/.omniflow-bin/php" ]] || php_caminho="$(readlink -f "$php_caminho")"

  [[ -f vendor/autoload.php ]] || garantir_bibliotecas
  [[ -f public/build/index.html ]] || garantir_interface
  ok "Bibliotecas e interface presentes"

  preparar_env
  env_set "$ROOT/.env" APP_ENV production
  env_set "$ROOT/.env" APP_DEBUG false
  env_set "$ROOT/.env" OMNIFLOW_INSTALL_MODE hospedagem

  info "Banco de dados (UAPI do cPanel)"
  local senha_banco="" banco="" usuario="" prefixo resultado
  if [[ -f storage/app/installed.json ]]; then
    ok "Sistema já instalado: o banco não foi alterado"
  elif command -v uapi >/dev/null; then
    prefixo="$( (uapi --output=json Mysql get_restrictions 2>/dev/null || true) | php -r '$r = json_decode(stream_get_contents(STDIN), true); echo $r["result"]["data"]["prefix"] ?? "";')"
    [[ -n "$prefixo" ]] || prefixo="$(id -un | cut -c1-8)_"
    banco="${prefixo}omniflow"
    usuario="${prefixo}omniflow"
    senha_banco="$(php -r 'echo bin2hex(random_bytes(12)), "Aa1!";')"
    resultado="$(uapi_json Mysql create_database name="$banco")"
    case "$resultado" in ok) ok "Banco $banco criado" ;; *exist*) ok "Banco $banco já existia" ;; *) fail "A UAPI não criou o banco: $resultado" ;; esac
    resultado="$(uapi_json Mysql create_user name="$usuario" password="$senha_banco")"
    case "$resultado" in
      ok) ok "Usuário $usuario criado" ;;
      *exist*)
        resultado="$(uapi_json Mysql set_password user="$usuario" password="$senha_banco")"
        [[ "$resultado" == ok ]] || fail "A UAPI não trocou a senha do usuário $usuario: $resultado"
        ok "Usuário $usuario já existia: senha trocada" ;;
      *) fail "A UAPI não criou o usuário: $resultado" ;;
    esac
    resultado="$(uapi_json Mysql set_privileges_on_database user="$usuario" database="$banco" privileges="ALL PRIVILEGES")"
    [[ "$resultado" == ok ]] || fail "A UAPI não deu os privilégios ao usuário: $resultado"
    ok "Usuário $usuario com todos os privilégios no banco $banco"
    env_set "$ROOT/.env" DB_HOST localhost
    env_set "$ROOT/.env" DB_PORT 3306
    env_set "$ROOT/.env" DB_DATABASE "$banco"
    env_set "$ROOT/.env" DB_USERNAME "$usuario"
    env_set "$ROOT/.env" DB_PASSWORD "$senha_banco"
    if php -r 'try { new PDO("mysql:host=localhost;dbname=".$argv[1], $argv[2], $argv[3], [PDO::ATTR_TIMEOUT => 5]); } catch (Throwable $e) { fwrite(STDERR, $e->getMessage()); exit(1); }' "$banco" "$usuario" "$senha_banco"; then
      ok "Conexão com o banco testada"
    else
      warn "A conexão de teste falhou (veja acima); o instalador do navegador mostra o motivo."
    fi
  else
    warn "Comando uapi não encontrado: crie o banco e o usuário pelo painel (Assistente de banco de dados MySQL)."
  fi

  info "Permissões e .htaccess"
  find "$ROOT" -path "$ROOT/vendor" -prune -o -path "$ROOT/node_modules" -prune -o -type d -exec chmod 755 {} + 2>/dev/null || true
  find "$ROOT" -path "$ROOT/vendor" -prune -o -path "$ROOT/node_modules" -prune -o -type f -not -name '*.sh' -not -name artisan -exec chmod 644 {} + 2>/dev/null || true
  aplicar_permissoes 640
  [[ -f "$ROOT/.htaccess" && -f "$ROOT/public/.htaccess" ]] || fail "Faltam os arquivos .htaccess: extraia o omniflow.zip de novo (com os arquivos ocultos)."
  ok ".htaccess da raiz e de public/ presentes"
  php artisan storage:link --force >/dev/null 2>&1 && ok "Link public/storage criado" || warn "A hospedagem não permite link simbólico: as imagens saem por /files (sem problema)."
  { php artisan config:clear; php artisan route:clear; php artisan view:clear; } >/dev/null 2>&1 || true

  info "Cron (tarefas agendadas: fila de envios, e-mail, pagamentos)"
  local linha="* * * * * cd $ROOT && $php_caminho artisan schedule:run >> /dev/null 2>&1"
  if command -v crontab >/dev/null && { crontab -l 2>/dev/null | grep -v 'artisan schedule:run'; echo "$linha"; } | crontab - 2>/dev/null; then
    ok "Cron ligado: $linha"
  else
    warn "Não deu para gravar o cron. Adicione em Trabalhos Cron (uma vez por minuto): $linha"
  fi

  title "Pronto! Agora abra o endereço do sistema no navegador para terminar"
  if [[ -n "$senha_banco" ]]; then
    umask 077
    printf 'Banco: %s\nUsuário: %s\nSenha: %s\nServidor: localhost\n' "$banco" "$usuario" "$senha_banco" >"$HOME/omniflow-credenciais.txt"
    cat <<TXT

  No passo "Banco de dados" do instalador use:
    Servidor: localhost    Porta: 3306
    Banco:    $banco
    Usuário:  $usuario
    Senha:    $senha_banco
  (guardado também em $HOME/omniflow-credenciais.txt, que só a sua conta lê)

TXT
  fi
}

# ------------------------------------------------------------------ atualização (cPanel, hospedagem, computador sem Docker)

# bash instalar.sh --atualizar numa instalação "hospedagem". Dois métodos, conforme a pasta:
#   pacote (padrão): o pacote do último código da main (release "codigo-atual", montada a cada push, já com
#                    vendor/ e a interface compilada). O sistema faz backup do banco, guarda os arquivos que vai
#                    trocar e volta sozinho se algo falhar (php artisan omniflow:atualizar --github).
#   git:             pasta com .git, Composer e Node.js: baixa o código pelo git, instala as bibliotecas,
#                    compila a interface e aplica (backup, migrações e caches). Volta o código se falhar.
atualizar_hospedagem() {
  iniciar_registro atualizacao
  title "OmniFlow · atualização (hospedagem)"
  cd "$ROOT" || exit 1
  conferir_php
  local metodo antes resultado=0 copia
  metodo="$(metodo_atualizacao "$ROOT")"
  if [[ "$metodo" == "git" ]] && ! { command -v npm >/dev/null && { command -v composer >/dev/null || [[ -f "$ROOT/composer.phar" ]]; }; }; then
    warn "A pasta tem git, mas faltam o Composer ou o Node.js para montar o código: atualizando pelo pacote pronto."
    metodo=pacote
  fi
  ok "Instalação em ${ROOT} (hospedagem, atualização por ${metodo})"
  copia="$(guardar_copia "$ROOT/.env" || true)"
  [[ -z "$copia" ]] || ok "Cópia do .env: ${copia#"${ROOT}"/}"
  if [[ "$metodo" == "pacote" ]]; then
    info "Baixando e aplicando o pacote do último código (backup do banco e volta automática se falhar)"
    if php artisan omniflow:atualizar --github; then relatorio_etapa OK "Pacote aplicado"; else resultado=1; fi
  else
    antes="$(git -C "$ROOT" rev-parse HEAD)"
    info "Backup do banco antes de atualizar"
    php artisan omniflow:backup >/dev/null 2>&1 && ok "Backup do banco feito" \
      || { erro_explicado "A atualização não começou: o backup do banco falhou." "O comando php artisan omniflow:backup não terminou (banco fora do ar?)." \
             "Confira o banco no diagnóstico e rode de novo."; gravar_relatorio "atualizacao-nao-iniciada"; return 1; }
    info "Baixando o último código pelo git"
    if baixar_codigo "$ROOT" && garantir_bibliotecas --forcar && (cd "$ROOT" && npm ci --no-audit --no-fund --loglevel=error) && montar_interface "$ROOT" \
      && php artisan omniflow:atualizar --sem-backup; then
      relatorio_etapa OK "Código ${antes:0:7} → $(git -C "$ROOT" rev-parse --short HEAD)"
    else
      resultado=1
      warn "A atualização falhou: voltando o código para ${antes:0:7}"
      if git -C "$ROOT" checkout -q -f "$antes" && git -C "$ROOT" rev-parse HEAD >"$ROOT/COMMIT" && garantir_bibliotecas --forcar \
        && montar_interface "$ROOT" >/dev/null 2>&1 && php artisan optimize:clear >/dev/null 2>&1; then
        resultado=2
      fi
    fi
  fi
  case "$resultado" in
    0) gravar_relatorio atualizado; testes_basicos "$(env_get "$ROOT/.env" APP_URL)" || true
       title "OmniFlow atualizado"; echo "  Relatório: ${RELATORIO_ARQUIVO:-storage/logs/instalador}" ;;
    2) gravar_relatorio atualizacao-falhou-revertida
       warn "A atualização falhou e o código voltou para ${antes:0:7}. O banco não foi alterado (backup feito antes)." ;;
    *) gravar_relatorio atualizacao-falhou-sem-reverter
       erro_explicado "A atualização não terminou." "Veja as mensagens acima (o comando do sistema informa se voltou os arquivos sozinho)." \
         "Rode o diagnóstico e siga docs/instalacao/recuperacao.md. Backups em storage/app/backups."
       return 1 ;;
  esac
  [[ "$resultado" == "0" ]]
}
