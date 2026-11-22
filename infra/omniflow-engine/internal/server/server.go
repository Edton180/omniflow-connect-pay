// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package server junta as peças do motor: rotas HTTP, assinaturas no Redis e tarefas periódicas.
package server

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/ai"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/auth"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/campaigns"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/config"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/hub"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/webhooks"
)

// Version é preenchida no build (-ldflags "-X .../server.Version=...").
var Version = "dev"

const (
	EventsChannel = "omniflow:events"
	HeartbeatKey  = "omniflow:engine:heartbeat"
)

type redisQueue struct{ r *redis.Client }

func (q redisQueue) LPush(ctx context.Context, key string, v []byte) error {
	return q.r.LPush(ctx, key, v).Err()
}

func (q redisQueue) LLen(ctx context.Context, key string) (int64, error) {
	return q.r.LLen(ctx, key).Result()
}

type Server struct {
	cfg       config.Config
	key       []byte
	redis     *redis.Client
	Hub       *hub.Hub
	Gateway   *webhooks.Gateway
	Campaigns *campaigns.Engine
	AI        *ai.Proxy
	started   time.Time
	redisOK   atomic.Bool
}

func New(cfg config.Config, rdb *redis.Client, backend campaigns.Backend) *Server {
	key := auth.DeriveKey(cfg.AppKey)
	s := &Server{cfg: cfg, key: key, redis: rdb, started: time.Now()}
	s.Hub = hub.New(key, cfg.AllowedOrigins)
	var q webhooks.Queue
	if rdb != nil {
		q = redisQueue{rdb}
	}
	s.Gateway = webhooks.New(q, cfg.LaravelURL)
	if backend == nil {
		backend = NewLaravelClient(cfg.LaravelURL, key)
	}
	s.Campaigns = campaigns.New(backend, cfg.PerTenant)
	s.AI = ai.New()
	return s
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/ws", s.Hub)
	mux.Handle("/go-webhooks/", s.Gateway)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "version": Version, "redis": s.redisOK.Load()})
	})
	mux.HandleFunc("/internal/status", s.signed(func(w http.ResponseWriter, _ *http.Request, _ []byte) {
		writeJSON(w, http.StatusOK, s.Status())
	}))
	mux.HandleFunc("/internal/ai/complete", s.signed(func(w http.ResponseWriter, r *http.Request, body []byte) {
		var req ai.Request
		if err := json.Unmarshal(body, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
			return
		}
		writeJSON(w, http.StatusOK, s.AI.Complete(r.Context(), req))
	}))
	// Publicar evento por HTTP (quando o Laravel não tem Redis no PHP, ex.: sem a extensão)
	mux.HandleFunc("/internal/publish", s.signed(func(w http.ResponseWriter, _ *http.Request, body []byte) {
		s.Hub.PublishRaw(body)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	}))
	mux.HandleFunc("/internal/campaigns/control", s.signed(func(w http.ResponseWriter, r *http.Request, body []byte) {
		s.Campaigns.Control(context.WithoutCancel(r.Context()), body)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	}))
	return mux
}

// signed só deixa passar chamadas assinadas pelo Laravel (X-Engine-Signature).
func (s *Server) signed(h func(http.ResponseWriter, *http.Request, []byte)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 2<<20))
		if err != nil {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "corpo grande demais"})
			return
		}
		if !auth.VerifyRequest(s.key, r.Header.Get("X-Engine-Signature"), body, time.Now()) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "assinatura inválida"})
			return
		}
		h(w, r, body)
	}
}

// Status resume o motor (painel de saúde do super admin).
func (s *Server) Status() map[string]any {
	return map[string]any{
		"version":   Version,
		"uptime_s":  int(time.Since(s.started).Seconds()),
		"redis":     s.redisOK.Load(),
		"websocket": s.Hub.Stats(),
		"campaigns": s.Campaigns.Stats(),
		"ai":        s.AI.Stats(),
		"webhooks": map[string]int64{
			"received": s.Gateway.Received.Load(), "queued": s.Gateway.Queued.Load(),
			"proxied": s.Gateway.Proxied.Load(), "rejected": s.Gateway.Rejected.Load(),
		},
	}
}

// Run liga as assinaturas do Redis, o batimento e a sincronização das campanhas até ctx acabar.
func (s *Server) Run(ctx context.Context) {
	if s.redis == nil {
		return
	}
	go s.subscribe(ctx)
	go s.every(ctx, 10*time.Second, s.heartbeat)
	go s.every(ctx, s.cfg.SyncEvery, func(ctx context.Context) {
		if err := s.Campaigns.Sync(ctx); err != nil {
			slog.Warn("sincronização das campanhas falhou", "erro", err)
		}
	})
	<-ctx.Done()
	s.Campaigns.StopAll()
}

func (s *Server) every(ctx context.Context, d time.Duration, fn func(context.Context)) {
	fn(ctx)
	t := time.NewTicker(d)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			fn(ctx)
		}
	}
}

func (s *Server) heartbeat(ctx context.Context) {
	raw, _ := json.Marshal(s.Status())
	err := s.redis.Set(ctx, HeartbeatKey, raw, 30*time.Second).Err()
	if ok := err == nil; ok != s.redisOK.Swap(ok) {
		slog.Info("Redis", "conectado", ok)
	}
}

// subscribe recebe eventos e comandos do Laravel; reconecta sozinho se o Redis cair.
func (s *Server) subscribe(ctx context.Context) {
	for ctx.Err() == nil {
		ps := s.redis.Subscribe(ctx, EventsChannel, campaigns.ControlChannel)
		if _, err := ps.Receive(ctx); err != nil {
			s.redisOK.Store(false)
			_ = ps.Close()
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
			continue
		}
		s.redisOK.Store(true)
		for msg := range ps.Channel() {
			switch msg.Channel {
			case EventsChannel:
				s.Hub.PublishRaw([]byte(msg.Payload))
			case campaigns.ControlChannel:
				go s.Campaigns.Control(ctx, []byte(msg.Payload))
			}
		}
		_ = ps.Close()
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
