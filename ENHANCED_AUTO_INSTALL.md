# 🚀 OmniFlow - Auto Instalador v9.6.0

Script de instalação automatizada para múltiplas plataformas.

---

> ⚠️ **AVISO IMPORTANTE - SEM SUPORTE TÉCNICO**
> 
> Este projeto é fornecido "como está", sem garantias. **NÃO oferecemos suporte** para instalação, configuração ou correção de bugs.

---

## 💝 Apoie o Projeto

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 046.469.472-85 (CPF)                    │
│  Qualquer valor ajuda a manter o projeto vivo!  │
└──────────────────────────────────────────────────┘
```

---

## 📥 Instalação Rápida

### Linux (Ubuntu/Debian/CentOS)

```bash
# Download e execução (RECOMENDADO)
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
```

### Windows (PowerShell)

```powershell
# Download e execução
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/install-windows.ps1" -OutFile "install-windows.ps1"
PowerShell -ExecutionPolicy Bypass -File install-windows.ps1
```

---

## 🎯 Opções de Instalação (Menu com 8 opções)

| Opção | Modo | Descrição |
|-------|------|-----------|
| **1** | VPS/Cloud | Instalação completa com Docker, Nginx, PM2, SSL |
| **2** | Docker Compose | Apenas containers Docker |
| **3** | Localhost | Desenvolvimento local (Linux/macOS) |
| **4** | cPanel | Instruções para hospedagem compartilhada |
| **5** | VirtualBox | Instalação em máquina virtual |
| **6** | Portainer | Apenas Docker + Portainer (gerenciamento) |
| **7** | Diagnóstico | Verificar problemas do sistema |
| **0** | Sair | Encerrar instalador |

---

## 📋 Dependências por Modo

| Modo | Git | Node.js 20 | npm | Docker | Compose | Nginx | PM2 | Certbot |
|------|-----|------------|-----|--------|---------|-------|-----|---------|
| VPS | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Portainer | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Docker | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Localhost | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Windows | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| VirtualBox | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## 🎛️ Argumentos CLI

```bash
--mode [vps|portainer|docker|cpanel|localhost|virtualbox|diagnose]
--domain DOMAIN          # Domínio para configuração
--email EMAIL            # Email para SSL Let's Encrypt
--ssl                    # Instalar certificado SSL
--portainer              # Incluir Portainer
--repo URL               # URL do repositório Git
--help                   # Mostrar ajuda
```

**Exemplos:**
```bash
# VPS completo com SSL
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl

# Localhost
sudo bash auto-install.sh --mode localhost

# Diagnóstico
sudo bash auto-install.sh --mode diagnose
```

---

## 🔧 Comandos de Manutenção (Após instalação)

```bash
omniflow-update      # Atualizar aplicação
omniflow-backup      # Criar backup
omniflow-health      # Verificar saúde do sistema
omniflow-diagnose    # Diagnosticar problemas
```

---

## 📚 Documentação

- [INSTALLATION.md](./INSTALLATION.md) - Guia completo
- [DEPLOY.md](./DEPLOY.md) - Deploy em produção
- [QUICK_START.md](./QUICK_START.md) - Início rápido
- [MANUAL_INSTALL_CPANEL.md](./MANUAL_INSTALL_CPANEL.md) - cPanel
- [MANUAL_INSTALL_VIRTUALBOX.md](./MANUAL_INSTALL_VIRTUALBOX.md) - VirtualBox
- [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) - Solução de problemas

---

**© 2024-2026 OmniFlow v9.6.0**
