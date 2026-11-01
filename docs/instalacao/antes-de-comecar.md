# 1️⃣ Antes de começar

[← Guia de instalação](README.md)

## 1. O que você precisa

| Item | VPS | Computador | cPanel |
|---|---|---|---|
| **Sistema** | Ubuntu 22.04/24.04 ou Debian 12 (64 bits) | Windows 10/11, Linux ou macOS | Hospedagem com PHP 8.3+ e Terminal (recomendado) |
| **Memória** | 2 GB (1 GB funciona: o instalador cria memória de troca) | 4 GB com o Docker | — |
| **Disco** | 20 GB livres | 10 GB livres com o Docker | 1 GB |
| **Domínio** | Recomendado (ex.: `atendimento.suaempresa.com.br`) | Não precisa | Sim |
| **Banco de dados** | O instalador cria | O instalador cria | O instalador cria pela UAPI (ou você, no painel) |
| **Token do GitHub** | Se o repositório for privado | Se o repositório for privado | Se o repositório for privado |

O PHP 8.3 ou mais novo precisa das extensões `pdo_mysql`, `mbstring`, `openssl`, `tokenizer`, `xml`,
`ctype`, `json`, `fileinfo`, `gd`, `zip`, `curl`, `dom` e `zlib`. Na VPS e no Docker o instalador põe
tudo; no computador sem Docker e no cPanel ele confere e diz o que falta.

> **Dica:** domínio com HTTPS é obrigatório para receber as mensagens do WhatsApp oficial (Meta),
> Instagram, Facebook e as confirmações dos meios de pagamento. Para testar no computador não precisa.

## 2. Baixar o sistema

Na **VPS** e no **computador com Linux/macOS** não é preciso baixar nada antes: o `instalar.sh` baixa
o sistema sozinho (passo a passo em cada guia). Baixe só o arquivo do instalador:

```bash
read -rsp "Cole o token do GitHub e aperte Enter: " GITHUB_TOKEN; echo; export GITHUB_TOKEN
curl -fsSL -H "Authorization: token $GITHUB_TOKEN" -o instalar.sh \
  https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/instalar.sh
```

O primeiro comando pede o token ([item 3](#3-token-do-github-repositório-privado)): cole o seu, **não
digite `SEU_TOKEN`**. Sem token válido o GitHub responde `404`. Prefere não usar token? Entre no GitHub
pelo navegador e baixe o **`omniflow.zip`** em **Releases** (tabela abaixo); ele roda do mesmo jeito.

No **Windows** e no **cPanel** baixe o sistema inteiro:

| Pacote | Quando usar | Onde encontrar |
|---|---|---|
| **`omniflow.zip`** (pronto) | cPanel e Windows opção 2: já traz as bibliotecas (`vendor/`) e a interface compilada (`public/build/`) | GitHub › aba **Releases** › versão mais nova. Ou gere na hora: aba **Actions** › **Pacote para instalação** › **Run workflow**; quando terminar (uns 3 minutos), abra a execução e baixe **omniflow** em *Artifacts* |
| Código do repositório | Windows opção 1 (Docker Desktop): o Docker compila tudo | GitHub › botão verde **Code** › **Download ZIP**, ou `git clone` |

## 3. Token do GitHub (repositório privado)

O GitHub não aceita a senha da conta para baixar um repositório privado. Crie um token só de leitura:

1. Entre no GitHub com a conta que tem acesso ao repositório.
2. Clique na sua foto (canto de cima) › **Settings** › no fim do menu da esquerda, **Developer settings**.
3. **Personal access tokens** › **Fine-grained tokens** › **Generate new token**.
4. **Token name:** `OmniFlow instalação`. **Expiration:** o prazo que preferir (anote para renovar).
5. **Repository access:** *Only select repositories* › escolha `omniflow-connect-pay`.
6. **Permissions** › **Repository permissions** › **Contents:** *Read-only*. Deixe o resto como está.
7. **Generate token** e copie o código (começa com `github_pat_`). Ele só aparece uma vez.

Use esse token no comando do passo 2 e quando o instalador pedir. Na VPS ele fica guardado no `.env`
(`OMNIFLOW_UPDATE_TOKEN`, que só o sistema lê) para as atualizações funcionarem sem pedir de novo. Se
o token vencer, gere outro e troque essa linha.

## 4. Glossário rápido

| Termo | O que é |
|---|---|
| **VPS** | Um servidor seu na internet, alugado por mês (Contabo, Hostinger VPS, DigitalOcean, Vultr, Hetzner, AWS Lightsail, Oracle Cloud...). |
| **SSH** | O jeito de "entrar" na VPS pelo terminal do seu computador para colar comandos. |
| **Registro A (DNS)** | A configuração no site onde você comprou o domínio que diz "este endereço fica neste IP". |
| **Docker** | Programa que roda o sistema em "caixas" isoladas (contêineres), com tudo o que ele precisa dentro. |
| **Evolution Go** | A API de WhatsApp por QR Code que vem junto com o OmniFlow. Exige licença da Evolution Foundation (grátis para começar), ativada pelo painel. |
| **Cron** | O agendador do servidor: roda a fila de envios, a leitura de e-mails, as cobranças e o backup diário. |

Próximo passo: [VPS](vps.md) · [Docker no computador](docker.md) · [Windows](windows.md) ·
[Computador sem Docker](computador.md) · [cPanel](cpanel.md)

> O uso do sistema depende de autorização do titular, conforme o arquivo [LICENSE](../../LICENSE).
