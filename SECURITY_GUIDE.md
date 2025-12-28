# 🔒 OmniFlow - Guia de Segurança

Guia completo de segurança, boas práticas e configurações para ambiente de produção.

---

## 📑 Índice

1. [Visão Geral](#-visão-geral)
2. [Autenticação e Autorização](#-autenticação-e-autorização)
3. [Row Level Security (RLS)](#-row-level-security-rls)
4. [Proteção de APIs](#-proteção-de-apis)
5. [Configuração de Firewall](#-configuração-de-firewall)
6. [SSL/HTTPS](#-sslhttps)
7. [Proteção contra Ataques](#-proteção-contra-ataques)
8. [Backup e Recovery](#-backup-e-recovery)
9. [Monitoramento e Logs](#-monitoramento-e-logs)
10. [Checklist de Segurança](#-checklist-de-segurança)

---

## 🌐 Visão Geral

O OmniFlow implementa múltiplas camadas de segurança:

```
┌─────────────────────────────────────────────────┐
│                    USUÁRIO                       │
└─────────────────────┬───────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────┐
│              FIREWALL (UFW/iptables)            │
│            Portas: 80, 443, 22                  │
└─────────────────────┬───────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────┐
│              NGINX (Reverse Proxy)              │
│         SSL/TLS, Rate Limiting, Headers         │
└─────────────────────┬───────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────┐
│              APLICAÇÃO (React/Vite)             │
│         Validação Frontend, Sanitização         │
└─────────────────────┬───────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────┐
│              SUPABASE (Backend)                 │
│    Auth, RLS, Edge Functions, Storage           │
└─────────────────────┬───────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────┐
│              POSTGRESQL (Database)              │
│         RLS Policies, Encryption at Rest        │
└─────────────────────────────────────────────────┘
```

---

## 🔐 Autenticação e Autorização

### Sistema de Roles

O OmniFlow usa um sistema de roles hierárquico:

| Role | Nível | Descrição |
|------|-------|-----------|
| `super_admin` | 5 | Acesso total ao sistema |
| `tenant_admin` | 4 | Admin de um tenant específico |
| `manager` | 3 | Gerente com acesso a relatórios |
| `agent` | 2 | Agente de atendimento |
| `user` | 1 | Usuário básico |

### Estrutura de Tabelas

```sql
-- Tabela de roles (NUNCA armazene roles na tabela profiles!)
CREATE TABLE public.user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (user_id, tenant_id, role)
);

-- Função segura para verificar role (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;
```

### ⚠️ NUNCA FAÇA ISSO

```javascript
// ❌ ERRADO - Verificar role no localStorage
const isAdmin = localStorage.getItem('role') === 'admin';

// ❌ ERRADO - Armazenar role na tabela profiles
const { data } = await supabase
  .from('profiles')
  .select('role')
  .eq('id', userId);

// ❌ ERRADO - Verificar role no frontend sem validação backend
if (user.role === 'admin') {
  showAdminPanel();
}
```

### ✅ FAÇA ASSIM

```javascript
// ✅ CORRETO - Verificar role via função no banco
const { data } = await supabase
  .rpc('has_role', { _user_id: userId, _role: 'super_admin' });

// ✅ CORRETO - RLS policy usando função
CREATE POLICY "Admin access" ON some_table
FOR ALL USING (public.has_role(auth.uid(), 'super_admin'));
```

---

## 🛡️ Row Level Security (RLS)

### Princípios

1. **SEMPRE** habilite RLS em tabelas com dados sensíveis
2. **NUNCA** use políticas com `USING (true)` em dados privados
3. **SEMPRE** use funções `SECURITY DEFINER` para evitar recursão
4. **SEMPRE** valide `tenant_id` para isolamento multi-tenant

### Exemplos de Políticas Seguras

```sql
-- Política para tickets (isolamento por tenant)
CREATE POLICY "Users can view tickets in their tenant"
ON public.tickets
FOR SELECT
TO authenticated
USING (
  public.has_tenant_access(auth.uid(), tenant_id)
);

-- Política para dados sensíveis (apenas owner)
CREATE POLICY "Users can only view their own data"
ON public.sensitive_data
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- Política para admins (acesso total ao tenant)
CREATE POLICY "Tenant admins can manage all tenant data"
ON public.some_table
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'tenant_admin') AND
  public.has_tenant_access(auth.uid(), tenant_id)
);
```

### Função de Acesso ao Tenant

```sql
CREATE OR REPLACE FUNCTION public.has_tenant_access(_user_id UUID, _tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ur.tenant_id = _tenant_id
  ) OR public.has_role(_user_id, 'super_admin')
$$;
```

---

## 🔌 Proteção de APIs

### Edge Functions

Todas as Edge Functions devem:

1. **Validar autenticação**:
```typescript
const authHeader = req.headers.get('Authorization');
if (!authHeader) {
  return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
}
```

2. **Validar entrada com Zod**:
```typescript
import { z } from 'zod';

const schema = z.object({
  email: z.string().email(),
  message: z.string().min(1).max(1000),
});

const validation = schema.safeParse(body);
if (!validation.success) {
  return new Response(JSON.stringify({ error: validation.error }), { status: 400 });
}
```

3. **Rate Limiting**:
```typescript
// Implementado via Nginx ou edge function customizada
```

4. **Logging seguro** (sem dados sensíveis):
```typescript
console.log(`[${new Date().toISOString()}] Request from user: ${userId}`);
// ❌ NUNCA: console.log(`Password: ${password}`);
```

### Webhooks

Webhooks devem validar assinatura:

```typescript
// Stripe
const sig = req.headers.get('stripe-signature');
const event = stripe.webhooks.constructEvent(body, sig, webhookSecret);

// Mercado Pago
const xSignature = req.headers.get('x-signature');
// Validar HMAC

// Telegram
// Token na URL já é validação
```

---

## 🔥 Configuração de Firewall

### UFW (Ubuntu/Debian)

```bash
# Instalar UFW
sudo apt update
sudo apt install ufw

# Configurar regras padrão
sudo ufw default deny incoming
sudo ufw default allow outgoing

# Permitir SSH (IMPORTANTE: faça isso antes de habilitar!)
sudo ufw allow ssh
sudo ufw allow 22/tcp

# Permitir HTTP e HTTPS
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# Habilitar firewall
sudo ufw enable

# Verificar status
sudo ufw status verbose
```

### Firewalld (CentOS/RHEL)

```bash
# Instalar
sudo yum install firewalld
sudo systemctl start firewalld
sudo systemctl enable firewalld

# Configurar
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload

# Verificar
sudo firewall-cmd --list-all
```

### iptables (Avançado)

```bash
# Limpar regras existentes
sudo iptables -F

# Política padrão
sudo iptables -P INPUT DROP
sudo iptables -P FORWARD DROP
sudo iptables -P OUTPUT ACCEPT

# Permitir localhost
sudo iptables -A INPUT -i lo -j ACCEPT

# Permitir conexões estabelecidas
sudo iptables -A INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT

# Permitir SSH, HTTP, HTTPS
sudo iptables -A INPUT -p tcp --dport 22 -j ACCEPT
sudo iptables -A INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -A INPUT -p tcp --dport 443 -j ACCEPT

# Rate limiting para SSH (proteção contra brute force)
sudo iptables -A INPUT -p tcp --dport 22 -m state --state NEW -m recent --set
sudo iptables -A INPUT -p tcp --dport 22 -m state --state NEW -m recent --update --seconds 60 --hitcount 4 -j DROP

# Salvar regras
sudo iptables-save > /etc/iptables/rules.v4
```

---

## 🔒 SSL/HTTPS

### Configuração com Let's Encrypt

Veja o arquivo [HTTPS_SETUP.md](HTTPS_SETUP.md) para instruções completas.

### Headers de Segurança (Nginx)

```nginx
# Headers de segurança
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-XSS-Protection "1; mode=block" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;

# Content Security Policy
add_header Content-Security-Policy "
  default-src 'self';
  script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com;
  img-src 'self' data: https: blob:;
  connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com;
  frame-src 'self' https://js.stripe.com https://hooks.stripe.com;
" always;

# HSTS (após confirmar que HTTPS funciona)
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

---

## ⚔️ Proteção contra Ataques

### SQL Injection

O Supabase já previne SQL injection usando prepared statements. Mas **NUNCA** faça:

```javascript
// ❌ ERRADO - Concatenação de strings SQL
const query = `SELECT * FROM users WHERE name = '${userInput}'`;

// ✅ CORRETO - Usar Supabase client
const { data } = await supabase
  .from('users')
  .select('*')
  .eq('name', userInput);
```

### XSS (Cross-Site Scripting)

```javascript
// ❌ ERRADO - dangerouslySetInnerHTML com input do usuário
<div dangerouslySetInnerHTML={{ __html: userContent }} />

// ✅ CORRETO - Sanitizar com DOMPurify
import DOMPurify from 'dompurify';
<div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(userContent) }} />

// ✅ MELHOR - Usar texto puro
<div>{userContent}</div>
```

### CSRF (Cross-Site Request Forgery)

O OmniFlow usa tokens JWT em headers (não cookies), o que mitiga CSRF. Além disso:

```nginx
# Nginx - CORS restrito
add_header Access-Control-Allow-Origin "https://seudominio.com" always;
add_header Access-Control-Allow-Methods "GET, POST, PUT, DELETE, OPTIONS" always;
add_header Access-Control-Allow-Headers "Authorization, Content-Type" always;
```

### Rate Limiting

```nginx
# Nginx - Rate limiting
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
limit_req_zone $binary_remote_addr zone=login:10m rate=3r/m;

server {
    # API geral
    location /api/ {
        limit_req zone=api burst=20 nodelay;
        # ...
    }
    
    # Login - mais restrito
    location /auth {
        limit_req zone=login burst=5;
        # ...
    }
}
```

### Brute Force

```sql
-- Tabela para tracking de tentativas
CREATE TABLE public.login_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ip_address INET NOT NULL,
    email TEXT NOT NULL,
    attempted_at TIMESTAMPTZ DEFAULT now(),
    success BOOLEAN DEFAULT false
);

-- Função para verificar bloqueio
CREATE OR REPLACE FUNCTION public.is_ip_blocked(p_ip INET)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN (
        SELECT COUNT(*) >= 5
        FROM public.login_attempts
        WHERE ip_address = p_ip
          AND success = false
          AND attempted_at > now() - INTERVAL '15 minutes'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 💾 Backup e Recovery

### Backup Automático

```bash
#!/bin/bash
# /opt/omniflow/scripts/backup.sh

BACKUP_DIR="/opt/omniflow/backups"
DATE=$(date +%Y%m%d_%H%M%S)
RETENTION_DAYS=30

# Criar diretório de backup
mkdir -p $BACKUP_DIR

# Backup dos arquivos da aplicação
tar -czf $BACKUP_DIR/app_$DATE.tar.gz \
    --exclude='node_modules' \
    --exclude='backups' \
    /opt/omniflow

# Backup do .env
cp /opt/omniflow/.env $BACKUP_DIR/env_$DATE.backup

# Remover backups antigos
find $BACKUP_DIR -name "*.tar.gz" -mtime +$RETENTION_DAYS -delete
find $BACKUP_DIR -name "*.backup" -mtime +$RETENTION_DAYS -delete

echo "Backup completed: $DATE"
```

### Agendar Backup (Cron)

```bash
# Editar crontab
crontab -e

# Adicionar linha (backup diário às 3h)
0 3 * * * /opt/omniflow/scripts/backup.sh >> /var/log/omniflow-backup.log 2>&1
```

### Recovery

```bash
# Restaurar aplicação
tar -xzf /opt/omniflow/backups/app_20241228_030000.tar.gz -C /

# Restaurar .env
cp /opt/omniflow/backups/env_20241228_030000.backup /opt/omniflow/.env

# Reiniciar serviços
docker-compose down
docker-compose up -d
```

---

## 📊 Monitoramento e Logs

### Logs do Nginx

```bash
# Logs de acesso
tail -f /var/log/nginx/access.log

# Logs de erro
tail -f /var/log/nginx/error.log

# Filtrar erros 5xx
grep " 5[0-9][0-9] " /var/log/nginx/access.log
```

### Logs do Docker

```bash
# Logs da aplicação
docker-compose logs -f omniflow

# Últimas 100 linhas
docker-compose logs --tail=100 omniflow
```

### Logs de Auditoria (Supabase)

```sql
-- Consultar logs de auditoria
SELECT 
    action,
    entity_type,
    entity_id,
    user_id,
    created_at
FROM public.audit_logs
WHERE created_at > now() - INTERVAL '24 hours'
ORDER BY created_at DESC
LIMIT 100;

-- Ações suspeitas
SELECT *
FROM public.audit_logs
WHERE action IN ('DELETE', 'UPDATE')
  AND entity_type IN ('users', 'tenants', 'user_roles')
ORDER BY created_at DESC;
```

### Alertas Automáticos

```bash
#!/bin/bash
# /opt/omniflow/scripts/alert.sh

# Verificar se o serviço está rodando
if ! docker-compose ps | grep -q "Up"; then
    echo "ALERTA: OmniFlow está DOWN!" | mail -s "OmniFlow Alert" admin@seudominio.com
fi

# Verificar espaço em disco
DISK_USAGE=$(df -h / | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$DISK_USAGE" -gt 80 ]; then
    echo "ALERTA: Disco com $DISK_USAGE% de uso!" | mail -s "Disk Alert" admin@seudominio.com
fi
```

---

## ✅ Checklist de Segurança

### Antes do Deploy

- [ ] RLS habilitado em todas as tabelas sensíveis
- [ ] Roles armazenadas em tabela separada (não em profiles)
- [ ] Funções de verificação de role são `SECURITY DEFINER`
- [ ] Senhas de API armazenadas como secrets (não no código)
- [ ] `.env` não está no repositório (está no `.gitignore`)
- [ ] Validação de entrada em todas as Edge Functions
- [ ] CORS configurado para domínio específico

### Após o Deploy

- [ ] SSL/HTTPS configurado e funcionando
- [ ] Certificado SSL válido (não expirado)
- [ ] Firewall configurado (UFW ou iptables)
- [ ] Rate limiting ativo no Nginx
- [ ] Headers de segurança configurados
- [ ] Backup automático configurado
- [ ] Logs sendo gravados
- [ ] Monitoramento de uptime ativo

### Manutenção Contínua

- [ ] Atualizar dependências regularmente
- [ ] Renovar certificados SSL antes de expirar
- [ ] Revisar logs de auditoria semanalmente
- [ ] Testar backups mensalmente
- [ ] Revisar políticas RLS ao adicionar features
- [ ] Rodar scanner de vulnerabilidades

---

## 🚨 Resposta a Incidentes

### Em caso de suspeita de invasão:

1. **Isolar**: Desconecte o servidor da rede se possível
2. **Preservar**: Não apague logs, faça backup primeiro
3. **Analisar**: Verifique logs de auditoria e acesso
4. **Conter**: Revogue tokens/sessões comprometidas
5. **Comunicar**: Notifique usuários afetados (LGPD)
6. **Remediar**: Corrija a vulnerabilidade
7. **Documentar**: Registre o incidente e ações tomadas

### Contatos de Emergência

- Supabase Status: https://status.supabase.com
- Let's Encrypt Status: https://letsencrypt.status.io

---

**Última atualização**: Dezembro 2024
