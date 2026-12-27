<?php

use App\Support\MasterTenant;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Empresa do dono do sistema (Empresa Master): sem limite de usuários e atendimentos, sem
 * vencimento e sempre ativa.
 */
return new class extends Migration
{
    public function up(): void
    {
        $id = MasterTenant::id();
        if ($id) {
            DB::table('tenants')->where('id', $id)->update([
                'max_users' => null,
                'max_tickets' => null,
                'expiry_date' => null,
                'is_active' => true,
                'subscription_status' => 'active',
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void {}
};
