<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\DataException;
use App\Data\Viewer;
use App\Functions;
use App\Functions\FunctionException;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Ações do servidor chamadas pelas telas: POST /api/functions/{nome}.
 */
class FunctionsController extends Controller
{
    /** @var array<string, class-string<Functions\ServerFunction>> */
    public const MAP = [
        'signup-user' => Functions\SignupUser::class,
        'create-user' => Functions\CreateUser::class,
        'create-tenant' => Functions\CreateTenant::class,
        'list-support-admins' => Functions\ListSupportAdmins::class,
        'system-health' => Functions\SystemHealth::class,
        'server-info' => Functions\ServerInfo::class,
        'system-domain' => Functions\SystemDomain::class,
        'app-settings' => Functions\AppSettings::class,
        'system-settings' => Functions\SystemSettings::class,
        'mail-settings' => Functions\MailSettingsFunction::class,
        'demo-companies' => Functions\DemoCompaniesFunction::class,
        'public-plans' => Functions\PublicPlans::class,
        'system-backup' => Functions\SystemBackup::class,
        'broadcast' => Functions\Broadcast::class,
        'sequences' => Functions\Sequences::class,
        'flow-test' => Functions\FlowTest::class,
        'waba-costs' => Functions\WabaCosts::class,
        'waba-flows' => Functions\WabaFlowsFunction::class,
        'api-tokens' => Functions\ApiTokens::class,
        'outgoing-webhooks' => Functions\OutgoingWebhooks::class,
        'pdv' => Functions\Pdv::class,
        'finance' => Functions\Finance::class,
        'sst-psy' => Functions\SstPsy::class,
        'sst-esocial' => Functions\SstEsocialFunction::class,
        'sst-portal' => Functions\SstPortalFunction::class,
        'sst-ai' => Functions\SstAiFunction::class,
        'sst-billing' => Functions\SstBillingFunction::class,
        'sst-integration' => Functions\SstIntegrationFunction::class,
        'fiscal-rtc' => Functions\FiscalRtc::class,
        'tef' => Functions\Tef::class,
        'message-action' => Functions\MessageAction::class,
        'tickets-bulk' => Functions\TicketsBulk::class,
        'channel-manage' => Functions\ChannelManage::class,
        'dashboard-stats' => Functions\DashboardStats::class,
        'csat-report' => Functions\CsatReport::class,
        'service-report' => Functions\ServiceReport::class,
        'ad-accounts' => Functions\AdAccountsFunction::class,
        'ads-report' => Functions\AdsReport::class,
        'custom-actions' => Functions\CustomActionsFunction::class,
        'companies' => Functions\CompaniesFunction::class,
        'platform-team' => Functions\PlatformTeamFunction::class,
        'suggestions' => Functions\SuggestionsFunction::class,
        'status-incidents' => Functions\StatusIncidents::class,
        'unique-contacts' => Functions\UniqueContacts::class,
        'audit-logs' => Functions\AuditLogs::class,
        'privacy' => Functions\PrivacyFunction::class,
        'system-update' => Functions\SystemUpdate::class,

        // Canais
        'send-channel-message' => Functions\ChannelSend::class,
        'send-waba-message' => Functions\ChannelSend::class,
        'send-telegram-message' => Functions\ChannelSend::class,
        'send-telegram-media' => Functions\ChannelSend::class,
        'send-facebook-message' => Functions\ChannelSend::class,
        'send-instagram-message' => Functions\ChannelSend::class,
        'send-email-message' => Functions\ChannelSend::class,
        'send-twilio-message' => Functions\ChannelSend::class,
        'send-zapi-message' => Functions\ChannelSend::class,
        'test-channel' => Functions\ChannelTools::class,
        'channel-webhook' => Functions\ChannelTools::class,
        'delete-telegram-message' => Functions\DeleteTelegramMessage::class,
        'manage-waba-templates' => Functions\ManageTemplates::class,
        'manage-twilio-templates' => Functions\ManageTemplates::class,
        'telegram-webhook' => Functions\TelegramWebhook::class,
        'telegram-check-online' => Functions\TelegramWebhook::class,
        'send-evaluation' => Functions\SendEvaluation::class,
        'retry-webhook' => Functions\RetryWebhook::class,
        'system-reset' => Functions\SystemReset::class,

        // IA
        'test-ai-provider' => Functions\AiFunctions::class,
        'ai-suggestions' => Functions\AiFunctions::class,
        'ai-chatbot' => Functions\AiFunctions::class,
        'ai-agents' => Functions\AiAgentsFunction::class,
        'knowledge-import' => Functions\KnowledgeImport::class,
        'ai-setup' => Functions\AiSetupFunction::class,
        'partner-clients' => Functions\PartnerClientsFunction::class,
        'partner-earnings' => Functions\PartnerEarnings::class,
        'reseller-admin' => Functions\ResellerAdmin::class,
        'google-calendar-sync' => Functions\GoogleCalendarSync::class,

        // Pagamentos
        'init-checkout' => Functions\PaymentFunctions::class,
        'check-payment' => Functions\PaymentFunctions::class,
        'process-invoice-payment' => Functions\PaymentFunctions::class,
        'manual-payment-webhook' => Functions\PaymentFunctions::class,
        'test-gateway' => Functions\PaymentFunctions::class,
        'pix-automatic' => Functions\PaymentFunctions::class,
        'payment-gateways' => Functions\PaymentFunctions::class,
        'customer-charges' => Functions\CustomerChargesFunction::class,
        'billing-status' => Functions\BillingStatus::class,
        'contacts-sync' => Functions\ContactsSync::class,
        'group-members-import' => Functions\GroupMembersImport::class,
        'contact-photos-refresh' => Functions\ContactPhotosRefresh::class,
        'contacts-merge' => Functions\ContactsMerge::class,
        'crm-column-delete' => Functions\CrmColumns::class,
        'sst-cipa' => Functions\SstCipaFunction::class,
    ];

    public function __invoke(Request $request, string $name): Response
    {
        $class = self::MAP[$name] ?? null;
        if (! $class) {
            return response()->json(['success' => false, 'error' => "Ação desconhecida: {$name}"], 404);
        }
        $function = app($class);
        $viewer = Viewer::current();
        if ($function->requiresAuth() && $viewer->isGuest()) {
            return response()->json(['success' => false, 'error' => 'Entre no sistema para continuar.'], 401);
        }

        try {
            $result = $function->handle($request, $viewer);

            return $result instanceof Response ? $result : response()->json($result);
        } catch (FunctionException $e) {
            return response()->json(array_merge(['success' => false, 'error' => $e->getMessage()], $e->extra), $e->status);
        } catch (ValidationException $e) {
            return response()->json(['success' => false, 'error' => collect($e->errors())->flatten()->first(), 'errors' => $e->errors()], 200);
        } catch (DataException $e) {
            return response()->json(['success' => false, 'error' => $e->getMessage()], $e->status);
        } catch (Throwable $e) {
            report($e);

            return response()->json(['success' => false, 'error' => 'Erro inesperado no servidor. Veja storage/logs.'], 500);
        }
    }
}
