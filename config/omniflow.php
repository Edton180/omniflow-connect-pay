<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Opções do sistema (todas com padrão; mude no .env só se precisar).
 */

return [
    // HSTS: por quantos segundos o navegador só aceita HTTPS neste endereço (0 desliga)
    'hsts_max_age' => (int) env('OMNIFLOW_HSTS_MAX_AGE', 31536000),
    // Maior backup aceito no envio pelo painel (MB)
    'backup_upload_max_mb' => (int) env('OMNIFLOW_BACKUP_UPLOAD_MAX_MB', 4096),

    // Quantos backups automáticos de cada tipo manter
    'backup_keep' => (int) env('OMNIFLOW_BACKUP_KEEP', 7),

    // Por quantos dias guardar a auditoria (0 = para sempre)
    'audit_retention_days' => (int) env('OMNIFLOW_AUDIT_RETENTION_DAYS', 365),

    // Atualização pelo painel: acompanha o último código do ramo no GitHub (não depende de versão
    // publicada). Token só se o repositório for privado.
    'update_repo' => env('OMNIFLOW_UPDATE_REPO', 'Edton180/omniflow-connect-pay'),
    'update_branch' => env('OMNIFLOW_UPDATE_BRANCH', 'main'),
    // Commit instalado, se a pasta não tiver o arquivo COMMIT nem o .git
    'commit' => env('OMNIFLOW_COMMIT'),
    // Pasta do sistema no servidor (no Docker o código fica em /var/www/html; os comandos para o
    // servidor precisam da pasta de verdade). Gravada pelo instalar.sh.
    'host_root' => env('OMNIFLOW_PASTA_SERVIDOR'),
    'update_token' => env('OMNIFLOW_UPDATE_TOKEN'),
    'update_asset' => env('OMNIFLOW_UPDATE_ASSET', 'omniflow.zip'),
    // Release fixa com o pacote do último código (montada pelo GitHub Actions a cada push na main)
    'update_package_tag' => env('OMNIFLOW_UPDATE_PACKAGE_TAG', 'codigo-atual'),

    // Motor em Go (infra/omniflow-engine): tempo real por WebSocket, webhooks em fila, disparos e
    // proxy de IA. Desligado (ou sem Redis) o sistema segue como antes: consulta periódica,
    // webhooks direto no Laravel e disparos pelo agendador (ex.: cPanel básico).
    'engine' => [
        'enabled' => (bool) env('OMNIFLOW_ENGINE_ENABLED', false),
        // Endereço interno do motor visto pelo Laravel (rotas /internal/*)
        'url' => env('OMNIFLOW_ENGINE_URL', 'http://127.0.0.1:8090'),
        // Endereço do WebSocket visto pelo navegador (vazio = mesmo domínio, caminho /ws)
        'ws_url' => env('OMNIFLOW_ENGINE_WS_URL', ''),
        'token_ttl' => (int) env('OMNIFLOW_ENGINE_TOKEN_TTL', 3600),
        // Conexão do Redis (config/database.php › redis) usada para falar com o motor
        'redis_connection' => env('OMNIFLOW_ENGINE_REDIS', 'engine'),
    ],

    // Emissão direta na SEFAZ: responsável técnico pelo sistema (grupo infRespTec da nota).
    // Alguns estados exigem; vazio, o grupo não vai na nota.
    'fiscal' => [
        'responsavel_tecnico' => [
            'cnpj' => env('OMNIFLOW_FISCAL_RESP_CNPJ'),
            'contato' => env('OMNIFLOW_FISCAL_RESP_CONTATO'),
            'email' => env('OMNIFLOW_FISCAL_RESP_EMAIL'),
            'fone' => env('OMNIFLOW_FISCAL_RESP_FONE'),
        ],
        // Versão do leiaute da DPS enviada à Sefin Nacional (a produção restrita pode pedir uma mais nova).
        'nfse_versao' => env('OMNIFLOW_NFSE_VERSAO', '1.01'),
    ],
];
