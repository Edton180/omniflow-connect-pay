# 🔒 OmniFlow - Configuração HTTPS/SSL

Guia completo para configurar HTTPS com Let's Encrypt no OmniFlow.

---

## 📑 Índice

1. [Pré-requisitos](#-pré-requisitos)
2. [Instalação do Certbot](#-instalação-do-certbot)
3. [Obter Certificado](#-obter-certificado)
4. [Configuração do Nginx](#-configuração-do-nginx)
5. [Renovação Automática](#-renovação-automática)
6. [Troubleshooting](#-troubleshooting)
7. [Wildcard Certificates](#-wildcard-certificates)

---

## 📋 Pré-requisitos

Antes de começar, certifique-se de que:

- [ ] Servidor com Ubuntu 20.04+ ou Debian 11+
- [ ] Domínio apontando para o IP do servidor (DNS configurado)
- [ ] Portas 80 e 443 abertas no firewall
- [ ] Nginx instalado e funcionando
- [ ] Acesso root/sudo ao servidor

### Verificar DNS

```bash
# Verificar se o domínio aponta para seu servidor
nslookup seudominio.com
dig seudominio.com

# O IP retornado deve ser o do seu servidor
```

### Verificar Firewall

```bash
# UFW
sudo ufw status

# Deve mostrar:
# 80/tcp  ALLOW
# 443/tcp ALLOW
```

---

## 📦 Instalação do Certbot

### Ubuntu/Debian

```bash
# Atualizar pacotes
sudo apt update

# Instalar Certbot e plugin Nginx
sudo apt install -y certbot python3-certbot-nginx
```

### CentOS/RHEL

```bash
# Instalar EPEL
sudo yum install -y epel-release

# Instalar Certbot
sudo yum install -y certbot python3-certbot-nginx
```

### Verificar Instalação

```bash
certbot --version
# Deve retornar algo como: certbot 1.x.x
```

---

## 🔐 Obter Certificado

### Método 1: Automático (Recomendado)

O Certbot configura o Nginx automaticamente:

```bash
sudo certbot --nginx -d seudominio.com -d www.seudominio.com
```

**Durante a execução:**
1. Digite seu email para notificações
2. Aceite os termos de serviço (A)
3. Escolha se quer compartilhar email com EFF (Y/N)
4. Escolha redirecionar HTTP para HTTPS (opção 2 - recomendado)

### Método 2: Standalone

Se o Nginx não estiver rodando:

```bash
# Parar Nginx temporariamente
sudo systemctl stop nginx

# Obter certificado
sudo certbot certonly --standalone -d seudominio.com -d www.seudominio.com

# Iniciar Nginx
sudo systemctl start nginx
```

### Método 3: Webroot

Se não quiser parar o Nginx:

```bash
# Criar diretório para validação
sudo mkdir -p /var/www/html/.well-known/acme-challenge

# Obter certificado
sudo certbot certonly --webroot -w /var/www/html -d seudominio.com
```

### Verificar Certificado

```bash
# Listar certificados
sudo certbot certificates

# Testar SSL
curl -I https://seudominio.com
```

---

## ⚙️ Configuração do Nginx

### Configuração Completa com SSL

Crie ou edite `/etc/nginx/sites-available/omniflow`:

```nginx
# Redirect HTTP to HTTPS
server {
    listen 80;
    listen [::]:80;
    server_name seudominio.com www.seudominio.com;
    
    # Let's Encrypt challenge
    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }
    
    # Redirect all other requests to HTTPS
    location / {
        return 301 https://$server_name$request_uri;
    }
}

# HTTPS Server
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name seudominio.com www.seudominio.com;

    # SSL Certificates
    ssl_certificate /etc/letsencrypt/live/seudominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/seudominio.com/privkey.pem;
    
    # SSL Configuration (Mozilla Intermediate)
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:50m;
    ssl_session_tickets off;
    
    # Modern TLS only
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    
    # HSTS (2 years)
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    
    # OCSP Stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    ssl_trusted_certificate /etc/letsencrypt/live/seudominio.com/chain.pem;
    resolver 8.8.8.8 8.8.4.4 valid=300s;
    resolver_timeout 5s;

    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;
    
    # Content Security Policy
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https: blob:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com; frame-src 'self' https://js.stripe.com;" always;

    # Root directory
    root /usr/share/nginx/html;
    index index.html;

    # Gzip Compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_proxied any;
    gzip_types text/plain text/css text/xml text/javascript application/x-javascript application/xml application/xml+rss application/json application/javascript;

    # Rate Limiting
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=login:10m rate=3r/m;

    # Cache static assets
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    # API Rate Limiting
    location /api/ {
        limit_req zone=api burst=20 nodelay;
        try_files $uri $uri/ /index.html;
    }

    # Auth Rate Limiting (mais restrito)
    location /auth {
        limit_req zone=login burst=5;
        try_files $uri $uri/ /index.html;
    }

    # Handle React Router
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }

    # Deny access to hidden files
    location ~ /\. {
        deny all;
        access_log off;
        log_not_found off;
    }

    # Deny access to sensitive files
    location ~* \.(env|git|htaccess|htpasswd|ini|log|sh|sql)$ {
        deny all;
        access_log off;
        log_not_found off;
    }

    # Logging
    access_log /var/log/nginx/omniflow_access.log;
    error_log /var/log/nginx/omniflow_error.log;
}
```

### Habilitar Configuração

```bash
# Criar link simbólico
sudo ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/

# Remover configuração padrão
sudo rm -f /etc/nginx/sites-enabled/default

# Testar configuração
sudo nginx -t

# Se OK, recarregar Nginx
sudo systemctl reload nginx
```

### Testar SSL

```bash
# Verificar certificado
openssl s_client -connect seudominio.com:443 -servername seudominio.com

# Ou usar curl
curl -I https://seudominio.com

# Testar no SSL Labs (mais completo)
# Acesse: https://www.ssllabs.com/ssltest/analyze.html?d=seudominio.com
```

---

## 🔄 Renovação Automática

O Certbot instala um timer systemd para renovação automática.

### Verificar Timer

```bash
# Status do timer
sudo systemctl status certbot.timer

# Listar timers ativos
sudo systemctl list-timers | grep certbot
```

### Testar Renovação

```bash
# Simulação (dry-run)
sudo certbot renew --dry-run
```

### Configurar Cron (alternativa)

Se o timer não estiver ativo:

```bash
# Editar crontab
sudo crontab -e

# Adicionar linha (verifica 2x por dia)
0 0,12 * * * /usr/bin/certbot renew --quiet && systemctl reload nginx
```

### Hook Pós-Renovação

Criar script para recarregar Nginx após renovação:

```bash
# Criar hook
sudo nano /etc/letsencrypt/renewal-hooks/post/reload-nginx.sh
```

Conteúdo:
```bash
#!/bin/bash
systemctl reload nginx
```

Tornar executável:
```bash
sudo chmod +x /etc/letsencrypt/renewal-hooks/post/reload-nginx.sh
```

---

## 🔧 Troubleshooting

### Erro: "Could not bind to port 80"

```bash
# Verificar o que está usando a porta 80
sudo lsof -i :80
sudo netstat -tlnp | grep :80

# Se for Apache, parar
sudo systemctl stop apache2
sudo systemctl disable apache2
```

### Erro: "DNS problem: NXDOMAIN"

O domínio não está apontando para o servidor:

```bash
# Verificar DNS
nslookup seudominio.com
dig seudominio.com A

# Esperar propagação DNS (pode levar até 48h)
```

### Erro: "Connection refused"

```bash
# Verificar se Nginx está rodando
sudo systemctl status nginx

# Verificar firewall
sudo ufw status
sudo iptables -L -n

# Abrir portas se necessário
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

### Erro: "Too many certificates already issued"

Let's Encrypt tem limite de 50 certificados por domínio por semana.

```bash
# Use staging para testes
sudo certbot --staging --nginx -d seudominio.com
```

### Renovação Falhando

```bash
# Ver logs detalhados
sudo certbot renew --dry-run -v

# Verificar se porta 80 está acessível
curl http://seudominio.com/.well-known/acme-challenge/test
```

### Certificado Expirado

```bash
# Forçar renovação
sudo certbot renew --force-renewal

# Recarregar Nginx
sudo systemctl reload nginx
```

---

## 🌐 Wildcard Certificates

Para certificados wildcard (*.seudominio.com), é necessário usar validação DNS.

### Com Cloudflare

```bash
# Instalar plugin DNS
sudo apt install python3-certbot-dns-cloudflare

# Criar arquivo de credenciais
sudo mkdir -p /etc/letsencrypt/cloudflare
sudo nano /etc/letsencrypt/cloudflare/credentials.ini
```

Conteúdo:
```ini
dns_cloudflare_api_token = SEU_TOKEN_CLOUDFLARE
```

Proteger arquivo:
```bash
sudo chmod 600 /etc/letsencrypt/cloudflare/credentials.ini
```

Obter certificado:
```bash
sudo certbot certonly \
  --dns-cloudflare \
  --dns-cloudflare-credentials /etc/letsencrypt/cloudflare/credentials.ini \
  -d seudominio.com \
  -d "*.seudominio.com"
```

### Outros Providers DNS

- DigitalOcean: `python3-certbot-dns-digitalocean`
- Route53 (AWS): `python3-certbot-dns-route53`
- Google Cloud DNS: `python3-certbot-dns-google`

---

## ✅ Checklist Final

- [ ] Certificado obtido com sucesso
- [ ] HTTPS funcionando (acessar https://seudominio.com)
- [ ] Redirect HTTP → HTTPS funcionando
- [ ] Timer de renovação ativo
- [ ] Teste de renovação (dry-run) passou
- [ ] Headers de segurança configurados
- [ ] SSL Labs dando nota A ou A+

---

## 📊 Verificação SSL Labs

Para verificar a segurança do seu SSL:

1. Acesse: https://www.ssllabs.com/ssltest/
2. Digite seu domínio
3. Aguarde o teste (pode levar alguns minutos)
4. Objetivo: Nota **A** ou **A+**

### Melhorar Nota

Se a nota não for A:

```bash
# Gerar parâmetros DH mais fortes
sudo openssl dhparam -out /etc/ssl/certs/dhparam.pem 2048

# Adicionar ao Nginx
ssl_dhparam /etc/ssl/certs/dhparam.pem;
```

---

**Última atualização**: Dezembro 2024
