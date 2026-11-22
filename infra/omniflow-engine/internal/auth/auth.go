// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package auth valida os tokens que o Laravel emite para o navegador (/api/realtime/token)
// e as assinaturas das chamadas internas entre o Laravel e o motor. A chave é derivada da
// APP_KEY do Laravel, então os dois lados não precisam de outro segredo.
package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"
)

// DeriveKey transforma a APP_KEY ("base64:..." ou texto) na chave do motor.
// Igual a GoEngineBridge::key() no Laravel: HMAC-SHA256("omniflow-engine", appKey).
func DeriveKey(appKey string) []byte {
	raw := []byte(appKey)
	if strings.HasPrefix(appKey, "base64:") {
		if b, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(appKey, "base64:")); err == nil {
			raw = b
		}
	}
	m := hmac.New(sha256.New, raw)
	m.Write([]byte("omniflow-engine"))
	return m.Sum(nil)
}

// Claims é o que o token do navegador carrega.
type Claims struct {
	UserID     string   `json:"uid"`
	TenantIDs  []string `json:"tids"`
	SuperAdmin bool     `json:"sa"`
	Expires    int64    `json:"exp"`
}

var (
	ErrMalformed = errors.New("token malformado")
	ErrSignature = errors.New("assinatura inválida")
	ErrExpired   = errors.New("token expirado")
)

func sign(key []byte, data string) string {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(data))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// Issue gera um token (usado nos testes; em produção quem emite é o Laravel).
func Issue(key []byte, c Claims) string {
	payload, _ := json.Marshal(c)
	p := base64.RawURLEncoding.EncodeToString(payload)
	return p + "." + sign(key, p)
}

// Verify confere a assinatura e a validade do token.
func Verify(key []byte, token string, now time.Time) (Claims, error) {
	var c Claims
	parts := strings.Split(token, ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return c, ErrMalformed
	}
	if !hmac.Equal([]byte(sign(key, parts[0])), []byte(parts[1])) {
		return c, ErrSignature
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil || json.Unmarshal(raw, &c) != nil || c.UserID == "" {
		return Claims{}, ErrMalformed
	}
	if c.Expires < now.Unix() {
		return Claims{}, ErrExpired
	}
	return c, nil
}

// CanSee diz se o dono do token pode receber um evento da empresa (vazio = evento global).
func (c Claims) CanSee(tenantID string) bool {
	if c.SuperAdmin {
		return true
	}
	if tenantID == "" {
		return false
	}
	for _, t := range c.TenantIDs {
		if t == tenantID {
			return true
		}
	}
	return false
}

// SignRequest assina o corpo de uma chamada interna: "t=<unix>,s=<hex>".
func SignRequest(key []byte, body []byte, now time.Time) string {
	ts := strconv.FormatInt(now.Unix(), 10)
	m := hmac.New(sha256.New, key)
	m.Write([]byte(ts + "."))
	m.Write(body)
	return "t=" + ts + ",s=" + hex.EncodeToString(m.Sum(nil))
}

// VerifyRequest confere a assinatura de uma chamada interna (tolerância de 5 minutos).
func VerifyRequest(key []byte, header string, body []byte, now time.Time) bool {
	var ts, sig string
	for _, part := range strings.Split(header, ",") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		switch k {
		case "t":
			ts = v
		case "s":
			sig = v
		}
	}
	t, err := strconv.ParseInt(ts, 10, 64)
	if err != nil || sig == "" {
		return false
	}
	if d := now.Unix() - t; d > 300 || d < -300 {
		return false
	}
	m := hmac.New(sha256.New, key)
	m.Write([]byte(ts + "."))
	m.Write(body)
	return hmac.Equal([]byte(hex.EncodeToString(m.Sum(nil))), []byte(sig))
}
