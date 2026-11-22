package auth

import (
	"testing"
	"time"
)

func TestTokenRoundTrip(t *testing.T) {
	key := DeriveKey("base64:c2VncmVkby1kZS10ZXN0ZS1kby1vbW5pZmxvdw==")
	now := time.Unix(1_800_000_000, 0)
	tok := Issue(key, Claims{UserID: "u1", TenantIDs: []string{"t1"}, Expires: now.Unix() + 60})

	c, err := Verify(key, tok, now)
	if err != nil {
		t.Fatalf("token válido recusado: %v", err)
	}
	if !c.CanSee("t1") || c.CanSee("t2") || c.CanSee("") {
		t.Fatalf("isolamento por empresa errado: %+v", c)
	}
	if _, err := Verify(key, tok, now.Add(2*time.Minute)); err != ErrExpired {
		t.Fatalf("esperava expirado, veio %v", err)
	}
	if _, err := Verify(DeriveKey("outra"), tok, now); err != ErrSignature {
		t.Fatalf("esperava assinatura inválida, veio %v", err)
	}
	if _, err := Verify(key, "lixo", now); err != ErrMalformed {
		t.Fatalf("esperava malformado, veio %v", err)
	}
}

func TestSuperAdminSeesAll(t *testing.T) {
	c := Claims{UserID: "x", SuperAdmin: true}
	if !c.CanSee("qualquer") || !c.CanSee("") {
		t.Fatal("super admin deveria ver tudo")
	}
}

func TestRequestSignature(t *testing.T) {
	key := DeriveKey("chave")
	now := time.Now()
	body := []byte(`{"a":1}`)
	h := SignRequest(key, body, now)
	if !VerifyRequest(key, h, body, now) {
		t.Fatal("assinatura válida recusada")
	}
	if VerifyRequest(key, h, []byte(`{"a":2}`), now) {
		t.Fatal("corpo alterado aceito")
	}
	if VerifyRequest(key, h, body, now.Add(10*time.Minute)) {
		t.Fatal("assinatura velha aceita")
	}
	if VerifyRequest(key, "t=abc", body, now) {
		t.Fatal("cabeçalho inválido aceito")
	}
}

// O Laravel (GoEngineBridge::key) precisa chegar na mesma chave.
func TestDeriveKeyMatchesLaravel(t *testing.T) {
	got := DeriveKey("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	if len(got) != 32 {
		t.Fatalf("tamanho da chave: %d", len(got))
	}
}

// Valores gerados pelo PHP (App\Services\GoEngineBridge) com APP_KEY=base64:AAAA...A=:
// o token e a assinatura do Laravel precisam ser aceitos aqui.
func TestAcceptsLaravelToken(t *testing.T) {
	key := DeriveKey("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	tok := "eyJ1aWQiOiJ1MSIsInRpZHMiOlsidDEiXSwic2EiOmZhbHNlLCJleHAiOjE3OTQ3ODk4OTl9.vBWlvkBvfAkUWbZdxps-7hUNGbCCcizIzGU906coAoY"
	c, err := Verify(key, tok, time.Unix(1794789000, 0))
	if err != nil || c.UserID != "u1" || !c.CanSee("t1") {
		t.Fatalf("token do Laravel recusado: %v %+v", err, c)
	}
	sig := "t=1800000000,s=4f5a1ac25a00eb9c7461739524848f7777dff4ac603f8e53aaec99d1c1a7ea36"
	if !VerifyRequest(key, sig, []byte(`{"a":1}`), time.Unix(1800000000, 0)) {
		t.Fatal("assinatura do Laravel recusada")
	}
}
