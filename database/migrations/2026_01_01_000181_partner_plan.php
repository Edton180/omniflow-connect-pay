<?php

use App\Support\DefaultPlans;
use Illuminate\Database\Migrations\Migration;

/** Plano Revendedor parceiro, sob consulta: a empresa colocada nele vira revendedora do sistema. */
return new class extends Migration
{
    public function up(): void
    {
        DefaultPlans::installPartner();
    }

    public function down(): void
    {
        // O plano fica: pode estar em uso e o super admin pode tê-lo editado
    }
};
