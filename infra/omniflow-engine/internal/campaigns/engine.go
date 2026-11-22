// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package campaigns roda os disparos em massa: uma goroutine por campanha, limitada por
// empresa, que pede ao Laravel o envio de um destinatário por vez e espera o intervalo
// da campanha. Pausar, retomar e cancelar chegam pelo Redis (omniflow:campaigns:control)
// e param a goroutine na hora, sem esperar o intervalo acabar. As regras de envio (canal,
// janela de 24 h, limite de gastos, personalização) continuam no Laravel.
package campaigns

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"time"
)

// ControlChannel é o canal Pub/Sub de comandos publicados pelo Laravel.
const ControlChannel = "omniflow:campaigns:control"

// Campaign é uma campanha em envio.
type Campaign struct {
	ID       string `json:"id"`
	TenantID string `json:"tenant_id"`
}

// StepResult é a resposta do Laravel a um passo.
type StepResult struct {
	State string  `json:"state"` // sent, failed, skipped, done, stopped
	Wait  float64 `json:"wait"`  // segundos até o próximo envio
	Error string  `json:"error,omitempty"`
}

// Backend é o Laravel (internal/server.LaravelClient).
type Backend interface {
	ActiveCampaigns(ctx context.Context) ([]Campaign, error)
	Step(ctx context.Context, campaignID string) (StepResult, error)
}

type worker struct {
	tenant string
	cancel context.CancelFunc
	done   chan struct{}
}

// Engine guarda as campanhas em andamento.
type Engine struct {
	backend      Backend
	maxPerTenant int
	sleep        func(ctx context.Context, d time.Duration) bool

	mu      sync.Mutex
	workers map[string]*worker
	slots   map[string]chan struct{}
	steps   int64
}

func New(b Backend, maxPerTenant int) *Engine {
	if maxPerTenant < 1 {
		maxPerTenant = 2
	}
	return &Engine{backend: b, maxPerTenant: maxPerTenant, sleep: sleepCtx, workers: map[string]*worker{}, slots: map[string]chan struct{}{}}
}

func sleepCtx(ctx context.Context, d time.Duration) bool {
	if d <= 0 {
		return ctx.Err() == nil
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

// Stats para o painel.
type Stats struct {
	Running []string `json:"running"`
	Steps   int64    `json:"steps"`
}

func (e *Engine) Stats() Stats {
	e.mu.Lock()
	defer e.mu.Unlock()
	s := Stats{Running: []string{}, Steps: e.steps}
	for id := range e.workers {
		s.Running = append(s.Running, id)
	}
	return s
}

// Running diz se a campanha está com goroutine ativa.
func (e *Engine) Running(id string) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	_, ok := e.workers[id]
	return ok
}

func (e *Engine) slot(tenant string) chan struct{} {
	s, ok := e.slots[tenant]
	if !ok {
		s = make(chan struct{}, e.maxPerTenant)
		e.slots[tenant] = s
	}
	return s
}

// Start começa a campanha (nada acontece se ela já estiver rodando).
func (e *Engine) Start(parent context.Context, c Campaign) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if _, ok := e.workers[c.ID]; ok {
		return
	}
	ctx, cancel := context.WithCancel(parent)
	w := &worker{tenant: c.TenantID, cancel: cancel, done: make(chan struct{})}
	e.workers[c.ID] = w
	go e.run(ctx, c, w, e.slot(c.TenantID))
}

// Stop para a campanha na hora (pausa ou cancelamento) e espera a goroutine sair.
func (e *Engine) Stop(id string) {
	e.mu.Lock()
	w, ok := e.workers[id]
	e.mu.Unlock()
	if ok {
		w.cancel()
		<-w.done
	}
}

// StopAll é usado ao desligar o motor.
func (e *Engine) StopAll() {
	e.mu.Lock()
	ids := make([]string, 0, len(e.workers))
	for id := range e.workers {
		ids = append(ids, id)
	}
	e.mu.Unlock()
	for _, id := range ids {
		e.Stop(id)
	}
}

func (e *Engine) run(ctx context.Context, c Campaign, w *worker, slot chan struct{}) {
	defer func() {
		e.mu.Lock()
		if e.workers[c.ID] == w {
			delete(e.workers, c.ID)
		}
		e.mu.Unlock()
		close(w.done)
	}()
	errors := 0
	for {
		// Vaga da empresa: uma empresa não toma o motor das outras
		select {
		case slot <- struct{}{}:
		case <-ctx.Done():
			return
		}
		res, err := e.backend.Step(ctx, c.ID)
		<-slot
		if ctx.Err() != nil {
			return
		}
		e.mu.Lock()
		e.steps++
		e.mu.Unlock()
		if err != nil {
			errors++
			slog.Warn("passo da campanha falhou", "campanha", c.ID, "erro", err)
			if errors >= 5 || !e.sleep(ctx, time.Duration(errors)*2*time.Second) {
				return // a sincronização periódica tenta de novo depois
			}
			continue
		}
		errors = 0
		switch res.State {
		case "sent", "failed":
			if !e.sleep(ctx, time.Duration(res.Wait*float64(time.Second))) {
				return
			}
		case "skipped":
			// nada saiu: segue sem esperar
		default: // done, stopped, paused, missing
			return
		}
	}
}

// Sync confere no Laravel as campanhas em envio: começa as que faltam e para as que saíram.
func (e *Engine) Sync(ctx context.Context) error {
	list, err := e.backend.ActiveCampaigns(ctx)
	if err != nil {
		return err
	}
	active := map[string]bool{}
	for _, c := range list {
		active[c.ID] = true
		e.Start(ctx, c)
	}
	e.mu.Lock()
	var gone []string
	for id := range e.workers {
		if !active[id] {
			gone = append(gone, id)
		}
	}
	e.mu.Unlock()
	for _, id := range gone {
		e.Stop(id)
	}
	return nil
}

// Control trata um comando do Redis: {"campaign_id","tenant_id","action":"start|resume|pause|cancel"}.
func (e *Engine) Control(ctx context.Context, raw []byte) {
	var m struct {
		CampaignID string `json:"campaign_id"`
		TenantID   string `json:"tenant_id"`
		Action     string `json:"action"`
	}
	if json.Unmarshal(raw, &m) != nil || m.CampaignID == "" {
		return
	}
	switch m.Action {
	case "pause", "cancel", "stop":
		e.Stop(m.CampaignID)
	case "start", "resume":
		e.Start(ctx, Campaign{ID: m.CampaignID, TenantID: m.TenantID})
	}
}
