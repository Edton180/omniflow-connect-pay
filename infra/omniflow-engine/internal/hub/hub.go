// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package hub mantém as conexões WebSocket do navegador e entrega a cada uma só os eventos
// da empresa (tenant) e do usuário dela. Os eventos chegam do Laravel pelo Redis.
package hub

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"

	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/auth"
)

// Event é o envelope publicado pelo Laravel em omniflow:events.
type Event struct {
	TenantID string          `json:"tenant_id,omitempty"`
	UserID   string          `json:"user_id,omitempty"`  // só para este usuário
	UserIDs  []string        `json:"user_ids,omitempty"` // só para estes usuários
	Type     string          `json:"type"`               // db, campaign, call, channel...
	Payload  json.RawMessage `json:"payload"`
}

func (e Event) visibleTo(c auth.Claims) bool {
	if e.UserID != "" && e.UserID != c.UserID {
		return false
	}
	if len(e.UserIDs) > 0 {
		found := false
		for _, id := range e.UserIDs {
			if id == c.UserID {
				found = true
				break
			}
		}
		if !found {
			return false
		}
		// Destino explícito: vale mesmo sem empresa (ex.: evento global liberado pelo Laravel)
		return e.TenantID == "" || c.CanSee(e.TenantID)
	}
	if e.TenantID == "" {
		return e.UserID != "" || c.SuperAdmin
	}
	return c.CanSee(e.TenantID)
}

type client struct {
	claims auth.Claims
	send   chan []byte
}

// Hub distribui os eventos para as conexões abertas.
type Hub struct {
	key     []byte
	origins []string

	mu      sync.RWMutex
	clients map[*client]struct{}

	delivered atomic.Int64
	dropped   atomic.Int64
}

func New(key []byte, allowedOrigins []string) *Hub {
	return &Hub{key: key, origins: allowedOrigins, clients: map[*client]struct{}{}}
}

// Stats para o painel de saúde.
type Stats struct {
	Connections int   `json:"connections"`
	Users       int   `json:"users"`
	Delivered   int64 `json:"delivered"`
	Dropped     int64 `json:"dropped"`
}

func (h *Hub) Stats() Stats {
	h.mu.RLock()
	defer h.mu.RUnlock()
	users := map[string]struct{}{}
	for c := range h.clients {
		users[c.claims.UserID] = struct{}{}
	}
	return Stats{Connections: len(h.clients), Users: len(users), Delivered: h.delivered.Load(), Dropped: h.dropped.Load()}
}

// Publish entrega o evento a quem pode vê-lo. Conexão lenta demais perde o evento
// (o navegador recarrega os dados ao reconectar), nunca trava as outras.
func (h *Hub) Publish(e Event) {
	msg, err := json.Marshal(map[string]any{"type": e.Type, "payload": e.Payload})
	if err != nil {
		return
	}
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.clients {
		if !e.visibleTo(c.claims) {
			continue
		}
		select {
		case c.send <- msg:
			h.delivered.Add(1)
		default:
			h.dropped.Add(1)
		}
	}
}

// PublishRaw recebe o JSON do Redis.
func (h *Hub) PublishRaw(raw []byte) {
	var e Event
	if err := json.Unmarshal(raw, &e); err != nil || e.Type == "" {
		slog.Warn("evento inválido no Redis", "erro", err)
		return
	}
	h.Publish(e)
}

func (h *Hub) add(c *client) {
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
}

func (h *Hub) remove(c *client) {
	h.mu.Lock()
	delete(h.clients, c)
	h.mu.Unlock()
}

// ServeHTTP abre a conexão em /ws?token=... (token emitido por /api/realtime/token).
func (h *Hub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	if token == "" {
		token = strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	}
	claims, err := auth.Verify(h.key, token, time.Now())
	if err != nil {
		http.Error(w, "token inválido: "+err.Error(), http.StatusUnauthorized)
		return
	}
	opts := &websocket.AcceptOptions{OriginPatterns: h.origins}
	if len(h.origins) == 0 {
		opts.InsecureSkipVerify = true // atrás do Nginx/Apache do próprio OmniFlow
	}
	conn, err := websocket.Accept(w, r, opts)
	if err != nil {
		return
	}
	c := &client{claims: claims, send: make(chan []byte, 256)}
	h.add(c)
	defer h.remove(c)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	// Leitura: só mantém a conexão (o navegador manda ping); fecha quando o navegador sair
	go func() {
		defer cancel()
		conn.SetReadLimit(4096)
		for {
			if _, _, err := conn.Read(ctx); err != nil {
				return
			}
		}
	}()

	hello, _ := json.Marshal(map[string]any{"type": "hello", "payload": map[string]any{"user_id": claims.UserID, "expires": claims.Expires}})
	_ = write(ctx, conn, hello)

	ping := time.NewTicker(25 * time.Second)
	defer ping.Stop()
	expire := time.NewTimer(time.Until(time.Unix(claims.Expires, 0)) + time.Minute)
	defer expire.Stop()
	for {
		select {
		case <-ctx.Done():
			conn.Close(websocket.StatusNormalClosure, "")
			return
		case <-expire.C:
			conn.Close(websocket.StatusPolicyViolation, "token expirado")
			return
		case msg := <-c.send:
			if write(ctx, conn, msg) != nil {
				return
			}
		case <-ping.C:
			pctx, pc := context.WithTimeout(ctx, 10*time.Second)
			err := conn.Ping(pctx)
			pc()
			if err != nil {
				return
			}
		}
	}
}

func write(ctx context.Context, conn *websocket.Conn, msg []byte) error {
	wctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return conn.Write(wctx, websocket.MessageText, msg)
}
