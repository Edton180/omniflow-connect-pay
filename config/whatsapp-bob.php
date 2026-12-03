<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * API WhatsApp BOB (https://github.com/Edton180/API-Whatsapp-BOB-), API livre com motor próprio
 * (Apache 2.0, sem licença para ativar). Rotas no mesmo formato das da Evolution Go, em outro serviço e
 * outra porta, com canal e menu próprios. Todos os valores vêm do .env, preenchido pelo instalador.
 */

$csv = fn (string $value) => array_values(array_filter(array_map('trim', explode(',', $value))));

return [

    'enabled' => (bool) env('WHATSAPP_BOB_ENABLED', false),

    // Endereço visto pelo OmniFlow (Docker: http://whatsapp-bob:4100)
    'url' => rtrim((string) env('WHATSAPP_BOB_URL', 'http://127.0.0.1:4100'), '/'),

    // .env da pilha da BOB (origem e commit instalado), usado pela atualização
    'env_file' => (string) env('WHATSAPP_BOB_ENV_FILE', base_path('infra/whatsapp-bob/.env')),

    // Endereço para abrir no navegador (Swagger), gravado pelo instalador
    'public_url' => rtrim((string) env('WHATSAPP_BOB_PUBLIC_URL', ''), '/'),

    // GLOBAL_API_KEY da BOB
    'api_key' => (string) env('WHATSAPP_BOB_API_KEY', ''),

    // Endereço do OmniFlow visto pela BOB (webhooks). Vazio = o mesmo da Evolution Go ou APP_URL
    'webhook_base_url' => rtrim((string) env('WHATSAPP_BOB_WEBHOOK_BASE_URL', env('EVOLUTION_GO_WEBHOOK_BASE_URL', '')), '/'),

    'timeout' => (int) env('WHATSAPP_BOB_TIMEOUT', 30),
    'connect_timeout' => (int) env('WHATSAPP_BOB_CONNECT_TIMEOUT', 5),

    // Horas sem eventos para a sanitização diária considerar a instância "zumbi"
    'zombie_hours' => (int) env('WHATSAPP_BOB_ZOMBIE_HOURS', 6),

    'events' => $csv((string) env('WHATSAPP_BOB_EVENTS', 'MESSAGE,SEND_MESSAGE,READ_RECEIPT,CONNECTION,QRCODE,CALL')),

    // Repositório oficial: o botão Atualizar puxa o código mais novo daqui
    'repo' => (string) env('WHATSAPP_BOB_REPO', 'Edton180/API-Whatsapp-BOB-'),
    'branch' => (string) env('WHATSAPP_BOB_BRANCH', 'main'),
    // Token de leitura do GitHub só para o repositório da BOB (se ele for privado e de outra conta). Vazio:
    // usa o OMNIFLOW_UPDATE_TOKEN; e, se o repositório for público, nenhum token é preciso.
    'update_token' => env('WHATSAPP_BOB_UPDATE_TOKEN'),

    'provision' => [
        // Desligado por padrão: a Evolution Go já cria o canal padrão; ligue para a BOB criar o dela
        'auto' => (bool) env('WHATSAPP_BOB_AUTO_PROVISION', false),
        'instance' => (string) env('WHATSAPP_BOB_DEFAULT_INSTANCE', 'omniflow-bob'),
        'tenant_id' => env('WHATSAPP_BOB_DEFAULT_TENANT_ID') ?: null,
        'channel_name' => (string) env('WHATSAPP_BOB_DEFAULT_CHANNEL_NAME', 'WhatsApp (API WhatsApp BOB)'),
    ],

    'instance_settings' => [
        'alwaysOnline' => (bool) env('WHATSAPP_BOB_ALWAYS_ONLINE', false),
        'rejectCall' => (bool) env('WHATSAPP_BOB_REJECT_CALL', false),
        'msgRejectCall' => (string) env('WHATSAPP_BOB_REJECT_CALL_MESSAGE', ''),
        'readMessages' => (bool) env('WHATSAPP_BOB_READ_MESSAGES', false),
        'ignoreGroups' => (bool) env('WHATSAPP_BOB_IGNORE_GROUPS', true),
        'ignoreStatus' => (bool) env('WHATSAPP_BOB_IGNORE_STATUS', true),
    ],

    'queue' => env('WHATSAPP_BOB_QUEUE') ?: null,
];
