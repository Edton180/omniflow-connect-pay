# ✅ Checklist de Produção - OmniFlow

Lista completa de verificações antes de ir para produção.

---

## 🔐 Segurança

### Autenticação & Autorização

- [ ] **Senha do Super Admin** é forte (mínimo 12 caracteres, letras, números, símbolos)
- [ ] **Auto-confirm email** está desabilitado em produção (ou configurado corretamente)
- [ ] **RLS (Row Level Security)** está habilitado em todas as tabelas
- [ ] **Roles** estão configurados corretamente (super_admin, admin, agent)
- [ ] **Leaked Password Protection** está habilitado no Supabase

### Infraestrutura

- [ ] **HTTPS** está configurado e funcionando
- [ ] **Certificado SSL** é válido (não self-signed)
- [ ] **HSTS** está habilitado (Strict-Transport-Security)
- [ ] **Firewall** está configurado (apenas portas 22, 80, 443 abertas)
- [ ] **Rate limiting** está ativo no Nginx
- [ ] **Headers de segurança** estão configurados (X-Frame-Options, CSP, etc.)

### Secrets & Chaves

- [ ] **Chaves de API** não estão expostas no código
- [ ] **Arquivo .env** tem permissões 600
- [ ] **Secrets do Supabase** estão configurados via variáveis de ambiente
- [ ] **Webhook secrets** estão configurados para cada gateway

### Backups

- [ ] **Backup automático** está configurado (diário)
- [ ] **Backup testado** - restauração funciona
- [ ] **Retenção de backups** configurada (mínimo 7 dias)
- [ ] **Backup offsite** configurado (S3, GCS, etc.) [Opcional]

---

## 🌐 DNS & Domínio

### Configuração DNS

- [ ] **Registro A** aponta para IP do servidor
- [ ] **Registro AAAA** configurado (IPv6) [Opcional]
- [ ] **WWW** redireciona corretamente (www → non-www ou vice-versa)
- [ ] **Propagação DNS** completa (verificar com dnschecker.org)

### SSL/TLS

- [ ] **Certificado emitido** e instalado
- [ ] **Renovação automática** configurada (certbot cron)
- [ ] **Grade A+** no SSL Labs (ssllabs.com/ssltest)
- [ ] **TLS 1.2/1.3** apenas (TLS 1.0/1.1 desabilitados)

---

## 🏗️ Infraestrutura

### Servidor

- [ ] **Recursos adequados** (RAM, CPU, disco)
- [ ] **Monitoramento** de recursos configurado
- [ ] **Logs** sendo coletados e rotacionados
- [ ] **Timezone** configurado corretamente
- [ ] **Updates automáticos** de segurança habilitados

### Docker (se aplicável)

- [ ] **Containers** com restart=always
- [ ] **Health checks** configurados
- [ ] **Resource limits** definidos
- [ ] **Volumes** persistentes configurados
- [ ] **Logs** com rotation

### Nginx

- [ ] **Worker processes** otimizados
- [ ] **Gzip** habilitado
- [ ] **Cache** de assets configurado
- [ ] **Timeouts** adequados
- [ ] **Error pages** personalizadas

---

## ⚡ Performance

### Frontend

- [ ] **Build de produção** (npm run build)
- [ ] **Assets minificados** (JS, CSS)
- [ ] **Imagens otimizadas** (WebP, lazy loading)
- [ ] **Code splitting** funcionando
- [ ] **Lighthouse score** > 80 em todas as métricas

### Backend

- [ ] **Índices** de banco de dados adequados
- [ ] **Queries** otimizadas (sem N+1)
- [ ] **Cache** configurado onde necessário
- [ ] **Connection pooling** configurado

### CDN (Opcional)

- [ ] **CDN** configurado para assets estáticos
- [ ] **Cache headers** corretos
- [ ] **Purge** funciona corretamente

---

## 📊 Monitoramento

### Logs

- [ ] **Logs de aplicação** sendo coletados
- [ ] **Logs de erro** sendo monitorados
- [ ] **Logs de acesso** do Nginx
- [ ] **Retenção** de logs configurada

### Alertas

- [ ] **Uptime monitoring** configurado (UptimeRobot, etc.)
- [ ] **Alertas de erro** configurados
- [ ] **Alertas de recursos** (CPU, RAM, disco)
- [ ] **Notificações** por email/Slack/etc.

### Métricas

- [ ] **Analytics** configurado (se aplicável)
- [ ] **Métricas de negócio** sendo coletadas
- [ ] **Dashboard** de monitoramento acessível

---

## 📧 Email & Comunicação

### SMTP

- [ ] **SMTP** configurado e testado
- [ ] **SPF/DKIM/DMARC** configurados
- [ ] **Templates de email** revisados
- [ ] **Emails transacionais** funcionando

### Canais de Atendimento

- [ ] **WhatsApp Business API** configurado e testado
- [ ] **Telegram** configurado e testado
- [ ] **Email** configurado e testado
- [ ] **WebChat** configurado e testado
- [ ] **Webhooks** configurados e validados

---

## 💳 Pagamentos

### Gateways

- [ ] **Credenciais de produção** configuradas (não sandbox)
- [ ] **Webhooks** configurados nos gateways
- [ ] **Webhook secrets** configurados
- [ ] **Testes de pagamento** realizados
- [ ] **Modo de teste** desabilitado

### Planos & Preços

- [ ] **Planos** criados com preços corretos
- [ ] **Moeda** configurada corretamente
- [ ] **Ciclos de cobrança** definidos
- [ ] **Período de trial** configurado (se aplicável)

---

## 🏢 Configuração do Sistema

### Marca Branca

- [ ] **Logo** configurado
- [ ] **Cores** definidas
- [ ] **Nome do sistema** configurado
- [ ] **Favicon** atualizado
- [ ] **Meta tags** configuradas (SEO)

### Landing Page

- [ ] **Textos** revisados
- [ ] **Imagens** carregando
- [ ] **Links** funcionando
- [ ] **Formulários** funcionando
- [ ] **Responsivo** em mobile

### Configurações Gerais

- [ ] **Timezone** do sistema correto
- [ ] **Idioma** padrão definido
- [ ] **Termos de uso** configurados
- [ ] **Política de privacidade** configurada

---

## 🧪 Testes Finais

### Funcionalidades Core

- [ ] **Login/Registro** funcionando
- [ ] **Criação de tickets** funcionando
- [ ] **Chat em tempo real** funcionando
- [ ] **Notificações** sendo enviadas
- [ ] **Atribuição de agentes** funcionando

### Fluxos Críticos

- [ ] **Fluxo de cadastro** → **login** → **uso**
- [ ] **Fluxo de pagamento** completo
- [ ] **Fluxo de atendimento** (cliente → ticket → resolução)
- [ ] **Fluxo de admin** (configurações, relatórios)

### Mobile

- [ ] **Responsivo** em smartphones
- [ ] **Responsivo** em tablets
- [ ] **Touch** funcionando corretamente
- [ ] **PWA** instalável (se configurado)

---

## 📝 Documentação

### Técnica

- [ ] **README** atualizado
- [ ] **Changelog** atualizado
- [ ] **API docs** atualizadas
- [ ] **Variáveis de ambiente** documentadas

### Usuário

- [ ] **Manual do usuário** disponível
- [ ] **FAQ** configurado
- [ ] **Suporte** contact configurado

---

## 🚀 Deploy Final

### Pré-Deploy

- [ ] **Backup** do estado atual
- [ ] **Janela de manutenção** comunicada (se necessário)
- [ ] **Rollback plan** documentado

### Deploy

- [ ] **Build de produção** gerado
- [ ] **Deploy executado** sem erros
- [ ] **Verificação pós-deploy** feita

### Pós-Deploy

- [ ] **Smoke tests** passando
- [ ] **Monitoramento** ativo
- [ ] **Comunicação** de sucesso enviada

---

## 📞 Contatos de Emergência

| Função | Nome | Contato |
|--------|------|---------|
| DevOps | | |
| Backend | | |
| Frontend | | |
| Suporte | | |

---

## 📅 Histórico de Verificações

| Data | Responsável | Status | Observações |
|------|-------------|--------|-------------|
| | | | |

---

**Última atualização**: <!-- Data -->

**Checklist aprovado por**: <!-- Nome -->
