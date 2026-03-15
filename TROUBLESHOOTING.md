# 🔧 Guia de Troubleshooting - OmniFlow v9.6.0

Guia completo para resolver problemas de instalação e operação do OmniFlow.

---

> ⚠️ **AVISO IMPORTANTE - SEM SUPORTE TÉCNICO**
> 
> Este projeto é fornecido "como está", sem garantias. **NÃO oferecemos suporte** para instalação, configuração ou correção de bugs. Este guia é apenas uma referência para usuários com conhecimento técnico.

---

## 💝 Apoie o Projeto

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 046.469.472-85 (CPF)                    │
│  Qualquer valor ajuda a manter o projeto vivo!  │
└──────────────────────────────────────────────────┘
```

---

## 🔧 Diagnóstico Rápido

Execute o script de diagnóstico para verificar problemas:

```bash
# Via comando de manutenção (se instalado via v8.3.0)
omniflow-diagnose

# Ou diretamente
sudo bash scripts/diagnose.sh

# Verificar saúde do sistema
omniflow-health
```

---

## 🚨 Problemas do Auto-Instalador v8.3.0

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
# ❌ PODE TER PROBLEMAS (via pipe)
curl -s URL | bash

# ✅ RECOMENDADO - baixar e executar separadamente
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# ✅ Alternativa
curl -O https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# ✅ Modo não-interativo (bypass do menu)
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@email.com --ssl
```

### Reinicialização Pendente

**Sintomas:**
- Aviso sobre "reboot pendente"
- Instalador solicita reinicialização

**Solução:**
```bash
# Reiniciar o servidor
sudo reboot

# Após reiniciar, executar novamente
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

### Node.js Versão Errada

**Sintomas:**
- Erro: "Node.js version X.X.X not supported"
- Erro: "npm: command not found"
- Build falha com erros de sintaxe

**Causa:** Node.js não está instalado ou versão antiga (precisa ser v20+).

**Solução:**

```bash
# Remover versão antiga
sudo apt remove nodejs npm -y

# Limpar cache
sudo apt autoremove -y

# Instalar Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verificar versão
node -v  # Deve mostrar v20.x.x
npm -v   # Deve mostrar 10.x.x

# CentOS/RHEL
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo yum install -y nodejs

# macOS (com Homebrew)
brew install node@20
```

### Docker Não Encontrado

**Sintomas:**
- Erro: "Docker não encontrado"
- Erro: "docker: command not found"

**Solução:**

```bash
# Ubuntu/Debian
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-plugin
sudo systemctl enable docker
sudo systemctl start docker

# Adicionar usuário ao grupo docker
sudo usermod -aG docker $USER
newgrp docker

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
chmod +x scripts/*.sh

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
# Verificar PM2
pm2 status
pm2 logs omniflow

# Verificar containers Docker
docker-compose ps
docker-compose logs -f

# Reiniciar tudo
pm2 restart all
# ou
docker-compose down
docker-compose up -d --build

# Verificar se porta está em uso
sudo lsof -i :80
sudo lsof -i :443
sudo lsof -i :4173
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
# Verificar propagação DNS primeiro
nslookup seu-dominio.com
dig seu-dominio.com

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
sudo lsof -i :4173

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

O instalador v8.3.0 cria uma configuração correta, mas se precisar recriar:

```nginx
server {
    listen 80;
    server_name seu-dominio.com;
    
    location / {
        proxy_pass http://127.0.0.1:4173;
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

## ⚙️ Problemas do PM2

### Aplicação Não Inicia

```bash
# Ver status
pm2 status

# Ver logs detalhados
pm2 logs omniflow --lines 200

# Reiniciar
pm2 restart omniflow

# Deletar e recriar
pm2 delete omniflow
pm2 start ecosystem.config.js

# Verificar arquivo ecosystem.config.js
cat /opt/omniflow/ecosystem.config.js
```

### PM2 Não Persiste Após Reboot

```bash
# Configurar startup
pm2 startup

# Copiar e executar o comando que aparece

# Salvar configuração
pm2 save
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

# PM2
pm2 status
pm2 logs

# Node.js
node -v
npm -v
```

### Verificar Portas

```bash
# Ver portas em uso
sudo netstat -tulpn | grep LISTEN

# Verificar porta específica
sudo lsof -i :80
sudo lsof -i :443
sudo lsof -i :4173
```

### Ver Logs

```bash
# Nginx
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# PM2
pm2 logs omniflow

# Sistema
sudo journalctl -f

# Docker
docker-compose logs -f
```

---

## 🔐 Problemas de Super Admin

### Funções de Super Admin Não Aparecem

**Sintomas:**
- Usuário que deveria ser super_admin não vê as opções administrativas
- Dashboard mostra apenas funções de tenant normal
- Botões de gerenciamento de tenants/usuários não aparecem

**Diagnóstico:**

```sql
-- Verificar se o usuário tem a role super_admin
SELECT ur.*, au.email 
FROM user_roles ur 
JOIN auth.users au ON ur.user_id = au.id 
WHERE ur.role = 'super_admin';

-- Se retornar vazio, o problema é confirmado
```

**Solução:**

```sql
-- Inserir role super_admin para o usuário
INSERT INTO user_roles (user_id, tenant_id, role)
SELECT id, NULL, 'super_admin'
FROM auth.users
WHERE email = 'SEU_EMAIL_AQUI'
AND NOT EXISTS (
  SELECT 1 FROM user_roles 
  WHERE user_id = auth.users.id AND role = 'super_admin'
);
```

**Após inserir:**
1. Faça logout no sistema
2. Faça login novamente
3. As funções de super_admin devem aparecer

### Botão "Sair" Não Funciona

**Sintomas:**
- Clicar em "Sair" não desloga
- Página recarrega mas continua logado
- Erro no console

**Causa:** Race condition entre limpeza de estado e navegação.

**Solução:** Atualizado na versão 8.9.1 - se ainda estiver ocorrendo:

1. Limpar localStorage do navegador
2. Acessar `/force-logout` diretamente
3. Limpar cookies do site

### Sistema Travando ao Carregar

**Sintomas:**
- Loading infinito
- Sistema demora muito para carregar
- Página fica em branco

**Causas Comuns:**
1. AuthGuard fazendo verificações excessivas
2. Múltiplas queries simultâneas falhando
3. RLS bloqueando queries necessárias

**Solução:**
1. Verificar logs do console (F12 → Console)
2. Verificar logs das Edge Functions
3. Acessar `/force-logout` e fazer login novamente

---

## 🔄 Comandos de Manutenção v8.9.1

```bash
# Atualizar o sistema
omniflow-update

# Criar backup manual
omniflow-backup

# Verificar saúde do sistema
omniflow-health

# Diagnosticar problemas
omniflow-diagnose
```

---

## 💝 Apoie o Projeto

```
┌────────────────────────────────────────────────────────────────┐
│                                                                │
│   🔑 PIX: 046.469.472-85 (CPF)                                 │
│                                                                │
│   Sua doação ajuda a manter este projeto open source!          │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

---

**© 2024-2026 OmniFlow v8.3.0 - Todos os direitos reservados.**
