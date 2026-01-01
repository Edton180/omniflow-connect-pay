# Guia de Troubleshooting - OmniFlow

## 🔧 Diagnóstico Rápido

Execute o script de diagnóstico para verificar problemas:

```bash
sudo bash scripts/diagnose.sh
```

---

## 🚨 Problemas do Auto-Instalador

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
# ❌ Errado - via pipe
curl -s URL | bash

# ✅ Correto - baixar e executar
curl -O https://url/auto-install.sh
sudo bash auto-install.sh

# Ou
wget https://url/auto-install.sh
sudo bash auto-install.sh
```

### "Command not found" ao digitar opção

**Causa:** O script está lendo input incorretamente

**Solução:**
```bash
# Verificar se está rodando de forma interativa
[ -t 0 ] && echo "Interativo" || echo "Não interativo"

# Executar diretamente
sudo bash -x scripts/auto-install.sh  # Modo debug
```

### Permissões negadas

**Solução:**
```bash
chmod +x scripts/auto-install.sh
chmod +x scripts/install.sh
chmod +x scripts/enhanced-auto-install.sh
sudo bash scripts/auto-install.sh
```

---

## 🌐 Problemas de Canal

### 1. Canal Não Conecta

#### Sintomas
- Status do canal permanece "inactive"
- QR Code não aparece ou não funciona
- Erro "Connection failed"

#### Diagnóstico Passo a Passo

**A. Verificar Configuração Básica**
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

**B. Testar Conectividade da API**

*Para Telegram:*
```bash
curl https://api.telegram.org/bot<SEU_TOKEN>/getMe
```

*Para WABA:*
```bash
curl https://graph.facebook.com/v18.0/me \
  -H "Authorization: Bearer SEU_TOKEN"
```

**C. Verificar Webhook**
```bash
curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo
```

**Soluções:**
1. **Token Inválido**: Recriar bot no BotFather (Telegram) ou gerar novo token
2. **Webhook com Erro**: Reconfigurar usando `/telegram-auto-webhook`
3. **API Desconectada**: Reconectar instância

---

### 2. Mensagens Não Chegam

#### Sintomas
- Webhook recebe eventos mas mensagens não aparecem
- Contatos não são criados
- Tickets não são gerados

#### Diagnóstico

**A. Verificar Logs da Edge Function**
1. Acesse: Lovable → Backend → Edge Functions
2. Selecione: `telegram-webhook` (ou outro)
3. Verifique erros nos logs recentes

**Erros Comuns:**
```
❌ "Failed to insert contact" → RLS bloqueando
❌ "Tenant not found" → tenant_id incorreto
❌ "Channel not found" → Canal desativado
```

**B. Verificar RLS Policies**
```sql
SELECT 
  schemaname,
  tablename,
  policyname,
  cmd,
  qual
FROM pg_policies
WHERE tablename IN ('contacts', 'tickets', 'messages');
```

**Soluções:**
1. **RLS Bloqueando**: Verificar se usuário tem `tenant_id` correto
2. **Canal Inativo**:
   ```sql
   UPDATE channels SET status = 'active' WHERE id = 'CANAL_ID';
   ```

---

## 💳 Problemas de Pagamento

### 3. Pagamentos Não Processam

#### Sintomas
- Webhook não recebe notificações
- Invoice fica "pending" eternamente
- Assinatura não ativa após pagamento

#### Diagnóstico

**A. Verificar Secrets Configurados**
Acesse: Lovable → Backend → Secrets

Secrets necessários:
- `STRIPE_WEBHOOK_SECRET`
- `MERCADOPAGO_WEBHOOK_SECRET`
- `ASAAS_WEBHOOK_TOKEN`

**B. Testar Webhook Manualmente**
```bash
curl -X POST https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/stripe-webhook \
  -H "Content-Type: application/json" \
  -d '{"type": "test"}'
```

**C. Verificar Invoice**
```sql
SELECT 
  i.*,
  s.status as subscription_status
FROM invoices i
LEFT JOIN subscriptions s ON i.subscription_id = s.id
WHERE i.created_at > NOW() - INTERVAL '7 days'
ORDER BY i.created_at DESC;
```

**Soluções:**
1. **Webhook Não Registrado**: Registrar no dashboard do gateway
2. **Assinatura Inválida**: Verificar secret no Supabase

---

### 4. Assinaturas Não Renovam Automaticamente

#### Sintomas
- Assinatura expira mas não gera nova invoice
- Status não muda de "active" para "expired"

#### Diagnóstico

**A. Verificar Cron Job**
```sql
SELECT * FROM cron.job;
```

**B. Rodar Manualmente**
```bash
curl -X POST https://yfseeexwafzmezufwdxq.supabase.co/functions/v1/check-expired-subscriptions \
  -H "Authorization: Bearer SEU_TOKEN"
```

**C. Verificar Assinaturas Expiradas**
```sql
SELECT 
  s.*,
  t.name as tenant_name,
  p.name as plan_name
FROM subscriptions s
JOIN tenants t ON s.tenant_id = t.id
JOIN plans p ON s.plan_id = p.id
WHERE s.expires_at <= NOW()
AND s.status = 'active';
```

---

## 🐳 Problemas do Docker

### Container não inicia

```bash
# Ver logs
docker-compose logs -f

# Reiniciar tudo
docker-compose down
docker-compose up -d --build

# Verificar uso de recursos
docker stats
```

### Porta já em uso

```bash
# Encontrar processo na porta
sudo lsof -i :80
sudo lsof -i :443

# Parar Nginx se necessário
sudo systemctl stop nginx
```

### Falta de espaço em disco

```bash
# Limpar imagens não usadas
docker system prune -af

# Limpar volumes órfãos
docker volume prune -f
```

---

## 🌍 Problemas de Nginx

### Nginx não inicia

```bash
# Verificar configuração
sudo nginx -t

# Ver logs de erro
sudo tail -f /var/log/nginx/error.log

# Reiniciar
sudo systemctl restart nginx
```

### 502 Bad Gateway

**Causa:** Backend não está rodando

```bash
# Verificar processos PM2
pm2 list

# Verificar containers
docker-compose ps

# Reiniciar aplicação
pm2 restart all
```

### SSL não funciona

```bash
# Renovar certificado
sudo certbot renew

# Verificar certificado
sudo certbot certificates

# Reinstalar SSL
sudo certbot --nginx -d seu-dominio.com
```

---

## 📊 Comandos Úteis de Diagnóstico

### Ver Últimas Atividades

```sql
-- Últimos canais criados
SELECT * FROM channels ORDER BY created_at DESC LIMIT 10;

-- Últimas mensagens
SELECT * FROM messages ORDER BY created_at DESC LIMIT 20;

-- Últimos tickets
SELECT * FROM tickets ORDER BY created_at DESC LIMIT 10;

-- Últimas invoices
SELECT * FROM invoices ORDER BY created_at DESC LIMIT 10;
```

### Estatísticas

```sql
-- Canais por status
SELECT type, status, COUNT(*) FROM channels GROUP BY type, status;

-- Tickets por status
SELECT status, COUNT(*) FROM tickets GROUP BY status;

-- Invoices por status
SELECT status, COUNT(*), SUM(amount) FROM invoices GROUP BY status;
```

### Verificar Logs

```bash
# Logs do PM2
pm2 logs

# Logs do Nginx
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# Logs do Docker
docker-compose logs -f --tail=100

# Logs do sistema
sudo journalctl -u nginx -f
```

---

## 🔄 Reiniciar Serviços

```bash
# Reiniciar tudo
sudo systemctl restart nginx
pm2 restart all
docker-compose restart

# Parar tudo
pm2 stop all
docker-compose down
sudo systemctl stop nginx

# Iniciar tudo
sudo systemctl start nginx
pm2 start all
docker-compose up -d
```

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

**Documentação Completa:** [INSTALLATION.md](./INSTALLATION.md)
