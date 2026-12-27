<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Hooks;
use App\Data\RestQuery;
use App\Data\Schema;
use App\Data\Viewer;
use App\Models\User;
use App\Services\Onboarding\WelcomeMessage;
use App\Support\Accounts;
use App\Support\DefaultPlans;
use App\Support\Settings;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/** Nova empresa com o administrador dela (Super admin › Empresas). */
class CreateTenant extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $this->requirePlatform($viewer, 'empresas');
        $data = $request->validate([
            'name' => ['required', 'string', 'max:190'],
            'slug' => ['nullable', 'string', 'max:190'],
            'logo_url' => ['nullable', 'string', 'max:500'],
            'primary_color' => ['nullable', 'string', 'max:20'],
            'secondary_color' => ['nullable', 'string', 'max:20'],
            'max_users' => ['nullable', 'integer', 'min:0'],
            'max_tickets' => ['nullable', 'integer', 'min:0'],
            'max_connections' => ['nullable', 'integer', 'min:0'],
            'plan_id' => ['nullable', 'uuid', 'exists:plans,id'],
            'subscription_status' => ['nullable', 'string', 'max:40'],
            'is_active' => ['nullable', 'boolean'],
            'admin_name' => ['required', 'string', 'max:190'],
            'admin_email' => ['required', 'email', 'max:190'],
            'admin_password' => ['nullable', 'string', 'min:8'],
            'whatsapp' => ['nullable', 'string', 'max:40'],
            'expiry_date' => ['nullable', 'date'],
        ]);
        $slug = Str::slug($data['slug'] ?? '') ?: Str::slug($data['name']);
        if (DB::table('tenants')->where('slug', $slug)->exists()) {
            $slug .= '-'.Str::lower(Str::random(4));
        }

        $email = mb_strtolower(trim($data['admin_email']));
        $user = User::where('email', $email)->first();
        if (! $user && empty($data['admin_password'])) {
            $this->fail('Informe a senha do administrador (mínimo 8 caracteres).');
        }

        $tenant = DB::transaction(function () use ($data, $slug, $email, $user, $viewer) {
            $values = array_filter([
                'name' => $data['name'],
                'slug' => $slug,
                'logo_url' => $data['logo_url'] ?? null,
                'primary_color' => $data['primary_color'] ?? null,
                'secondary_color' => $data['secondary_color'] ?? null,
                'max_users' => $data['max_users'] ?? null,
                'max_tickets' => $data['max_tickets'] ?? null,
                'max_connections' => $data['max_connections'] ?? null,
                'plan_id' => $data['plan_id'] ?? null,
                'subscription_status' => $data['subscription_status'] ?? 'active',
                'is_active' => $data['is_active'] ?? true,
                // Plano Revendedor parceiro: a empresa já nasce revendedora
                'is_partner' => DefaultPlans::isPartnerPlan($data['plan_id'] ?? null) ?: null,
                'whatsapp' => ! empty($data['whatsapp']) ? preg_replace('/\D/', '', $data['whatsapp']) : null,
                'expiry_date' => ! empty($data['expiry_date'])
                    ? Carbon::parse($data['expiry_date'])->utc()->format('Y-m-d H:i:s.u')
                    : (($data['subscription_status'] ?? 'active') === 'trial' ? now()->utc()->addDays(max(1, (int) Settings::get('trial_days')))->format('Y-m-d H:i:s.u') : null),
            ], fn ($v) => $v !== null);
            $tenant = RestQuery::as($viewer)->run(['table' => 'tenants', 'op' => 'insert', 'values' => $values, 'select' => '*', 'single' => 'single'])['data'];

            if ($user) {
                $user->forceFill(['name' => $data['admin_name']])->save();
                $userId = $user->id;
                if (DB::table('profiles')->where('id', $userId)->exists()) {
                    DB::table('profiles')->where('id', $userId)->update(['tenant_id' => $tenant['id'], 'full_name' => $data['admin_name'], 'updated_at' => now()]);
                } else {
                    DB::table('profiles')->insert(['id' => $userId, 'tenant_id' => $tenant['id'], 'full_name' => $data['admin_name'], 'created_at' => now(), 'updated_at' => now()]);
                }
            } else {
                $userId = Accounts::register($email, $data['admin_password'], $data['admin_name'], $tenant['id'])['user']->id;
            }
            DB::table('user_roles')->insertOrIgnore([
                'id' => Schema::newId(), 'user_id' => $userId, 'tenant_id' => $tenant['id'],
                'role' => 'tenant_admin', 'created_at' => now(),
            ]);
            Hooks::afterUpdate('profiles', (array) DB::table('profiles')->where('id', $userId)->first(), [], Viewer::service());

            return $tenant;
        });

        // Boas-vindas com as credenciais: WhatsApp pelo número do super admin (API WhatsApp BOB) e e-mail
        $welcome = app(WelcomeMessage::class)->send(
            $tenant,
            $data['admin_name'],
            $email,
            $user ? null : ($data['admin_password'] ?? null),
        );
        $message = 'Empresa criada com sucesso';
        $sent = array_keys(array_filter(['WhatsApp' => $welcome['whatsapp'], 'e-mail' => $welcome['email']]));
        if ($sent) {
            $message .= '. Boas-vindas enviadas por '.implode(' e ', $sent);
        }

        return ['success' => true, 'message' => $message, 'tenant' => $tenant, 'welcome' => $welcome];
    }
}
