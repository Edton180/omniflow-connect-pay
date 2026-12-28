<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\DataException;
use App\Data\Schema;
use Illuminate\Support\Facades\DB;

/**
 * Planos de assinatura que o sistema já traz (mensais e anuais). São planos reais do super admin:
 * aparecem no site e no Criar conta e podem ser editados ou excluídos em Pagamentos › Planos.
 * Entram uma única vez (marca default_plans_installed): o que o super admin apagar não volta na atualização.
 */
class DefaultPlans
{
    public const INSTALLED = 'default_plans_installed';

    public const CUSTOM_INSTALLED = 'custom_plan_installed';

    public const PARTNER_INSTALLED = 'partner_plan_installed';

    private const MODULES = ['tickets', 'contacts', 'crm', 'service_orders', 'products', 'sales_funnel', 'calendar', 'broadcast', 'chatbot',
        'internal_chat', 'analytics', 'queues', 'channels', 'evaluations', 'webchat', 'n8n', 'sst', 'sst_ai'];

    /** Anual = 12 meses com 20% de desconto. */
    public const YEARLY_DISCOUNT = 0.20;

    /** [nome, descrição, preço mensal, usuários, atendimentos/mês (null = ilimitado), conexões, módulos desligados, espaço SST em MB] */
    private const TIERS = [
        ['Start', 'Atendimento por WhatsApp para equipes pequenas: filas, contatos, CRM e agenda.', 147, 3, 3000, 1,
            ['broadcast', 'chatbot', 'analytics', 'n8n', 'service_orders', 'products', 'sales_funnel', 'sst'], null],
        ['Profissional', 'Atendimento completo com chatbot, disparos, funil de vendas, produtos e relatórios.', 297, 8, 15000, 2,
            ['n8n', 'sst'], null],
        ['Empresarial', 'Para operações maiores: todos os módulos de atendimento e vendas, integrações e atendimentos ilimitados.', 547, 20, null, 4,
            ['sst'], null],
        ['Completo + Segurança do Trabalho', 'Todos os módulos, inclusive Segurança do Trabalho (SST) com IA.', 897, 40, null, 6,
            [], 5120],
    ];

    /** Planos padrão (mensal e anual de cada faixa), prontos para gravar na tabela plans. */
    public static function rows(): array
    {
        $rows = [];
        foreach (self::TIERS as [$name, $desc, $price, $users, $tickets, $connections, $off, $sstMb]) {
            if (in_array('sst', $off, true)) {
                $off[] = 'sst_ai';
            }
            $features = ['num_connections' => $connections, 'sst_storage_mb' => $sstMb,
                'modules' => array_fill_keys(array_diff(self::MODULES, $off), true) + array_fill_keys($off, false)];
            $yearly = round($price * 12 * (1 - self::YEARLY_DISCOUNT) / 10) * 10;
            foreach ([[$name.' Mensal', $desc, $price, 'monthly'], [$name.' Anual', $desc.' Pagamento anual com 20% de desconto.', $yearly, 'yearly']] as [$n, $d, $p, $period]) {
                $rows[] = ['name' => $n, 'description' => $d, 'price' => $p, 'billing_period' => $period, 'max_users' => $users,
                    'max_tickets' => $tickets, 'features' => $features];
            }
        }

        return $rows;
    }

    /** Grava os planos padrão uma única vez. Devolve quantos entraram. */
    public static function install(): int
    {
        return self::installTiers() + self::installCustom() + self::installPartner();
    }

    /**
     * Plano Personalizado, sob consulta (features.custom): o site mostra "Sob consulta" com o botão de contato e o
     * Criar conta não o oferece. O super admin coloca a empresa nele e lança as faturas com o valor combinado.
     */
    public static function installCustom(): int
    {
        if (! Schema::has('plans') || ! Schema::has('system_settings') || DB::table('system_settings')->where('key', self::CUSTOM_INSTALLED)->exists()) {
            return 0;
        }
        $count = 0;
        if (! DB::table('plans')->whereNull('tenant_id')->where('name', 'Personalizado')->exists()) {
            DB::table('plans')->insert(['id' => Schema::newId(), 'tenant_id' => null, 'name' => 'Personalizado',
                'description' => 'Mais de 40 usuários, várias conexões, revenda ou uma necessidade específica: montamos o plano com você.',
                'price' => 0, 'currency' => 'BRL', 'billing_period' => 'monthly', 'max_users' => null, 'max_tickets' => null, 'is_active' => true,
                'features' => json_encode(['custom' => true, 'num_connections' => null, 'sst_storage_mb' => null, 'modules' => array_fill_keys(self::MODULES, true)]),
                'created_at' => now(), 'updated_at' => now()]);
            $count = 1;
        }
        DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => self::CUSTOM_INSTALLED, 'value' => 'true', 'created_at' => now(), 'updated_at' => now()]);

        return $count;
    }

    /**
     * Plano Revendedor parceiro, sob consulta (features.custom + features.partner): a empresa colocada nele vira
     * revendedora (Revenda), com os planos e clientes dela. Entra uma única vez (marca partner_plan_installed).
     */
    public static function installPartner(): int
    {
        if (! Schema::has('plans') || ! Schema::has('system_settings') || DB::table('system_settings')->where('key', self::PARTNER_INSTALLED)->exists()) {
            return 0;
        }
        $count = 0;
        if (! DB::table('plans')->whereNull('tenant_id')->where('name', 'Revendedor parceiro')->exists()) {
            DB::table('plans')->insert(['id' => Schema::newId(), 'tenant_id' => null, 'name' => 'Revendedor parceiro',
                'description' => 'Revenda o sistema com a sua marca: cadastre e cobre os seus clientes, com os seus planos e preços. Condições combinadas com você.',
                'price' => 0, 'currency' => 'BRL', 'billing_period' => 'monthly', 'max_users' => null, 'max_tickets' => null, 'is_active' => true,
                'features' => json_encode(['custom' => true, 'partner' => true, 'num_connections' => null, 'sst_storage_mb' => null, 'modules' => array_fill_keys(self::MODULES, true)]),
                'created_at' => now(), 'updated_at' => now()]);
            $count = 1;
        }
        DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => self::PARTNER_INSTALLED, 'value' => 'true', 'created_at' => now(), 'updated_at' => now()]);

        return $count;
    }

    /** Plano de revendedor (features.partner): a empresa que entra nele vira revendedora. */
    public static function isPartnerPlan(?string $planId): bool
    {
        return $planId && ! empty(json_decode((string) DB::table('plans')->where('id', $planId)->whereNull('tenant_id')->value('features'), true)['partner']);
    }

    private static function installTiers(): int
    {
        if (! Schema::has('plans') || ! Schema::has('system_settings') || DB::table('system_settings')->where('key', self::INSTALLED)->exists()) {
            return 0;
        }
        $count = 0;
        foreach (self::rows() as $row) {
            if (DB::table('plans')->whereNull('tenant_id')->where('name', $row['name'])->exists()) {
                continue;
            }
            DB::table('plans')->insert(['id' => Schema::newId(), 'tenant_id' => null, 'currency' => 'BRL', 'is_active' => true,
                'created_at' => now(), 'updated_at' => now()] + array_merge($row, ['features' => json_encode($row['features'])]));
            $count++;
        }
        DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => self::INSTALLED, 'value' => 'true', 'created_at' => now(), 'updated_at' => now()]);

        return $count;
    }

    /** Plano do sistema com mais recursos (para as empresas de demonstração); null se não houver nenhum. */
    public static function fullest(): ?string
    {
        $plans = DB::table('plans')->whereNull('tenant_id')->where('is_active', true)->where('billing_period', 'monthly')
            ->orderByDesc('price')->get(['id', 'features']);
        foreach ($plans as $p) {
            $f = json_decode((string) $p->features, true);
            if (! empty($f['modules']['sst']) && empty($f['custom'])) {
                return (string) $p->id;
            }
        }

        return $plans->first()?->id;
    }

    /**
     * Antes de excluir um plano do super admin: empresas de demonstração passam para outro plano e o histórico
     * de assinaturas que já não vale é apagado. Empresa real que usa o plano bloqueia a exclusão.
     */
    public static function beforeDelete(array $old): void
    {
        if (! empty($old['tenant_id'])) {
            return;
        }
        $id = (string) $old['id'];
        $demo = Schema::hasColumn('tenants', 'is_demo');
        $inUse = DB::table('tenants')->where('plan_id', $id)->when($demo, fn ($q) => $q->where(fn ($w) => $w->where('is_demo', false)->orWhereNull('is_demo')))->count()
            // Empresa sem plano gravado cai na assinatura ativa (Billing::plan)
            + DB::table('subscriptions')->join('tenants', 'tenants.id', '=', 'subscriptions.tenant_id')->where('subscriptions.plan_id', $id)
                ->where('subscriptions.status', 'active')->whereNull('tenants.plan_id')->distinct()->count('subscriptions.tenant_id');
        if ($inUse > 0) {
            throw new DataException($inUse === 1
                ? 'Uma empresa usa este plano. Troque o plano dela em Empresas antes de excluir, ou desative o plano para ele sair do site e do cadastro.'
                : "{$inUse} empresas usam este plano. Troque o plano delas em Empresas antes de excluir, ou desative o plano para ele sair do site e do cadastro.", 409, 'plan_in_use');
        }
        if ($demo) {
            $other = DB::table('plans')->whereNull('tenant_id')->where('id', '!=', $id)->where('is_active', true)->orderByDesc('price')->value('id');
            DB::table('tenants')->where('plan_id', $id)->update(['plan_id' => $other]);
        }
        // Assinaturas antigas (a empresa já está em outro plano) não prendem o plano
        DB::table('subscriptions')->where('plan_id', $id)->delete();
    }
}
