<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Aplica as regras de app/Data/policies.php nas consultas: cada usuário só enxerga
 * e altera os registros das empresas a que tem acesso.
 */
class Access
{
    private static ?array $policies = null;

    private static function policies(): array
    {
        return self::$policies ??= require __DIR__.'/policies.php';
    }

    /** Regras da tabela para a operação (select, insert, update, delete). */
    public static function rules(string $table, string $op): array
    {
        $p = self::policies()[$table] ?? [];

        return $p[$op] ?? $p['all'] ?? [];
    }

    /**
     * Restringe a consulta aos registros permitidos. $column prefixa as colunas quando
     * a tabela tem apelido na consulta.
     */
    public static function scope(Builder $q, string $table, string $op, Viewer $viewer, ?string $alias = null): void
    {
        if ($viewer->isSuperAdmin) {
            return;
        }
        $rules = self::rules($table, $op);
        if ($viewer->isGuest()) {
            $rules = array_values(array_filter($rules, fn ($r) => $r === 'public'));
        }
        if (! $rules) {
            $q->whereRaw('1 = 0');

            return;
        }
        $prefix = $alias ? $alias.'.' : '';
        $q->where(function (Builder $w) use ($rules, $table, $viewer, $prefix) {
            foreach ($rules as $rule) {
                $w->orWhere(fn (Builder $x) => self::applyRule($x, $rule, $table, $viewer, $prefix));
            }
        });
    }

    private static function applyRule(Builder $q, string $rule, string $table, Viewer $v, string $p): void
    {
        $none = fn () => $q->whereRaw('1 = 0');

        if (str_starts_with($rule, 'self:')) {
            $col = substr($rule, 5);
            $v->id ? $q->where($p.$col, $v->id) : $none();

            return;
        }

        if (str_starts_with($rule, 'via:')) {
            // via:coluna:tabela:regra (a regra pode ser outro via:...)
            [, $col, $parent, $parentRule] = explode(':', $rule, 4);
            $pk = Schema::pk($parent);
            $q->whereIn($p.$col, function (Builder $sub) use ($parent, $parentRule, $v, $pk) {
                $sub->select($pk)->from($parent);
                self::applyRule($sub, $parentRule, $parent, $v, '');
            });

            return;
        }

        switch ($rule) {
            case 'public':
            case 'any':
                $q->whereRaw('1 = 1');
                break;
            case 'tenant':
                $v->tenantIds ? $q->whereIn($p.'tenant_id', $v->tenantIds) : $none();
                break;
            case 'tenant_admin':
                $v->adminTenantIds ? $q->whereIn($p.'tenant_id', $v->adminTenantIds) : $none();
                break;
            case 'tenant_admin_roles':
                $v->adminTenantIds ? $q->whereIn($p.'tenant_id', $v->adminTenantIds)->where($p.'role', '!=', 'super_admin') : $none();
                break;
            case 'tenant_or_null':
                $q->where(fn ($w) => $w->whereNull($p.'tenant_id')->orWhereIn($p.'tenant_id', $v->tenantIds ?: ['-']));
                break;
            case 'null_tenant':
                $q->whereNull($p.'tenant_id');
                break;
            case 'my_tenants':
                $v->tenantIds ? $q->whereIn($p.'id', $v->tenantIds) : $none();
                break;
            case 'my_admin_tenants':
                $v->adminTenantIds ? $q->whereIn($p.'id', $v->adminTenantIds) : $none();
                break;
            case 'profiles':
                $q->where(fn ($w) => $w->where($p.'id', $v->id ?? '-')->orWhereIn($p.'tenant_id', $v->tenantIds ?: ['-']));
                break;
            case 'team_member':
                $v->teamIds ? $q->whereIn($p.'team_id', $v->teamIds)->whereIn($p.'tenant_id', $v->tenantIds ?: ['-']) : $none();
                break;
            case 'active':
                $q->where($p.'is_active', true);
                break;
            case 'admin_any':
                $v->adminTenantIds ? $q->whereRaw('1 = 1') : $none();
                break;
            default:
                throw new DataException("Regra de acesso desconhecida: {$rule}", 500);
        }
    }

    /** Confere se os registros (pela chave primária) passam na regra da operação. */
    public static function verify(string $table, string $op, Viewer $viewer, array $ids): void
    {
        if ($viewer->isSuperAdmin || ! $ids) {
            return;
        }
        $pk = Schema::pk($table);
        $q = DB::table($table)->whereIn($pk, $ids);
        self::scope($q, $table, $op, $viewer);
        if ($q->count() !== count(array_unique($ids))) {
            throw new DataException('Sem permissão para gravar este registro.', 403, 'forbidden');
        }
    }
}
