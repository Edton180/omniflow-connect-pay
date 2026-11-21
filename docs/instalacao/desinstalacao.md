# Desinstalação

```bash
sudo bash /opt/omniflow/instalar.sh --desinstalar             # menu
sudo bash /opt/omniflow/instalar.sh --desinstalar --nivel 1 -y
sudo bash /opt/omniflow/instalar.sh --desinstalar --nivel 4 --simular   # só mostra o que sairia
```

Antes de fazer qualquer coisa, aparece o plano: o que será removido e o que fica.

| Nível | Nome | Remove | Fica |
|---|---|---|---|
| 1 | `conteineres` | Contêineres do OmniFlow, Evolution Go e BOB | Bancos, volumes, imagens, arquivos, `.env` |
| 2 | `imagens` | + imagens `omniflow/*` (e `evoapicloud/evolution-go` se nenhum contêiner a usar) | Imagens públicas (mysql, postgres, caddy) |
| 3 | `arquivos` | + cron, serviço da fila, sites do Nginx e a pasta do sistema | Bancos e volumes de dados |
| 4 | `dados` | + **bancos e volumes de dados** (MySQL, PostgreSQL, sessões do WhatsApp) | A cópia de segurança |
| 5 | `completa` | + rede `omniflow` (só se vazia), arquivo de credenciais, registros em `/var/log` | A cópia (sai só com `--apagar-copia`) |

Garantias:

- Só mexe no que tem o rótulo dos projetos `omniflow`, `omniflow-evolution-go` e `omniflow-whatsapp-bob`.
  Imagens, redes e volumes de outros projetos do Docker nunca são tocados.
- A partir do nível 3, antes de remover, copia `.env`, credenciais, backups (e uploads no modo `vps`) para
  `omniflow-copia-de-seguranca-DATA` ao lado da pasta (como root: em `/root`).
- Níveis 4 e 5: backup do banco antes (se falhar, a desinstalação para) e confirmação escrita
  `APAGAR DADOS`. Sem perguntas, exige `-y --confirmar-apagar-dados`. `--sem-backup` pula o backup.

Para voltar depois do nível 1: `sudo bash /opt/omniflow/instalar.sh` (os mesmos dados reaparecem).
