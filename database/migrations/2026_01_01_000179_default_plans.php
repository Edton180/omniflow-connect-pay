<?php

use App\Support\DefaultPlans;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Planos de assinatura reais (mensais e anuais) que o sistema já traz, editáveis e excluíveis pelo super admin.
 * Os antigos planos de exemplo da demonstração (features.demo) deixam de existir: quem estava neles passa
 * para o plano real com mais recursos.
 */
return new class extends Migration
{
    public function up(): void
    {
        DefaultPlans::install();
        $old = DB::table('plans')->whereNull('tenant_id')->where('features->demo', true)->pluck('id')->all();
        if ($old) {
            DB::table('tenants')->whereIn('plan_id', $old)->update(['plan_id' => DefaultPlans::fullest()]);
            DB::table('subscriptions')->whereIn('plan_id', $old)->delete();
            DB::table('plans')->whereIn('id', $old)->delete();
        }
    }

    public function down(): void
    {
        // Os planos ficam: podem estar em uso e o super admin pode tê-los editado
    }
};
