// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.

// Package config lê a configuração do motor das variáveis de ambiente.
package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Addr           string        // ENGINE_ADDR (:8090)
	AppKey         string        // APP_KEY (a mesma do Laravel)
	RedisURL       string        // REDIS_URL ou REDIS_HOST/REDIS_PORT/REDIS_PASSWORD/REDIS_DB
	LaravelURL     string        // ENGINE_LARAVEL_URL (http://omniflow no Docker)
	AllowedOrigins []string      // ENGINE_ALLOWED_ORIGINS (hosts separados por vírgula; vazio = qualquer)
	PerTenant      int           // ENGINE_CAMPAIGNS_PER_TENANT (2)
	SyncEvery      time.Duration // ENGINE_SYNC_SECONDS (15)
}

func env(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func Load() (Config, error) {
	c := Config{
		Addr:       env("ENGINE_ADDR", ":8090"),
		AppKey:     env("APP_KEY", ""),
		LaravelURL: env("ENGINE_LARAVEL_URL", "http://127.0.0.1"),
	}
	if c.AppKey == "" {
		return c, errors.New("APP_KEY não definida (use a mesma do .env do OmniFlow)")
	}
	c.RedisURL = env("REDIS_URL", "")
	if c.RedisURL == "" {
		host := env("REDIS_HOST", "127.0.0.1")
		port := env("REDIS_PORT", "6379")
		db := env("REDIS_DB", "0")
		auth := ""
		if p := env("REDIS_PASSWORD", ""); p != "" && p != "null" {
			auth = ":" + p + "@"
		}
		c.RedisURL = "redis://" + auth + host + ":" + port + "/" + db
	}
	for _, o := range strings.Split(env("ENGINE_ALLOWED_ORIGINS", ""), ",") {
		if o = strings.TrimSpace(o); o != "" {
			c.AllowedOrigins = append(c.AllowedOrigins, o)
		}
	}
	c.PerTenant, _ = strconv.Atoi(env("ENGINE_CAMPAIGNS_PER_TENANT", "2"))
	s, _ := strconv.Atoi(env("ENGINE_SYNC_SECONDS", "15"))
	if s < 1 {
		s = 15
	}
	c.SyncEvery = time.Duration(s) * time.Second
	return c, nil
}
