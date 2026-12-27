# =============================================================================
# OmniFlow - build local da Evolution Go a partir do código-fonte oficial
#
# Usado quando você prefere compilar a API em vez de baixar a imagem pronta
# do Docker Hub (ex.: auditoria do código, rede sem acesso ao Docker Hub ou
# uma correção que ainda não saiu em imagem).
#
#   docker compose -f docker-compose.yml -f docker-compose.build.yml build
#   (ou: sudo bash scripts/install-evolution-go.sh --build)
#
# Por padrão compila a tag fixada em infra/evolution-go/VERSION do repositório
# oficial https://github.com/evolution-foundation/evolution-go. Os passos de
# compilação seguem o Dockerfile oficial do projeto (Apache License 2.0).
# =============================================================================

ARG GO_VERSION=1.26

FROM golang:${GO_VERSION}-alpine AS source
ARG EVOLUTION_GO_REPO=https://github.com/evolution-foundation/evolution-go.git
ARG EVOLUTION_GO_REF=0.7.3
RUN apk add --no-cache git
WORKDIR /src
RUN git clone --depth 1 --branch "${EVOLUTION_GO_REF}" "${EVOLUTION_GO_REPO}" . \
 || (git init -q . && git remote add origin "${EVOLUTION_GO_REPO}" \
     && git fetch --depth 1 origin "${EVOLUTION_GO_REF}" && git checkout -q FETCH_HEAD)

FROM golang:${GO_VERSION}-alpine AS build
# Versão nova da Evolution Go pode pedir um Go mais novo que a imagem: baixa o Go pedido no go.mod
ENV GOTOOLCHAIN=auto
RUN apk add --no-cache git build-base libjpeg-turbo-dev libwebp-dev
WORKDIR /build
COPY --from=source /src/go.mod /src/go.sum ./
# Atualização incremental: os módulos e a compilação ficam em cache no servidor. Numa atualização só
# baixa as dependências novas e só recompila os pacotes que mudaram desde o último build.
# Rede instável ou cache corrompido por um build interrompido derrubavam o "go mod download" (exit 1):
# tenta de novo, com o código direto do GitHub se o proxy do Go falhar, e com o cache limpo no fim.
ENV GOPROXY=https://proxy.golang.org|direct
RUN --mount=type=cache,id=evolution-go-mod,target=/go/pkg/mod,sharing=locked \
    for i in 1 2 3; do go mod download && exit 0; echo "go mod download falhou (tentativa $i)"; sleep $((i * 5)); \
      [ "$i" = 2 ] && go clean -modcache; done; go mod download -x
COPY --from=source /src/ ./
ARG EVOLUTION_GO_REF=0.7.3
# Opcional: biblioteca do WhatsApp Web (whatsmeow) mais nova que a da versão oficial, para quando o
# WhatsApp muda o protocolo antes de sair uma Evolution Go nova (ex.: c9d56b97bb4c = 09/12/2026).
ARG WHATSMEOW_REF=""
RUN --mount=type=cache,id=evolution-go-mod,target=/go/pkg/mod,sharing=locked \
    if [ -n "${WHATSMEOW_REF}" ]; then go get "go.mau.fi/whatsmeow@${WHATSMEOW_REF}" && go mod tidy; fi
RUN --mount=type=cache,id=evolution-go-mod,target=/go/pkg/mod,sharing=locked \
    --mount=type=cache,id=evolution-go-build,target=/root/.cache/go-build,sharing=locked \
    CGO_ENABLED=1 go build -trimpath -ldflags "-s -w -X main.version=${EVOLUTION_GO_REF}" -o server ./cmd/evolution-go

FROM alpine:3.20 AS final
# ffmpeg converte áudio para o formato de nota de voz; poppler gera miniatura de PDF
RUN apk add --no-cache tzdata ffmpeg libjpeg-turbo libwebp poppler-utils ca-certificates wget
WORKDIR /app
COPY --from=build /build/server ./server
COPY --from=build /build/manager/dist ./manager/dist
COPY --from=build /build/VERSION ./VERSION
COPY --from=source /src/LICENSE /src/NOTICE ./
ENV TZ=America/Sao_Paulo
EXPOSE 4000
ENTRYPOINT ["/app/server"]
