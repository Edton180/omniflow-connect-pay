# API WhatsApp BOB no OmniFlow

A [API WhatsApp BOB](https://github.com/Edton180/API-Whatsapp-BOB-) é a API de WhatsApp livre criada por
Edton Braz, escrita em Go e baseada na [Evolution Go](https://github.com/evolution-foundation/evolution-go)
(Evolution Foundation, Apache 2.0 com condições). No OmniFlow ela é um canal próprio, com menu próprio, e roda
ao lado da Evolution Go sem mexer nos números que já estão conectados.

> Aviso exigido pela licença da Evolution Go: a BOB é baseada na Evolution Go e não é afiliada à Evolution
> Foundation. O aviso aparece para o super admin em **Sistema › API WhatsApp BOB**.

## Instalar

No servidor (VPS ou instalação Docker), na pasta do OmniFlow:

```bash
sudo bash scripts/whatsapp-bob.sh instalar
```

O script:

1. cria `infra/whatsapp-bob/.env` com chave e senha aleatórias;
2. compila a BOB direto do repositório oficial dela (último commit do ramo `main`), com cache de compilação;
3. sobe a API na porta `4100` (só no `127.0.0.1`) e o PostgreSQL dela, com dados em `/var/lib/omniflow/whatsapp-bob`;
4. grava no `.env` do OmniFlow `WHATSAPP_BOB_ENABLED`, `WHATSAPP_BOB_URL` e `WHATSAPP_BOB_API_KEY`.

Depois, em **Sistema › API WhatsApp BOB**, clique em **Ativar licença** (licença gratuita da Evolution Go, que o
motor exige) e crie o canal em **Canais › Novo canal › WhatsApp (API WhatsApp BOB)**. Leia o QR Code ou use o
código de pareamento, como na Evolution Go.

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

### E as atualizações da Evolution Go?

Elas chegam pela própria BOB: o repositório da BOB tem um workflow diário que aplica só as mudanças novas da
Evolution Go oficial e abre um pull request ([docs/sincronizacao.md](https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/docs/sincronizacao.md)).
Depois do merge, o botão **Atualizar** do OmniFlow já mostra o commit novo.

## Comandos

| Ação | Comando |
| --- | --- |
| Status e licença | `bash scripts/whatsapp-bob.sh status` |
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

A BOB tem a mesma API da Evolution Go. O canal `whatsapp_bob` usa o mesmo serviço do OmniFlow
(`App\Services\WhatsappBob\WhatsappBobService`, que estende o da Evolution Go) com outra configuração
(`config/whatsapp-bob.php`) e outro webhook (`/api/webhooks/whatsapp-bob/{canal}/{segredo}`). Mensagens,
mídia, figurinhas, botões, listas, enquetes, contatos e reações funcionam igual.
