// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package ai chama os 8 provedores de IA (OpenAI, Gemini, Claude, Grok, DeepSeek, Mistral,
// Cohere e Groq) com tempo limite por tentativa e passa para o próximo da lista quando um
// falha. A lista (ordem, chaves e modelos) vem pronta do Laravel (AiProviders::chain).
package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
)

// Endpoints iguais aos de app/Services/AI/AiProviders.php.
var DefaultEndpoints = map[string]string{
	"openai":    "https://api.openai.com/v1/chat/completions",
	"xai":       "https://api.x.ai/v1/chat/completions",
	"deepseek":  "https://api.deepseek.com/v1/chat/completions",
	"mistral":   "https://api.mistral.ai/v1/chat/completions",
	"groq":      "https://api.groq.com/openai/v1/chat/completions",
	"google":    "https://generativelanguage.googleapis.com/v1beta/models/",
	"anthropic": "https://api.anthropic.com/v1/messages",
	"cohere":    "https://api.cohere.com/v2/chat",
}

// AnthropicVersion: versão da API da Anthropic (2026-10-21 não aceita temperature, que não é enviada).
const AnthropicVersion = "2026-10-21"

var DefaultModels = map[string]string{
	"openai": "gpt-6-luna", "google": "gemini-4-hydrogen", "anthropic": "claude-sonnet-5-6", "xai": "grok-4.3",
	"deepseek": "deepseek-flash", "mistral": "mistral-small-latest", "cohere": "command-a-03-2025", "groq": "openai/gpt-oss-20b",
}

// Provider é um item da lista de tentativas.
type Provider struct {
	Provider string `json:"provider"`
	Key      string `json:"key"`
	Model    string `json:"model,omitempty"`
}

// Request vem do Laravel.
type Request struct {
	Chain       []Provider `json:"chain"`
	System      string     `json:"system"`
	User        string     `json:"user"`
	MaxTokens   int        `json:"max_tokens"`
	Temperature float64    `json:"temperature"`
	TimeoutMS   int        `json:"timeout_ms"`
}

// Attempt registra cada tentativa (o Laravel grava em ai_usage_logs).
type Attempt struct {
	Provider   string `json:"provider"`
	Model      string `json:"model"`
	DurationMS int64  `json:"duration_ms"`
	Error      string `json:"error,omitempty"`
}

type Response struct {
	Text     string    `json:"text"`
	Provider string    `json:"provider"`
	Model    string    `json:"model"`
	Attempts []Attempt `json:"attempts"`
	Error    string    `json:"error,omitempty"`
}

type Proxy struct {
	Client    *http.Client
	Endpoints map[string]string
	inflight  atomic.Int64
	calls     atomic.Int64
	fallbacks atomic.Int64
}

func New() *Proxy {
	return &Proxy{
		Client:    &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: 32, IdleConnTimeout: 90 * time.Second}},
		Endpoints: DefaultEndpoints,
	}
}

type Stats struct {
	Inflight  int64 `json:"inflight"`
	Calls     int64 `json:"calls"`
	Fallbacks int64 `json:"fallbacks"`
}

func (p *Proxy) Stats() Stats {
	return Stats{Inflight: p.inflight.Load(), Calls: p.calls.Load(), Fallbacks: p.fallbacks.Load()}
}

// Complete tenta cada provedor na ordem até um responder.
func (p *Proxy) Complete(ctx context.Context, req Request) Response {
	p.inflight.Add(1)
	defer p.inflight.Add(-1)
	p.calls.Add(1)
	if req.MaxTokens <= 0 {
		req.MaxTokens = 1000
	}
	timeout := time.Duration(req.TimeoutMS) * time.Millisecond
	if timeout <= 0 || timeout > 120*time.Second {
		timeout = 30 * time.Second
	}
	var out Response
	if len(req.Chain) == 0 {
		out.Error = "Nenhum provedor de IA configurado."
		return out
	}
	var errs []string
	for i, prov := range req.Chain {
		if ctx.Err() != nil {
			break
		}
		if i > 0 {
			p.fallbacks.Add(1)
		}
		model := prov.Model
		if model == "" {
			model = DefaultModels[prov.Provider]
		}
		start := time.Now()
		actx, cancel := context.WithTimeout(ctx, timeout)
		text, err := p.call(actx, prov.Provider, prov.Key, model, req)
		cancel()
		a := Attempt{Provider: prov.Provider, Model: model, DurationMS: time.Since(start).Milliseconds()}
		if err == nil && strings.TrimSpace(text) == "" {
			err = errors.New("resposta vazia")
		}
		if err != nil {
			a.Error = prov.Provider + ": " + err.Error()
			errs = append(errs, a.Error)
			out.Attempts = append(out.Attempts, a)
			continue
		}
		out.Attempts = append(out.Attempts, a)
		out.Text, out.Provider, out.Model = text, prov.Provider, model
		return out
	}
	out.Error = strings.Join(errs, " | ")
	if out.Error == "" {
		out.Error = "tempo esgotado"
	}
	return out
}

func (p *Proxy) call(ctx context.Context, provider, key, model string, r Request) (string, error) {
	base, ok := p.Endpoints[provider]
	if !ok {
		return "", fmt.Errorf("provedor não suportado")
	}
	var body any
	url := base
	headers := map[string]string{}
	switch provider {
	case "openai":
		// GPT-6 raciocina: usa max_completion_tokens e não aceita temperatura própria
		headers["Authorization"] = "Bearer " + key
		body = map[string]any{
			"model":                 model,
			"messages":              []map[string]string{{"role": "system", "content": r.System}, {"role": "user", "content": r.User}},
			"max_completion_tokens": r.MaxTokens,
		}
	case "xai", "deepseek", "mistral", "groq", "cohere":
		headers["Authorization"] = "Bearer " + key
		body = map[string]any{
			"model":       model,
			"messages":    []map[string]string{{"role": "system", "content": r.System}, {"role": "user", "content": r.User}},
			"max_tokens":  r.MaxTokens,
			"temperature": r.Temperature,
		}
	case "google":
		headers["x-goog-api-key"] = key
		url = base + model + ":generateContent"
		body = map[string]any{
			"systemInstruction": map[string]any{"parts": []map[string]string{{"text": r.System}}},
			"contents":          []map[string]any{{"role": "user", "parts": []map[string]string{{"text": r.User}}}},
			"generationConfig":  map[string]any{"maxOutputTokens": r.MaxTokens, "temperature": r.Temperature},
		}
	case "anthropic":
		headers["x-api-key"] = key
		headers["anthropic-version"] = AnthropicVersion
		body = map[string]any{
			"model":      model,
			"system":     r.System,
			"messages":   []map[string]string{{"role": "user", "content": r.User}},
			"max_tokens": r.MaxTokens,
		}
	}
	raw, _ := json.Marshal(body)
	hreq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		return "", err
	}
	hreq.Header.Set("Content-Type", "application/json")
	hreq.Header.Set("Accept", "application/json")
	for k, v := range headers {
		hreq.Header.Set(k, v)
	}
	res, err := p.Client.Do(hreq)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return "", errors.New("tempo esgotado")
		}
		return "", fmt.Errorf("não foi possível conectar (%v)", err)
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode >= 300 {
		return "", fmt.Errorf("[%d]: %s", res.StatusCode, errorMessage(data))
	}
	return extract(provider, data)
}

func errorMessage(data []byte) string {
	var m struct {
		Error   json.RawMessage `json:"error"`
		Message string          `json:"message"`
	}
	_ = json.Unmarshal(data, &m)
	if len(m.Error) > 0 {
		var e struct {
			Message string `json:"message"`
		}
		if json.Unmarshal(m.Error, &e) == nil && e.Message != "" {
			return e.Message
		}
		return truncate(string(m.Error))
	}
	if m.Message != "" {
		return m.Message
	}
	return truncate(string(data))
}

func truncate(s string) string {
	if len(s) > 300 {
		return s[:300]
	}
	return s
}

func extract(provider string, data []byte) (string, error) {
	switch provider {
	case "google":
		var g struct {
			Candidates []struct {
				Content struct {
					Parts []struct {
						Text string `json:"text"`
					} `json:"parts"`
				} `json:"content"`
			} `json:"candidates"`
		}
		if err := json.Unmarshal(data, &g); err != nil {
			return "", err
		}
		var b strings.Builder
		if len(g.Candidates) > 0 {
			for _, p := range g.Candidates[0].Content.Parts {
				b.WriteString(p.Text)
			}
		}
		return b.String(), nil
	case "anthropic":
		var a struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		}
		if err := json.Unmarshal(data, &a); err != nil {
			return "", err
		}
		var b strings.Builder
		for _, c := range a.Content {
			if c.Type == "text" {
				b.WriteString(c.Text)
			}
		}
		return b.String(), nil
	case "cohere":
		var c struct {
			Message struct {
				Content []struct {
					Text string `json:"text"`
				} `json:"content"`
			} `json:"message"`
		}
		if err := json.Unmarshal(data, &c); err != nil {
			return "", err
		}
		if len(c.Message.Content) > 0 {
			return c.Message.Content[0].Text, nil
		}
		return "", nil
	default:
		var o struct {
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if err := json.Unmarshal(data, &o); err != nil {
			return "", err
		}
		if len(o.Choices) > 0 {
			return o.Choices[0].Message.Content, nil
		}
		return "", nil
	}
}
