# 📦 Guia de Instalação - cPanel v8.3.0

Guia completo para instalar o OmniFlow em hospedagens com cPanel.

---

> ⚠️ **AVISO IMPORTANTE - SEM SUPORTE TÉCNICO**
> 
> Este projeto é fornecido "como está", sem garantias. **NÃO oferecemos suporte** para instalação, configuração ou correção de bugs. Usuários devem possuir conhecimentos de programação.

---

## 💝 Apoie o Projeto

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 046.469.472-85 (CPF)                    │
│  Qualquer valor ajuda a manter o projeto vivo!  │
└──────────────────────────────────────────────────┘
```

---

## 📋 Pré-requisitos

- **Node.js 20 LTS** instalado **localmente** (no seu computador)
- npm 10+
- Git
- Acesso ao cPanel da sua hospedagem
- Credenciais do Supabase/Lovable Cloud

### Instalar Node.js 20 Localmente

```bash
# Ubuntu/Debian
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# macOS
brew install node@20

# Windows
# Baixe de: https://nodejs.org/

# Verificar versão
node -v  # Deve mostrar v20.x.x
npm -v   # Deve mostrar 10.x.x
```

---

## 🔨 Passo 1: Build Local do Projeto

No seu computador local:

```bash
# Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# Instale as dependências
npm install

# Configure as variáveis de ambiente
cp .env.example .env
nano .env
```

Edite o `.env`:
```env
VITE_SUPABASE_URL=sua-url-do-supabase
VITE_SUPABASE_PUBLISHABLE_KEY=sua-chave-publica
VITE_SUPABASE_PROJECT_ID=seu-project-id
```

```bash
# Faça o build
npm run build
```

Isso criará uma pasta `dist` com os arquivos prontos para produção.

---

## 📤 Passo 2: Upload para o cPanel

### 2.1 Acesse o File Manager

1. Faça login no seu cPanel
2. Acesse **Gerenciador de Arquivos** (File Manager)
3. Navegue até `public_html`

### 2.2 Limpe o Diretório (se necessário)

Se houver arquivos antigos em `public_html`, remova-os (exceto `.htaccess` se existir).

### 2.3 Faça Upload dos Arquivos

1. Clique em **Upload** no File Manager
2. Faça upload de todos os arquivos da pasta `dist`
3. Aguarde o upload completar

**Ou use FTP:**

```bash
# Via FileZilla ou outro cliente FTP
# Conecte ao seu servidor
# Copie todos os arquivos de dist/ para public_html/
```

---

## ⚙️ Passo 3: Configurar .htaccess

Crie ou edite o arquivo `.htaccess` em `public_html`:

```apache
# Habilitar módulo de rewrite
<IfModule mod_rewrite.c>
    RewriteEngine On
    RewriteBase /

    # Redirecionar HTTP para HTTPS
    RewriteCond %{HTTPS} off
    RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

    # Não fazer rewrite de arquivos e diretórios existentes
    RewriteCond %{REQUEST_FILENAME} !-f
    RewriteCond %{REQUEST_FILENAME} !-d

    # Redirecionar todas as requisições para index.html (SPA)
    RewriteRule . /index.html [L]
</IfModule>

# Habilitar compressão GZIP
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/plain text/html text/xml text/css
    AddOutputFilterByType DEFLATE application/xml application/xhtml+xml application/rss+xml
    AddOutputFilterByType DEFLATE application/javascript application/x-javascript application/json
</IfModule>

# Cache de arquivos estáticos
<IfModule mod_expires.c>
    ExpiresActive On
    ExpiresByType image/jpg "access plus 1 year"
    ExpiresByType image/jpeg "access plus 1 year"
    ExpiresByType image/gif "access plus 1 year"
    ExpiresByType image/png "access plus 1 year"
    ExpiresByType image/svg+xml "access plus 1 year"
    ExpiresByType text/css "access plus 1 month"
    ExpiresByType application/javascript "access plus 1 month"
    ExpiresDefault "access plus 2 days"
</IfModule>

# Segurança adicional
<IfModule mod_headers.c>
    Header set X-Content-Type-Options "nosniff"
    Header set X-Frame-Options "SAMEORIGIN"
    Header set X-XSS-Protection "1; mode=block"
</IfModule>
```

---

## 🔐 Passo 4: Configurar SSL (HTTPS)

### Opção A: Let's Encrypt (Gratuito)

1. Vá em **Segurança** → **SSL/TLS**
2. Clique em **Manage AutoSSL**
3. Ative para seu domínio
4. Aguarde alguns minutos para o certificado ser emitido

### Opção B: SSL Manual

1. No cPanel, vá em **Segurança** → **SSL/TLS**
2. Clique em **Manage SSL Sites**
3. Selecione seu domínio
4. Cole seu certificado SSL
5. Salve as alterações

---

## 🧪 Passo 5: Testar a Instalação

1. Acesse seu domínio: `https://seudominio.com`
2. Você deve ver a landing page do OmniFlow
3. Tente fazer login ou criar conta

### Checklist de Teste:

- [ ] Landing page carrega
- [ ] Página de login funciona
- [ ] Registro de novo usuário funciona
- [ ] Dashboard aparece após login
- [ ] Navegação entre páginas funciona
- [ ] Imagens e assets carregam
- [ ] Console do navegador sem erros críticos

---

## 🚨 Troubleshooting

### Erro 500 - Internal Server Error

**Causa**: Problema no .htaccess ou permissões

**Solução**: Verifique permissões (Arquivos: 644, Pastas: 755)

### Página em branco

**Causa**: Caminho base incorreto

**Solução**: Verifique `RewriteBase /` no .htaccess

### CSS e JS não carregam

**Solução**: 
1. Verifique se fez o build com Node.js 20+
2. Confirme que todos os arquivos da pasta `dist` foram enviados
3. Limpe o cache do navegador

### Erro ao conectar com Supabase

**Causa**: Variáveis de ambiente não configuradas

**Solução**: Configure `.env` ANTES de rodar `npm run build`.

---

## 🔄 Atualizações Futuras

```bash
# No seu computador local
git pull origin main
npm install
npm run build

# Faça upload dos arquivos de dist/ para public_html/
```

---

## 💝 Apoie o Projeto

```
┌────────────────────────────────────────────────────────────────┐
│   🔑 PIX: 046.469.472-85 (CPF)                                 │
│   Sua doação ajuda a manter este projeto open source!          │
└────────────────────────────────────────────────────────────────┘
```

---

**© 2024-2026 OmniFlow v8.3.0**
