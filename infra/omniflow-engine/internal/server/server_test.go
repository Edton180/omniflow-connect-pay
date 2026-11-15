package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/coder/websocket"
	"github.com/redis/go-redis/v9"

	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/auth"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/campaigns"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/config"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/webhooks"
)

type noCampaigns struct{}

func (noCampaigns) ActiveCampaigns(context.Context) ([]campaigns.Campaign, error) { return nil, nil }
func (noCampaigns) Step(context.Context, string) (campaigns.StepResult, error) {
	return campaigns.StepResult{State: "done"}, nil
}

func setup(t *testing.T) (*Server, *httptest.Server, *miniredis.Miniredis, *redis.Client) {
	t.Helper()
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	cfg := config.Config{AppKey: "base64:dGVzdGU=", SyncEvery: time.Hour, PerTenant: 2}
	s := New(cfg, rdb, noCampaigns{})
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	go s.Run(ctx)
	srv := httptest.NewServer(s.Routes())
	t.Cleanup(srv.Close)
	for i := 0; i < 200 && !s.redisOK.Load(); i++ {
		time.Sleep(10 * time.Millisecond)
	}
	return s, srv, mr, rdb
}

// Laravel publica no Redis → o navegador da empresa recebe pelo WebSocket.
func TestRedisEventReachesBrowser(t *testing.T) {
	s, srv, _, rdb := setup(t)
	tok := auth.Issue(s.key, auth.Claims{UserID: "u1", TenantIDs: []string{"t1"}, Expires: time.Now().Add(time.Hour).Unix()})
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/ws?token="+tok, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	if _, _, err := conn.Read(ctx); err != nil { // hello
		t.Fatal(err)
	}
	for i := 0; i < 100 && s.Hub.Stats().Connections == 0; i++ {
		time.Sleep(10 * time.Millisecond)
	}
	rdb.Publish(ctx, EventsChannel, `{"tenant_id":"t1","type":"db","payload":{"table":"messages","eventType":"INSERT"}}`)
	_, data, err := conn.Read(ctx)
	if err != nil || !bytes.Contains(data, []byte(`"messages"`)) {
		t.Fatalf("evento não chegou: %s %v", data, err)
	}
}

func TestWebhookGoesToRedisQueue(t *testing.T) {
	_, srv, mr, _ := setup(t)
	res, err := http.Post(srv.URL+"/go-webhooks/pagamentos/stripe", "application/json", strings.NewReader(`{"type":"invoice.paid"}`))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("webhook: %v %v", res, err)
	}
	items, _ := mr.List(webhooks.QueueKey)
	if len(items) != 1 || !strings.Contains(items[0], `"pagamentos/stripe"`) {
		t.Fatalf("fila: %v", items)
	}
}

func TestHeartbeatAndSignedStatus(t *testing.T) {
	s, srv, mr, _ := setup(t)
	for i := 0; i < 100 && !mr.Exists(HeartbeatKey); i++ {
		time.Sleep(10 * time.Millisecond)
	}
	if !mr.Exists(HeartbeatKey) {
		t.Fatal("sem batimento no Redis")
	}
	// Sem assinatura: recusado
	res, _ := http.Get(srv.URL + "/internal/status")
	if res.StatusCode != 401 {
		t.Fatalf("status sem assinatura: %d", res.StatusCode)
	}
	req, _ := http.NewRequest(http.MethodPost, srv.URL+"/internal/status", nil)
	req.Header.Set("X-Engine-Signature", auth.SignRequest(s.key, nil, time.Now()))
	res, _ = http.DefaultClient.Do(req)
	var st map[string]any
	_ = json.NewDecoder(res.Body).Decode(&st)
	if res.StatusCode != 200 || st["redis"] != true {
		t.Fatalf("status: %d %v", res.StatusCode, st)
	}
}

func TestSignedAIWithEmptyChain(t *testing.T) {
	s, srv, _, _ := setup(t)
	body := []byte(`{"chain":[],"user":"oi"}`)
	req, _ := http.NewRequest(http.MethodPost, srv.URL+"/internal/ai/complete", bytes.NewReader(body))
	req.Header.Set("X-Engine-Signature", auth.SignRequest(s.key, body, time.Now()))
	res, err := http.DefaultClient.Do(req)
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("%v %v", res, err)
	}
	var out map[string]any
	_ = json.NewDecoder(res.Body).Decode(&out)
	if out["error"] == "" || out["error"] == nil {
		t.Fatalf("esperava erro de lista vazia: %v", out)
	}
}
