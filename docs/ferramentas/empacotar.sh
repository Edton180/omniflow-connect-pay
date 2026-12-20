#!/usr/bin/env bash
# OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
# Gera omniflow.zip pronto para cPanel, hospedagem e computador (Windows/Linux): já vem com a pasta
# vendor/ e a interface compilada (public/build), sem os arquivos de desenvolvimento.
# Uso, na raiz do repositório: bash docs/ferramentas/empacotar.sh [saida.zip]
set -euo pipefail
cd "$(dirname "$0")/../.."
SAIDA="${1:-omniflow.zip}"; [[ "$SAIDA" = /* ]] || SAIDA="$(pwd)/$SAIDA"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git archive --format=tar HEAD | tar -x -C "$TMP"
git rev-parse HEAD > "$TMP/COMMIT" # o painel compara com o GitHub para saber se há código novo
(
  cd "$TMP"
  composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction --quiet
  find vendor -name .git -type d -prune -exec rm -rf {} +
  npm ci --no-audit --no-fund --loglevel=error
  npm run build
  test -f public/build/index.html
)
# arquivos que não servem no servidor
rm -rf "$TMP"/{node_modules,src,tests,.github,docs/evolution-go/oficial,phpunit.xml,eslint.config.js,tsconfig*.json,vite.config.ts,components.json,index.html,package.json,package-lock.json,Dockerfile,docker,.dockerignore}
# o .env criado ao rodar o artisan aqui não pode ir no pacote: cada instalação gera a própria APP_KEY
rm -f "$TMP/.env"
mkdir -p "$TMP"/storage/{app/public,logs,framework/{cache/data,sessions,views}} "$TMP/bootstrap/cache"
rm -f "$SAIDA"
(cd "$TMP" && zip -qr -X - .) >"$SAIDA"
echo "Pacote: $SAIDA ($(du -h "$SAIDA" | cut -f1))"
