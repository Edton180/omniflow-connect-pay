package webhooks

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

type memQueue struct {
	mu    sync.Mutex
	items [][]byte
	fail  bool
}

func (m *memQueue) LPush(_ context.Context, _ string, v []byte) error {
	if m.fail {
		return errors.New("redis fora")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.items = append(m.items, v)
	return nil
}

func (m *memQueue) LLen(_ context.Context, _ string) (int64, error) {
	if m.fail {
		return 0, errors.New("redis fora")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return int64(len(m.items)), nil
}

const ch = "/go-webhooks/whatsapp-bob/0b9f6d2e-5c3a-4f1e-9a7b-1234567890ab/abcdefghijklmnop1234"

func TestQueuesValidWebhook(t *testing.T) {
	q := &memQueue{}
	g := New(q, "")
	req := httptest.NewRequest(http.MethodPost, ch+"?x=1", strings.NewReader(`{"event":"MESSAGE"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if len(q.items) != 1 {
		t.Fatalf("fila com %d itens", len(q.items))
	}
	var env Envelope
	_ = json.Unmarshal(q.items[0], &env)
	body, _ := base64.StdEncoding.DecodeString(env.Body)
	if env.Path != strings.TrimPrefix(ch, "/go-webhooks/") || env.Query != "x=1" || string(body) != `{"event":"MESSAGE"}` {
		t.Fatalf("envelope errado: %+v", env)
	}
	if env.Headers["Content-Type"][0] != "application/json" {
		t.Fatal("cabeçalhos perdidos")
	}
}

func TestRejectsUnknownPaths(t *testing.T) {
	g := New(&memQueue{}, "")
	for _, p := range []string{"/go-webhooks/", "/go-webhooks/qualquer", "/go-webhooks/whatsapp-bob/x/y", "/go-webhooks/canais/0b9f6d2e-5c3a-4f1e-9a7b-1234567890ab/curto"} {
		rec := httptest.NewRecorder()
		g.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, p, strings.NewReader("{}")))
		if rec.Code != 404 {
			t.Errorf("%s: %d", p, rec.Code)
		}
	}
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/go-webhooks/n8n", strings.NewReader("{}")))
	if rec.Code != 401 {
		t.Errorf("n8n sem chave: %d", rec.Code)
	}
}

func TestValidPaths(t *testing.T) {
	for _, p := range []string{"evolution-go", "whatsapp-bob", "pagamentos/efi/pix", "pagamentos/mercadopago", "canais/0b9f6d2e-5c3a-4f1e-9a7b-1234567890ab/abcdefghijklmnop"} {
		if !ValidPath(p) {
			t.Errorf("%s deveria ser válido", p)
		}
	}
}

func TestFallsBackToLaravelWhenRedisDown(t *testing.T) {
	var gotPath, gotBody string
	laravel := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		b, _ := io.ReadAll(r.Body)
		gotBody = string(b)
		w.WriteHeader(200)
	}))
	defer laravel.Close()
	g := New(&memQueue{fail: true}, laravel.URL)
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/go-webhooks/pagamentos/asaas", strings.NewReader(`{"id":1}`)))
	if rec.Code != 200 || gotPath != "/api/webhooks/pagamentos/asaas" || gotBody != `{"id":1}` {
		t.Fatalf("repasse falhou: %d %q %q", rec.Code, gotPath, gotBody)
	}
	if g.Proxied.Load() != 1 {
		t.Fatal("contador de repasse")
	}
}

func TestGetIsForwarded(t *testing.T) {
	laravel := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(r.URL.Query().Get("hub.challenge")))
	}))
	defer laravel.Close()
	g := New(&memQueue{}, laravel.URL)
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/go-webhooks/canais/0b9f6d2e-5c3a-4f1e-9a7b-1234567890ab/abcdefghijklmnop?hub.challenge=42", nil))
	if rec.Body.String() != "42" {
		t.Fatalf("verificação da Meta: %q", rec.Body.String())
	}
}

func BenchmarkWebhook(b *testing.B) {
	g := New(&memQueue{}, "")
	body := `{"event":"MESSAGE","data":{"text":"oi"}}`
	for i := 0; i < b.N; i++ {
		rec := httptest.NewRecorder()
		g.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, ch, strings.NewReader(body)))
	}
}

func TestThrottlesPerIP(t *testing.T) {
	q := &memQueue{}
	g := New(q, "")
	g.PerMinute = 2
	codes := []int{}
	for i := 0; i < 3; i++ {
		req := httptest.NewRequest(http.MethodPost, ch, strings.NewReader(`{}`))
		// O primeiro IP da lista é forjável: vale o último, acrescentado pelo proxy do servidor
		req.Header.Set("X-Forwarded-For", "10.0.0."+string(rune('1'+i))+", 203.0.113.7")
		rec := httptest.NewRecorder()
		g.ServeHTTP(rec, req)
		codes = append(codes, rec.Code)
	}
	if codes[0] != 200 || codes[1] != 200 || codes[2] != http.StatusTooManyRequests {
		t.Fatalf("esperava 200, 200, 429; veio %v", codes)
	}
	if len(q.items) != 2 {
		t.Fatalf("esperava 2 na fila, veio %d", len(q.items))
	}
}

func TestFullQueueGoesStraightToLaravel(t *testing.T) {
	var hits int
	laravel := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		if r.URL.Path != "/api/webhooks/whatsapp-bob/0b9f6d2e-5c3a-4f1e-9a7b-1234567890ab/abcdefghijklmnop1234" {
			t.Errorf("caminho repassado errado: %s", r.URL.Path)
		}
		w.WriteHeader(http.StatusAccepted)
	}))
	defer laravel.Close()
	q := &memQueue{items: [][]byte{[]byte("a"), []byte("b")}}
	g := New(q, laravel.URL)
	g.MaxQueue = 2
	req := httptest.NewRequest(http.MethodPost, ch, strings.NewReader(`{}`))
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, req)
	if rec.Code != http.StatusAccepted || hits != 1 || len(q.items) != 2 {
		t.Fatalf("fila cheia deveria repassar: code=%d hits=%d fila=%d", rec.Code, hits, len(q.items))
	}
}
