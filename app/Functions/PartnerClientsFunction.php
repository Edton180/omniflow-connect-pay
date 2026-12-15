<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Hooks;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Support\Accounts;
use App\Support\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Revenda (Parceiro › Meus clientes): a empresa parceira cria e administra as empresas-clientes.
 *  partner-clients {action: list,        tenant_id}
 *                  {action: create,      tenant_id, name, admin_name, admin_email, admin_password, whatsapp?}
 *                  {action: set_active,  tenant_id, client_id, is_active}
 *                  {action: apply_brand, tenant_id, client_id?}   (sem client_id: todos os clientes)
 * tenant_id é a empresa parceira. Só o administrador dela (ou o super admin) usa.
 */
class PartnerClientsFunction extends ServerFunction
{
    /** Marca do parceiro copiada para os clientes. */
    public const BRAND = ['logo_url', 'primary_color', 'secondary_color', 'accent_color', 'login_bg_color', 'login_welcome_text', 'font_family', 'slogan'];

    public function handle(Request $request, Viewer $viewer): array
    {
        $partnerId = (string) $request->input('tenant_id', '');
        $partner = $partnerId !== '' ? DB::table('tenants')->where('id', $partnerId)->first() : null;
        if (! $partner || ! $partner->is_partner || ! $viewer->isPartnerAdminOf($partnerId)) {
            $this->fail('Esta empresa não é parceira ou você não a administra.', 403);
        }

        return match ((string) $request->input('action', 'list')) {
            'list' => $this->list($partner),
            'create' => $this->create($partner, $request, $viewer),
            'set_active' => $this->setActive($partner, $request, $viewer),
            'apply_brand' => $this->applyBrand($partner, $request, $viewer),
            default => $this->fail('Ação inválida.'),
        };
    }

    private function list(object $partner): array
    {
        $clients = DB::table('tenants')->where('parent_tenant_id', $partner->id)->orderBy('name')
            ->get(['id', 'name', 'slug', 'is_active', 'subscription_status', 'expiry_date', 'whatsapp', 'created_at']);
        $ids = $clients->pluck('id')->all();
        $users = DB::table('user_roles')->whereIn('tenant_id', $ids)->selectRaw('tenant_id, COUNT(DISTINCT user_id) AS n')->groupBy('tenant_id')->pluck('n', 'tenant_id');
        $channels = DB::table('channels')->whereIn('tenant_id', $ids)->selectRaw('tenant_id, COUNT(*) AS n')->groupBy('tenant_id')->pluck('n', 'tenant_id');
        $admins = DB::table('user_roles')->join('users', 'users.id', '=', 'user_roles.user_id')->whereIn('user_roles.tenant_id', $ids)
            ->where('user_roles.role', 'tenant_admin')->orderBy('user_roles.created_at')->get(['user_roles.tenant_id', 'users.email'])->groupBy('tenant_id');

        return [
            'success' => true,
            'partner' => ['id' => $partner->id, 'name' => $partner->name, 'max_clients' => $partner->partner_max_clients !== null ? (int) $partner->partner_max_clients : null],
            'clients' => $clients->map(fn ($c) => [
                'id' => $c->id, 'name' => $c->name, 'slug' => $c->slug, 'is_active' => (bool) $c->is_active,
                'subscription_status' => $c->subscription_status, 'expiry_date' => $c->expiry_date, 'whatsapp' => $c->whatsapp, 'created_at' => $c->created_at,
                'users' => (int) ($users[$c->id] ?? 0), 'channels' => (int) ($channels[$c->id] ?? 0),
                'admin_email' => optional(($admins[$c->id] ?? collect())->first())->email,
            ])->values()->all(),
        ];
    }

    private function create(object $partner, Request $request, Viewer $viewer): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:190'],
            'admin_name' => ['required', 'string', 'max:190'],
            'admin_email' => ['required', 'email', 'max:190'],
            'admin_password' => ['required', 'string', 'min:8', 'max:190'],
            'whatsapp' => ['nullable', 'string', 'max:40'],
        ]);
        if ($partner->partner_max_clients !== null && DB::table('tenants')->where('parent_tenant_id', $partner->id)->count() >= (int) $partner->partner_max_clients) {
            $this->fail("Você chegou ao limite de {$partner->partner_max_clients} clientes. Fale com o administrador do sistema para aumentar.");
        }
        $email = mb_strtolower(trim($data['admin_email']));
        // Conta nova sempre: o parceiro não pode puxar para a empresa dele o login de outra pessoa
        if (DB::table('users')->where('email', $email)->exists()) {
            $this->fail('Já existe uma conta com este e-mail. Use outro e-mail para o administrador do cliente.');
        }
        $slug = Str::slug($data['name']) ?: 'cliente';
        if (DB::table('tenants')->where('slug', $slug)->exists()) {
            $slug .= '-'.Str::lower(Str::random(4));
        }

        try {
            $tenant = DB::transaction(function () use ($partner, $data, $slug, $email) {
                $brand = array_filter(array_intersect_key((array) $partner, array_flip(self::BRAND)), fn ($v) => $v !== null && $v !== '');
                $tenant = Store::system()->insert('tenants', $brand + [
                    'name' => $data['name'],
                    'slug' => $slug,
                    'parent_tenant_id' => $partner->id,
                    'is_active' => true,
                    'subscription_status' => 'active',
                    'max_users' => $partner->max_users,
                    'whatsapp' => ! empty($data['whatsapp']) ? preg_replace('/\D/', '', $data['whatsapp']) : null,
                ]);
                $userId = Accounts::register($email, $data['admin_password'], $data['admin_name'], $tenant['id'])['user']->id;
                DB::table('user_roles')->insertOrIgnore(['id' => Schema::newId(), 'user_id' => $userId, 'tenant_id' => $tenant['id'], 'role' => 'tenant_admin', 'created_at' => now()]);
                Hooks::afterUpdate('profiles', (array) DB::table('profiles')->where('id', $userId)->first(), [], Viewer::service());

                return $tenant;
            });
        } catch (ValidationException $e) {
            $this->fail(collect($e->errors())->flatten()->first() ?? 'Dados inválidos.');
        }
        Audit::log('partner.client_created', ['client' => $tenant['name'], 'admin_email' => $email], 'tenants', $tenant['id'], $partner->id, $viewer->id);

        return ['success' => true, 'message' => 'Cliente criado. Passe o e-mail e a senha para o administrador dele.', 'client' => ['id' => $tenant['id'], 'name' => $tenant['name']]];
    }

    private function client(object $partner, Request $request): object
    {
        $client = DB::table('tenants')->where('id', (string) $request->input('client_id', ''))->where('parent_tenant_id', $partner->id)->first();
        if (! $client) {
            $this->fail('Cliente não encontrado.', 404);
        }

        return $client;
    }

    private function setActive(object $partner, Request $request, Viewer $viewer): array
    {
        $client = $this->client($partner, $request);
        $active = filter_var($request->input('is_active'), FILTER_VALIDATE_BOOLEAN);
        // "suspended" usa o mesmo bloqueio da cobrança (SubscriptionGate): a empresa do cliente para até reativar
        Store::system()->update('tenants', $client->id, ['is_active' => $active, 'subscription_status' => $active ? 'active' : 'suspended']);
        Audit::log($active ? 'partner.client_activated' : 'partner.client_suspended', ['client' => $client->name], 'tenants', $client->id, $partner->id, $viewer->id);

        return ['success' => true, 'message' => $active ? 'Cliente reativado.' : 'Cliente suspenso: ninguém da empresa dele consegue entrar até você reativar.'];
    }

    private function applyBrand(object $partner, Request $request, Viewer $viewer): array
    {
        $ids = $request->filled('client_id') ? [$this->client($partner, $request)->id] : DB::table('tenants')->where('parent_tenant_id', $partner->id)->pluck('id')->all();
        $brand = array_intersect_key((array) $partner, array_flip(self::BRAND));
        foreach ($ids as $id) {
            Store::system()->update('tenants', $id, $brand);
        }
        Audit::log('partner.brand_applied', ['clients' => count($ids)], 'tenants', null, $partner->id, $viewer->id);

        return ['success' => true, 'message' => count($ids) === 1 ? 'Marca aplicada ao cliente.' : 'Marca aplicada a '.count($ids).' clientes.', 'count' => count($ids)];
    }
}
