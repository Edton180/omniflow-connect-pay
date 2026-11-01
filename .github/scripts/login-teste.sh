#!/usr/bin/env bash
# OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
# Uso: login-teste.sh URL EMAIL SENHA -> entra pelo mesmo caminho da tela de login (sessão + CSRF)
set -euo pipefail
url="$1"; jar="$(mktemp)"
curl -fsS -c "$jar" -b "$jar" -o /dev/null "$url/auth"
token="$(awk '$6=="XSRF-TOKEN"{print $7}' "$jar" | python3 -c 'import sys,urllib.parse;print(urllib.parse.unquote(sys.stdin.read().strip()))')"
code="$(curl -sS -c "$jar" -b "$jar" -o "$jar.json" -w '%{http_code}' -X POST "$url/api/auth/login" \
  -H 'Content-Type: application/json' -H 'Accept: application/json' -H "X-XSRF-TOKEN: $token" -H "Referer: $url/auth" \
  -d "{\"email\":\"$2\",\"password\":\"$3\"}")"
echo "login: HTTP $code"; head -c 300 "$jar.json"; echo
[[ "$code" == 200 ]]
