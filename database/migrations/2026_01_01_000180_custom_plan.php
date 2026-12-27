<?php

use App\Support\DefaultPlans;
use Illuminate\Database\Migrations\Migration;

/** Plano Personalizado, sob consulta: aparece no site com botão de contato e não entra no Criar conta. */
return new class extends Migration
{
    public function up(): void
    {
        DefaultPlans::installCustom();
    }

    public function down(): void
    {
        // O plano fica: pode estar em uso e o super admin pode tê-lo editado
    }
};
