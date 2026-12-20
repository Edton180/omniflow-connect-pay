<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Privacy;

use App\Data\Schema;
use App\Support\Audit;
use App\Support\MediaStorage;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Privacidade dos titulares (LGPD, no Brasil, e GDPR e leis equivalentes fora dele).
 *
 * Reúne o que a lei exige que o sistema saiba fazer:
 *  - provar consentimento e recusa (tabela consents);
 *  - entregar os dados de uma pessoa (acesso e portabilidade);
 *  - apagar ou anonimizar esses dados sem quebrar os relatórios da empresa;
 *  - respeitar o descadastro de marketing ("SAIR" no WhatsApp) nos disparos;
 *  - registrar e acompanhar os pedidos dos titulares dentro do prazo.
 *
 * Tudo é por empresa (tenant): uma empresa nunca alcança o titular de outra.
 */
class PrivacyService
{
    /** Palavras que, recebidas do contato, valem como descadastro de marketing. */
    public const OPTOUT_KEYWORDS = ['sair', 'parar', 'pare', 'cancelar', 'descadastrar', 'remover', 'stop', 'unsubscribe', 'nao quero', 'não quero'];

    /** Finalidades aceitas no histórico de consentimento. */
    public const PURPOSES = ['marketing', 'atendimento', 'cookies', 'termos', 'ia', 'gravacao'];

    /** Tipos de pedido do titular (LGPD art. 18 e GDPR cap. III). */
    public const REQUEST_TYPES = ['acesso', 'portabilidade', 'correcao', 'exclusao', 'descadastro', 'oposicao', 'revisao_ia'];

    public const REQUEST_STATUSES = ['aberto', 'em_andamento', 'concluido', 'recusado'];

    /** Padrões da configuração de privacidade de uma empresa. */
    public const DEFAULTS = [
        'dpo_name' => null,
        'dpo_email' => null,
        'dpo_phone' => null,
        'privacy_policy_url' => null,
        'terms_url' => null,
        'policy_version' => null,
        'cookie_banner_enabled' => true,
        'cookie_banner_text' => null,
        'chat_notice_enabled' => true,
        'chat_notice_text' => null,
        'optout_keywords' => self::OPTOUT_KEYWORDS,
        'optout_reply' => 'Pronto, você não vai mais receber nossas mensagens de divulgação. Se precisar de atendimento, escreva aqui que a gente responde.',
        'optout_auto' => true,
        'request_deadline_days' => 15,
        'anonymize_inactive_days' => 0,
        'international_transfer' => false,
        'international_transfer_note' => null,
    ];

    /**
     * Onde ficam dados pessoais de um contato. [tabela => coluna com o id do contato].
     * Usada no acesso, na portabilidade e na exclusão.
     */
    public const CONTACT_TABLES = [
        'contact_notes' => 'contact_id',
        'tickets' => 'contact_id',
        'conversations' => 'contact_id',
        'conversation_metadata' => 'contact_id',
        'evaluations' => 'contact_id',
        'flow_sessions' => 'contact_id',
        'scheduled_messages' => 'contact_id',
        'broadcast_recipients' => 'contact_id',
        'tasks' => 'contact_id',
        'appointments' => 'contact_id',
        'crm_leads' => 'contact_id',
        'sales_opportunities' => 'contact_id',
        'service_orders' => 'contact_id',
        'accounts_receivable' => 'contact_id',
        'calls' => 'contact_id',
        'messages' => 'contact_id',
    ];

    /** Configuração da empresa, já com os padrões no lugar do que não foi preenchido. */
    public function settings(string $tenantId): array
    {
        $row = Schema::has('privacy_settings')
            ? DB::table('privacy_settings')->where('tenant_id', $tenantId)->first()
            : null;
        $out = self::DEFAULTS;
        if ($row) {
            foreach (self::DEFAULTS as $key => $default) {
                $value = $row->$key ?? null;
                if ($value === null || $value === '') {
                    continue;
                }
                $out[$key] = match (true) {
                    is_bool($default) => (bool) $value,
                    is_int($default) => (int) $value,
                    is_array($default) => (array) (json_decode((string) $value, true) ?: $default),
                    default => $value,
                };
            }
        }
        $out['tenant_id'] = $tenantId;
        $out['configured'] = (bool) ($out['dpo_email'] && $out['privacy_policy_url']);

        return $out;
    }

    /** Grava a configuração da empresa (só as chaves conhecidas). */
    public function saveSettings(string $tenantId, array $values, ?string $userId = null): array
    {
        $data = [];
        foreach (self::DEFAULTS as $key => $default) {
            if (! array_key_exists($key, $values)) {
                continue;
            }
            $value = $values[$key];
            $data[$key] = match (true) {
                is_bool($default) => filter_var($value, FILTER_VALIDATE_BOOLEAN),
                is_int($default) => max(0, min(3650, (int) $value)),
                is_array($default) => json_encode($this->cleanKeywords(is_array($value) ? $value : explode(',', (string) $value)), JSON_UNESCAPED_UNICODE),
                default => ($value === null || $value === '') ? null : mb_substr(trim((string) $value), 0, 2000),
            };
        }
        if ($data === []) {
            return $this->settings($tenantId);
        }
        $now = now();
        $data['updated_at'] = $now;
        $exists = DB::table('privacy_settings')->where('tenant_id', $tenantId)->exists();
        if ($exists) {
            DB::table('privacy_settings')->where('tenant_id', $tenantId)->update($data);
        } else {
            DB::table('privacy_settings')->insert($data + [
                'id' => Schema::newId(),
                'tenant_id' => $tenantId,
                'created_at' => $now,
            ]);
        }
        Audit::log('privacy.settings_saved', ['fields' => array_keys($data)], 'privacy_settings', null, $tenantId, $userId);

        return $this->settings($tenantId);
    }

    /** @param array<int, string> $keywords */
    private function cleanKeywords(array $keywords): array
    {
        $out = [];
        foreach ($keywords as $word) {
            $word = mb_strtolower(trim((string) $word));
            if ($word !== '' && mb_strlen($word) <= 40) {
                $out[$word] = true;
            }
        }

        return array_slice(array_keys($out), 0, 50);
    }

    /**
     * Guarda um consentimento ou uma recusa. É prova: nunca é alterado depois.
     *
     * @param  'granted'|'revoked'  $action
     */
    public function recordConsent(string $purpose, string $action, array $data = []): ?string
    {
        if (! Schema::has('consents')) {
            return null;
        }
        $id = Schema::newId();
        $request = app()->bound('request') ? request() : null;
        try {
            DB::table('consents')->insert([
                'id' => $id,
                'tenant_id' => $data['tenant_id'] ?? null,
                'contact_id' => $data['contact_id'] ?? null,
                'user_id' => $data['user_id'] ?? null,
                'subject_label' => isset($data['subject_label']) ? mb_substr((string) $data['subject_label'], 0, 190) : null,
                'purpose' => in_array($purpose, self::PURPOSES, true) ? $purpose : 'atendimento',
                'action' => $action === 'revoked' ? 'revoked' : 'granted',
                'legal_basis' => mb_substr((string) ($data['legal_basis'] ?? 'consentimento'), 0, 40),
                'source' => isset($data['source']) ? mb_substr((string) $data['source'], 0, 30) : null,
                'evidence' => isset($data['evidence']) ? mb_substr((string) $data['evidence'], 0, 2000) : null,
                'policy_version' => isset($data['policy_version']) ? mb_substr((string) $data['policy_version'], 0, 40) : null,
                'ip_address' => $data['ip_address'] ?? $request?->ip(),
                'user_agent' => mb_substr((string) ($data['user_agent'] ?? $request?->userAgent() ?? ''), 0, 500) ?: null,
                'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            ]);
        } catch (Throwable $e) {
            // Registrar consentimento nunca pode derrubar o atendimento
            report($e);

            return null;
        }

        return $id;
    }

    /** O contato pediu para não receber mais divulgação (ou voltou a aceitar). */
    public function setMarketingOptOut(string $tenantId, string $contactId, bool $optOut, array $data = []): void
    {
        DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->update([
            'marketing_opt_out' => $optOut,
            'opt_out_at' => $optOut ? now() : null,
            'updated_at' => now(),
        ]);
        $this->recordConsent('marketing', $optOut ? 'revoked' : 'granted', $data + [
            'tenant_id' => $tenantId,
            'contact_id' => $contactId,
        ]);
        Audit::log($optOut ? 'privacy.opt_out' : 'privacy.opt_in', ['source' => $data['source'] ?? null], 'contacts', $contactId, $tenantId, $data['user_id'] ?? null);
    }

    /** O texto recebido do contato é um pedido de descadastro? */
    public function isOptOutMessage(?string $text, array $settings): bool
    {
        $text = mb_strtolower(trim((string) $text));
        if ($text === '' || mb_strlen($text) > 60) {
            return false;
        }
        $clean = preg_replace('/[^\p{L}\p{N} ]+/u', '', $text) ?? $text;
        $clean = trim(preg_replace('/\s+/', ' ', $clean) ?? $clean);
        foreach ((array) ($settings['optout_keywords'] ?? self::OPTOUT_KEYWORDS) as $word) {
            $word = mb_strtolower(trim((string) $word));
            if ($word !== '' && ($clean === $word || $text === $word)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Todos os dados pessoais de um contato, para o pedido de acesso e de portabilidade
     * (LGPD art. 18, II e V; GDPR art. 15 e 20). Devolve um array pronto para virar JSON.
     */
    public function exportContact(string $tenantId, string $contactId): array
    {
        $contact = DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->first();
        if (! $contact) {
            return [];
        }
        $out = [
            'gerado_em' => now()->toIso8601String(),
            'aviso' => 'Dados pessoais tratados por esta empresa no OmniFlow, entregues a pedido do titular (LGPD art. 18 e GDPR art. 15 e 20).',
            'contato' => (array) $contact,
            'consentimentos' => [],
            'pedidos_de_privacidade' => [],
        ];

        $ticketIds = DB::table('tickets')->where('tenant_id', $tenantId)->where('contact_id', $contactId)->pluck('id')->all();
        foreach (self::CONTACT_TABLES as $table => $column) {
            if (! Schema::has($table)) {
                continue;
            }
            $query = DB::table($table);
            if ($table === 'messages') {
                if ($ticketIds === []) {
                    continue;
                }
                $query->where(fn ($q) => $q->whereIn('ticket_id', $ticketIds)->orWhere('contact_id', $contactId));
            } else {
                $query->where($column, $contactId);
                if (Schema::hasColumn($table, 'tenant_id')) {
                    $query->where('tenant_id', $tenantId);
                }
            }
            $rows = $query->limit(5000)->get()->map(fn ($r) => (array) $r)->all();
            if ($rows !== []) {
                $out[$table] = $rows;
            }
        }
        if (Schema::has('consents')) {
            $out['consentimentos'] = DB::table('consents')->where('tenant_id', $tenantId)->where('contact_id', $contactId)
                ->orderBy('created_at')->limit(2000)->get()->map(fn ($r) => (array) $r)->all();
        }
        if (Schema::has('privacy_requests')) {
            $out['pedidos_de_privacidade'] = DB::table('privacy_requests')->where('tenant_id', $tenantId)->where('contact_id', $contactId)
                ->orderBy('created_at')->get()->map(fn ($r) => (array) $r)->all();
        }

        return $out;
    }

    /**
     * Apaga os dados pessoais de um contato mantendo os números da empresa
     * (LGPD art. 16 e 18, VI; GDPR art. 17): o contato fica "Titular removido", as anotações e
     * as mídias são apagadas, o texto das mensagens dele sai e os atendimentos continuam
     * contando nos relatórios, só sem identificar ninguém.
     *
     * @return array<string, int>
     */
    public function eraseContact(string $tenantId, string $contactId, ?string $userId = null, string $reason = 'pedido do titular'): array
    {
        $contact = DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->first();
        if (! $contact) {
            return [];
        }
        $out = ['mensagens' => 0, 'midias' => 0, 'anotacoes' => 0, 'registros' => 0];
        $ticketIds = DB::table('tickets')->where('tenant_id', $tenantId)->where('contact_id', $contactId)->pluck('id')->all();

        DB::transaction(function () use ($tenantId, $contactId, $ticketIds, &$out) {
            // Anotações internas sobre a pessoa: não têm valor estatístico, saem inteiras
            if (Schema::has('contact_notes')) {
                $out['anotacoes'] = DB::table('contact_notes')->where('contact_id', $contactId)->delete();
            }
            // Mensagens do atendimento: texto e arquivos saem, a contagem fica
            if ($ticketIds !== []) {
                foreach (array_chunk($ticketIds, 200) as $chunk) {
                    DB::table('messages')->whereIn('ticket_id', $chunk)->whereNotNull('media_url')
                        ->select('id', 'media_url')->chunkById(500, function ($rows) use (&$out) {
                            foreach ($rows as $message) {
                                $out['midias'] += $this->deleteMedia($message->media_url) ? 1 : 0;
                            }
                        });
                    $out['mensagens'] += DB::table('messages')->whereIn('ticket_id', $chunk)->update([
                        'content' => '[conteúdo apagado a pedido do titular]',
                        'media_url' => null,
                        'media_type' => null,
                        'payload' => null,
                    ]);
                    // A prévia da última mensagem aparece na lista de atendimentos
                    DB::table('tickets')->whereIn('id', $chunk)->update(['last_message' => null]);
                }
            }
            // Outras tabelas: tira nome, telefone, e-mail e texto livre, mantém o registro
            $out['registros'] += $this->scrubRelated($tenantId, $contactId);

            DB::table('contacts')->where('id', $contactId)->update([
                'name' => 'Titular removido',
                'phone' => null,
                'email' => null,
                'avatar_url' => null,
                'profile_picture_url' => null,
                'tags' => null,
                'metadata' => null,
                'custom_fields' => null,
                'marketing_opt_out' => true,
                'opt_out_at' => now(),
                'anonymized_at' => now(),
                'updated_at' => now(),
            ]);
        });

        Audit::log('privacy.contact_erased', ['motivo' => $reason, 'resultado' => $out], 'contacts', $contactId, $tenantId, $userId);

        return $out;
    }

    /**
     * Apaga um atendimento inteiro (a conversa) para liberar espaço: mensagens, arquivos de mídia
     * guardados no servidor e registros ligados. O contato continua. Vale para qualquer canal.
     * Quem chama confere se a pessoa administra a empresa.
     */
    public function deleteConversation(array $ticket, ?string $userId = null): array
    {
        $out = ['mensagens' => 0, 'midias' => 0];
        $id = $ticket['id'];
        $urls = DB::table('messages')->where('ticket_id', $id)->whereNotNull('media_url')->distinct()->pluck('media_url')->all();

        DB::transaction(function () use ($id, &$out) {
            // Registros que só apontam para o atendimento ficam, sem o vínculo
            foreach (['calls', 'service_orders', 'scheduled_messages', 'crm_leads', 'tasks', 'waba_flow_responses', 'conversations'] as $table) {
                if (Schema::has($table) && Schema::hasColumn($table, 'ticket_id')) {
                    DB::table($table)->where('ticket_id', $id)->update(['ticket_id' => null]);
                }
            }
            foreach (['ticket_ai_sessions', 'conversation_metadata', 'ticket_metrics', 'evaluations', 'flow_sessions'] as $table) {
                if (Schema::has($table) && Schema::hasColumn($table, 'ticket_id')) {
                    DB::table($table)->where('ticket_id', $id)->delete();
                }
            }
            $out['mensagens'] = DB::table('messages')->where('ticket_id', $id)->delete();
            DB::table('tickets')->where('id', $id)->delete();
        });

        // Arquivos só depois de apagar as linhas, e só os que nenhuma outra conversa usa (mensagem encaminhada)
        foreach ($urls as $url) {
            if (! DB::table('messages')->where('media_url', $url)->exists() && $this->deleteMedia($url)) {
                $out['midias']++;
            }
        }

        Audit::log('ticket.deleted', ['resultado' => $out], 'tickets', $id, $ticket['tenant_id'], $userId);

        return $out;
    }

    private function deleteMedia(?string $url): bool
    {
        try {
            if ($path = MediaStorage::localPath($url)) {
                MediaStorage::disk()->delete($path);

                return true;
            }
        } catch (Throwable $e) {
            Log::info('Mídia não apagada na exclusão do titular', ['error' => $e->getMessage()]);
        }

        return false;
    }

    /** Limpa as colunas com dado pessoal nas tabelas ligadas ao contato. */
    private function scrubRelated(string $tenantId, string $contactId): int
    {
        // [tabela => [coluna => valor novo]]
        $plan = [
            'crm_leads' => ['name' => 'Titular removido', 'email' => null, 'phone' => null, 'notes' => null],
            'evaluations' => ['feedback' => null],
            'calls' => ['phone' => null, 'contact_name' => 'Titular removido'],
            'appointments' => ['description' => null, 'location' => null, 'metadata' => null],
            'service_orders' => ['notes' => null, 'fiscal_data' => null, 'payment_details' => null],
            'sales_opportunities' => ['notes' => null, 'metadata' => null],
            'tasks' => ['description' => null],
            'accounts_receivable' => ['notes' => null],
            'conversation_metadata' => ['metadata' => null, 'user_choice' => null],
            'flow_sessions' => ['variables' => null],
            'scheduled_messages' => ['body' => '[conteúdo apagado a pedido do titular]', 'media_url' => null],
        ];
        $count = 0;
        foreach ($plan as $table => $values) {
            if (! Schema::has($table)) {
                continue;
            }
            $data = [];
            foreach ($values as $column => $value) {
                if (Schema::hasColumn($table, $column)) {
                    $data[$column] = $value;
                }
            }
            if ($data === []) {
                continue;
            }
            if (Schema::hasColumn($table, 'updated_at')) {
                $data['updated_at'] = now();
            }
            $query = DB::table($table)->where('contact_id', $contactId);
            if (Schema::hasColumn($table, 'tenant_id')) {
                $query->where('tenant_id', $tenantId);
            }
            $count += $query->update($data);
        }

        return $count;
    }

    /** Abre um pedido do titular com o prazo da empresa. */
    public function openRequest(string $tenantId, string $type, array $data = []): array
    {
        $type = in_array($type, self::REQUEST_TYPES, true) ? $type : 'acesso';
        $days = (int) ($this->settings($tenantId)['request_deadline_days'] ?? 15);
        $id = Schema::newId();
        $now = now();
        DB::table('privacy_requests')->insert([
            'id' => $id,
            'tenant_id' => $tenantId,
            'contact_id' => $data['contact_id'] ?? null,
            'user_id' => $data['user_id'] ?? null,
            'type' => $type,
            'status' => 'aberto',
            'requester_name' => isset($data['requester_name']) ? mb_substr((string) $data['requester_name'], 0, 190) : null,
            'requester_contact' => isset($data['requester_contact']) ? mb_substr((string) $data['requester_contact'], 0, 190) : null,
            'source' => isset($data['source']) ? mb_substr((string) $data['source'], 0, 30) : null,
            'notes' => isset($data['notes']) ? mb_substr((string) $data['notes'], 0, 2000) : null,
            'due_at' => $now->copy()->addDays(max(1, $days)),
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        Audit::log('privacy.request_opened', ['tipo' => $type, 'origem' => $data['source'] ?? null], 'privacy_requests', $id, $tenantId, $data['user_id'] ?? null);

        return (array) DB::table('privacy_requests')->where('id', $id)->first();
    }

    /** Anda com um pedido: em andamento, concluído ou recusado. */
    public function updateRequest(string $tenantId, string $id, string $status, array $data = []): array
    {
        $status = in_array($status, self::REQUEST_STATUSES, true) ? $status : 'em_andamento';
        $update = [
            'status' => $status,
            'response_notes' => isset($data['response_notes']) ? mb_substr((string) $data['response_notes'], 0, 2000) : null,
            'handled_by' => $data['handled_by'] ?? null,
            'completed_at' => in_array($status, ['concluido', 'recusado'], true) ? now() : null,
            'updated_at' => now(),
        ];
        DB::table('privacy_requests')->where('tenant_id', $tenantId)->where('id', $id)->update(array_filter(
            $update,
            fn ($v, $k) => $v !== null || in_array($k, ['completed_at', 'response_notes', 'handled_by'], true),
            ARRAY_FILTER_USE_BOTH
        ));
        Audit::log('privacy.request_updated', ['situacao' => $status], 'privacy_requests', $id, $tenantId, $data['handled_by'] ?? null);

        return (array) DB::table('privacy_requests')->where('tenant_id', $tenantId)->where('id', $id)->first();
    }

    /**
     * Anonimiza contatos sem atendimento há mais tempo que o prazo da empresa
     * (minimização de dados: LGPD art. 6º, III; GDPR art. 5º, 1, e).
     *
     * @return array{empresas: int, contatos: int}
     */
    public function anonymizeInactive(?callable $progress = null): array
    {
        $out = ['empresas' => 0, 'contatos' => 0];
        $say = $progress ?? fn () => null;
        foreach (DB::table('tenants')->select('id')->orderBy('id')->cursor() as $tenant) {
            $days = (int) ($this->settings($tenant->id)['anonymize_inactive_days'] ?? 0);
            if ($days <= 0) {
                continue;
            }
            $out['empresas']++;
            $limit = now()->subDays($days);
            $ids = DB::table('contacts')
                ->where('tenant_id', $tenant->id)
                ->whereNull('anonymized_at')
                ->where('updated_at', '<', $limit)
                ->whereNotExists(fn ($q) => $q->select(DB::raw(1))->from('tickets')
                    ->whereColumn('tickets.contact_id', 'contacts.id')
                    ->where(fn ($t) => $t->whereNull('tickets.closed_at')->orWhere('tickets.closed_at', '>=', $limit)))
                ->limit(500)->pluck('id')->all();
            foreach ($ids as $contactId) {
                $this->eraseContact($tenant->id, $contactId, null, "sem atendimento há {$days} dias");
                $out['contatos']++;
            }
            if ($ids !== []) {
                $say("Empresa {$tenant->id}: ".count($ids).' contatos anonimizados');
            }
        }

        return $out;
    }
}
