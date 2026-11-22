// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// omniflow-engine: tempo real (WebSocket), portão de webhooks, disparos em massa e proxy de IA
// do OmniFlow. Roda ao lado do Laravel e conversa com ele pelo Redis e por rotas assinadas.
//
//	APP_KEY=... REDIS_HOST=redis ENGINE_LARAVEL_URL=http://omniflow omniflow-engine
//	omniflow-engine -check   # confere a configuração e o Redis e sai (usado pelo instalar.sh)
package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/config"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/server"
)

func main() {
	check := flag.Bool("check", false, "confere a configuração e o Redis e sai")
	version := flag.Bool("version", false, "mostra a versão")
	flag.Parse()
	if *version {
		fmt.Println(server.Version)
		return
	}
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stderr, nil)))

	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "omniflow-engine:", err)
		os.Exit(2)
	}
	opts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		fmt.Fprintln(os.Stderr, "omniflow-engine: REDIS_URL inválida:", err)
		os.Exit(2)
	}
	rdb := redis.NewClient(opts)
	if *check {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		if err := rdb.Ping(ctx).Err(); err != nil {
			fmt.Fprintln(os.Stderr, "omniflow-engine: Redis não responde:", err)
			os.Exit(1)
		}
		fmt.Println("ok")
		return
	}

	s := server.New(cfg, rdb, nil)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go s.Run(ctx)

	srv := &http.Server{Addr: cfg.Addr, Handler: s.Routes(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(sctx)
	}()
	slog.Info("omniflow-engine no ar", "endereco", cfg.Addr, "versao", server.Version, "laravel", cfg.LaravelURL)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		slog.Error("servidor parou", "erro", err)
		os.Exit(1)
	}
}
