// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/auth"
	"github.com/edton180/omniflow-connect-pay/infra/omniflow-engine/internal/campaigns"
)

// LaravelClient chama as rotas internas /api/engine/* (assinadas com a chave do motor).
type LaravelClient struct {
	Base   string
	Key    []byte
	Client *http.Client
}

func NewLaravelClient(base string, key []byte) *LaravelClient {
	return &LaravelClient{Base: strings.TrimRight(base, "/"), Key: key, Client: &http.Client{Timeout: 90 * time.Second}}
}

func (l *LaravelClient) post(ctx context.Context, path string, in, out any) error {
	body, _ := json.Marshal(in)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, l.Base+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Engine-Signature", auth.SignRequest(l.Key, body, time.Now()))
	res, err := l.Client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		return fmt.Errorf("Laravel %s respondeu %d: %.200s", path, res.StatusCode, data)
	}
	return json.Unmarshal(data, out)
}

func (l *LaravelClient) ActiveCampaigns(ctx context.Context) ([]campaigns.Campaign, error) {
	var out struct {
		Campaigns []campaigns.Campaign `json:"campaigns"`
	}
	err := l.post(ctx, "/api/engine/campaigns/active", map[string]any{}, &out)
	return out.Campaigns, err
}

func (l *LaravelClient) Step(ctx context.Context, id string) (campaigns.StepResult, error) {
	var out campaigns.StepResult
	err := l.post(ctx, "/api/engine/campaigns/"+url.PathEscape(id)+"/step", map[string]any{}, &out)
	return out, err
}
