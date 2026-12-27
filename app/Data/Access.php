<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use App\Support\PlatformTeam;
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
        if ($viewer->isSuperAdmin || PlatformTeam::coversTable($viewer->platformAreas, $table, $op)) {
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
            case 'ticket_visible':
                self::ticketVisible($q, $v, $p);
                break;
            case 'contact_visible':
                self::contactVisible($q, $v, $p);
                break;
            case 'tenant_manager':
                self::tenantManager($q, $v, $p);
                break;
            case 'admin_any':
                $v->adminTenantIds ? $q->whereRaw('1 = 1') : $none();
                break;
            default:
                throw new DataException("Regra de acesso desconhecida: {$rule}", 500);
        }
    }

    /** Papéis que enxergam todos os atendimentos da empresa, qualquer que seja a regra de visibilidade. */
    private const SEE_ALL_ROLES = ['tenant_admin', 'admin', 'manager', 'supervisor'];

    /**
     * Atendimentos: administrador e supervisor veem todos da empresa; o atendente segue a regra
     * da empresa (tenants.ticket_visibility) e as conexões liberadas para ele (user_channels).
     */
    private static function ticketVisible(Builder $q, Viewer $v, string $p): void
    {
        if (! $v->tenantIds) {
            $q->whereRaw('1 = 0');

            return;
        }
        $full = array_values(array_unique(array_merge($v->adminTenantIds, array_column(
            array_filter($v->roles, fn ($r) => $r['tenant_id'] && in_array($r['role'], self::SEE_ALL_ROLES, true)), 'tenant_id'))));
        $me = $v->id ?? '-';
        $myQueues = fn (Builder $s) => $s->select('queue_id')->from('queue_members')->where('user_id', $me)
            ->where(fn ($a) => $a->whereNull('is_active')->orWhere('is_active', true));
        $inMyQueues = fn (Builder $x) => $x->whereNull($p.'queue_id')->orWhereIn($p.'queue_id', $myQueues);
        $mode = fn (string $m) => fn (Builder $s) => $s->select('id')->from('tenants')->where('ticket_visibility', $m);

        $q->where(function (Builder $w) use ($v, $p, $full, $me, $inMyQueues, $myQueues, $mode) {
            if ($full) {
                $w->whereIn($p.'tenant_id', $full);
            }
            $w->orWhere(function (Builder $a) use ($v, $p, $me, $inMyQueues, $myQueues, $mode) {
                $a->whereIn($p.'tenant_id', $v->tenantIds)->where(fn (Builder $r) => $r->where($p.'assigned_to', $me)
                    ->orWhere(fn (Builder $o) => $o
                        // Conexões liberadas: sem nenhuma cadastrada, todas
                        ->where(fn (Builder $c) => $c->whereNotExists(fn ($s) => $s->from('user_channels')->where('user_id', $me))
                            ->orWhereNull($p.'channel_id')
                            ->orWhereIn($p.'channel_id', fn ($s) => $s->select('channel_id')->from('user_channels')->where('user_id', $me)))
                        ->where(fn (Builder $m) => $m
                            ->whereNotIn($p.'tenant_id', fn ($s) => $s->select('id')->from('tenants')->whereIn('ticket_visibility', ['queues', 'own']))
                            ->orWhere(fn (Builder $x) => $x->whereIn($p.'tenant_id', $mode('queues'))->where($inMyQueues))
                            // Só os seus: além dos dele, apenas os que esperam alguém aceitar numa fila dele
                            ->orWhere(fn (Builder $x) => $x->whereIn($p.'tenant_id', $mode('own'))->whereNull($p.'assigned_to')->whereIn($p.'queue_id', $myQueues)))));
            });
        });
    }

    /** Empresas em que o usuário administra ou supervisiona (vê tudo do atendimento). */
    private static function managedTenants(Viewer $v): array
    {
        return array_values(array_unique(array_merge($v->adminTenantIds, array_column(
            array_filter($v->roles, fn ($r) => $r['tenant_id'] && in_array($r['role'], self::SEE_ALL_ROLES, true)), 'tenant_id'))));
    }

    /**
     * Contatos: com "Atendente só vê os contatos da carteira dele" (tenants.wallet_restrict), o atendente
     * vê os contatos sem dono (ou com a carteira vencida), os da carteira dele, os de atendimentos dele e
     * os que esperam numa fila que ele enxerga. Administrador e supervisor veem todos.
     */
    private static function contactVisible(Builder $q, Viewer $v, string $p): void
    {
        if (! $v->tenantIds) {
            $q->whereRaw('1 = 0');

            return;
        }
        $me = $v->id ?? '-';
        $now = now()->toDateTimeString();
        $ownerActive = fn (Builder $x) => $x->whereNull($p.'owner_until')->orWhere($p.'owner_until', '>', $now);
        $wallets = fn ($s) => $s->select('contact_id')->from('contact_wallets')
            ->where(fn ($e) => $e->whereNull('expires_at')->orWhere('expires_at', '>', $now));
        $q->whereIn($p.'tenant_id', $v->tenantIds)->where(fn (Builder $w) => $w
            ->whereIn($p.'tenant_id', self::managedTenants($v) ?: ['-'])
            ->orWhereNotIn($p.'tenant_id', fn ($s) => $s->select('id')->from('tenants')->where('wallet_restrict', true))
            ->orWhere(fn (Builder $o) => $o->where($p.'owner_id', $me)->where($ownerActive))
            ->orWhereIn($p.'id', fn ($s) => $wallets($s)->where('user_id', $me))
            ->orWhere(fn (Builder $o) => $o->where(fn (Builder $x) => $x->whereNull($p.'owner_id')->orWhereNot($ownerActive))
                ->whereNotIn($p.'id', $wallets))
            ->orWhereIn($p.'id', function ($s) use ($v, $me) {
                // os dele e os que esperam alguém aceitar numa fila que ele vê (sem o nome, ninguém saberia quem está na fila)
                $s->select('contact_id')->from('tickets')->whereNotNull('contact_id')
                    ->where(fn ($t) => $t->where('assigned_to', $me)->orWhere(fn ($x) => $x->whereNull('assigned_to')->whereIn('status', ['open', 'pending'])));
                self::ticketVisible($s, $v, '');
            }));
    }

    /** O usuário administra ou supervisiona esta empresa. */
    public static function manages(Viewer $v, ?string $tenantId): bool
    {
        return $tenantId !== null && in_array($tenantId, self::managedTenants($v), true);
    }

    /** Administrador ou supervisor da empresa do registro. */
    private static function tenantManager(Builder $q, Viewer $v, string $p): void
    {
        $q->whereIn($p.'tenant_id', self::managedTenants($v) ?: ['-']);
    }

    /** Confere se os registros (pela chave primária) passam na regra da operação. */
    /**
     * Empresas em que este usuário vê os dados do cliente mascarados (Configurações › Atendimento ›
     * Esconder telefone e e-mail dos atendentes). Administrador da empresa e do sistema veem tudo.
     *
     * @return list<string>
     */
    public static function maskedContactTenants(Viewer $viewer): array
    {
        if ($viewer->isSuperAdmin || $viewer->isService || ! $viewer->tenantIds) {
            return [];
        }
        $plain = array_intersect($viewer->tenantIds, $viewer->adminTenantIds);
        $rest = array_values(array_diff($viewer->tenantIds, $plain));

        return $rest ? DB::table('tenants')->whereIn('id', $rest)->where('hide_contact_data', true)->pluck('id')->map(fn ($v) => (string) $v)->all() : [];
    }

    /** Telefone com só os 4 últimos dígitos à mostra (o sufixo de grupo, como @g.us, continua). */
    public static function maskPhone(?string $v): ?string
    {
        if ($v === null || $v === '') {
            return $v;
        }
        [$num, $suffix] = array_pad(explode('@', $v, 2), 2, null);
        $digits = preg_replace('/\D+/', '', $num) ?? '';
        $masked = str_repeat('•', max(0, strlen($digits) - 4)).substr($digits, -4);

        return $suffix !== null ? $masked.'@'.$suffix : $masked;
    }

    public static function maskEmail(?string $v): ?string
    {
        if ($v === null || ! str_contains($v, '@')) {
            return $v;
        }
        [$user, $domain] = explode('@', $v, 2);

        return mb_substr($user, 0, 1).'•••@'.$domain;
    }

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
