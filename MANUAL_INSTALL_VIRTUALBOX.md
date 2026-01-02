# 🖥️ Guia de Instalação - VirtualBox v8.3.0

Guia completo para instalar o OmniFlow em uma máquina virtual VirtualBox.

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

## 📋 Pré-requisitos

- VirtualBox 6.0+ instalado
- 8GB RAM disponível para a VM (mínimo 4GB)
- 50GB de espaço em disco
- Imagem ISO do Ubuntu 22.04 LTS

---

## 🔧 Passo 1: Criar a Máquina Virtual

### 1.1 Configurações recomendadas:
- **Nome**: OmniFlow
- **Tipo**: Linux
- **Versão**: Ubuntu (64-bit)
- **Memória**: 8192 MB (8GB)
- **Disco**: 50GB VDI dinâmico

### 1.2 Configurações de Rede

- **Adaptador 1**: Bridge Adapter (para acesso externo) ou NAT com Port Forwarding

**Port Forwarding (se usar NAT):**

| Nome | Protocolo | Porta Host | Porta Convidado |
|------|-----------|------------|-----------------|
| HTTP | TCP | 8080 | 80 |
| HTTPS | TCP | 8443 | 443 |
| SSH | TCP | 2222 | 22 |

### 1.3 Outras Configurações

- **Sistema** → **Processador**: 2 CPUs
- **Sistema** → **Aceleração**: Habilitar VT-x/AMD-V
- **Display** → **Memória de Vídeo**: 128 MB

---

## 💿 Passo 2: Instalar Ubuntu

1. Inicie a VM e selecione a ISO do Ubuntu 22.04
2. Siga o instalador (criar usuário: `omniflow`)
3. Após instalação, reinicie e remova a ISO

---

## 🚀 Passo 3: Instalação Automática

```bash
# Atualize o sistema
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget

# Execute o instalador automático
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Escolha a opção 6: VirtualBox
```

O instalador irá:
- ✅ Instalar Docker e Docker Compose
- ✅ Instalar Node.js 20 LTS
- ✅ Instalar PM2
- ✅ Clonar o repositório
- ✅ Configurar Nginx
- ✅ Configurar firewall
- ✅ Criar backups automáticos

---

## 🌐 Passo 4: Acessar o Sistema

### Se usou Bridge Adapter:
```bash
ip addr show
# Acesse: http://IP_DA_VM
```

### Se usou NAT com Port Forwarding:
```
http://localhost:8080
```

---

## 🔧 Comandos de Manutenção

```bash
omniflow-update      # Atualizar
omniflow-backup      # Backup
omniflow-health      # Verificar saúde
omniflow-diagnose    # Diagnosticar
```

---

## 📚 Documentação

- [INSTALLATION.md](./INSTALLATION.md) - Guia completo
- [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) - Solução de problemas

---

**© 2024-2026 OmniFlow v8.3.0**
