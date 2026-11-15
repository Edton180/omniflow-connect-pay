package campaigns

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type fakeBackend struct {
	mu        sync.Mutex
	remaining map[string]int
	wait      float64
	steps     atomic.Int64
	inflight  atomic.Int32
	maxSeen   atomic.Int32
	active    []Campaign
}

func (f *fakeBackend) ActiveCampaigns(context.Context) ([]Campaign, error) { return f.active, nil }

func (f *fakeBackend) Step(_ context.Context, id string) (StepResult, error) {
	n := f.inflight.Add(1)
	defer f.inflight.Add(-1)
	for {
		m := f.maxSeen.Load()
		if n <= m || f.maxSeen.CompareAndSwap(m, n) {
			break
		}
	}
	time.Sleep(2 * time.Millisecond)
	f.steps.Add(1)
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.remaining[id] <= 0 {
		return StepResult{State: "done"}, nil
	}
	f.remaining[id]--
	return StepResult{State: "sent", Wait: f.wait}, nil
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatal("tempo esgotado")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestRunsUntilDone(t *testing.T) {
	b := &fakeBackend{remaining: map[string]int{"c1": 3}}
	e := New(b, 2)
	e.Start(context.Background(), Campaign{ID: "c1", TenantID: "t"})
	waitFor(t, func() bool { return !e.Running("c1") })
	if b.steps.Load() != 4 { // 3 envios + resposta "done"
		t.Fatalf("passos: %d", b.steps.Load())
	}
}

func TestPauseStopsInstantly(t *testing.T) {
	b := &fakeBackend{remaining: map[string]int{"c1": 100}, wait: 60} // intervalo de 1 minuto
	e := New(b, 2)
	ctx := context.Background()
	e.Control(ctx, []byte(`{"campaign_id":"c1","tenant_id":"t","action":"start"}`))
	waitFor(t, func() bool { return b.steps.Load() == 1 })
	start := time.Now()
	e.Control(ctx, []byte(`{"campaign_id":"c1","action":"pause"}`))
	if time.Since(start) > 200*time.Millisecond || e.Running("c1") {
		t.Fatal("a pausa deveria parar na hora, sem esperar o intervalo")
	}
	// Retomar continua de onde parou
	e.Control(ctx, []byte(`{"campaign_id":"c1","tenant_id":"t","action":"resume"}`))
	waitFor(t, func() bool { return b.steps.Load() == 2 })
	e.Control(ctx, []byte(`{"campaign_id":"c1","action":"cancel"}`))
	if e.Running("c1") {
		t.Fatal("cancelar deveria parar")
	}
}

func TestPerTenantLimit(t *testing.T) {
	b := &fakeBackend{remaining: map[string]int{"a": 20, "b": 20, "c": 20}}
	e := New(b, 1)
	for _, id := range []string{"a", "b", "c"} {
		e.Start(context.Background(), Campaign{ID: id, TenantID: "mesma-empresa"})
	}
	waitFor(t, func() bool { return len(e.Stats().Running) == 0 })
	if b.maxSeen.Load() != 1 {
		t.Fatalf("a empresa rodou %d passos ao mesmo tempo (limite 1)", b.maxSeen.Load())
	}
}

func TestTenantsRunInParallel(t *testing.T) {
	b := &fakeBackend{remaining: map[string]int{"a": 20, "b": 20}}
	e := New(b, 1)
	e.Start(context.Background(), Campaign{ID: "a", TenantID: "t1"})
	e.Start(context.Background(), Campaign{ID: "b", TenantID: "t2"})
	waitFor(t, func() bool { return len(e.Stats().Running) == 0 })
	if b.maxSeen.Load() < 2 {
		t.Fatal("empresas diferentes deveriam enviar em paralelo")
	}
}

func TestSyncStartsAndStops(t *testing.T) {
	b := &fakeBackend{remaining: map[string]int{"x": 1000}, wait: 60, active: []Campaign{{ID: "x", TenantID: "t"}}}
	e := New(b, 2)
	if err := e.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !e.Running("x") {
		t.Fatal("sync deveria iniciar a campanha")
	}
	b.active = nil
	_ = e.Sync(context.Background())
	if e.Running("x") {
		t.Fatal("sync deveria parar a campanha que saiu da lista")
	}
}
