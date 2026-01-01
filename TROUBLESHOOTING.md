# 🔧 Guia de Troubleshooting - OmniFlow v6.0

Guia completo para resolver problemas de instalação e operação do OmniFlow.

---

## 🔧 Diagnóstico Rápido

Execute o script de diagnóstico para verificar problemas:

```bash
sudo bash scripts/diagnose.sh
```

Ou use o comando de manutenção (se instalado via v6.0):

```bash
omniflow-health
```

---

## 🚨 Problemas do Auto-Instalador v6.0

### ENTER Não Funciona no Menu

**Sintomas:**
- Pressionar ENTER não seleciona a opção
- Menu não responde a input
- Script parece "travado"

**Causas:**
- Script executado via pipe sem TTY disponível
- Redirecionamento de input conflitante

**Soluções:**

```bash
# ❌ Pode ter problemas
curl -s URL | bash

# ✅ Recomendado - baixar e executar
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# ✅ Alternativa
curl -O https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
```

### Menu em Loop / Tela Piscando

**Sintomas:**
- Menu se repete infinitamente
- Texto sobreposto
- Opções não funcionam
- Tela fica piscando

**Causas:**
- Script executado via pipe (não interativo)
- TTY não disponível
- Bash muito antigo

**Soluções:**

```bash
# Verificar se está rodando de forma interativa
[ -t 0 ] && echo "Interativo" || echo "Não interativo"

# Executar com modo debug
sudo bash -x scripts/auto-install.sh

# Usar modo não-interativo com argumentos
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@email.com --ssl
```

### Node.js Não Encontrado (Localhost)

**Sintomas:**
- Erro: "Node.js não encontrado"
- Erro: "npm: command not found"

**Causa:** Node.js não está instalado ou versão antiga.

**Solução - O instalador v6.0 instala automaticamente, mas manualmente:**

```bash
# Ubuntu/Debian
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# CentOS/RHEL
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo yum install -y nodejs

# macOS (com Homebrew)
brew install node@18

# Verificar
node -v
npm -v
```

### Docker Não Encontrado

**Sintomas:**
- Erro: "Docker não encontrado"
- Erro: "docker: command not found"

**Solução - O instalador v6.0 instala automaticamente, mas manualmente:**

```bash
# Ubuntu/Debian
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-plugin
sudo systemctl enable docker
sudo systemctl start docker

# CentOS/RHEL
sudo yum install -y yum-utils
sudo yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
sudo yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable docker
sudo systemctl start docker

# Verificar
docker --version
docker compose version
```

### Permissões Negadas

**Sintomas:**
- Erro: "Permission denied"
- Erro: "Operation not permitted"

**Solução:**

```bash
# Executar com sudo
sudo bash scripts/auto-install.sh

# Dar permissão de execução
chmod +x scripts/auto-install.sh
chmod +x scripts/install.sh
chmod +x scripts/bootstrap.sh

# Adicionar usuário ao grupo docker (evita sudo para docker)
sudo usermod -aG docker $USER
newgrp docker
```

### Git Clone Falha

**Sintomas:**
- Erro: "fatal: repository not found"
- Erro: "Could not resolve host"

**Causas:**
- URL do repositório incorreta
- Sem conexão com internet
- DNS não resolvendo

**Soluções:**

```bash
# Verificar conectividade
ping github.com

# Testar DNS
nslookup github.com

# Usar URL correta
git clone https://github.com/Edton180/omniflow-connect-pay.git
```

---

## 🌐 Problemas de Rede e Conectividade

### Erro 502 Bad Gateway

**Causa:** Backend não está rodando ou Nginx não consegue conectar.

**Soluções:**

```bash
# Verificar containers
docker-compose ps

# Ver logs
docker-compose logs -f

# Reiniciar tudo
docker-compose down
docker-compose up -d --build

# Verificar se porta está em uso
sudo lsof -i :80
sudo lsof -i :443
```

### Erro 404 em Rotas

**Causa:** Servidor não está configurado para SPA (Single Page Application).

**Soluções:**

**Para Nginx:**
```nginx
location / {
    try_files $uri $uri/ /index.html;
}
```

**Para Apache (.htaccess):**
```apache
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>
```

### SSL Não Funciona

**Sintomas:**
- Erro de certificado no navegador
- HTTPS não disponível

**Soluções:**

```bash
# Verificar certificado
sudo certbot certificates

# Renovar certificado
sudo certbot renew

# Reinstalar SSL
sudo certbot --nginx -d seu-dominio.com

# Testar renovação
sudo certbot renew --dry-run
```

### Erro de CORS

**Causa:** Domínio não autorizado no backend.

**Soluções:**
1. Acesse o dashboard do backend
2. Vá em Settings → API
3. Adicione seu domínio em "Allowed Origins"

---

## 🌐 Problemas de Canal

### Canal Não Conecta

**Sintomas:**
- Status do canal permanece "inactive"
- QR Code não aparece ou não funciona
- Erro "Connection failed"

**Diagnóstico:**

```sql
SELECT 
  id, 
  name, 
  type, 
  status, 
  config,
  credentials_encrypted 
FROM channels 
WHERE tenant_id = 'SEU_TENANT_ID';
```

**Checklist:**
- [ ] `type` está correto? (telegram, waba)
- [ ] `config` contém as credenciais necessárias?
- [ ] `credentials_encrypted` está preenchido (se aplicável)?

**Testar Conectividade:**

```bash
# Para Telegram
curl https://api.telegram.org/bot<SEU_TOKEN>/getMe

# Para WABA
curl https://graph.facebook.com/v18.0/me \
  -H "Authorization: Bearer SEU_TOKEN"

# Verificar Webhook
curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo
```

**Soluções:**
1. **Token Inválido**: Recriar bot no BotFather (Telegram) ou gerar novo token
2. **Webhook com Erro**: Reconfigurar usando `/telegram-auto-webhook`
3. **API Desconectada**: Reconectar instância

### Mensagens Não Chegam

**Sintomas:**
- Webhook recebe eventos mas mensagens não aparecem
- Contatos não são criados
- Tickets não são gerados

**Diagnóstico:**

1. Acesse: Lovable → Backend → Edge Functions
2. Selecione: `telegram-webhook` (ou outro)
3. Verifique erros nos logs recentes

**Erros Comuns:**
```
❌ "Failed to insert contact" → RLS bloqueando
❌ "Tenant not found" → tenant_id incorreto
❌ "Channel not found" → Canal desativado
```

**Soluções:**
1. **RLS Bloqueando**: Verificar se usuário tem `tenant_id` correto
2. **Canal Inativo**:
   ```sql
   UPDATE channels SET status = 'active' WHERE id = 'CANAL_ID';
   ```

---

## 💳 Problemas de Pagamento

### Pagamentos Não Processam

**Sintomas:**
- Webhook não recebe notificações
- Invoice fica "pending" eternamente
- Assinatura não ativa após pagamento

**Diagnóstico:**

Verifique Secrets configurados em: Lovable → Backend → Secrets

Secrets necessários:
- `STRIPE_WEBHOOK_SECRET`
- `MERCADOPAGO_WEBHOOK_SECRET`
- `ASAAS_WEBHOOK_TOKEN`

**Testar Webhook:**

```bash
curl -X POST https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/stripe-webhook \
  -H "Content-Type: application/json" \
  -d '{"type": "test"}'
```

**Verificar Invoices:**

```sql
SELECT 
  i.*,
  s.status as subscription_status
FROM invoices i
LEFT JOIN subscriptions s ON i.subscription_id = s.id
WHERE i.created_at > NOW() - INTERVAL '7 days'
ORDER BY i.created_at DESC;
```

---

## 🐳 Problemas do Docker

### Container Não Inicia

```bash
# Ver logs
docker-compose logs -f

# Reiniciar tudo
docker-compose down
docker-compose up -d --build

# Verificar uso de recursos
docker stats
```

### Porta Já em Uso

```bash
# Encontrar processo na porta
sudo lsof -i :80
sudo lsof -i :443

# Parar Nginx se necessário
sudo systemctl stop nginx

# Matar processo específico
sudo kill -9 <PID>
```

### Falta de Espaço em Disco

```bash
# Ver espaço
df -h

# Limpar imagens não usadas
docker system prune -af

# Limpar volumes órfãos
docker volume prune -f

# Limpar tudo (CUIDADO - remove dados!)
docker system prune -a --volumes
```

---

## 🌍 Problemas de Nginx

### Nginx Não Inicia

```bash
# Verificar configuração
sudo nginx -t

# Ver logs de erro
sudo tail -f /var/log/nginx/error.log

# Reiniciar
sudo systemctl restart nginx
```

### Configuração Incorreta

O instalador v6.0 cria uma configuração correta, mas se precisar recriar:

```nginx
server {
    listen 80;
    server_name seu-dominio.com;
    
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 📊 Comandos Úteis de Diagnóstico

### Verificar Sistema

```bash
# Sistema operacional
cat /etc/os-release

# Memória
free -h

# Disco
df -h

# CPU
nproc

# Uptime
uptime
```

### Verificar Serviços

```bash
# Docker
systemctl status docker
docker-compose ps

# Nginx
systemctl status nginx
nginx -t

# Node.js
node -v
npm -v
```

### Ver Logs

```bash
# Logs do Docker
docker-compose logs -f --tail=100

# Logs do Nginx
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# Logs do sistema
sudo journalctl -u nginx -f
sudo journalctl -u docker -f

# Logs do instalador
cat /var/log/omniflow-install.log
```

### Queries SQL Úteis

```sql
-- Últimos canais criados
SELECT * FROM channels ORDER BY created_at DESC LIMIT 10;

-- Últimas mensagens
SELECT * FROM messages ORDER BY created_at DESC LIMIT 20;

-- Últimos tickets
SELECT * FROM tickets ORDER BY created_at DESC LIMIT 10;

-- Últimas invoices
SELECT * FROM invoices ORDER BY created_at DESC LIMIT 10;

-- Canais por status
SELECT type, status, COUNT(*) FROM channels GROUP BY type, status;

-- Tickets por status
SELECT status, COUNT(*) FROM tickets GROUP BY status;

-- Invoices por status
SELECT status, COUNT(*), SUM(amount) FROM invoices GROUP BY status;
```

---

## 🔄 Reiniciar Serviços

```bash
# Reiniciar tudo
sudo systemctl restart nginx
docker-compose restart

# Parar tudo
docker-compose down
sudo systemctl stop nginx

# Iniciar tudo
sudo systemctl start nginx
docker-compose up -d

# Rebuild completo
docker-compose down
docker-compose up -d --build --force-recreate
```

---

## 📋 Checklist de Verificação

### Após Instalação

- [ ] Página inicial carrega
- [ ] Login funciona
- [ ] Dashboard exibe dados
- [ ] Canais podem ser criados
- [ ] Mensagens são enviadas/recebidas
- [ ] SSL está funcionando (HTTPS)
- [ ] Backup automático configurado

### Em Caso de Problemas

1. [ ] Executar diagnóstico: `sudo bash scripts/diagnose.sh`
2. [ ] Verificar logs: `docker-compose logs -f`
3. [ ] Verificar espaço em disco: `df -h`
4. [ ] Verificar memória: `free -h`
5. [ ] Testar conectividade: `ping google.com`
6. [ ] Verificar DNS: `nslookup seu-dominio.com`

---

## 📞 Suporte

Se os problemas persistirem:

1. Execute o diagnóstico: `sudo bash scripts/diagnose.sh`
2. Colete os logs relevantes
3. Abra uma issue no GitHub com:
   - Descrição do problema
   - Passos para reproduzir
   - Logs de erro
   - Resultado do diagnóstico
   - Versão do sistema operacional

**Links Úteis:**
- **Documentação Completa:** [INSTALLATION.md](./INSTALLATION.md)
- **Issues do GitHub:** [GitHub Issues](https://github.com/Edton180/omniflow-connect-pay/issues)

---

## 💝 Apoie o Projeto

```
🔑 PIX: 04646947285 (CPF)
Sua doação ajuda a manter este projeto!
```

---

**© 2024-2026 OmniFlow. Todos os direitos reservados.**
