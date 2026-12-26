# Saúde do sistema, retenção dos dados e afinação do servidor

Menu **Servidor › Saúde do sistema** (só o super admin). O painel inicial do super admin também mostra um
atalho, que fica vermelho quando o guardião encontra um problema.

## O que a tela mostra

| Bloco | Conteúdo |
| --- | --- |
| Disco, memória, CPU e fila | Uso atual, espaço livre, carga por núcleo e envios pendentes ou com falha |
| Banco e arquivos | Tamanho do banco, as maiores tabelas e o espaço das mídias, logs e backups |
| Afinação para o hardware | Valores recomendados e aplicados de PHP, banco e fila, e o botão **Aplicar afinação** |
| Retenção dos dados | Prazos de cada tipo de dado, limites do guardião e o botão **Limpar agora** |

## Retenção dos dados

Cada prazo é em dias. **0 guarda para sempre**, e esse é o padrão das mídias e mensagens: nada é apagado
até você configurar um prazo.

| Dado | Padrão | O que acontece no prazo |
| --- | --- | --- |
| Mídias das conversas | 0 | O arquivo é apagado; a mensagem continua, com o aviso **Mídia expirada pela política de retenção** |
| Mensagens de atendimentos fechados | 0 | As mensagens (e as mídias delas) são apagadas. Atendimentos abertos nunca perdem mensagens |
| Registros de webhooks processados | 30 | Os registros com erro ficam, para reenvio |
| Falhas da fila | 15 | Envios que falharam e já foram registrados |

A limpeza roda todo dia às 03:30 (`php artisan data:prune`), em lotes de 1000 linhas, sem travar as tabelas.
Ela também apaga sessões de login vencidas, tokens de API revogados há mais de 30 dias e links de troca de
senha vencidos.

**Prazo por plano ou por empresa:** a configuração `retention_overrides` aceita
`{"plans": {"ID_DO_PLANO": {"media": 180}}, "tenants": {"ID_DA_EMPRESA": {"media": 0, "messages": 730}}}`. A
ordem é empresa, depois plano, depois o padrão do sistema.

## Guardião

`php artisan system:guardian` roda a cada 5 minutos:

- **Alerta** (padrão 80% do disco ou dos inodes): avisa na tela e apaga logs rotacionados com mais de 14 dias.
- **Emergência** (padrão 90%): apaga logs com mais de 3 dias, esvazia o `laravel.log` acima de 200 MB e roda
  a retenção com prazos curtos de registros (webhooks 7 dias, falhas 3 dias).
- **Conversas, contatos, canais e sessões do WhatsApp nunca são apagados pelo guardião.** Mídias e mensagens
  só saem pelos prazos que você configurou.
- **Upgrade da VPS:** se a memória, os núcleos ou o disco mudarem e **Reajustar sozinho** estiver ligado, o
  guardião pede a afinação nova ao servidor.

## Afinação para o hardware

A conta é a mesma na tela e no servidor:

| Item | Regra |
| --- | --- |
| Processos do PHP-FPM | 40% da memória, cerca de 60 MB por processo (de 5 a 200) |
| Cache do banco (`innodb_buffer_pool_size`) | 25% da memória (mínimo 128 MB) |
| Conexões do banco | 100 + 20 por núcleo (até 500) |
| Workers da fila | 1 por núcleo (até 8) |

O botão **Aplicar afinação** grava o pedido, e o agente do servidor (`scripts/atualizador.sh`, no cron do
root a cada minuto) roda `scripts/otimizar-hardware.sh`:

- **VPS:** cria `zz-omniflow-tuning.conf` no PHP-FPM (testado com `php-fpm -t` antes do reload), troca as
  variáveis do banco com ele no ar e grava `99-omniflow-tuning.cnf` para o próximo reinício, e liga os workers
  extras `omniflow-worker-2...8`. O worker principal nunca é parado.
- **Docker:** ajusta o banco com `SET PERSIST`; PHP e fila do contêiner ficam como estão.
- **Hospedagem compartilhada (cPanel):** a hospedagem controla PHP e banco, então o botão fica desligado. A
  retenção e o guardião funcionam normalmente.

Pelo terminal:

```bash
sudo bash scripts/otimizar-hardware.sh mostrar   # hardware e valores recomendados
sudo bash scripts/otimizar-hardware.sh aplicar   # aplica agora
php artisan system:guardian                      # verifica o disco agora
php artisan data:prune                           # roda a retenção agora
```

Para voltar ao padrão, apague `zz-omniflow-tuning.conf` (PHP-FPM) e `99-omniflow-tuning.cnf` (banco) e
desligue **Reajustar sozinho**.
