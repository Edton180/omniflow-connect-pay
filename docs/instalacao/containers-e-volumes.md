# Contêineres, volumes e backup

## Contêineres (modo Docker)

| Contêiner | Serviço | Essencial? |
|---|---|---|
| `omniflow-mysql` | Banco do OmniFlow | Sim |
| `omniflow-app` | Sistema (web) | Sim |
| `omniflow-worker` / `omniflow-scheduler` | Fila e tarefas agendadas | Sim |
| `omniflow-caddy` | HTTPS (perfil `https`) | Quando há domínio |
| `omniflow-evolution-go` + `-postgres` | WhatsApp (Evolution Go) | Opcional |
| `omniflow-whatsapp-bob` + `omniflow-whatsapp-bob-postgres` | API WhatsApp BOB | Opcional |

Ordem de subida: MySQL → senha sincronizada → PostgreSQL → senha sincronizada → Evolution Go → OmniFlow →
fila, agendador e Caddy. Uma parte opcional que falhar vira ALERTA e a plataforma sobe sem ela.

## Volumes e pastas de dados

| Dado | Modo Docker em computador | VPS |
|---|---|---|
| Banco do OmniFlow | volume `omniflow_omniflow-mysql` | volume `omniflow_omniflow-mysql` (modo docker) ou MariaDB do servidor (modo vps) |
| Arquivos enviados | volume `omniflow_omniflow-storage` | idem / `storage/app` |
| Evolution Go (banco, sessões) | volumes `omniflow_evolution-go-*` | `/var/lib/omniflow/evolution-go/` |
| BOB | volumes `whatsapp-bob-*` | `/var/lib/omniflow/whatsapp-bob/` |

Nenhuma atualização, recuperação ou reinstalação apaga esses dados. Só a [desinstalação](desinstalacao.md)
nível 4 ou 5, com confirmação escrita.

## Backup e restauração

- Pelo sistema: Super Admin › **Backup/Restore** (gerar, baixar, enviar e restaurar).
- Pelo terminal: `php artisan omniflow:backup` (no Docker: `docker exec -u www-data omniflow-app php artisan omniflow:backup`).
- Evolution Go: `bash scripts/evolution-go.sh backup` e `bash scripts/evolution-go.sh restore ARQUIVO`.
- O instalador faz backup do banco antes de toda atualização e guarda cópias dos `.env` em
  `storage/app/backups/instalador/` (as 20 últimas).
