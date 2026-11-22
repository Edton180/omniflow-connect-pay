// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package webhooks recebe os webhooks dos canais e dos gateways de pagamento em
// /go-webhooks/..., confere o formato do endereço (mesmas regras de routes/api.php),
// responde 200 na hora e enfileira no Redis. O Laravel (php artisan engine:webhooks)
// tira da fila e processa a requisição original, com todas as validações de segredo
// e assinatura que já existem. Sem Redis, repassa direto para o Laravel (nada se perde).
package webhooks

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// QueueKey é a fila lida pelo Laravel.
const QueueKey = "omniflow:webhooks:queue"

// MaxBody: mídias chegam por URL, o corpo é só JSON/form.
const MaxBody = 10 << 20

// MaxQueuedBody: corpos maiores vão direto ao Laravel (não ocupam a memória do Redis).
const MaxQueuedBody = 1 << 20

// Limites padrão (iguais ao throttle:webhooks do Laravel): por IP e por minuto, e itens na fila.
const (
	DefaultPerMinute = 1200
	DefaultMaxQueue  = 20000
)

// Envelope é o que vai para a fila.
type Envelope struct {
	ID         string              `json:"id"`
	Path       string              `json:"path"` // ex.: whatsapp-bob/<canal>/<segredo>
	Method     string              `json:"method"`
	Query      string              `json:"query"`
	Headers    map[string][]string `json:"headers"`
	Body       string              `json:"body"` // base64
	IP         string              `json:"ip"`
	ReceivedAt int64               `json:"received_at_ms"`
}

// Queue é o pedaço do Redis que o gateway usa (fácil de trocar nos testes).
type Queue interface {
	LPush(ctx context.Context, key string, value []byte) error
	LLen(ctx context.Context, key string) (int64, error)
}

var (
	uuid   = `[0-9a-fA-F-]{36}`
	secret = `[A-Za-z0-9]{16,128}`
	routes = []*regexp.Regexp{
		regexp.MustCompile(`^evolution-go$`),
		regexp.MustCompile(`^evolution-go/` + uuid + `/` + secret + `$`),
		regexp.MustCompile(`^whatsapp-bob$`),
		regexp.MustCompile(`^whatsapp-bob/` + uuid + `/` + secret + `$`),
		regexp.MustCompile(`^n8n$`),
		regexp.MustCompile(`^canais/` + uuid + `/` + secret + `$`),
		regexp.MustCompile(`^pagamentos/[a-z]{3,20}(/[a-z]{1,10})?$`),
	}
	// Cabeçalhos que não fazem sentido repassar
	hopHeaders = map[string]bool{"Connection": true, "Keep-Alive": true, "Transfer-Encoding": true, "Upgrade": true, "Te": true, "Trailer": true, "Proxy-Authorization": true, "Proxy-Connection": true}
)

// ValidPath diz se o endereço é de um webhook conhecido.
func ValidPath(p string) bool {
	for _, r := range routes {
		if r.MatchString(p) {
			return true
		}
	}
	return false
}

// Gateway é o handler HTTP de /go-webhooks/.
type Gateway struct {
	queue   Queue
	laravel *url.URL // ex.: http://omniflow (repasse direto)
	proxy   *httputil.ReverseProxy

	// PerMinute: pedidos por IP por minuto (0 = sem limite). MaxQueue: itens na fila antes de
	// repassar direto ao Laravel, que aplica o throttle:webhooks (0 = sem limite).
	PerMinute int
	MaxQueue  int64

	mu      sync.Mutex
	window  int64
	counter map[string]int

	Received  atomic.Int64
	Queued    atomic.Int64
	Proxied   atomic.Int64
	Rejected  atomic.Int64
	Throttled atomic.Int64
}

func New(q Queue, laravelURL string) *Gateway {
	g := &Gateway{queue: q, PerMinute: DefaultPerMinute, MaxQueue: DefaultMaxQueue, counter: map[string]int{}}
	if u, err := url.Parse(strings.TrimRight(laravelURL, "/")); err == nil && u.Host != "" {
		g.laravel = u
		g.proxy = &httputil.ReverseProxy{
			Rewrite: func(pr *httputil.ProxyRequest) {
				pr.SetURL(u)
				pr.SetXForwarded()
				pr.Out.URL.Path = "/api/webhooks/" + strings.TrimPrefix(pr.In.URL.Path, "/go-webhooks/")
				pr.Out.URL.RawPath = ""
			},
		}
	}
	return g
}

func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	g.Received.Add(1)
	path := strings.Trim(strings.TrimPrefix(r.URL.Path, "/go-webhooks"), "/")
	if !ValidPath(path) {
		g.Rejected.Add(1)
		http.Error(w, `{"error":"webhook desconhecido"}`, http.StatusNotFound)
		return
	}
	if !g.allow(clientIP(r)) {
		g.Throttled.Add(1)
		w.Header().Set("Retry-After", "60")
		http.Error(w, `{"error":"muitos pedidos"}`, http.StatusTooManyRequests)
		return
	}
	if path == "n8n" && r.Header.Get("x-n8n-api-key") == "" {
		g.Rejected.Add(1)
		http.Error(w, `{"error":"x-n8n-api-key ausente"}`, http.StatusUnauthorized)
		return
	}

	// Verificação da Meta (GET com hub.challenge), retorno do PayPal etc.: precisa da resposta do Laravel
	if r.Method != http.MethodPost {
		g.forward(w, r)
		return
	}

	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBody))
	if err != nil {
		g.Rejected.Add(1)
		http.Error(w, `{"error":"corpo grande demais"}`, http.StatusRequestEntityTooLarge)
		return
	}
	env := Envelope{
		ID:         newID(),
		Path:       path,
		Method:     r.Method,
		Query:      r.URL.RawQuery,
		Headers:    map[string][]string{},
		Body:       base64.StdEncoding.EncodeToString(body),
		IP:         clientIP(r),
		ReceivedAt: time.Now().UnixMilli(),
	}
	for k, v := range r.Header {
		if !hopHeaders[http.CanonicalHeaderKey(k)] {
			env.Headers[k] = v
		}
	}
	raw, _ := json.Marshal(env)

	if g.queue != nil && len(body) <= MaxQueuedBody {
		ctx, cancel := context.WithTimeout(r.Context(), 500*time.Millisecond)
		err = nil
		if g.MaxQueue > 0 {
			var n int64
			if n, err = g.queue.LLen(ctx, QueueKey); err == nil && n >= g.MaxQueue {
				err = errQueueFull
			}
		}
		if err == nil {
			err = g.queue.LPush(ctx, QueueKey, raw)
		}
		cancel()
		if err == nil {
			g.Queued.Add(1)
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Omniflow-Webhook-Id", env.ID)
			_, _ = w.Write([]byte(`{"status":"queued","id":"` + env.ID + `"}`))
			return
		}
		slog.Warn("fila de webhooks indisponível, repassando direto ao Laravel", "erro", err)
	}
	r.Body = io.NopCloser(strings.NewReader(string(body)))
	r.ContentLength = int64(len(body))
	g.forward(w, r)
}

func (g *Gateway) forward(w http.ResponseWriter, r *http.Request) {
	if g.proxy == nil {
		http.Error(w, `{"error":"fila indisponível"}`, http.StatusServiceUnavailable)
		return
	}
	g.Proxied.Add(1)
	g.proxy.ServeHTTP(w, r)
}

var errQueueFull = errors.New("fila de webhooks cheia")

// allow conta os pedidos do IP na janela do minuto atual.
func (g *Gateway) allow(ip string) bool {
	if g.PerMinute <= 0 {
		return true
	}
	now := time.Now().Unix() / 60
	g.mu.Lock()
	defer g.mu.Unlock()
	if now != g.window {
		g.window = now
		g.counter = map[string]int{}
	}
	g.counter[ip]++
	return g.counter[ip] <= g.PerMinute
}

// clientIP: o motor fica atrás do Nginx/Apache do próprio servidor, que ACRESCENTA o IP real no fim
// do X-Forwarded-For. O começo da lista vem do visitante e pode ser forjado, por isso vale o último.
func clientIP(r *http.Request) string {
	if f := r.Header.Get("X-Forwarded-For"); f != "" {
		parts := strings.Split(f, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	if ip := r.Header.Get("X-Real-IP"); ip != "" {
		return ip
	}
	host := r.RemoteAddr
	if i := strings.LastIndex(host, ":"); i > 0 {
		host = host[:i]
	}
	return strings.Trim(host, "[]")
}

func newID() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
