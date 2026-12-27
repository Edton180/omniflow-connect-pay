<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use App\Jobs\RegisterChannelWebhook;
use App\Jobs\TranscribeAudio;
use App\Services\AI\Transcriber;
use App\Services\Broadcast\TemplateAccess;
use App\Services\Channels\AttendanceMessages;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\EvaluationService;
use App\Services\Marketing\Origins;
use App\Services\Channels\SendDelay;
use App\Services\Crm\ContactWallets;
use App\Services\Crm\CrmAutomations;
use App\Services\Crm\CrmRules;
use App\Services\Events\EventBus;
use App\Services\EvolutionGo\EvolutionGoService;
use App\Services\GoEngineBridge;
use App\Services\Payments\GatewayConfig;
use App\Services\Payments\PaymentManager;
use App\Services\Sequences\SequenceService;
use App\Services\Sst\SstCipa;
use App\Services\Sst\SstClinic;
use App\Services\Sst\SstInspections;
use App\Services\Sst\SstLeaves;
use App\Services\Sst\SstPcmso;
use App\Services\Sst\SstPpe;
use App\Services\Sst\SstPrograms;
use App\Services\Sst\SstPortal;
use App\Services\Sst\SstPsychosocial;
use App\Services\Sst\SstRules;
use App\Services\Sst\SstSchedule;
use App\Services\Sst\SstTrainings;
use App\Services\Tickets\TicketDistributor;
use App\Support\DefaultPlans;
use App\Support\MasterTenant;
use App\Support\PlatformTeam;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Regras automáticas executadas antes e depois de cada gravação (o que no banco
 * antigo eram gatilhos): datas de atualização, auditoria, contagem de tickets por
 * atendente, atribuição automática, faturas vencidas, primeiro super admin,
 * lead automático no CRM e eventos de tempo real para as telas.
 *
 * Todas as gravações do sistema passam por aqui: a API de dados (RestQuery) e o
 * código do servidor (Store, webhooks, rotinas).
 *
 * As linhas chegam no formato do banco (valores já convertidos por Schema::castIn).
 */
class Hooks
{
    /** Tabelas com histórico em audit_logs. */
    private const AUDITED = [
        // atendimento
        'channels', 'channel_menus', 'menu_items', 'contacts', 'contact_fields', 'tickets', 'queues', 'departments',
        'broadcast_campaigns', 'waba_templates', 'chatbot_settings', 'ai_configs', 'evaluation_settings', 'flows', 'tasks', 'help_articles',
        // pessoas e acesso
        'tenants', 'profiles', 'user_roles', 'pdv_permissions',
        // financeiro, PDV e fiscal
        'invoices', 'payments', 'payment_gateways', 'accounts_receivable', 'service_orders', 'products', 'stores', 'cash_registers', 'fiscal_config', 'crm_leads',
        // integrações e sistema
        'webhook_configs', 'n8n_configs', 'system_settings',
        // privacidade
        'privacy_settings', 'privacy_requests',
        // segurança do trabalho
        'sst_companies', 'sst_employees', 'sst_professionals', 'sst_risk_matrices', 'sst_risks', 'sst_actions', 'sst_programs', 'sst_machines', 'sst_machine_findings', 'sst_exams', 'sst_exam_rules', 'sst_asos', 'sst_employee_exams', 'sst_exam_schedules', 'sst_clinical_forms', 'sst_consultations', 'sst_vaccines', 'sst_employee_vaccines', 'sst_providers', 'sst_provider_prices', 'sst_accidents', 'sst_leaves', 'sst_ppe', 'sst_ppe_deliveries', 'sst_epcs', 'sst_courses', 'sst_course_requirements', 'sst_trainings', 'sst_training_participants', 'sst_cipa_terms', 'sst_cipa_candidates', 'sst_cipa_members', 'sst_cipa_meetings', 'sst_brigade_members', 'sst_work_orders', 'sst_work_order_signs', 'sst_checklists', 'sst_inspections', 'sst_reports', 'sst_report_events', 'sst_psy_surveys', 'sst_documents',
    ];

    /** Colunas que mudam sozinhas e não entram no histórico de alterações. */
    private const AUDIT_NOISE = ['updated_at', 'last_message', 'last_message_at', 'unread_count', 'last_activity_at', 'last_seen_at', 'last_sign_in_at', 'last_synced_at', 'last_sent_at', 'last_status', 'last_error'];

    /** Tabelas que as telas acompanham em tempo real. */
    private const REALTIME = ['tickets', 'messages', 'user_presence', 'typing_indicators', 'internal_messages', 'channels', 'calls'];

    /** Desliga os efeitos colaterais (usado em importações e testes). */
    private static bool $muted = false;

    public static function mute(callable $fn): mixed
    {
        $prev = self::$muted;
        self::$muted = true;
        try {
            return $fn();
        } finally {
            self::$muted = $prev;
        }
    }

    // ------------------------------------------------------------------ antes

    public static function beforeInsert(string $table, array $row, Viewer $viewer): array
    {
        self::guardTenant($table, $row, null, $viewer);
        self::guardOwner($table, $row, null, $viewer);
        $now = self::now();
        foreach (['created_at', 'updated_at'] as $col) {
            if (Schema::hasColumn($table, $col) && empty($row[$col])) {
                $row[$col] = $now;
            }
        }

        if ($table === 'call_menus' && ! empty($row['tenant_id'])
            && DB::table('call_menus')->where('tenant_id', $row['tenant_id'])->count() >= \App\Services\Calls\CallMenus::MAX) {
            throw new DataException('Limite de '.\App\Services\Calls\CallMenus::MAX.' menus de voz atingido.', 422);
        }

        if ($table === 'custom_actions') {
            if (! empty($row['tenant_id']) && DB::table('custom_actions')->where('tenant_id', $row['tenant_id'])->count() >= \App\Services\Integrations\Integrations::MAX_ACTIONS) {
                throw new DataException('Limite de '.\App\Services\Integrations\Integrations::MAX_ACTIONS.' ações personalizadas atingido.', 422);
            }
            self::checkActionUrl($row);
        }

        if ($table === 'csat_surveys' && ! empty($row['tenant_id'])
            && DB::table('csat_surveys')->where('tenant_id', $row['tenant_id'])->count() >= EvaluationService::MAX_SURVEYS) {
            throw new DataException('Limite de '.EvaluationService::MAX_SURVEYS.' pesquisas de satisfação atingido.', 422);
        }

        if (str_starts_with($table, 'sst_')) {
            $row = SstRules::apply($table, $row, $row);
            if ($table === 'sst_programs') {
                $row = SstPrograms::beforeSave($row, null, $viewer->id);
            }
            $row = SstPcmso::beforeSave($table, $row, null);
            if ($table === 'sst_exam_schedules') {
                $row = SstSchedule::beforeSave($row, null);
            }
            if ($table === 'sst_accidents' || $table === 'sst_leaves') {
                $row = SstLeaves::beforeSave($table, $row, null);
            }
            if (in_array($table, ['sst_ppe', 'sst_ppe_deliveries', 'sst_epcs'], true)) {
                $row = SstPpe::beforeSave($table, $row, null);
            }
            if (in_array($table, ['sst_courses', 'sst_course_requirements', 'sst_trainings', 'sst_training_participants'], true)) {
                $row = SstTrainings::beforeSave($table, $row, null);
            }
            if (in_array($table, SstCipa::TABLES, true)) {
                $row = SstCipa::beforeSave($table, $row, null);
            }
            if (in_array($table, SstInspections::TABLES, true)) {
                $row = SstInspections::beforeSave($table, $row, null);
            }
            if ($table === 'sst_psy_surveys') {
                $row = SstPsychosocial::beforeSave($table, $row, null);
            }
            if ($table === 'sst_documents') {
                $row = SstPortal::beforeSave($table, $row, null);
            }
            if (in_array($table, SstClinic::TABLES, true)) {
                $row = SstClinic::beforeSave($table, $row, null);
                if (in_array($table, ['sst_consultations', 'sst_employee_vaccines'], true)) {
                    $row['created_by'] = $viewer->id;
                }
            }
        }
        if (in_array($table, ['crm_leads', 'crm_columns', 'crm_fields'], true)) {
            $row = CrmRules::apply($table, $row, $row, true);
        }
        if ($table === 'crm_pipelines' && array_key_exists('status_tabs', $row)) {
            $row['status_tabs'] = CrmRules::statusTabs($row['status_tabs'], (string) ($row['tenant_id'] ?? ''));
        }
        if ($table === 'crm_leads' && array_key_exists('origin', $row) && ! $viewer->isService) {
            $row['origin'] = Origins::fromUser($row['origin'], null);
        }
        if ($table === 'quick_replies') {
            $row = TemplateAccess::check($row, null, $viewer);
        }

        switch ($table) {
            case 'invoices':
                $row = self::markOverdue($row);
                // Revenda: fatura de empresa-cliente é cobrada pelo parceiro dela
                if (! array_key_exists('billed_by_tenant_id', $row) && ! empty($row['tenant_id'])) {
                    $row['billed_by_tenant_id'] = PaymentManager::billingOwner($row['tenant_id']);
                }
                break;
            case 'landing_page_settings':
                self::validateSupportChatMode($row);
                break;
            case 'service_orders':
                if (empty($row['order_number']) && Schema::hasColumn('service_orders', 'order_number')) {
                    $row['order_number'] = (int) DB::table('service_orders')->lockForUpdate()->max('order_number') + 1;
                }
                break;
            case 'payment_gateways':
                $row['config'] = json_encode(GatewayConfig::protect(GatewayConfig::decode($row['config'] ?? [])), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $row['api_key_encrypted'] = null;
                break;
            case 'channels':
                self::checkChannelLimit($row, $viewer);
                break;
            case 'tickets':
                self::checkTicketLimit($row, $viewer);
                break;
            case 'messages':
                if (! isset($row['status']) || $row['status'] === null) {
                    $row['status'] = ! empty($row['is_from_contact']) ? 'received' : 'sent';
                }
                $row = SendDelay::hold($row);
                break;
        }

        return $row;
    }

    public static function beforeUpdate(string $table, array $changes, array $old, Viewer $viewer): array
    {
        if (! $changes) {
            return $changes;
        }
        self::guardTenant($table, $changes, $old, $viewer);
        self::guardOwner($table, array_merge($old, $changes), $old, $viewer);
        if ($table === 'custom_actions') {
            self::checkActionUrl($changes);
        }
        if (Schema::hasColumn($table, 'updated_at') && ! array_key_exists('updated_at', $changes)) {
            $changes['updated_at'] = self::now();
        }

        if (str_starts_with($table, 'sst_')) {
            $changes = SstRules::apply($table, $changes, array_merge($old, $changes));
            if ($table === 'sst_programs') {
                $changes = SstPrograms::beforeSave($changes, $old, $viewer->id);
            }
            $changes = SstPcmso::beforeSave($table, $changes, $old);
            if ($table === 'sst_exam_schedules') {
                $changes = SstSchedule::beforeSave($changes, $old);
            }
            if ($table === 'sst_accidents' || $table === 'sst_leaves') {
                $changes = SstLeaves::beforeSave($table, $changes, $old);
            }
            if (in_array($table, ['sst_ppe', 'sst_ppe_deliveries', 'sst_epcs'], true)) {
                $changes = SstPpe::beforeSave($table, $changes, $old);
            }
            if (in_array($table, ['sst_courses', 'sst_course_requirements', 'sst_trainings', 'sst_training_participants'], true)) {
                $changes = SstTrainings::beforeSave($table, $changes, $old);
            }
            if (in_array($table, SstCipa::TABLES, true)) {
                $changes = SstCipa::beforeSave($table, $changes, $old);
            }
            if (in_array($table, SstInspections::TABLES, true)) {
                $changes = SstInspections::beforeSave($table, $changes, $old);
            }
            if ($table === 'sst_psy_surveys') {
                $changes = SstPsychosocial::beforeSave($table, $changes, $old);
            }
            if ($table === 'sst_documents') {
                $changes = SstPortal::beforeSave($table, $changes, $old);
            }
            if (in_array($table, SstClinic::TABLES, true)) {
                $changes = SstClinic::beforeSave($table, $changes, $old);
            }
        }
        if (in_array($table, ['crm_leads', 'crm_columns', 'crm_fields'], true)) {
            $changes = CrmRules::apply($table, $changes, array_merge($old, $changes), false, $old);
        }
        if ($table === 'crm_pipelines' && array_key_exists('status_tabs', $changes)) {
            $changes['status_tabs'] = CrmRules::statusTabs($changes['status_tabs'], (string) ($old['tenant_id'] ?? ''));
        }
        if ($table === 'crm_leads' && array_key_exists('origin', $changes) && ! $viewer->isService) {
            $changes['origin'] = Origins::fromUser($changes['origin'], $old['origin'] ?? null);
        }
        if ($table === 'quick_replies') {
            $changes = TemplateAccess::check($changes, $old, $viewer);
        }

        switch ($table) {
            case 'contacts':
            case 'crm_leads':
                // Quem vê os dados mascarados não pode gravar a máscara por cima do valor real
                if (in_array((string) ($old['tenant_id'] ?? ''), Access::maskedContactTenants($viewer), true)) {
                    unset($changes['phone'], $changes['email']);
                }
                // Dono da carteira: só administrador ou supervisor troca (a carteirização automática usa o sistema)
                if ($table === 'contacts' && ! $viewer->isService && ! $viewer->isSuperAdmin && ! Access::manages($viewer, $old['tenant_id'] ?? null)) {
                    unset($changes['owner_id'], $changes['owner_until']);
                }
                // Dono trocado à mão: a carteira começa de novo com o prazo da empresa
                if ($table === 'contacts' && array_key_exists('owner_id', $changes) && ! array_key_exists('owner_until', $changes)
                    && ($changes['owner_id'] ?? null) !== ($old['owner_id'] ?? null)) {
                    $changes['owner_until'] = empty($changes['owner_id']) ? null : ContactWallets::until($old['tenant_id'] ?? null);
                }
                break;
            case 'profiles':
                // O próprio atendente edita o perfil, mas o perfil de acesso só quem administra a empresa troca
                if (! $viewer->isAdminOf($old['tenant_id'] ?? null)) {
                    unset($changes['access_profile_id'], $changes['campaign_access'], $changes['template_access']);
                }
                break;
            case 'invoices':
                $merged = array_merge($old, $changes);
                $computed = self::markOverdue($merged);
                if (($computed['status'] ?? null) !== ($merged['status'] ?? null)) {
                    $changes['status'] = $computed['status'];
                }
                break;
            case 'landing_page_settings':
                self::validateSupportChatMode(array_merge($old, $changes));
                break;
            case 'tickets':
                // Canal que exige etiqueta para encerrar: vale para o atendente, não para o sistema
                if (($changes['status'] ?? null) === 'closed' && ($old['status'] ?? null) !== 'closed' && ! $viewer->isService) {
                    $reason = app(AttendanceMessages::class)->closeBlockedReason(self::decode('tickets', array_merge($old, $changes)));
                    if ($reason !== null) {
                        throw new DataException($reason, 422, 'tag_required');
                    }
                }
                // Empresa que exige motivo ao resolver (Configurações da empresa)
                if (($changes['status'] ?? null) === 'closed' && ($old['status'] ?? null) !== 'closed' && ! $viewer->isService
                    && trim((string) (array_key_exists('close_reason', $changes) ? $changes['close_reason'] : ($old['close_reason'] ?? ''))) === ''
                    && (bool) DB::table('tenants')->where('id', $old['tenant_id'] ?? null)->value('require_close_reason')) {
                    throw new DataException('Informe o motivo do encerramento.', 422, 'close_reason_required');
                }
                break;
            case 'tenants':
                // Plano, validade, limites e revenda só mudam pelo administrador do sistema ou pelo pagamento
                if (! $viewer->isSuperAdmin && ! $viewer->isService && ! array_intersect(PlatformTeam::BILLING_AREAS, $viewer->platformAreas)) {
                    $changes = array_diff_key($changes, array_flip(['expiry_date', 'subscription_status', 'plan_id', 'is_active', 'max_users', 'max_tickets', 'max_connections',
                        'is_partner', 'is_demo', 'partner_max_clients', 'parent_tenant_id',
                        'partner_payout_mode', 'partner_split_accounts', 'partner_fee_percent',
                        'partner_wallet_balance', 'partner_wallet_empty_since', 'wallet_suspended_status',
                        'partner_suspended_at', 'partner_hold_status', 'partner_allowed_modules', 'partner_grace_days', 'partner_low_balance']));
                }
                $changes = ContactWallets::validateSettings($changes);
                // Plano Revendedor parceiro: a empresa vira revendedora
                if (isset($changes['plan_id']) && $changes['plan_id'] !== ($old['plan_id'] ?? null) && empty($old['is_partner']) && DefaultPlans::isPartnerPlan($changes['plan_id'])) {
                    $changes['is_partner'] = true;
                }
                break;
            case 'payment_gateways':
                if (array_key_exists('config', $changes)) {
                    $changes['config'] = json_encode(GatewayConfig::protect(GatewayConfig::decode($changes['config']), GatewayConfig::decode($old['config'] ?? [])), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    $changes['api_key_encrypted'] = null;
                }
                break;
        }

        return $changes;
    }

    public static function beforeDelete(string $table, array $old, Viewer $viewer): void
    {
        self::guardOwner($table, $old, $old, $viewer);
        if ($table === 'plans') {
            DefaultPlans::beforeDelete($old);
        }
        if ($table === 'crm_columns') {
            CrmRules::checkColumnDelete($old);
        }
        if ($table === 'quick_replies') {
            TemplateAccess::checkDelete($old, $viewer);
        }
        if (str_starts_with($table, 'sst_')) {
            SstRules::checkDelete($table, $old);
            if ($table === 'sst_programs') {
                SstPrograms::checkDelete($old);
            }
            SstPcmso::checkDelete($table, $old);
            SstPpe::checkDelete($table, $old);
            SstTrainings::checkDelete($table, $old);
            SstCipa::checkDelete($table, $old);
            SstInspections::checkDelete($table, $old);
            if ($table === 'sst_psy_surveys') {
                SstPsychosocial::checkDelete($old);
            }
        }
    }

    // ------------------------------------------------------------------ depois

    public static function afterInsert(string $table, array $row, Viewer $viewer): void
    {
        if (self::$muted || ! $row) {
            return;
        }
        self::safely(function () use ($table, $row, $viewer) {
            switch ($table) {
                case 'tickets':
                    if (! empty($row['assigned_to'])) {
                        self::adjustTicketCount($row['assigned_to'], +1);
                        ContactWallets::claim($row['tenant_id'] ?? null, $row['contact_id'] ?? null, $row['assigned_to'], $row['queue_id'] ?? null, 'first_ticket');
                    }
                    self::createCrmLead($row);
                    break;
                case 'messages':
                    self::afterMessage($row);
                    break;
                case 'profiles':
                    self::ensureFirstSuperAdmin($row['id']);
                    break;
                case 'channels':
                    if (in_array($row['type'] ?? null, RegisterChannelWebhook::AUTO, true)) {
                        RegisterChannelWebhook::enqueue($row['id']);
                    }
                    break;
                case 'crm_leads':
                    CrmAutomations::onStageEnter($row, null);
                    Origins::forLead($row);
                    break;
                case 'sst_employees':
                    SstRules::recordHistory($row, null);
                    break;
                case 'sst_risk_matrices':
                    SstRules::afterMatrixSaved($row);
                    break;
                case 'sst_machine_findings':
                    SstRules::refreshMachine($row['machine_id'] ?? null);
                    break;
                case 'sst_exam_schedules':
                    SstSchedule::sync($row);
                    break;
                case 'sst_accidents':
                    SstLeaves::syncAccident($row);
                    break;
                case 'sst_ppe_deliveries':
                    SstPpe::afterDeliveryInsert($row, $viewer);
                    break;
                case 'sst_epcs':
                    SstPpe::syncEpc($row, null);
                    break;
                case 'sst_trainings':
                    SstTrainings::afterTrainingSave($row, null);
                    break;
                case 'sst_training_participants':
                    SstTrainings::afterParticipantSave($row);
                    break;
                case 'sst_cipa_terms':
                    SstCipa::afterTermSave($row, null);
                    break;
                case 'sst_cipa_meetings':
                    SstCipa::syncMeeting($row);
                    break;
                case 'sst_inspections':
                    SstInspections::afterInspectionSave($row, null);
                    break;
            }
        });
        self::safely(fn () => self::emitInsert($table, $row));
        self::audit($table, 'INSERT', null, $row, $viewer);
        self::realtime($table, 'INSERT', $row, null);
    }

    public static function afterUpdate(string $table, array $new, array $old, Viewer $viewer): void
    {
        if (self::$muted || ! $new) {
            return;
        }
        self::safely(function () use ($table, $new, $old, $viewer) {
            switch ($table) {
                case 'crm_leads':
                    if (($new['column_id'] ?? null) !== ($old['column_id'] ?? null)) {
                        CrmAutomations::onStageEnter($new, $old['column_id'] ?? null);
                    }
                    $closed = fn (array $l) => ($l['status'] ?? 'open') !== 'open' || ! empty($l['deleted_at']);
                    if ($closed($new) && ! $closed($old) && ! empty($new['contact_id']) && ($new['column_id'] ?? null) === ($old['column_id'] ?? null)) {
                        CrmAutomations::stopSequences((string) $new['column_id'], (string) $new['contact_id']);
                    }
                    // Negócio ganho: o contato entra na carteira de quem atende (ou de quem marcou o ganho)
                    if (($new['status'] ?? null) === 'won' && ($old['status'] ?? null) !== 'won' && ! empty($new['contact_id'])) {
                        $t = empty($new['ticket_id']) ? null : DB::table('tickets')->where('id', $new['ticket_id'])->first(['assigned_to', 'queue_id']);
                        ContactWallets::claim($new['tenant_id'] ?? null, $new['contact_id'], $t->assigned_to ?? $viewer->id, $t->queue_id ?? null, 'won');
                    }
                    break;
                case 'sst_employees':
                    SstRules::recordHistory($new, $old);
                    break;
                case 'sst_risk_matrices':
                    SstRules::afterMatrixSaved($new);
                    break;
                case 'sst_programs':
                    SstPrograms::afterUpdate($new, $old);
                    break;
                case 'sst_actions':
                    SstRules::syncActionTask($new, $old);
                    SstRules::syncActionFindings($new, $old);
                    break;
                case 'sst_machine_findings':
                    SstRules::refreshMachine($new['machine_id'] ?? null);
                    if (($old['machine_id'] ?? null) !== ($new['machine_id'] ?? null)) {
                        SstRules::refreshMachine($old['machine_id'] ?? null);
                    }
                    break;
                case 'tasks':
                    SstRules::syncTaskAction($new, $old);
                    SstPpe::syncTaskEpc($new, $old);
                    break;
                case 'sst_exam_schedules':
                    SstSchedule::sync($new);
                    break;
                case 'sst_accidents':
                    SstLeaves::syncAccident($new);
                    break;
                case 'sst_ppe_deliveries':
                    SstPpe::afterDeliveryUpdate($new, $old, $viewer);
                    break;
                case 'sst_epcs':
                    SstPpe::syncEpc($new, $old);
                    break;
                case 'sst_trainings':
                    SstTrainings::afterTrainingSave($new, $old);
                    break;
                case 'sst_training_participants':
                    SstTrainings::afterParticipantSave($new);
                    break;
                case 'sst_cipa_terms':
                    SstCipa::afterTermSave($new, $old);
                    break;
                case 'sst_cipa_meetings':
                    SstCipa::syncMeeting($new);
                    break;
                case 'sst_inspections':
                    SstInspections::afterInspectionSave($new, $old);
                    break;
                case 'sst_reports':
                    SstInspections::afterReportUpdate($new, $old);
                    break;
                case 'sst_psy_surveys':
                    // Mudou a situação, a anterior, o mínimo ou os setores: o resultado é refeito
                    foreach (['status', 'previous_id', 'min_group', 'sector_ids'] as $col) {
                        if (($new[$col] ?? null) !== ($old[$col] ?? null)) {
                            SstPsychosocial::refresh($new['id']);
                            break;
                        }
                    }
                    break;
                case 'tickets':
                    $attendance = app(AttendanceMessages::class);
                    $ticket = self::decode('tickets', $new);
                    // Saudação de quem assumiu e aviso de transferência (Canais › Configurar › Atendimento)
                    $attendance->onTicketChanged($ticket, self::decode('tickets', $old));
                    // Pesquisa automática ao encerrar (quando ativada), depois da despedida
                    if (($new['status'] ?? null) === 'closed' && ($old['status'] ?? null) !== 'closed') {
                        $hidden = AttendanceMessages::hiddenClose($ticket, self::decode('tickets', $old));
                        if (! $hidden && ! AttendanceMessages::autoClosed($ticket)) {
                            $attendance->onTicketClosed($ticket);
                        }
                        $svc = app(EvaluationService::class);
                        if (! $hidden && $svc->shouldAutoSend($ticket)) {
                            $svc->send($ticket);
                        }
                    }
                    // Transferido para uma fila sem atendente: distribuição automática da fila (rodízio ou menor carga)
                    if (! empty($new['queue_id']) && ($new['queue_id'] ?? null) !== ($old['queue_id'] ?? null) && empty($new['assigned_to'])) {
                        app(TicketDistributor::class)->assign($ticket);
                    }
                    if (($new['assigned_to'] ?? null) !== ($old['assigned_to'] ?? null)) {
                        if (! empty($new['assigned_to'])) {
                            self::adjustTicketCount($new['assigned_to'], +1);
                            ContactWallets::claim($new['tenant_id'] ?? null, $new['contact_id'] ?? null, $new['assigned_to'], $new['queue_id'] ?? null, 'first_ticket');
                        }
                        if (! empty($old['assigned_to'])) {
                            self::adjustTicketCount($old['assigned_to'], -1);
                        }
                    }
                    break;
                case 'invoices':
                    if (($new['status'] ?? null) !== ($old['status'] ?? null)) {
                        self::writeAudit($viewer, $new['tenant_id'] ?? null, 'STATUS_CHANGE', 'invoices', $new['id'],
                            ['old_status' => $old['status'] ?? null],
                            ['new_status' => $new['status'] ?? null, 'approved_by' => $viewer->id]);
                    }
                    break;
                case 'subscriptions':
                    self::subscriptionExpiry($new, $old);
                    break;
                case 'tenants':
                    if (($new['custom_domain'] ?? null) !== ($old['custom_domain'] ?? null)) {
                        self::updateTelegramWebhookUrls($new);
                    }
                    break;
                case 'channels':
                    if (in_array($new['type'] ?? null, RegisterChannelWebhook::AUTO, true)) {
                        $a = (array) (self::decode('channels', $new)['config'] ?? []);
                        $b = (array) (self::decode('channels', $old)['config'] ?? []);
                        $changed = array_filter(RegisterChannelWebhook::FIELDS, fn ($k) => ($a[$k] ?? null) !== ($b[$k] ?? null));
                        $activated = ($new['status'] ?? null) === 'active' && ($old['status'] ?? null) !== 'active';
                        if ($changed || $activated) {
                            RegisterChannelWebhook::enqueue($new['id']);
                        }
                    }
                    break;
            }
        });
        self::safely(fn () => self::emitUpdate($table, $new, $old));
        self::audit($table, 'UPDATE', $old, $new, $viewer);
        self::realtime($table, 'UPDATE', $new, $old);
    }

    public static function afterDelete(string $table, array $old, Viewer $viewer): void
    {
        if (self::$muted) {
            return;
        }
        self::safely(function () use ($table, $old, $viewer) {
            if ($table === 'tickets' && ! empty($old['assigned_to'])) {
                self::adjustTicketCount($old['assigned_to'], -1);
            }
            if ($table === 'sst_employees') {
                DB::table('sst_employee_history')->where('employee_id', $old['id'])->delete();
            }
            if ($table === 'sst_machine_findings') {
                SstRules::refreshMachine($old['machine_id'] ?? null);
            }
            if ($table === 'sst_asos') {
                DB::table('sst_employee_exams')->where('aso_id', $old['id'])->delete();
                DB::table('sst_exam_schedules')->where('aso_id', $old['id'])->update(['aso_id' => null]);
            }
            if ($table === 'sst_accidents') {
                SstLeaves::accidentRemoved($old);
            }
            if ($table === 'sst_ppe_deliveries') {
                SstPpe::deliveryRemoved($old, $viewer);
            }
            if ($table === 'sst_epcs') {
                SstPpe::epcRemoved($old);
            }
            if ($table === 'tasks') {
                SstPpe::taskRemoved($old);
            }
            if ($table === 'sst_trainings') {
                SstTrainings::trainingRemoved($old);
            }
            if ($table === 'sst_training_participants') {
                SstTrainings::participantRemoved($old);
            }
            if ($table === 'sst_cipa_terms') {
                SstCipa::termRemoved($old);
            }
            if ($table === 'sst_cipa_meetings') {
                SstCipa::meetingRemoved($old);
            }
            if ($table === 'sst_work_orders') {
                DB::table('sst_work_order_signs')->where('order_id', $old['id'])->delete();
            }
            if ($table === 'sst_exam_schedules') {
                SstSchedule::removed($old);
            }
            if ($table === 'channels' && in_array($old['type'] ?? null, ['evolution_go', 'whatsapp_bob'], true)) {
                EvolutionGoService::forChannel($old)->onChannelDeleted(self::decode('channels', $old));
            }
        });
        self::audit($table, 'DELETE', $old, null, $viewer);
        self::realtime($table, 'DELETE', null, $old);
    }

    // ------------------------------------------------------------------ eventos externos

    private static function emitInsert(string $table, array $row): void
    {
        $row = self::decode($table, $row);
        switch ($table) {
            case 'tickets':
                EventBus::emit($row['tenant_id'] ?? null, 'ticket.created', $row);
                break;
            case 'contacts':
                EventBus::emit($row['tenant_id'] ?? null, 'contact.created', $row);
                break;
            case 'tasks':
                EventBus::emit($row['tenant_id'] ?? null, 'task.created', $row);
                break;
            case 'evaluations':
                EventBus::emit($row['tenant_id'] ?? null, 'evaluation.received', $row);
                break;
            case 'messages':
                if (! empty($row['ticket_id']) && (! empty($row['is_from_contact']) || ! empty($row['is_private']))) {
                    $ticket = DB::table('tickets')->where('id', $row['ticket_id'])->first(['tenant_id', 'channel_id', 'queue_id']);
                    if ($ticket) {
                        $event = ! empty($row['is_from_contact']) ? 'message.received' : 'note.created';
                        EventBus::emit($ticket->tenant_id, $event, $row + ['channel_id' => $ticket->channel_id, 'queue_id' => $ticket->queue_id]);
                    }
                }
                break;
            case 'crm_leads':
                EventBus::emit($row['tenant_id'] ?? null, 'lead.created', $row);
                break;
            case 'quick_replies':
                EventBus::emit($row['tenant_id'] ?? null, 'template.created', $row);
                break;
        }
    }

    private static function emitUpdate(string $table, array $new, array $old): void
    {
        $tenant = $new['tenant_id'] ?? null;
        if ($table === 'tickets') {
            $data = self::decode('tickets', $new);
            if (($new['status'] ?? null) !== ($old['status'] ?? null)) {
                EventBus::emit($tenant, 'ticket.status_changed', $data + ['old_status' => $old['status'] ?? null]);
                if (($new['status'] ?? null) === 'closed') {
                    EventBus::emit($tenant, 'ticket.closed', $data);
                }
            }
            if (! empty($new['assigned_to']) && ($new['assigned_to'] ?? null) !== ($old['assigned_to'] ?? null)) {
                EventBus::emit($tenant, 'ticket.assigned', $data);
            }
            if (($new['queue_id'] ?? null) !== ($old['queue_id'] ?? null) && ! empty($old['queue_id'])) {
                EventBus::emit($tenant, 'ticket.transferred', $data + ['old_queue_id' => $old['queue_id']]);
            }
        }
        if ($table === 'crm_leads') {
            $data = self::decode('crm_leads', $new);
            if (($new['column_id'] ?? null) !== ($old['column_id'] ?? null)) {
                EventBus::emit($tenant, 'lead.stage_changed', $data + ['old_column_id' => $old['column_id'] ?? null]);
            }
            if (in_array($new['status'] ?? null, ['won', 'lost'], true) && ($new['status'] ?? null) !== ($old['status'] ?? null)) {
                EventBus::emit($tenant, 'lead.'.$new['status'], $data);
            }
        }
        if ($table === 'contacts') {
            $tags = fn ($v) => array_values((array) (is_string($v) ? json_decode($v, true) : $v));
            $now = $tags($new['tags'] ?? null);
            $before = $tags($old['tags'] ?? null);
            if (array_diff($now, $before) || array_diff($before, $now)) {
                EventBus::emit($tenant, 'contact.tags_changed', self::decode('contacts', $new) + [
                    'tags_added' => array_values(array_diff($now, $before)), 'tags_removed' => array_values(array_diff($before, $now)),
                ]);
            }
        }
        if ($table === 'invoices' && ($new['status'] ?? null) === 'paid' && ($old['status'] ?? null) !== 'paid') {
            EventBus::emit($tenant, 'invoice.paid', self::decode('invoices', $new));
        }
    }

    // ------------------------------------------------------------------ regras

    /**
     * Isolamento entre empresas: ninguém grava um registro em uma empresa que não é a sua, nem move um
     * registro (ou o próprio perfil) para outra empresa. Vale para todas as tabelas com tenant_id, além
     * das regras de app/Data/policies.php. O administrador do sistema e as rotinas do servidor passam.
     */
    /**
     * O dono do sistema continua sendo o super admin: só ele dá papel de super admin ou acesso à
     * plataforma (platform_*) e só ele mexe no perfil e nos papéis de um super admin.
     */
    private static function guardOwner(string $table, array $row, ?array $old, Viewer $viewer): void
    {
        if ($viewer->isSuperAdmin || $viewer->isService || ! in_array($table, ['user_roles', 'profiles'], true)) {
            return;
        }
        $denied = new DataException('Somente o administrador do sistema altera esta conta ou estas permissões.', 403, 'forbidden');
        if ($table === 'user_roles') {
            foreach ([$row['role'] ?? null, $old['role'] ?? null] as $role) {
                if ($role === 'super_admin' || PlatformTeam::isRole($role)) {
                    throw $denied;
                }
            }
        }
        // Equipe da Empresa Master: só quem administra a Empresa Master cuida dela (a equipe da plataforma não)
        $master = MasterTenant::id();
        $self = $table === 'profiles' && ($old['id'] ?? $row['id'] ?? null) === $viewer->id;
        if ($master && ! $self && in_array($master, [$row['tenant_id'] ?? null, $old['tenant_id'] ?? null], true) && ! $viewer->isAdminOf($master)) {
            throw $denied;
        }
        $userId = $table === 'profiles' ? ($old['id'] ?? null) : ($old['user_id'] ?? $row['user_id'] ?? null);
        if ($old !== null && $userId && DB::table('user_roles')->where('user_id', $userId)->where('role', 'super_admin')->exists()) {
            throw $denied;
        }
    }

    private static function guardTenant(string $table, array $row, ?array $old, Viewer $viewer): void
    {
        if ($viewer->isSuperAdmin || $viewer->isService || ! Schema::hasColumn($table, 'tenant_id') || ! array_key_exists('tenant_id', $row)) {
            return;
        }
        // Equipe da plataforma (ex.: área Empresas) grava nas empresas clientes
        if (PlatformTeam::coversTable($viewer->platformAreas, $table, $old === null ? 'insert' : 'update')) {
            return;
        }
        $new = $row['tenant_id'] !== null ? (string) $row['tenant_id'] : null;
        $current = $old !== null && ($old['tenant_id'] ?? null) !== null ? (string) $old['tenant_id'] : null;
        if ($old !== null && $new === $current) {
            return;
        }
        $denied = new DataException('Sem permissão para gravar dados em outra empresa.', 403, 'forbidden');
        if ($table === 'profiles') {
            // A empresa do perfil define o que a pessoa enxerga: só muda quem administra a empresa de
            // origem e a de destino (ninguém troca a própria empresa)
            if (($new !== null && ! $viewer->isAdminOf($new)) || ($current !== null && ! $viewer->isAdminOf($current))) {
                throw $denied;
            }

            return;
        }
        if ($new !== null && ! $viewer->canAccessTenant($new)) {
            throw $denied;
        }
    }

    /** Ação personalizada só abre endereço http(s) (nada de javascript: ou data:). */
    private static function checkActionUrl(array $row): void
    {
        if (array_key_exists('url', $row) && ! preg_match('#^https?://[^\s]+$#i', (string) $row['url'])) {
            throw new DataException('O endereço da ação precisa começar com https:// (ou http://).', 422);
        }
        if (array_key_exists('placement', $row) && ! in_array($row['placement'], ['conversation', 'menu'], true)) {
            throw new DataException('Local da ação inválido.', 422);
        }
    }

    private static function markOverdue(array $row): array
    {
        if (($row['status'] ?? null) === 'pending' && ! empty($row['due_date']) && strtotime((string) $row['due_date'].' UTC') < time()) {
            $row['status'] = 'overdue';
        }

        return $row;
    }

    /** Canais (conexões) contratados no plano da empresa: features.num_connections. */
    private static function checkChannelLimit(array $row, Viewer $viewer): void
    {
        if ($viewer->isSuperAdmin || empty($row['tenant_id']) || \App\Support\MasterTenant::is((string) $row['tenant_id'])) {
            return;
        }
        // Limite individual da empresa (Empresas › Editar) vale antes do limite do plano
        $tenant = DB::table('tenants')->where('id', $row['tenant_id'])->first(['plan_id', 'max_connections']);
        $features = $tenant?->plan_id ? json_decode((string) DB::table('plans')->where('id', $tenant->plan_id)->value('features'), true) : null;
        $limit = (int) ($tenant?->max_connections ?? $features['num_connections'] ?? 0);
        if ($limit > 0 && DB::table('channels')->where('tenant_id', $row['tenant_id'])->count() >= $limit) {
            throw new DataException("Limite de {$limit} canais do plano atingido. Fale com o suporte para ampliar o plano.", 403);
        }
    }

    /**
     * Atendimentos abertos pela equipe no mês (tenants.max_tickets, vindo do plano). As conversas que
     * chegam pelos canais nunca são barradas: o cliente não pode ficar sem resposta.
     */
    private static function checkTicketLimit(array $row, Viewer $viewer): void
    {
        if ($viewer->isSuperAdmin || empty($row['tenant_id']) || \App\Support\MasterTenant::is((string) $row['tenant_id'])) {
            return;
        }
        $limit = (int) DB::table('tenants')->where('id', $row['tenant_id'])->value('max_tickets');
        $since = now()->utc()->startOfMonth()->format('Y-m-d H:i:s.u');
        if ($limit > 0 && DB::table('tickets')->where('tenant_id', $row['tenant_id'])->where('created_at', '>=', $since)->count() >= $limit) {
            throw new DataException("Limite de {$limit} atendimentos por mês do plano atingido. As conversas dos clientes continuam chegando normalmente.", 403);
        }
    }

    private static function validateSupportChatMode(array $row): void
    {
        $mode = $row['support_chat_mode'] ?? null;
        if ($mode !== null && ! in_array($mode, ['direct', 'webchat', 'both', 'disabled'], true)) {
            throw new DataException("Modo de chat de suporte inválido: {$mode}", 400);
        }
    }

    private static function adjustTicketCount(string $userId, int $delta): void
    {
        if ($delta > 0) {
            DB::table('profiles')->where('id', $userId)->increment('current_ticket_count');
        } else {
            DB::table('profiles')->where('id', $userId)->where('current_ticket_count', '>', 0)->decrement('current_ticket_count');
        }
    }

    private static function createCrmLead(array $ticket): void
    {
        if (empty($ticket['tenant_id']) || empty($ticket['contact_id'])) {
            return;
        }
        // Primeira etapa do primeiro painel de vendas (painéis na lixeira ficam de fora)
        $columnId = DB::table('crm_columns')->where('crm_columns.tenant_id', $ticket['tenant_id'])
            ->leftJoin('crm_pipelines', 'crm_pipelines.id', '=', 'crm_columns.pipeline_id')
            ->where(fn ($q) => $q->whereNull('crm_columns.pipeline_id')->orWhere(fn ($q) => $q->whereNull('crm_pipelines.deleted_at')->where('crm_pipelines.kind', 'sales')))
            ->orderByRaw('crm_pipelines.position is null, crm_pipelines.position')->orderBy('crm_columns.position')->value('crm_columns.id');
        if (! $columnId) {
            return;
        }
        if (DB::table('crm_leads')->where('ticket_id', $ticket['id'])->exists()) {
            return;
        }
        $contact = DB::table('contacts')->where('id', $ticket['contact_id'])->first();
        if (! $contact) {
            return;
        }
        $now = self::now();
        $lead = [
            'id' => Schema::newId(),
            'tenant_id' => $ticket['tenant_id'],
            'column_id' => $columnId,
            'ticket_id' => $ticket['id'],
            'contact_id' => $contact->id,
            'name' => $contact->name,
            'email' => $contact->email,
            'phone' => $contact->phone,
            'position' => (int) DB::table('crm_leads')->where('column_id', $columnId)->max('position') + 1,
            'stage_entered_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        DB::table('crm_leads')->insert($lead);
        CrmAutomations::onStageEnter($lead, null);
        Origins::forLead($lead);
    }

    private static function afterMessage(array $msg): void
    {
        // Mensagem para enviar (tela do atendente ou resposta automática): agenda o envio
        if (($msg['status'] ?? null) === 'sending' && empty($msg['is_from_contact']) && empty($msg['is_private']) && ! empty($msg['ticket_id'])) {
            $ticket = DB::table('tickets')->where('id', $msg['ticket_id'])->first(['channel_id', 'channel']);
            $type = $ticket?->channel_id ? DB::table('channels')->where('id', $ticket->channel_id)->value('type') : ($ticket->channel ?? null);
            if (ChannelManager::supports($type)) {
                ChannelManager::queue($msg['id'], SendDelay::remaining($msg));
            }
        }

        // Resposta do atendente: assume o ticket se ninguém assumiu (nota interna não assume)
        if (empty($msg['is_from_contact']) && empty($msg['is_private']) && ! empty($msg['sender_id']) && ! empty($msg['ticket_id'])) {
            $ticket = DB::table('tickets')->where('id', $msg['ticket_id'])->whereNull('assigned_to')->first();
            // Super admin dando suporte em outra empresa: responde sem assumir a conversa (sem saudação
            // de quem assumiu, sem mudar o atendente)
            if ($ticket && self::isSupportIntervention((string) $msg['sender_id'], (string) $ticket->tenant_id)) {
                $ticket = null;
            }
            if ($ticket) {
                $old = (array) $ticket;
                // Quem respondeu um atendimento aguardando (ex.: espiando) aceita: fica dele e sai de "Pendente", como no botão Aceitar
                $accept = ['assigned_to' => $msg['sender_id'], 'updated_at' => self::now()];
                if ($ticket->status === 'pending') {
                    $accept['status'] = 'open';
                }
                DB::table('tickets')->where('id', $ticket->id)->update($accept);
                $new = (array) DB::table('tickets')->where('id', $ticket->id)->first();
                self::afterUpdate('tickets', $new, $old, Viewer::service());
            }
        }
        // Cliente respondeu: sai das sequências que param na resposta
        if (! empty($msg['is_from_contact']) && ! empty($msg['ticket_id'])) {
            $contactId = DB::table('tickets')->where('id', $msg['ticket_id'])->value('contact_id');
            if ($contactId) {
                SequenceService::replied((string) $contactId);
            }
        }
        // Áudio do cliente: transcrição automática, se a empresa ligou (Configurações da empresa)
        if (! empty($msg['is_from_contact']) && Transcriber::isAudio($msg) && ! empty($msg['ticket_id'])
            && DB::table('tickets')->join('tenants', 'tenants.id', '=', 'tickets.tenant_id')->where('tickets.id', $msg['ticket_id'])->value('tenants.auto_transcribe')) {
            TranscribeAudio::dispatch($msg['id']);
        }
        // Mensagem do contato: atualiza "visto por último"
        if (! empty($msg['is_from_contact']) && ! empty($msg['contact_id'])) {
            $meta = DB::table('contacts')->where('id', $msg['contact_id'])->value('metadata');
            $meta = is_string($meta) ? (json_decode($meta, true) ?: []) : [];
            $meta['last_seen'] = Schema::isoDate(now());
            DB::table('contacts')->where('id', $msg['contact_id'])->update(['metadata' => json_encode($meta, JSON_UNESCAPED_UNICODE)]);
        }
    }

    /** Super admin que não faz parte da empresa da conversa (suporte do dono do sistema). */
    private static function isSupportIntervention(string $userId, string $tenantId): bool
    {
        $support = DB::table('user_roles')->where('user_id', $userId)
            ->where(fn ($q) => $q->where('role', 'super_admin')->orWhere(fn ($p) => $p->where('role', PlatformTeam::role('suporte'))->where('tenant_id', MasterTenant::id())));
        if (! $support->exists()) {
            return false;
        }

        return ! DB::table('profiles')->where('id', $userId)->where('tenant_id', $tenantId)->exists()
            && ! DB::table('user_roles')->where('user_id', $userId)->where('tenant_id', $tenantId)->exists();
    }

        private static function ensureFirstSuperAdmin(string $userId): void
    {
        if (DB::table('user_roles')->where('role', 'super_admin')->exists()) {
            return;
        }
        DB::table('user_roles')->insertOrIgnore([
            'id' => Schema::newId(),
            'user_id' => $userId,
            'role' => 'super_admin',
            'tenant_id' => null,
            'created_at' => self::now(),
        ]);
    }

    /** Assinatura venceu: gera a fatura de renovação e marca como expirada. */
    private static function subscriptionExpiry(array $new, array $old): void
    {
        $expires = $new['expires_at'] ?? null;
        if (! $expires || ($new['status'] ?? null) !== 'active' || strtotime($expires.' UTC') > time()) {
            return;
        }
        $oldExpires = $old['expires_at'] ?? null;
        if ($oldExpires && strtotime($oldExpires.' UTC') <= time()) {
            return;
        }
        $plan = DB::table('plans')->where('id', $new['plan_id'])->first();
        if (! $plan) {
            return;
        }
        $pending = DB::table('invoices')->where('subscription_id', $new['id'])->where('status', 'pending')->exists();
        if (! $pending) {
            $gatewayId = DB::table('payment_gateways')->where('tenant_id', $new['tenant_id'])->where('is_active', true)->value('id');
            Store::system()->insert('invoices', [
                'tenant_id' => $new['tenant_id'],
                'subscription_id' => $new['id'],
                'amount' => $plan->price,
                'currency' => $plan->currency,
                'due_date' => now()->addDays(7),
                'status' => 'pending',
                'description' => 'Renovação - '.$plan->name,
                'metadata' => [
                    'gateway_id' => $gatewayId,
                    'plan_name' => $plan->name,
                    'billing_period' => $plan->billing_period,
                    'auto_generated' => true,
                ],
            ]);
            DB::table('subscriptions')->where('id', $new['id'])->update(['status' => 'expired', 'updated_at' => self::now()]);
        }
    }

    /** O endereço público mudou: recadastra o webhook dos bots do Telegram da empresa. */
    private static function updateTelegramWebhookUrls(array $tenant): void
    {
        $ids = DB::table('channels')->where('tenant_id', $tenant['id'])->where('type', 'telegram')->where('status', 'active')->pluck('id');
        foreach ($ids as $id) {
            RegisterChannelWebhook::enqueue($id);
        }
    }

    // ------------------------------------------------------------------ auditoria

    private static function audit(string $table, string $action, ?array $old, ?array $new, Viewer $viewer): void
    {
        if (self::$muted || ! in_array($table, self::AUDITED, true)) {
            return;
        }
        $row = $new ?? $old ?? [];
        $tenantId = $table === 'tenants' ? ($row['id'] ?? null) : ($row['tenant_id'] ?? null);
        $old = $old ? self::decode($table, $old) : null;
        $new = $new ? self::decode($table, $new) : null;
        if ($action === 'UPDATE' && $old && $new) {
            // guarda só o que mudou; ignora mudanças automáticas (última mensagem, contadores, datas)
            $changed = array_keys(array_filter($new, fn ($v, $k) => ! in_array($k, self::AUDIT_NOISE, true) && json_encode($v) !== json_encode($old[$k] ?? null), ARRAY_FILTER_USE_BOTH));
            if (! $changed) {
                return;
            }
            $old = array_intersect_key($old, array_flip($changed));
            $new = array_intersect_key($new, array_flip($changed));
            if (count($changed) === 1 && $changed[0] === 'status') {
                $action = 'STATUS_CHANGE';
            }
        }
        self::writeAudit($viewer, $tenantId, $action, $table, $row['id'] ?? null, $old, $new);
    }

    private static function writeAudit(Viewer $viewer, ?string $tenantId, string $action, string $entity, ?string $entityId, ?array $old, ?array $new): void
    {
        self::safely(function () use ($viewer, $tenantId, $action, $entity, $entityId, $old, $new) {
            $request = app()->bound('request') ? request() : null;
            DB::table('audit_logs')->insert([
                'id' => Schema::newId(),
                'user_id' => $viewer->id,
                'tenant_id' => $tenantId,
                'action' => $action,
                'entity_type' => $entity,
                'entity_id' => $entityId,
                'old_data' => $old !== null ? json_encode(self::redact($old), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
                'new_data' => $new !== null ? json_encode(self::redact($new), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
                'ip_address' => $request?->ip(),
                'user_agent' => $request ? mb_substr((string) $request->userAgent(), 0, 500) : null,
                'created_at' => self::now(),
            ]);
        });
    }

    /** Não guarda credenciais no histórico. */
    private static function redact(array $data): array
    {
        foreach ($data as $k => $v) {
            if (preg_match('/(secret|password|token|api_?key|credential|private_key|certificate|csc)/i', (string) $k)) {
                $data[$k] = $v === null ? null : '***';
            } elseif (is_array($v)) {
                $data[$k] = self::redact($v);
            }
        }

        return $data;
    }

    // ------------------------------------------------------------------ tempo real

    private static function realtime(string $table, string $event, ?array $new, ?array $old): void
    {
        if (self::$muted || ! in_array($table, self::REALTIME, true)) {
            return;
        }
        self::safely(function () use ($table, $event, $new, $old) {
            $row = $new ?? $old ?? [];
            $tenantId = $row['tenant_id'] ?? null;
            if (! $tenantId && $table === 'messages' && ! empty($row['ticket_id'])) {
                $tenantId = DB::table('tickets')->where('id', $row['ticket_id'])->value('tenant_id');
            }
            $id = DB::table('realtime_events')->insertGetId([
                'table_name' => $table,
                'event' => $event,
                'tenant_id' => $tenantId,
                'record' => $new !== null ? json_encode(self::decode($table, $new), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
                'old_record' => $old !== null ? json_encode(self::decode($table, $old), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
                'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            ]);
            // Motor em Go: só um aviso "mudou algo" para a empresa. O navegador busca o evento em
            // /realtime, que aplica as regras de leitura de cada tabela (nada sensível passa pelo aviso).
            if ($tenantId) {
                GoEngineBridge::publish((string) $tenantId, 'db', ['id' => (int) $id, 'table' => $table, 'event' => $event]);
            }
        });
    }

    // ------------------------------------------------------------------ apoio

    private static function decode(string $table, array $row): array
    {
        $out = [];
        foreach ($row as $k => $v) {
            $out[$k] = Schema::hasColumn($table, $k) ? Schema::castOut($table, $k, $v) : $v;
        }

        return $out;
    }

    private static function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s.u');
    }

    /** Um efeito colateral com erro não derruba a gravação principal (como no banco antigo). */
    private static function safely(callable $fn): void
    {
        try {
            $fn();
        } catch (DataException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::warning('Regra automática falhou: '.$e->getMessage(), ['exception' => $e]);
        }
    }
}
