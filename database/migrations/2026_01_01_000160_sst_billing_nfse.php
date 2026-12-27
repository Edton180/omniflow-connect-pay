<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Segurança do Trabalho: o faturamento do mês guarda a ordem de serviço que leva a NFS-e. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sst_billings', function (Blueprint $table) {
            $table->uuid('service_order_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('sst_billings', function (Blueprint $table) {
            $table->dropColumn('service_order_id');
        });
    }
};
