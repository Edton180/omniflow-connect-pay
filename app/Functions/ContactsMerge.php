<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * contacts-merge: junta dois contatos duplicados.
 *  {keep_id, merge_id}            junta merge_id em keep_id
 *  {tenant_id?, find: true}       lista os grupos de possíveis duplicados (mesmo telefone ou e-mail)
 *
 * Conversas, negócios, tarefas, agendamentos, sequências, vendas e o resto passam para o contato
 * que fica; etiquetas e campos se somam (o que fica vale em caso de conflito) e o duplicado é apagado.
 */
class ContactsMerge extends ServerFunction
{
    public const MAX_GROUPS = 100;

    public function handle(Request $request, Viewer $viewer): array
    {
        if ($request->boolean('find')) {
            $tenantId = (string) ($request->input('tenant_id') ?: ($viewer->profileTenantId ?? $viewer->tenantIds[0] ?? ''));
            if ($tenantId === '' || ! $viewer->canAccessTenant($tenantId)) {
                $this->fail('Selecione a empresa.');
            }

            return ['groups' => self::duplicates($tenantId, $viewer)];
        }

        $keepId = (string) $request->input('keep_id');
        $mergeId = (string) $request->input('merge_id');
        if ($keepId === '' || $mergeId === '' || $keepId === $mergeId) {
            $this->fail('Escolha dois contatos diferentes.');
        }
        $keep = DB::table('contacts')->where('id', $keepId)->first();
        $drop = DB::table('contacts')->where('id', $mergeId)->first();
        if (! $keep || ! $drop || $keep->tenant_id !== $drop->tenant_id || ! $viewer->canAccessTenant($keep->tenant_id)) {
            $this->fail('Contato não encontrado.');
        }
        Access::verify('contacts', 'update', $viewer, [$keepId]);
        Access::verify('contacts', 'delete', $viewer, [$mergeId]);

        $moved = DB::transaction(fn () => self::merge((array) $keep, (array) $drop));

        return ['success' => true, 'moved' => $moved];
    }

    /** Passa tudo de $drop para $keep e apaga $drop. Retorna quantos registros mudaram de contato. */
    public static function merge(array $keep, array $drop): int
    {
        $moved = 0;
        foreach (array_keys(Schema::tables()) as $table) {
            if ($table === 'contacts' || Schema::isView($table) || ! Schema::hasColumn($table, 'contact_id')) {
                continue;
            }
            try {
                $moved += DB::table($table)->where('contact_id', $drop['id'])->update(['contact_id' => $keep['id']]);
            } catch (QueryException) {
                // Registro único por contato (ex.: conversa do canal, inscrição na sequência): fica o do contato que permanece
                $pk = Schema::pk($table);
                foreach (DB::table($table)->where('contact_id', $drop['id'])->pluck($pk) as $id) {
                    try {
                        $moved += DB::table($table)->where($pk, $id)->update(['contact_id' => $keep['id']]);
                    } catch (QueryException) {
                        DB::table($table)->where($pk, $id)->delete();
                    }
                }
            }
        }

        $json = fn ($v) => is_array($v) ? $v : (json_decode((string) $v, true) ?: []);
        $changes = [];
        foreach (['name', 'phone', 'email', 'avatar_url', 'profile_picture_url', 'birth_date', 'owner_id', 'owner_until', 'credit_limit'] as $col) {
            if (($keep[$col] ?? null) === null || $keep[$col] === '') {
                if (($drop[$col] ?? null) !== null && $drop[$col] !== '') {
                    $changes[$col] = $drop[$col];
                }
            }
        }
        $tags = array_values(array_unique(array_merge($json($keep['tags'] ?? null), $json($drop['tags'] ?? null))));
        $changes['tags'] = json_encode($tags, JSON_UNESCAPED_UNICODE);
        foreach (['custom_fields', 'metadata'] as $col) {
            $changes[$col] = json_encode(array_merge($json($drop[$col] ?? null), $json($keep[$col] ?? null)), JSON_UNESCAPED_UNICODE);
        }
        $changes['marketing_opt_out'] = ! empty($keep['marketing_opt_out']) || ! empty($drop['marketing_opt_out']);
        DB::table('contacts')->where('id', $keep['id'])->update($changes + ['updated_at' => now()]);
        Store::system()->delete('contacts', $drop['id']);

        return $moved;
    }

    /**
     * Grupos de possíveis duplicados: mesmo telefone (últimos 8 dígitos e DDD) ou mesmo e-mail.
     *
     * @return list<list<array<string, mixed>>>
     */
    public static function duplicates(string $tenantId, Viewer $viewer): array
    {
        $q = DB::table('contacts')->where('tenant_id', $tenantId);
        Access::scope($q, 'contacts', 'select', $viewer);
        $rows = $q->orderBy('created_at')->get(['id', 'name', 'phone', 'email', 'created_at']);

        // O nono dígito some ou aparece conforme a origem: compara DDD + 8 últimos dígitos
        $phoneKey = function (?string $p): ?string {
            $d = preg_replace('/\D/', '', (string) $p);
            if (str_contains((string) $p, '@') || strlen($d) < 10) {
                return null;
            }
            $d = str_starts_with($d, '55') && strlen($d) >= 12 ? substr($d, 2) : $d;

            return substr($d, 0, 2).substr($d, -8);
        };
        $groups = [];
        $seen = [];
        foreach (['phone' => $phoneKey, 'email' => fn (?string $e) => ($e = strtolower(trim((string) $e))) !== '' ? $e : null] as $col => $key) {
            $by = [];
            foreach ($rows as $r) {
                if (($k = $key($r->$col)) !== null) {
                    $by[$k][] = $r;
                }
            }
            foreach ($by as $list) {
                $ids = array_map(fn ($r) => $r->id, $list);
                sort($ids);
                if (count($list) < 2 || isset($seen[$sig = implode(',', $ids)])) {
                    continue;
                }
                $seen[$sig] = true;
                $groups[] = array_map(fn ($r) => (array) $r, $list);
                if (count($groups) >= self::MAX_GROUPS) {
                    return $groups;
                }
            }
        }

        return $groups;
    }
}
