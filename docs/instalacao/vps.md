# 🖥️ Instalar na VPS (recomendado)

[← Guia de instalação](README.md)

Um comando instala tudo: OmniFlow (sistema e interface), MySQL, fila de envios, tarefas agendadas,
**Evolution Go** (WhatsApp) com PostgreSQL, HTTPS automático (Let's Encrypt) e o super administrador.

## Passo 1: contratar e apontar o domínio

1. Contrate uma VPS com **Ubuntu 22.04/24.04 ou Debian 12**, 2 GB de memória ou mais.
2. No painel do seu domínio, crie um registro **A** apontando `atendimento.suaempresa.com.br` para o IP
   da VPS. Opcional: outro registro **A** para a Evolution Go (`evo.suaempresa.com.br`).

## Passo 2: entrar na VPS e baixar o sistema

No Windows use o PowerShell; no Linux e no macOS, o Terminal:

```bash
ssh root@IP_DA_VPS
apt-get update && apt-get install -y git
git clone https://github.com/Edton180/omniflow-connect-pay.git /opt/omniflow
cd /opt/omniflow
```

(Também dá para enviar o `omniflow.zip` por SFTP e descompactar em `/opt/omniflow`.)

## Passo 3: rodar o instalador

```bash
sudo bash instalar.sh --dominio atendimento.suaempresa.com.br --email voce@suaempresa.com.br
```

Sem opções, ele pergunta o que precisar. Ao final mostra o endereço, o e-mail e a senha do super
administrador (guarde a senha) e onde ficam as chaves.

| Opção | Para que serve |
|---|---|
| `--modo docker` | Padrão: tudo em contêineres, isolado e fácil de atualizar |
| `--modo vps` | Sistema direto no servidor (PHP 8.5 + Nginx + MySQL); a Evolution Go sobe em Docker ao lado |
| `--senha SENHA` | Define a senha do super administrador (senão, é gerada) |
| `--evolution-email EMAIL` | E-mail da licença da Evolution Go, para reativar sozinha |
| `--sem-evolution-go` | (modo vps) Não instala a Evolution Go |
| `-y` | Não pergunta nada |

## Passo 4: ativar a Evolution Go

Entre no sistema, abra **Evolution Go** no menu e clique em **Ativar licença**. Depois disso o
instalador cria a instância padrão e o webhook sozinho; conecte o WhatsApp em **Canais** lendo o QR Code
ou com o código de pareamento.

## Domínio depois da instalação

Instalou sem domínio? Em **Domínios e SSL** informe o domínio do sistema e o da Evolution Go: o servidor
configura o proxy, emite os certificados e atualiza os webhooks em até 1 minuto.

## Atualizar

```bash
cd /opt/omniflow && sudo bash instalar.sh --atualizar
```

Faz backup do banco, baixa o código novo (`git pull`), reconstrói e reaplica tudo, mantendo senhas,
chaves, arquivos e dados.

## Manutenção

| Comando | O que faz |
|---|---|
| `bash scripts/evolution-go.sh status` | Saúde da Evolution Go, licença e canais |
| `bash scripts/evolution-go.sh logs` | Últimos registros da Evolution Go |
| `bash scripts/evolution-go.sh update` | Atualiza a Evolution Go |
| `docker compose exec omniflow php artisan omniflow:backup --arquivos` | Backup agora (modo docker) |
| `docker compose logs -f omniflow` | Registros do sistema (modo docker) |

Backups automáticos: banco todo dia às 2h e arquivos aos domingos, em **Backup/Restore** (baixe cópias
com frequência).

## Problemas comuns

- **O certificado não saiu:** confira se o registro A já aponta para a VPS (**Domínios e SSL › Verificar
  DNS e SSL**) e se as portas 80 e 443 estão liberadas no firewall do provedor.
- **Porta 80 ocupada:** outro servidor web (Apache, Nginx) está rodando. Pare-o ou use `--porta 8080`.
- **Evolution Go "aguardando licença":** ative em **Evolution Go › Ativar licença**. O servidor precisa
  acessar a internet.
