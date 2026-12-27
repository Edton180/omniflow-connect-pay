<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Rotas /api. As rotas das telas usam a sessão (login) do grupo "web" com CSRF;
 * os webhooks são públicos e validados pelo segredo de cada integração.
 */

use App\Http\Controllers\Admin\EvolutionGoServerController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DataController;
use App\Http\Controllers\Api\FunctionsController;
use App\Http\Controllers\Api\RealtimeController;
use App\Http\Controllers\Api\RpcController;
use App\Http\Controllers\Api\StorageController;
use App\Http\Controllers\Channels\EvolutionGoController;
use App\Http\Controllers\Webhooks\ChannelWebhookController;
use App\Http\Controllers\Webhooks\EvolutionWebhookController;
use App\Http\Controllers\Webhooks\N8nController;
use App\Http\Controllers\Webhooks\PaymentWebhookController;
use App\Http\Controllers\Webhooks\FiscalWebhookController;
use App\Http\Controllers\Webhooks\TefCallbackController;
use App\Http\Controllers\Webhooks\WebchatController;
use App\Http\Middleware\MaintenanceMode;
use App\Http\Middleware\RequireTwoFactor;
use App\Http\Middleware\SubscriptionGate;
use Illuminate\Support\Facades\Route;

// ------------------------------------------------------------------ webhooks
Route::prefix('webhooks')->middleware('throttle:webhooks')->group(function () {
    Route::post('evolution-go', [EvolutionWebhookController::class, 'global']);
    Route::post('evolution-go/{channel}/{secret}', [EvolutionWebhookController::class, 'channel'])
        ->where(['channel' => '[0-9a-fA-F-]{36}', 'secret' => '[A-Za-z0-9]{16,128}']);
    Route::post('whatsapp-bob', [\App\Http\Controllers\Webhooks\WhatsappBobWebhookController::class, 'global']);
    Route::post('whatsapp-bob/{channel}/{secret}', [\App\Http\Controllers\Webhooks\WhatsappBobWebhookController::class, 'channel'])
        ->where(['channel' => '[0-9a-fA-F-]{36}', 'secret' => '[A-Za-z0-9]{16,128}']);

    // Automações do n8n (cabeçalho x-n8n-api-key)
    Route::post('n8n', N8nController::class);

    // WhatsApp oficial, Z-API, Twilio, Telegram, Facebook, Instagram e e-mail
    Route::match(['get', 'post'], 'canais/{channel}/{secret}', ChannelWebhookController::class)
        ->where(['channel' => '[0-9a-fA-F-]{36}', 'secret' => '[A-Za-z0-9]{16,128}']);

    // Gateways de pagamento (a Efí acrescenta /pix ao endereço; nas cobranças
    // de clientes o final é o id da empresa dona do gateway)
    Route::post('pagamentos/{gateway}/{extra?}', [PaymentWebhookController::class, 'webhook'])
        ->where(['gateway' => '[a-z]{3,20}', 'extra' => '[a-z]{1,10}|[0-9a-fA-F-]{36}']);
});

// Aviso do provedor da nota fiscal (a situação é sempre consultada na API dele)
Route::match(['get', 'post'], 'webhooks/fiscal/{tenant}/{secret}', FiscalWebhookController::class)
    ->middleware('throttle:webhooks')
    ->where(['tenant' => '[0-9a-fA-F-]{36}', 'secret' => '[a-f0-9]{32}']);

// Volta da maquininha: deeplink do smart POS, agente do caixa ou aviso do provedor
Route::match(['get', 'post'], 'tef/retorno/{transaction}/{secret}', TefCallbackController::class)
    ->middleware('throttle:webhooks')
    ->where(['transaction' => '[0-9a-fA-F-]{36}', 'secret' => '[a-f0-9]{32}']);

// Volta do cliente após aprovar no PayPal (captura o pagamento)
Route::get('pagamentos/paypal/retorno', [PaymentWebhookController::class, 'paypalReturn'])->middleware('throttle:webhooks');

// ------------------------------------------------------------------ chat do site (widget público)
Route::prefix('webchat')->middleware('throttle:webhooks')->controller(WebchatController::class)->group(function () {
    Route::get('/', 'show');
    Route::post('/', 'store');
    Route::options('/', 'options');
});

// ------------------------------------------------------------------ central de ajuda pública
Route::prefix('ajuda/{tenant}')->middleware('throttle:webhooks')->where(['tenant' => '[a-z0-9-]{1,100}'])
    ->controller(\App\Http\Controllers\Public\HelpCenterController::class)->group(function () {
        Route::get('/', 'index');
        Route::get('{article}', 'show')->where('article', '[a-z0-9-]{1,150}');
    });

// ------------------------------------------------------------------ página pública de status
Route::get('status', \App\Http\Controllers\Public\StatusController::class)->middleware('throttle:60,1');

// ------------------------------------------------------------------ login com a marca da empresa
Route::get('entrar/{tenant}', [\App\Http\Controllers\Public\CompanyLoginController::class, 'show'])
    ->middleware('throttle:webhooks')->where('tenant', '[a-z0-9-]{1,100}');

// ------------------------------------------------------------------ conferência de documentos de SST (QR Code)
Route::get('validar/{code}', [\App\Http\Controllers\Public\DocumentCheckController::class, 'show'])
    ->middleware('throttle:20,1')->where('code', '[A-Za-z0-9]{10}');

// ------------------------------------------------------------------ espaço do contador (link só de leitura)
Route::prefix('contador/{token}')->middleware('throttle:20,1')->where(['token' => '[A-Za-z0-9]{48}'])
    ->controller(\App\Http\Controllers\Public\AccountantController::class)->group(function () {
        Route::get('/', 'show');
        Route::get('pacote/{month}', 'download')->where('month', '\d{4}-\d{2}');
    });

// ------------------------------------------------------------------ canal de denúncias anônimo (Lei 14.457/2022)
Route::post('denuncia/acompanhar', [\App\Http\Controllers\Public\ReportChannelController::class, 'follow'])->middleware('throttle:10,1');
Route::prefix('denuncia/{key}')->where(['key' => '[A-Za-z0-9]{32}'])
    ->controller(\App\Http\Controllers\Public\ReportChannelController::class)->group(function () {
        Route::get('/', 'show')->middleware('throttle:30,1');
        Route::post('/', 'submit')->middleware('throttle:5,1');
    });

// ------------------------------------------------------------------ avaliação psicossocial anônima (NR-1)
Route::prefix('psicossocial/{token}')->where(['token' => '[A-Za-z0-9]{32}'])
    ->controller(\App\Http\Controllers\Public\PsychosocialSurveyController::class)->group(function () {
        Route::get('/', 'show')->middleware('throttle:30,1');
        Route::post('/', 'answer')->middleware('throttle:30,1'); // muitos respondem da mesma rede da empresa
    });

// ------------------------------------------------------------------ painel do contador (eventos de SST do eSocial)
Route::prefix('esocial-contador/{key}')->middleware('throttle:30,1')->where(['key' => '[A-Za-z0-9]{32}'])
    ->controller(\App\Http\Controllers\Public\EsocialAccountantController::class)->group(function () {
        Route::get('/', 'show');
        Route::get('/xml/{id}', 'xml')->where('id', '[0-9a-f-]{36}');
    });

// ------------------------------------------------------------------ portais de SST (empresa cliente e funcionário)
// Proposta de SST aberta pelo link mandado pelo WhatsApp (sem login)
Route::prefix('proposta-sst/{key}')->middleware('throttle:sst-portal')->where(['key' => '[A-Za-z0-9]{40}'])->controller(\App\Http\Controllers\Public\SstQuoteController::class)->group(function () {
    Route::get('/', 'show');
    Route::post('aceitar', 'accept')->middleware('throttle:sst-quote-decide');
    Route::post('recusar', 'reject')->middleware('throttle:sst-quote-decide');
});
Route::prefix('portal')->middleware('throttle:sst-portal')->controller(\App\Http\Controllers\Public\SstPortalController::class)->group(function () {
    Route::get('/', 'show');
    Route::get('aso/{id}', 'aso')->where('id', '[0-9a-f-]{36}');
    Route::get('programa/{id}', 'program')->where('id', '[0-9a-f-]{36}');
    Route::get('arquivo/{kind}/{id}', 'file')->where(['kind' => 'documento|laudo', 'id' => '[0-9a-f-]{36}']);
    Route::post('epi/{id}/assinar', 'sign')->where('id', '[0-9a-f-]{36}')->middleware('throttle:sst-portal-write');
    Route::post('pedidos', 'request')->middleware('throttle:sst-portal-write');
    Route::post('mensagens', 'message')->middleware('throttle:sst-portal-write');
});

// ------------------------------------------------------------------ eleição da CIPA (link pessoal do eleitor)
Route::prefix('cipa/votar/{token}')->middleware('throttle:30,1')->where(['token' => '[A-Za-z0-9]{40}'])
    ->controller(\App\Http\Controllers\Public\CipaVoteController::class)->group(function () {
        Route::get('/', 'show');
        Route::post('/', 'vote');
    });

// ------------------------------------------------------------------ cardápio digital (QR Code da mesa)
Route::prefix('cardapio/{token}')->middleware('throttle:webhooks')->where(['token' => '[A-Za-z0-9]{32}'])
    ->controller(\App\Http\Controllers\Public\MenuController::class)->group(function () {
        Route::get('/', 'show');
        Route::post('pedido', 'order')->middleware('throttle:20,1');
        Route::get('pedido/{id}', 'status')->whereUuid('id');
    });

// ------------------------------------------------------------------ motor em Go (interno)
// Assinadas com a chave derivada do APP_KEY (X-Engine-Signature); desligadas sem OMNIFLOW_ENGINE_ENABLED.
Route::prefix('engine')->middleware(\App\Http\Middleware\VerifyEngineSignature::class)
    ->controller(\App\Http\Controllers\Engine\EngineCampaignController::class)->group(function () {
        Route::post('campaigns/active', 'active');
        Route::post('campaigns/{id}/step', 'step')->whereUuid('id');
    });

// ------------------------------------------------------------------ sessão e dados
// Grupo "web": cookie de sessão + CSRF. Visitantes só alcançam o que as regras
// de acesso liberam como público (ex.: página inicial, planos).
// API externa v1 (token da empresa em Authorization: Bearer)
Route::prefix('v1')->middleware(['throttle:api-v1', \App\Http\Middleware\AuthenticateApiToken::class])
    ->controller(\App\Http\Controllers\ApiV1\ApiController::class)->group(function () {
        Route::get('canais', 'channels');
        Route::post('mensagens', 'send');
        Route::get('mensagens/{id}', 'message')->whereUuid('id');
        Route::get('contatos', 'contacts');
        Route::post('contatos', 'saveContact');
        Route::get('tickets', 'tickets');
        Route::patch('tickets/{id}', 'updateTicket')->whereUuid('id');
        Route::get('sequencias', 'sequences');
        Route::post('sequencias/{id}/inscrever', 'enrollSequence')->whereUuid('id');
        Route::post('login-link', 'loginLink')->middleware('throttle:30,1');
        Route::post('empresas', 'createClient')->middleware('throttle:10,1');
    });
Route::prefix('v1/sst')->middleware(['throttle:api-v1', \App\Http\Middleware\AuthenticateApiToken::class])
    ->controller(\App\Http\Controllers\ApiV1\SstApiController::class)->group(function () {
        Route::get('empresas', 'companies');
        Route::get('funcionarios', 'employees');
        Route::post('funcionarios', 'import');
        Route::get('asos', 'asos');
        Route::get('exames', 'exams');
        Route::get('afastamentos', 'leaves');
    });

Route::middleware('web')->group(function () {
    Route::get('auth/session', [AuthController::class, 'session']);
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:30,1');
    Route::post('auth/signup', [AuthController::class, 'signup'])->middleware('throttle:10,1');
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::post('auth/forgot', [AuthController::class, 'forgot'])->middleware('throttle:5,1');
    Route::post('auth/reset', [AuthController::class, 'reset'])->middleware('throttle:10,1');
    Route::post('auth/resend-verification', [AuthController::class, 'resendVerification'])->middleware('throttle:5,1');
    Route::get('auth/verify/{id}/{hash}', [AuthController::class, 'verify'])->name('auth.verify');
    // Segunda etapa do login (código do aplicativo autenticador)
    Route::post('auth/2fa/challenge', [\App\Http\Controllers\Api\TwoFactorController::class, 'challenge'])->middleware('throttle:20,1');
    Route::post('data', DataController::class)->middleware(['throttle:api-data', MaintenanceMode::class, SubscriptionGate::class, RequireTwoFactor::class]);
    Route::match(['get', 'post'], 'functions/{name}', FunctionsController::class)
        ->where('name', '[a-z0-9-]+')->middleware(['throttle:api-data', MaintenanceMode::class, SubscriptionGate::class, RequireTwoFactor::class]);
});

// ------------------------------------------------------------------ telas (login)
Route::middleware(['web', 'auth'])->group(function () {
    Route::put('auth/user', [AuthController::class, 'update']);
    // Voltar ao super admin funciona mesmo com a empresa assumida vencida ou sem verificação em duas etapas
    Route::post('auth/impersonate/stop', [\App\Http\Controllers\Api\ImpersonationController::class, 'stop'])->middleware('throttle:30,1');
    Route::prefix('auth/2fa')->controller(\App\Http\Controllers\Api\TwoFactorController::class)->middleware('throttle:30,1')->group(function () {
        Route::get('/', 'status');
        Route::post('setup', 'setup');
        Route::post('confirm', 'confirm');
        Route::post('disable', 'disable');
        Route::post('recovery-codes', 'recoveryCodes');
    });
});

// Empresa vencida sem pagamento recebe 402 aqui (SubscriptionGate); os canais seguem conectados.
Route::middleware(['web', 'auth', SubscriptionGate::class, RequireTwoFactor::class])->group(function () {
    // Super admin: entrar como um usuário ou como o administrador de uma empresa
    Route::post('auth/impersonate', [\App\Http\Controllers\Api\ImpersonationController::class, 'start'])->middleware('throttle:30,1');
    Route::post('rpc/{name}', RpcController::class)->where('name', '[a-z_]+')->middleware(MaintenanceMode::class);
    Route::get('realtime', RealtimeController::class);
    Route::get('realtime/token', \App\Http\Controllers\Api\RealtimeTokenController::class);
    Route::get('backups/{name}', [\App\Http\Controllers\Admin\BackupController::class, 'download'])->where('name', '[A-Za-z0-9._-]+');
    Route::post('backups/upload', [\App\Http\Controllers\Admin\BackupController::class, 'upload']);
    Route::get('contador/pacote/{tenant}/{month}', [\App\Http\Controllers\Public\AccountantController::class, 'adminDownload'])
        ->where(['tenant' => '[0-9a-fA-F-]{36}', 'month' => '\d{4}-\d{2}']);
    Route::post('storage/{bucket}/upload', [StorageController::class, 'upload']);
    Route::post('storage/{bucket}/remove', [StorageController::class, 'remove']);
    Route::post('storage/{bucket}/list', [StorageController::class, 'list']);

    Route::prefix('channels/{channel}/evolution-go')->controller(EvolutionGoController::class)->group(function () {
        Route::put('/', 'configure');
        Route::post('connect', 'connect');
        Route::get('qr', 'qr');
        Route::post('pair', 'pair');
        Route::get('status', 'status');
        Route::post('reconnect', 'reconnect');
        Route::post('disconnect', 'disconnect');
        Route::post('logout', 'logout');
        Route::delete('instance', 'destroyInstance');
        Route::post('webhook', 'syncWebhook');
        Route::post('test', 'test');
    });

    // Chamadas de voz e vídeo pelo navegador (API WhatsApp BOB)
    Route::prefix('calls')->controller(\App\Http\Controllers\Calls\CallController::class)->group(function () {
        Route::get('channels', 'channels');
        Route::get('ice-servers', 'iceServers');
        Route::post('start', 'start');
        Route::post('test', 'test');
        Route::post('menus/speech', 'menuSpeech');
        Route::get('permission', 'permission');
        Route::post('permission', 'requestPermission');
        Route::delete('history', 'deleteHistory');
        Route::get('{call}/offer', 'offer');
        Route::post('{call}/answer', 'answer');
        Route::post('{call}/reject', 'reject');
        Route::post('{call}/hangup', 'hangup');
        Route::post('{call}/mute', 'mute');
        Route::post('{call}/camera', 'camera');
        Route::post('{call}/transfer', 'transfer');
        Route::post('{call}/take', 'take');
    });
    Route::get('channels/{channel}/whatsapp-bob/calls', [\App\Http\Controllers\Calls\CallController::class, 'channelSettings']);
    Route::put('channels/{channel}/whatsapp-bob/calls', [\App\Http\Controllers\Calls\CallController::class, 'channelSettingsSave']);
    Route::get('channels/{channel}/whatsapp-official/calls', [\App\Http\Controllers\Calls\CallController::class, 'officialSettings']);
    Route::put('channels/{channel}/whatsapp-official/calls', [\App\Http\Controllers\Calls\CallController::class, 'officialSettingsSave']);

    Route::prefix('channels/{channel}/whatsapp-bob')->controller(\App\Http\Controllers\Channels\WhatsappBobController::class)->group(function () {
        Route::put('/', 'configure');
        Route::post('connect', 'connect');
        Route::get('qr', 'qr');
        Route::post('pair', 'pair');
        Route::get('status', 'status');
        Route::post('reconnect', 'reconnect');
        Route::post('disconnect', 'disconnect');
        Route::post('logout', 'logout');
        Route::delete('instance', 'destroyInstance');
        Route::post('webhook', 'syncWebhook');
        Route::post('test', 'test');
    });

    Route::prefix('evolution-go')->controller(EvolutionGoServerController::class)->group(function () {
        Route::get('server', 'show');
        Route::post('provision', 'provision');
        Route::post('license/register', 'registerLicense');
    });

    Route::prefix('whatsapp-bob')->controller(\App\Http\Controllers\Admin\WhatsappBobServerController::class)->group(function () {
        Route::get('server', 'show');
        Route::get('api-key', 'apiKey');
        Route::post('provision', 'provision');
        Route::post('license/register', 'registerLicense');
    });
});
