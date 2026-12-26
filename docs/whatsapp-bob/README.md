# API WhatsApp BOB no OmniFlow

A [API WhatsApp BOB](https://github.com/Edton180/API-Whatsapp-BOB-) é a API de WhatsApp livre criada por
Edton Braz, escrita em Go, com motor próprio sobre a biblioteca [whatsmeow](https://github.com/tulir/whatsmeow)
e painel web próprio (sem chave de ativação; veja [Licença](#licença)). No OmniFlow ela é um canal próprio, com menu
próprio, e roda ao lado da Evolution Go sem mexer nos números que já estão conectados.

| Sistema › API WhatsApp BOB | Canais › Conectar |
| --- | --- |
| ![API WhatsApp BOB no super admin](../screenshots/barra-lateral/whatsapp-bob.png) | ![Conectar um número pela BOB](../screenshots/barra-lateral/whatsapp-bob-conectar.png) |

## Instalar

Desde a 12.15.1 o `instalar.sh` já instala a BOB junto com o OmniFlow (use `--sem-bob` para pular). Para instalar
depois, no servidor (VPS ou instalação Docker), na pasta do OmniFlow:

```bash
sudo bash scripts/whatsapp-bob.sh instalar
```

O script:

1. cria `infra/whatsapp-bob/.env` com chave e senha aleatórias;
2. compila a BOB direto do repositório oficial dela (último commit do ramo `main`), com cache de compilação;
3. sobe a API na porta `4100` (só no `127.0.0.1`) e o PostgreSQL dela, com dados em `/var/lib/omniflow/whatsapp-bob`;
4. grava no `.env` do OmniFlow `WHATSAPP_BOB_ENABLED`, `WHATSAPP_BOB_URL` e `WHATSAPP_BOB_API_KEY` e, no Docker,
   recria os contêineres do OmniFlow para lerem a configuração nova;
5. mostra a **chave de acesso** (`GLOBAL_API_KEY`) para entrar no painel da BOB.

A chave aparece de novo a qualquer momento com `sudo bash scripts/whatsapp-bob.sh chave`, e no OmniFlow em
**Super Admin › API WhatsApp BOB** (só o super admin vê, com botões de mostrar e copiar). Se o painel mostrar a
BOB "Fora do ar" depois de instalar, rode `sudo bash scripts/whatsapp-bob.sh ligar`.

Depois, crie o canal em **Canais › Novo canal › WhatsApp (API WhatsApp BOB)** e leia o QR Code ou use o código
de pareamento. Não há chave de ativação.

## Painel da BOB

A BOB tem painel próprio em `http://SEU-SERVIDOR:4100/painel/` (ou no endereço público em
`WHATSAPP_BOB_PUBLIC_URL`). Em **Sistema › API WhatsApp BOB**, o botão **Abrir painel da BOB** leva até ele.
Entre com a chave de acesso (`GLOBAL_API_KEY`), mostrada nessa tela e no fim da instalação. Lá ficam as instâncias, o QR Code, os webhooks, as
integrações (Chatwoot, Typebot, N8N), o registro de cada número e os eventos ao vivo.

Hospedagem compartilhada (cPanel) não roda Docker. Nela, escolha **Meu servidor da API WhatsApp BOB** ao criar o
canal e informe a URL e a `GLOBAL_API_KEY` de uma BOB instalada em outro servidor.

## Atualizar

Pelo painel: **Sistema › API WhatsApp BOB › Atualizar agora** (ou **Sistema › Atualização**). O botão só fica
ativo quando o repositório da BOB tem commit novo, e a tela lista os commits que vão entrar.

Pelo terminal:

```bash
sudo bash scripts/whatsapp-bob.sh atualizar
```

A atualização faz backup do banco e das sessões, recompila só o que mudou e troca só o contêiner da BOB. Se a
versão nova não responder em `/server/ok`, a anterior volta sozinha. Sessões e banco ficam em pastas do
servidor, então os números continuam conectados.

Ao atualizar uma BOB 1.x para a 2.x, as instâncias e as sessões são lidas das mesmas tabelas: os números
continuam conectados ([detalhes](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/atualizacao.md)).

## O que a BOB traz (versão 2.3)

- **Grupos**: quem pode enviar e editar, aprovação de entrada, pedidos pendentes, ver convite sem entrar,
  mensagens temporárias e apagar foto.
- **Comunidades** e **canais** (newsletters): criar, ligar grupos, seguir, silenciar e ler mensagens.
- **Envio**: vídeo redondo (`type: ptv`) e áudio como arquivo comum (`type: audio-file`).
- **Rotas no padrão v2** (`/message/sendText/{instância}`, `/group/fetchAllGroups/{instância}`...), para ligar
  n8n, CRMs e chatbots feitos nesse formato direto na BOB ([lista completa](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/padrao-v2.md)).
- **Histórico** (2.2): mensagens, conversas, status de entrega e votos de enquete decifrados, consultáveis em
  `/chat/messages`, `/chat/findMessages/{instância}` e afins. O OmniFlow guarda as conversas no próprio banco;
  na BOB o histórico fica por 30 dias (`WHATSAPP_BOB_STORE_MESSAGES_DAYS` no `infra/whatsapp-bob/.env`).
- **Webhook no padrão v2** (2.3): um endereço por evento (`URL/messages-upsert`, `URL/connection-update`...) e
  mídia em base64 ligada ou desligada por instância. O OmniFlow usa o webhook único de sempre, então nada
  muda para ele.
- **Conexão mais estável** (2.3): quando o WhatsApp recusa a versão (erro 405), a BOB busca a versão atual do
  WhatsApp Web e reconecta sozinha, e a versão é conferida a cada 6 horas. Instâncias que parecem conectadas
  mas não recebem nada há 6 horas são reconectadas (`WHATSAPP_BOB_RECONNECT_IDLE_HOURS`, 0 desliga). Um QR
  que falhou é descartado antes de gerar outro, então o botão **Conectar** sempre mostra um QR novo.

O OmniFlow continua usando as rotas nativas da BOB, que não mudaram (as 30 que ele chama foram conferidas na
2.3.0). A lista completa de rotas fica em `http://SEU-SERVIDOR:4100/swagger/index.html`.

## Chamadas de voz e vídeo (BOB 2.4)

Os atendentes atendem e fazem ligações de voz e vídeo do WhatsApp pelo navegador, sem celular na mão.

- **Ligar**: Canais › API WhatsApp BOB › **Conectar** › **Chamadas de voz e vídeo** (só administradores). A BOB
  reconecta o número com a mesma sessão, sem ler o QR Code de novo, e o webhook do canal passa a receber os
  eventos de chamada.
- **Tocar para todos**: a chamada recebida toca no navegador de todos os atendentes da empresa (aviso na tela e
  toque). O primeiro que clicar em **Atender** leva; os outros veem a chamada sumir.
- **Durante a chamada**: tempo, microfone, câmera (numa chamada de voz, pede ao contato para passar a vídeo),
  **Transferir** para outro atendente (ele aceita no navegador dele, sem derrubar o contato) e **Desligar**.
  A janela fica aberta em qualquer tela do sistema e pode ser minimizada.
- **Ligar para o contato**: botões de voz e vídeo no topo do atendimento, ou a página **Chamadas** (discador e
  histórico com perdidas, atendidas e recusadas).
- **Na conversa**: cada chamada vira uma linha no atendimento ("📞 Chamada de voz recebida · 03:12 · Ana").
  Uma chamada perdida sem atendimento aberto cria um, para a equipe retornar.

| | |
|---|---|
| ![Chamada tocando para os atendentes](../screenshots/barra-lateral/chamada-tocando.png) | ![Chamada em andamento](../screenshots/barra-lateral/chamada-em-andamento.png) |
| ![A chamada na conversa](../screenshots/barra-lateral/chamada-na-conversa.png) | ![Histórico de chamadas](../screenshots/barra-lateral/chamadas.png) |
| ![Ligar as chamadas no canal](../screenshots/barra-lateral/whatsapp-bob-chamadas.png) | |

Nos prints, os eventos de chamada entraram pelo webhook real do canal e a BOB 2.4.0 estava rodando; como este
ambiente não alcança o WhatsApp, o vídeo é a câmera de teste do navegador e o lado do contato foi um segundo
navegador local.

O áudio e o vídeo passam pela BOB em tempo real. O OmniFlow guarda o registro (número, voz ou vídeo, quem atendeu,
horários e duração) na tabela `calls`, separado por empresa. O áudio só é gravado com **Gravar as ligações** ligado
no canal (BOB 2.11.0 ou mais nova): a BOB grava um WAV estéreo (cliente à esquerda, atendente à direita), o OmniFlow
copia para o armazenamento de mídia, apaga a cópia da BOB e, com **Transcrever as ligações gravadas**, transcreve cada
lado com a chave de IA da empresa. O vídeo nunca é gravado.

**Menu de voz** (BOB 2.12.0 ou mais nova): com um menu escolhido no canal, o OmniFlow manda a saudação pelo
`POST /call/play` assim que a ligação toca; a BOB atende e toca o áudio, e a ligação continua livre para o primeiro
atendente. Passado o tempo de espera (precisa da fila com worker; sem fila a BOB desliga depois de 10 min), fora do
horário do canal ou sem atendente on-line, o OmniFlow toca o indisponível com `"hangup": true` (ou recusa, sem áudio)
e, quando a ligação termina sem atendente, manda a mensagem do menu na conversa.

### Rede

O navegador fala com a BOB por UDP. No `infra/whatsapp-bob/.env`:

| Variável | Padrão | Para que serve |
|---|---|---|
| `WHATSAPP_BOB_WEBRTC_PORT` | `40000` | Porta UDP das chamadas. Libere no firewall (`sudo ufw allow 40000/udp`) |
| `WHATSAPP_BOB_PUBLIC_IP` | o instalador preenche | IPs entregues ao navegador, separados por vírgula: o IP público do servidor e `127.0.0.1` (para quem atende na mesma máquina) |
| `WHATSAPP_BOB_ICE_SERVERS` | `stun:stun.l.google.com:19302` | STUN e TURN, separados por vírgula |
| `WHATSAPP_BOB_TURN_SECRET` | vazio | Segredo do coturn (`use-auth-secret`), para atendentes em redes que bloqueiam UDP |
| `WHATSAPP_BOB_TURN_TTL` | `600` | Validade, em segundos, da senha TURN temporária |

O segredo do TURN e a chave da BOB nunca chegam ao navegador dos atendentes: o OmniFlow pede à BOB uma senha TURN temporária
para cada atendente. Os navegadores só liberam microfone e câmera em **HTTPS**.

Detalhes do lado da BOB: [docs/chamadas.md](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/chamadas.md).

## Comandos

| Ação | Comando |
| --- | --- |
| Status, versão, painel e chave | `bash scripts/whatsapp-bob.sh status` |
| Chave de acesso do painel | `sudo bash scripts/whatsapp-bob.sh chave` |
| Ligar de novo ao OmniFlow | `sudo bash scripts/whatsapp-bob.sh ligar` |
| Logs | `bash scripts/whatsapp-bob.sh logs` |
| Backup | `sudo bash scripts/whatsapp-bob.sh backup` |
| Versão instalada e do repositório | `bash scripts/whatsapp-bob.sh versao` |
| Parar sem apagar dados | `sudo bash scripts/whatsapp-bob.sh desligar` |
| Criar o canal padrão | `php artisan whatsapp-bob:provision` |
| Reconectar instância | `php artisan whatsapp-bob:reconnect NOME` |

## Variáveis do `.env` do OmniFlow

| Variável | Padrão | Uso |
| --- | --- | --- |
| `WHATSAPP_BOB_ENABLED` | `false` | Liga o canal (o instalador grava `true`) |
| `WHATSAPP_BOB_URL` | `http://127.0.0.1:4100` | Endereço da API (Docker: `http://whatsapp-bob:4000`) |
| `WHATSAPP_BOB_API_KEY` | | `GLOBAL_API_KEY` da BOB |
| `WHATSAPP_BOB_WEBHOOK_BASE_URL` | o da Evolution Go | Endereço do OmniFlow visto pela BOB |
| `WHATSAPP_BOB_REPO` / `WHATSAPP_BOB_BRANCH` | `Edton180/API-Whatsapp-BOB-` / `main` | De onde vem a atualização |
| `WHATSAPP_BOB_AUTO_PROVISION` | `false` | Cria sozinho o canal padrão da BOB |

## Como funciona por dentro

As rotas da BOB têm o mesmo formato das da Evolution Go. Por isso o canal `whatsapp_bob` reaproveita o cliente
do OmniFlow (`App\Services\WhatsappBob\WhatsappBobService`, que estende o da Evolution Go) com outra configuração
(`config/whatsapp-bob.php`) e outro webhook (`/api/webhooks/whatsapp-bob/{canal}/{segredo}`). Mensagens,
mídia, figurinhas, botões, listas, enquetes, contatos e reações funcionam igual.

## Licença

A partir da versão 2.5.0 a API WhatsApp BOB usa a licença PolyForm Noncommercial 1.0.0:

- uso pessoal, estudo, testes e uso sem fins comerciais são gratuitos;
- uso comercial por empresas exige uma licença comercial, comprada com o autor (Edton Braz,
  [@Edton180](https://github.com/Edton180)). As regras estão em
  [LICENCA-COMERCIAL.md](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/LICENCA-COMERCIAL.md);
- não existe chave de ativação nem painel de licença: nada muda na instalação;
- as versões até a 2.4.2 continuam sob Apache 2.0.

Quem usa o OmniFlow com a BOB para atender clientes de uma empresa está em uso comercial e precisa da licença
comercial da BOB.

## Membros de grupos (BOB 2.5.0)

A BOB 2.5.0 trouxe rotas para listar os membros de um grupo, adicionar esses membros em outro grupo e enviar uma
mensagem no privado de cada membro, com pausas e limites para reduzir o risco de bloqueio do número. Elas são
usadas direto na API da BOB e estão descritas em
[docs/grupos.md](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/grupos.md). O OmniFlow ainda não
tem tela para elas.
