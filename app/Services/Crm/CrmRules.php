<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Crm;

use App\Data\DataException;
use App\Data\Schema;
use Illuminate\Support\Facades\DB;

/**
 * Regras do CRM aplicadas em toda gravação (tela, API, fluxos): painel, etapa e motivo de perda
 * precisam ser da mesma empresa; ganhar ou perder marca a data de fechamento.
 */
class CrmRules
{
    public const STATUSES = ['open', 'won', 'lost'];

    /** Cards no lixo há mais que isso somem de vez (comando crm:housekeeping). */
    public const TRASH_DAYS = 30;

    public static function apply(string $table, array $changes, array $merged, bool $insert = false, array $old = []): array
    {
        $tenant = (string) ($merged['tenant_id'] ?? '');
        if ($table === 'crm_columns' && $insert && empty($changes['pipeline_id']) && $tenant !== '') {
            // Etapa criada sem painel (assistente, API antiga): vai para o primeiro painel da empresa
            $changes['pipeline_id'] = self::defaultPipeline($tenant);
        }
        $same = fn (string $t, $id) => $id === null || DB::table($t)->where('id', $id)->where('tenant_id', $tenant)->exists();

        if (in_array($table, ['crm_columns', 'crm_fields'], true) && array_key_exists('pipeline_id', $changes) && ! $same('crm_pipelines', $changes['pipeline_id'])) {
            throw new DataException('Painel não encontrado.', 422, 'invalid_pipeline');
        }
        if ($table === 'crm_columns') {
            $changes = CrmAutomations::validate($changes, $tenant);
        }
        if ($table === 'crm_fields') {
            return self::field($changes, $merged);
        }
        if ($table !== 'crm_leads') {
            return $changes;
        }
        if ($insert || (array_key_exists('column_id', $changes) && $changes['column_id'] !== ($old['column_id'] ?? null))) {
            // Entrou numa etapa: conta o tempo na etapa de novo e libera o follow-up dela
            $changes['stage_entered_at'] = now()->utc()->format('Y-m-d H:i:s');
            $changes['follow_up_at'] = null;
        }
        $custom = $changes['custom'] ?? null;
        if ($custom !== null && ! is_array(is_string($custom) ? json_decode($custom, true) : $custom)) {
            throw new DataException('Campos personalizados inválidos.', 422, 'invalid_custom');
        }
        if (array_key_exists('column_id', $changes) && ! $same('crm_columns', $changes['column_id'])) {
            throw new DataException('Etapa não encontrada.', 422, 'invalid_column');
        }
        if (array_key_exists('lost_reason_id', $changes) && ! $same('crm_loss_reasons', $changes['lost_reason_id'])) {
            throw new DataException('Motivo de perda não encontrado.', 422, 'invalid_reason');
        }
        if (array_key_exists('status', $changes)) {
            if (! in_array($changes['status'], self::STATUSES, true)) {
                throw new DataException('Situação inválida.', 422, 'invalid_status');
            }
            $changes['closed_at'] = $changes['status'] === 'open' ? null : now()->utc()->format('Y-m-d H:i:s');
            if ($changes['status'] !== 'lost') {
                $changes['lost_reason_id'] = null;
                $changes['lost_note'] = null;
            }
        }

        return $changes;
    }

    public const FIELD_TYPES = ['text', 'number', 'date', 'select', 'checkbox'];

    /** Campo personalizado: tipo conhecido, nome obrigatório e lista de opções quando é de escolher. */
    private static function field(array $changes, array $merged): array
    {
        if (! in_array($merged['type'] ?? 'text', self::FIELD_TYPES, true)) {
            throw new DataException('Tipo de campo inválido.', 422, 'invalid_field_type');
        }
        if (trim((string) ($merged['label'] ?? '')) === '') {
            throw new DataException('Dê um nome ao campo.', 422, 'invalid_field_label');
        }
        if (($merged['type'] ?? '') === 'select') {
            $raw = $merged['options'] ?? [];
            $raw = is_string($raw) ? (json_decode($raw, true) ?: []) : (array) $raw;
            $options = array_values(array_filter(array_map(fn ($o) => trim((string) $o), $raw), 'strlen'));
            if (! $options) {
                throw new DataException('Informe as opções do campo.', 422, 'invalid_field_options');
            }
            $changes['options'] = json_encode($options, JSON_UNESCAPED_UNICODE); // a gravação já chega com o JSON montado
        }

        return $changes;
    }

    /** Abas de situação que vêm prontas em todo painel de vendas. */
    public const BUILTIN_TABS = ['open' => 'Em aberto', 'won' => 'Ganhos', 'lost' => 'Perdidos', 'all' => 'Todos'];

    public const MAX_TABS = 20;

    /**
     * Abas do painel (Em aberto, Ganhos, Perdidos, Todos e as criadas pela empresa).
     * As prontas podem ser renomeadas e escondidas; as novas mostram os cards das etapas escolhidas.
     * null volta ao padrão.
     */
    public static function statusTabs(mixed $raw, string $tenant): ?string
    {
        $list = is_string($raw) ? json_decode($raw, true) : $raw;
        if ($list === null) {
            return null;
        }
        if (! is_array($list) || count($list) > self::MAX_TABS) {
            throw new DataException('Abas inválidas.', 422, 'invalid_tabs');
        }
        $clean = [];
        $seen = [];
        foreach (array_values($list) as $t) {
            $key = (string) ($t['key'] ?? '');
            $label = trim((string) ($t['label'] ?? ''));
            $custom = (bool) preg_match('/^c_[a-z0-9]{1,24}$/', $key);
            if ((! $custom && ! isset(self::BUILTIN_TABS[$key])) || isset($seen[$key])) {
                throw new DataException('Aba inválida.', 422, 'invalid_tab');
            }
            if ($label === '' || mb_strlen($label) > 40) {
                throw new DataException('Dê um nome de até 40 letras para cada aba.', 422, 'invalid_tab_label');
            }
            $seen[$key] = true;
            $item = ['key' => $key, 'label' => $label, 'hidden' => (bool) ($t['hidden'] ?? false)];
            if ($custom) {
                $ids = array_values(array_unique(array_map('strval', (array) ($t['column_ids'] ?? []))));
                if (! $ids || DB::table('crm_columns')->whereIn('id', $ids)->where('tenant_id', $tenant)->count() !== count($ids)) {
                    throw new DataException('Escolha as etapas que a aba mostra.', 422, 'invalid_tab_columns');
                }
                $item['column_ids'] = $ids;
            }
            $clean[] = $item;
        }
        foreach (self::BUILTIN_TABS as $key => $default) {
            if (! isset($seen[$key])) {
                // Aba pronta que sumiu da lista fica escondida, nunca apagada
                $clean[] = ['key' => $key, 'label' => $default, 'hidden' => true];
            }
        }
        if (! array_filter($clean, fn ($t) => ! $t['hidden'])) {
            throw new DataException('Deixe pelo menos uma aba visível.', 422, 'no_visible_tab');
        }

        return json_encode($clean, JSON_UNESCAPED_UNICODE);
    }

    /** Etapa com cards (mesmo na lixeira) só sai pela ação crm-column-delete, que move os cards antes. */
    public static function checkColumnDelete(array $old): void
    {
        if (DB::table('crm_leads')->where('column_id', $old['id'] ?? '')->exists()) {
            throw new DataException('Mova os cards desta etapa para outra antes de excluir.', 409, 'column_not_empty');
        }
    }

    /** Primeiro painel ativo da empresa; cria "Funil de vendas" se não houver nenhum. */
    public static function defaultPipeline(string $tenant): string
    {
        $id = DB::table('crm_pipelines')->where('tenant_id', $tenant)->whereNull('deleted_at')->orderBy('position')->orderBy('created_at')->value('id');
        if ($id) {
            return (string) $id;
        }
        $id = Schema::newId();
        DB::table('crm_pipelines')->insert(['id' => $id, 'tenant_id' => $tenant, 'name' => 'Funil de vendas', 'kind' => 'sales', 'position' => 0, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /**
     * Perda automática: cards abertos sem movimentação há mais dias que o painel permite.
     * Depois, apaga de vez cards e painéis na lixeira há mais de 30 dias.
     *
     * @return array{lost: int, purged: int}
     */
    public static function housekeeping(): array
    {
        $now = now()->utc();
        $lost = 0;
        foreach (DB::table('crm_pipelines')->whereNull('deleted_at')->where('kind', 'sales')->whereNotNull('auto_lose_days')->where('auto_lose_days', '>', 0)->get(['id', 'auto_lose_days']) as $p) {
            $lost += DB::table('crm_leads')->where('status', 'open')->whereNull('deleted_at')
                ->whereIn('column_id', DB::table('crm_columns')->where('pipeline_id', $p->id)->select('id'))
                ->where('updated_at', '<', $now->copy()->subDays((int) $p->auto_lose_days))
                ->update(['status' => 'lost', 'closed_at' => $now, 'lost_note' => "Sem movimentação há {$p->auto_lose_days} dias", 'updated_at' => $now]);
        }
        $limit = $now->copy()->subDays(self::TRASH_DAYS);
        $purged = DB::table('crm_leads')->whereNotNull('deleted_at')->where('deleted_at', '<', $limit)->delete()
            + DB::table('crm_pipelines')->whereNotNull('deleted_at')->where('deleted_at', '<', $limit)->delete();

        return ['lost' => $lost, 'purged' => $purged];
    }
}
