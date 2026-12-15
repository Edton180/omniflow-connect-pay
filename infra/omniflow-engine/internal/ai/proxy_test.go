package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func fakeProviders(t *testing.T) (*Proxy, func()) {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("/openai", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(429)
		_, _ = w.Write([]byte(`{"error":{"message":"limite atingido"}}`))
	})
	mux.HandleFunc("/slow", func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-time.After(2 * time.Second):
		case <-r.Context().Done():
		}
	})
	mux.HandleFunc("/anthropic", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "k-claude" || r.Header.Get("anthropic-version") != AnthropicVersion {
			w.WriteHeader(401)
			return
		}
		_, _ = w.Write([]byte(`{"content":[{"type":"text","text":"Olá do Claude"}]}`))
	})
	mux.HandleFunc("/google/", func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasSuffix(r.URL.Path, "gemini-4-hydrogen:generateContent") {
			w.WriteHeader(404)
			return
		}
		_, _ = w.Write([]byte(`{"candidates":[{"content":{"parts":[{"text":"Olá "},{"text":"do Gemini"}]}}]}`))
	})
	mux.HandleFunc("/cohere", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"message":{"content":[{"text":"Olá do Cohere"}]}}`))
	})
	mux.HandleFunc("/groq", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"modelo ` + body["model"].(string) + `"}}]}`))
	})
	srv := httptest.NewServer(mux)
	p := New()
	p.Endpoints = map[string]string{
		"openai": srv.URL + "/openai", "xai": srv.URL + "/slow", "anthropic": srv.URL + "/anthropic",
		"google": srv.URL + "/google/", "cohere": srv.URL + "/cohere", "groq": srv.URL + "/groq",
		"deepseek": srv.URL + "/groq", "mistral": srv.URL + "/groq",
	}
	return p, srv.Close
}

func TestFallbackToNextProvider(t *testing.T) {
	p, done := fakeProviders(t)
	defer done()
	res := p.Complete(context.Background(), Request{
		Chain:  []Provider{{Provider: "openai", Key: "x"}, {Provider: "xai", Key: "x"}, {Provider: "anthropic", Key: "k-claude"}},
		System: "s", User: "u", TimeoutMS: 200,
	})
	if res.Error != "" || res.Text != "Olá do Claude" || res.Provider != "anthropic" {
		t.Fatalf("fallback falhou: %+v", res)
	}
	if len(res.Attempts) != 3 || !strings.Contains(res.Attempts[0].Error, "limite atingido") || !strings.Contains(res.Attempts[1].Error, "tempo esgotado") {
		t.Fatalf("tentativas: %+v", res.Attempts)
	}
	if res.Attempts[1].DurationMS > 1000 {
		t.Fatal("o tempo limite por provedor não foi respeitado")
	}
}

func TestEachProviderFormat(t *testing.T) {
	p, done := fakeProviders(t)
	defer done()
	cases := map[string]string{"google": "Olá do Gemini", "cohere": "Olá do Cohere", "groq": "modelo openai/gpt-oss-20b", "deepseek": "modelo deepseek-flash", "mistral": "modelo mistral-small-latest"}
	for prov, want := range cases {
		res := p.Complete(context.Background(), Request{Chain: []Provider{{Provider: prov, Key: "k"}}, User: "u"})
		if res.Text != want {
			t.Errorf("%s: %+v", prov, res)
		}
	}
}

// GPT-6 (raciocínio): max_completion_tokens e sem temperature; os demais seguem com max_tokens e temperature.
func TestOpenAIRequestBody(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}]}`))
	}))
	defer srv.Close()
	p := New()
	p.Endpoints = map[string]string{"openai": srv.URL, "groq": srv.URL}
	res := p.Complete(context.Background(), Request{Chain: []Provider{{Provider: "openai", Key: "k"}}, User: "u", MaxTokens: 50, Temperature: 0.3})
	if res.Text != "ok" || got["model"] != "gpt-6-luna" || got["max_completion_tokens"] == nil || got["max_tokens"] != nil || got["temperature"] != nil {
		t.Fatalf("corpo da OpenAI: %+v %+v", got, res)
	}
	p.Complete(context.Background(), Request{Chain: []Provider{{Provider: "groq", Key: "k"}}, User: "u", MaxTokens: 50, Temperature: 0.3})
	if got["max_tokens"] == nil || got["temperature"] == nil {
		t.Fatalf("corpo do Groq: %+v", got)
	}
}

func TestAllFail(t *testing.T) {
	p, done := fakeProviders(t)
	defer done()
	res := p.Complete(context.Background(), Request{Chain: []Provider{{Provider: "openai", Key: "x"}, {Provider: "anthropic", Key: "errada"}}})
	if res.Error == "" || res.Text != "" || !strings.Contains(res.Error, " | ") {
		t.Fatalf("deveria juntar os erros: %+v", res)
	}
	if empty := p.Complete(context.Background(), Request{}); empty.Error == "" {
		t.Fatal("lista vazia deveria dar erro")
	}
}

func TestConcurrentRequests(t *testing.T) {
	p, done := fakeProviders(t)
	defer done()
	errs := make(chan string, 50)
	for i := 0; i < 50; i++ {
		go func() {
			res := p.Complete(context.Background(), Request{Chain: []Provider{{Provider: "cohere", Key: "k"}}})
			errs <- res.Error
		}()
	}
	for i := 0; i < 50; i++ {
		if e := <-errs; e != "" {
			t.Fatal(e)
		}
	}
	if p.Stats().Calls != 50 {
		t.Fatalf("chamadas: %d", p.Stats().Calls)
	}
}
