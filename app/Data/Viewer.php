<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * Quem está fazendo a requisição: id, perfis e empresas a que tem acesso.
 * Equivale ao auth.uid(), has_role() e has_tenant_access() do banco antigo.
 */
class Viewer
{
    /** @var array<int, array{tenant_id: ?string, role: string}> */
    public array $roles = [];

    /** @var string[] */
    public array $tenantIds = [];

    /** @var string[] */
    public array $adminTenantIds = [];

    /** @var string[] */
    public array $teamIds = [];

    public ?string $profileTenantId = null;

    public bool $isSuperAdmin = false;

    /** Empresas parceiras (revenda) que o usuário administra. */
    public array $partnerTenantIds = [];

    public bool $isService = false;

    public function __construct(public ?string $id = null)
    {
        if ($id === null) {
            return;
        }

        $this->roles = DB::table('user_roles')->where('user_id', $id)
            ->get(['tenant_id', 'role'])
            ->map(fn ($r) => ['tenant_id' => $r->tenant_id, 'role' => $r->role])
            ->all();

        $this->profileTenantId = DB::table('profiles')->where('id', $id)->value('tenant_id');

        // Quem trabalha em mais de uma empresa: valem só os papéis da empresa ativa (a do perfil),
        // para não ler nem mexer nos dados das outras ao mesmo tempo
        $own = array_unique(array_filter(array_column($this->roles, 'tenant_id')));
        if (count($own) > 1 && in_array($this->profileTenantId, $own, true)) {
            $this->roles = array_values(array_filter(
                $this->roles,
                fn ($r) => $r['role'] === 'super_admin' || $r['tenant_id'] === null || $r['tenant_id'] === $this->profileTenantId,
            ));
        }

        foreach ($this->roles as $r) {
            if ($r['role'] === 'super_admin') {
                $this->isSuperAdmin = true;
            }
            if ($r['tenant_id']) {
                $this->tenantIds[] = $r['tenant_id'];
                if ($r['role'] === 'tenant_admin') {
                    $this->adminTenantIds[] = $r['tenant_id'];
                }
            }
        }
        if ($this->profileTenantId) {
            $this->tenantIds[] = $this->profileTenantId;
        }
        // Revenda: o administrador da empresa parceira administra também as empresas-clientes dela
        if ($this->adminTenantIds) {
            try {
                $this->partnerTenantIds = DB::table('tenants')->whereIn('id', $this->adminTenantIds)->where('is_partner', true)->pluck('id')->all();
            } catch (QueryException) {
                $this->partnerTenantIds = []; // banco ainda sem a migração da revenda
            }
            if ($this->partnerTenantIds) {
                $clients = DB::table('tenants')->whereIn('parent_tenant_id', $this->partnerTenantIds)->pluck('id')->all();
                $this->tenantIds = array_merge($this->tenantIds, $clients);
                $this->adminTenantIds = array_merge($this->adminTenantIds, $clients);
            }
        }
        $this->tenantIds = array_values(array_unique($this->tenantIds));
        $this->adminTenantIds = array_values(array_unique($this->adminTenantIds));
        $this->teamIds = DB::table('team_members')->where('user_id', $id)->pluck('team_id')->all();
    }

    /** Usuário logado na requisição atual (visitante quando não há login). */
    public static function current(): self
    {
        $id = auth()->id();

        return new self($id !== null ? (string) $id : null);
    }

    /** Usuário de sistema (webhooks, rotinas agendadas): acesso total. */
    public static function service(): self
    {
        $v = new self(null);
        $v->isService = true;
        $v->isSuperAdmin = true;

        return $v;
    }

    public function isGuest(): bool
    {
        return $this->id === null && ! $this->isService;
    }

    public function hasRole(string $role): bool
    {
        if ($role === 'super_admin') {
            return $this->isSuperAdmin;
        }
        foreach ($this->roles as $r) {
            if ($r['role'] === $role) {
                return true;
            }
        }

        return false;
    }

    public function canAccessTenant(?string $tenantId): bool
    {
        return $this->isSuperAdmin || ($tenantId !== null && in_array($tenantId, $this->tenantIds, true));
    }

    public function isAdminOf(?string $tenantId): bool
    {
        return $this->isSuperAdmin || ($tenantId !== null && in_array($tenantId, $this->adminTenantIds, true));
    }

    /** Empresa principal do usuário (a do perfil ou a primeira em que tem papel). */
    /** Administra esta empresa parceira (revenda)? */
    public function isPartnerAdminOf(?string $tenantId): bool
    {
        return $tenantId !== null && ($this->isSuperAdmin || in_array($tenantId, $this->partnerTenantIds, true));
    }

    public function primaryTenantId(): ?string
    {
        return $this->profileTenantId ?? ($this->tenantIds[0] ?? null);
    }
}
