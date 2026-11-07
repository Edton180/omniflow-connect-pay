<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Evolution Go (API de WhatsApp da Evolution Foundation) embutida no OmniFlow.
 * Todos os valores vêm do .env. O instalador (scripts/install-evolution-go.sh
 * ou o docker-compose da raiz) preenche URL e chave automaticamente.
 */

$csv = fn (string $value) => array_values(array_filter(array_map('trim', explode(',', $value))));

return [

    // Liga a Evolution Go como provedor de WhatsApp do servidor
    'enabled' => (bool) env('EVOLUTION_GO_ENABLED', false),

    // Endereço da API visto pelo OmniFlow (ex.: http://127.0.0.1:4000 ou, em
    // Docker, http://evolution-go:4000)
    'url' => rtrim((string) env('EVOLUTION_GO_URL', 'http://127.0.0.1:4000'), '/'),

    // .env da pilha da Evolution Go (versão instalada e origem da atualização). No Docker é montado
    // em /run/omniflow/evolution-go.env
    'env_file' => (string) env('EVOLUTION_GO_ENV_FILE', base_path('infra/evolution-go/.env')),

    // Domínio público da Evolution Go (HTTPS), configurado em Super Admin › Domínios
    'public_domain' => (string) env('EVOLUTION_GO_DOMAIN', ''),

    // Endereço para abrir a Evolution Go no navegador quando não há domínio próprio (gravado pelo
    // instalador em todos os modos: http://localhost:4000 no computador, http://IP:4000 na VPS)
    'public_url' => rtrim((string) env('EVOLUTION_GO_PUBLIC_URL', ''), '/'),

    // GLOBAL_API_KEY da Evolution Go (cria e apaga instâncias)
    'api_key' => (string) env('EVOLUTION_GO_API_KEY', ''),

    // Endereço do OmniFlow visto pela Evolution Go, usado nos webhooks. Vazio =
    // APP_URL. Em Docker: http://omniflow-app (rede interna); com o OmniFlow fora
    // do Docker e APP_URL local: http://host.docker.internal:8000
    'webhook_base_url' => rtrim((string) env('EVOLUTION_GO_WEBHOOK_BASE_URL', ''), '/'),

    // Tempo máximo de cada chamada à API (segundos)
    'timeout' => (int) env('EVOLUTION_GO_TIMEOUT', 30),
    'connect_timeout' => (int) env('EVOLUTION_GO_CONNECT_TIMEOUT', 5),

    // Horas sem eventos para a sanitização diária considerar a instância "zumbi"
    'zombie_hours' => (int) env('EVOLUTION_GO_ZOMBIE_HOURS', 6),

    // Eventos assinados no webhook de cada instância
    'events' => $csv((string) env('EVOLUTION_GO_EVENTS', 'MESSAGE,SEND_MESSAGE,READ_RECEIPT,CONNECTION,QRCODE')),

    // Provisionamento automático (php artisan evolution-go:provision e rotina a
    // cada 5 minutos): cria a instância padrão e o canal na empresa principal.
    'provision' => [
        'auto' => (bool) env('EVOLUTION_GO_AUTO_PROVISION', true),
        'instance' => (string) env('EVOLUTION_GO_DEFAULT_INSTANCE', 'omniflow'),
        // Empresa que recebe o canal padrão (vazio = a primeira empresa criada)
        'tenant_id' => env('EVOLUTION_GO_DEFAULT_TENANT_ID') ?: null,
        'channel_name' => (string) env('EVOLUTION_GO_DEFAULT_CHANNEL_NAME', 'WhatsApp (Evolution Go)'),
    ],

    // Configurações avançadas aplicadas a cada instância nova
    'instance_settings' => [
        'alwaysOnline' => (bool) env('EVOLUTION_GO_ALWAYS_ONLINE', false),
        'rejectCall' => (bool) env('EVOLUTION_GO_REJECT_CALL', false),
        'msgRejectCall' => (string) env('EVOLUTION_GO_REJECT_CALL_MESSAGE', ''),
        'readMessages' => (bool) env('EVOLUTION_GO_READ_MESSAGES', false),
        'ignoreGroups' => (bool) env('EVOLUTION_GO_IGNORE_GROUPS', true),
        'ignoreStatus' => (bool) env('EVOLUTION_GO_IGNORE_STATUS', true),
    ],

    // Onde salvar a mídia recebida (disco do config/filesystems.php)
    'media_disk' => (string) env('EVOLUTION_GO_MEDIA_DISK', 'public'),

    // Fila usada para processar webhooks (vazio = fila padrão)
    'queue' => env('EVOLUTION_GO_QUEUE') ?: null,
];
