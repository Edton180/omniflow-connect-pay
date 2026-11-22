package hub

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/auth"
)

type wsClient struct {
	conn *websocket.Conn
	in   chan map[string]any
}

func dial(t *testing.T, srv *httptest.Server, key []byte, c auth.Claims) *wsClient {
	t.Helper()
	c.Expires = time.Now().Add(time.Hour).Unix()
	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws?token=" + auth.Issue(key, c)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	w := &wsClient{conn: conn, in: make(chan map[string]any, 16)}
	// Leitura contínua com contexto próprio: cancelar a leitura fecha a conexão na biblioteca
	go func() {
		for {
			_, data, err := conn.Read(context.Background())
			if err != nil {
				close(w.in)
				return
			}
			var m map[string]any
			_ = json.Unmarshal(data, &m)
			w.in <- m
		}
	}()
	t.Cleanup(func() { conn.CloseNow() })
	if m := read(t, w); m["type"] != "hello" {
		t.Fatalf("esperava hello, veio %v", m)
	}
	return w
}

func read(t *testing.T, w *wsClient) map[string]any {
	t.Helper()
	select {
	case m, ok := <-w.in:
		if !ok {
			t.Fatal("conexão fechada")
		}
		return m
	case <-time.After(2 * time.Second):
		t.Fatal("nada recebido")
	}
	return nil
}

func expectNothing(t *testing.T, w *wsClient) {
	t.Helper()
	select {
	case m := <-w.in:
		t.Fatalf("não deveria receber: %v", m)
	case <-time.After(200 * time.Millisecond):
	}
}

func waitConnections(t *testing.T, h *Hub, n int) {
	t.Helper()
	for i := 0; i < 100 && h.Stats().Connections < n; i++ {
		time.Sleep(10 * time.Millisecond)
	}
}

func TestTenantIsolation(t *testing.T) {
	key := auth.DeriveKey("teste")
	h := New(key, nil)
	srv := httptest.NewServer(h)
	defer srv.Close()

	a := dial(t, srv, key, auth.Claims{UserID: "a", TenantIDs: []string{"t1"}})
	b := dial(t, srv, key, auth.Claims{UserID: "b", TenantIDs: []string{"t2"}})
	sa := dial(t, srv, key, auth.Claims{UserID: "root", SuperAdmin: true})
	waitConnections(t, h, 3)

	h.PublishRaw([]byte(`{"tenant_id":"t1","type":"db","payload":{"table":"tickets"}}`))
	if m := read(t, a); m["type"] != "db" {
		t.Fatalf("empresa t1 não recebeu: %v", m)
	}
	if m := read(t, sa); m["type"] != "db" {
		t.Fatalf("super admin não recebeu: %v", m)
	}
	expectNothing(t, b)

	// Evento só para um usuário
	h.PublishRaw([]byte(`{"tenant_id":"t2","user_id":"b","type":"call","payload":{}}`))
	if m := read(t, b); m["type"] != "call" {
		t.Fatalf("usuário b não recebeu: %v", m)
	}
	expectNothing(t, a)
}

func TestRejectsBadToken(t *testing.T) {
	h := New(auth.DeriveKey("teste"), nil)
	srv := httptest.NewServer(h)
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, resp, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/ws?token=x.y", nil)
	if err == nil || resp == nil || resp.StatusCode != 401 {
		t.Fatalf("esperava 401, veio %v %v", resp, err)
	}
}

func TestVisibilityRules(t *testing.T) {
	agent := auth.Claims{UserID: "u", TenantIDs: []string{"t"}}
	cases := []struct {
		e    Event
		want bool
	}{
		{Event{TenantID: "t", Type: "x"}, true},
		{Event{TenantID: "o", Type: "x"}, false},
		{Event{Type: "x"}, false},
		{Event{UserID: "u", Type: "x"}, true},
		{Event{UserIDs: []string{"z", "u"}, Type: "x"}, true},
		{Event{TenantID: "t", UserIDs: []string{"z"}, Type: "x"}, false},
	}
	for i, c := range cases {
		if got := c.e.visibleTo(agent); got != c.want {
			t.Errorf("caso %d: %v, esperado %v", i, got, c.want)
		}
	}
}
