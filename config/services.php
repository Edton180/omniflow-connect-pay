<?php

return [

    // Limite de webhooks por minuto e por IP (picos de mensagens são normais)
    'webhook_rate_limit' => (int) env('WEBHOOK_RATE_LIMIT', 1200),

    // Limite de chamadas /api/data e /api/functions por minuto e por usuário
    'api_rate_limit' => (int) env('API_RATE_LIMIT', 900),

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    // Graph API da Meta (WhatsApp oficial, Messenger e Instagram). Vazio = versão testada no código.
    'meta' => [
        'graph_version' => env('META_GRAPH_VERSION'),
    ],

    // Google Ads API (relatório de anúncios). Versão trocável quando o Google lançar outra.
    'google_ads' => [
        'version' => env('GOOGLE_ADS_API_VERSION', 'v26'),
    ],

    // Calculadora de Tributos da Receita Federal (CBS/IBS), serviço interno opcional
    // (perfil "fiscal" do docker-compose). Vazio = sem estimativa de CBS/IBS.
    'rtc' => [
        'url' => env('RTC_CALCULADORA_URL', ''),
        'timeout' => (int) env('RTC_CALCULADORA_TIMEOUT', 15),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    // Base pública dos Certificados de Aprovação de EPI (Ministério do Trabalho), lida toda semana
    'sst' => [
        'caepi_url' => env('SST_CAEPI_URL', 'ftp://ftp.mtps.gov.br/portal/fiscalizacao/seguranca-e-saude-no-trabalho/caepi/tgg_export_caepi.zip'),
    ],
];
