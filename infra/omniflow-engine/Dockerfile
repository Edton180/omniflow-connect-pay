# OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
# omniflow-engine: binário estático em imagem mínima (~15 MB).
FROM golang:1.23-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/server.Version=${VERSION}" \
      -o /out/omniflow-engine ./cmd/omniflow-engine

FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata wget && adduser -D -H -u 10001 engine
COPY --from=build /out/omniflow-engine /usr/local/bin/omniflow-engine
USER engine
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8090/healthz >/dev/null || exit 1
ENTRYPOINT ["/usr/local/bin/omniflow-engine"]
