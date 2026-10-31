#!/usr/bin/env bash
# =============================================================================
# OmniFlow - copia a documentação oficial da Evolution Go para o repositório
#
#   bash scripts/evolution-go-sync-docs.sh            # versão de infra/evolution-go/VERSION
#   bash scripts/evolution-go-sync-docs.sh 0.7.3      # outra versão (tag oficial)
#
# Copia, da tag escolhida do repositório oficial, a wiki (docs/wiki), o
# swagger, CHANGELOG, LICENSE, NOTICE e TRADEMARKS para docs/evolution-go/oficial.
# A Evolution Go é Apache-2.0: LICENSE e NOTICE acompanham a cópia.
# =============================================================================
set -Eeuo pipefail

# shellcheck source=lib/evolution-go-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/evolution-go-common.sh"

VERSION="${1:-$(pinned_version)}"
DEST="${OMNIFLOW_ROOT}/docs/evolution-go/oficial"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

info "Baixando a documentação oficial da versão ${VERSION}"
git clone -q --depth 1 --branch "$VERSION" "$EVO_OFFICIAL_GIT" "$TMP/src" || fail "Tag ${VERSION} não encontrada em ${EVO_OFFICIAL_GIT}"

rm -rf "$DEST"
mkdir -p "$DEST"
cp -R "$TMP/src/docs/wiki" "$DEST/wiki"
cp "$TMP/src/docs/swagger.yaml" "$DEST/swagger.yaml"
for f in CHANGELOG.md LICENSE NOTICE TRADEMARKS.md README.md VERSION; do
  [[ -f "$TMP/src/$f" ]] && cp "$TMP/src/$f" "$DEST/$f"
done
commit="$(git -C "$TMP/src" rev-parse HEAD)"
cat > "$DEST/ORIGEM.md" <<INFO
# Origem desta pasta

Cópia sem alterações da documentação oficial da **Evolution Go**, mantida pela
Evolution Foundation e distribuída sob a Apache License 2.0 (veja LICENSE e NOTICE).

| Campo | Valor |
|---|---|
| Repositório | https://github.com/${EVO_OFFICIAL_REPO} |
| Versão (tag) | ${VERSION} |
| Commit | ${commit} |
| Copiado em | $(date -u +%Y-%m-%d) |

Para atualizar: \`bash scripts/evolution-go-sync-docs.sh [versão]\`.
O guia do OmniFlow fica em [../README.md](../README.md).
INFO
ok "Documentação oficial ${VERSION} copiada para docs/evolution-go/oficial"
