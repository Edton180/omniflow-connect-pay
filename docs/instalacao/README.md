# Guia de instalação

OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.

Nunca instalou um sistema? Sem problema: os guias explicam cada clique, e os comandos são só copiar e colar.

| | Guia | Para quem |
|---|---|---|
| 1️⃣ | [Antes de começar](antes-de-comecar.md) | Todos: o que você precisa e como baixar o sistema |
| 🖥️ | [Instalar na VPS](vps.md) | Servidor próprio com Ubuntu ou Debian (Contabo, Hostinger VPS, DigitalOcean, Vultr, AWS...). **Recomendado**: inclui o WhatsApp pela Evolution Go |
| 🌐 | [Instalar no cPanel](cpanel.md) | Hospedagem compartilhada (Hostinger, HostGator, KingHost, Locaweb...) |
| 💻 | [Instalar no computador](computador.md) | Usar ou testar no Windows, Linux ou macOS (localhost) |

## Qual escolher?

- **Vai atender pelo WhatsApp com a Evolution Go?** Use uma [VPS](vps.md). Um comando instala tudo:
  sistema, banco, Evolution Go, HTTPS, fila e tarefas agendadas.
- **Já tem hospedagem com cPanel?** Use o [cPanel](cpanel.md). Funcionam todos os módulos e os canais
  WhatsApp Cloud API (oficial), Instagram, Facebook, Telegram, e-mail e webchat. A Evolution Go precisa de
  Docker e fica num servidor separado (informe o endereço dela no instalador ou depois).
- **Só quer conhecer o sistema?** Instale no [computador](computador.md).

## Auto instaladores

| Arquivo | O que faz |
|---|---|
| [`instalar.sh`](../../instalar.sh) | `sudo bash instalar.sh` instala numa VPS (modo **docker**, padrão, ou **vps** com Nginx); `sudo bash instalar.sh --atualizar` atualiza; `bash instalar.sh --local` prepara o computador (Linux/macOS) e abre o instalador no navegador; `bash instalar.sh --cpanel`, no Terminal do cPanel, cria o banco pela UAPI e acerta permissões, `.htaccess` e cron. Todos podem ser repetidos com segurança. |
| [`instalar-windows.bat`](../../instalar-windows.bat) | Dois cliques no Windows (Laragon ou XAMPP): confere o PHP e abre o instalador no navegador. |
| [`docs/ferramentas/empacotar.sh`](../ferramentas/empacotar.sh) | Gera o `omniflow.zip` pronto (bibliotecas e interface compiladas). O GitHub também gera, veja [Antes de começar](antes-de-comecar.md#2-baixar-o-sistema). |

No cPanel e no computador, o **instalador do navegador** termina o trabalho: confere os requisitos, pede
os dados do banco e do super administrador e cria as tabelas.

![Instalador](../screenshots/00-instalador.png)

Depois de instalado, veja o [manual do sistema](../manual/README.md), tela por tela.
