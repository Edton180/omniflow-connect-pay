<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pix Automático do plano da empresa: a autorização que a empresa dá no app do banco
 * para a plataforma cobrar a renovação sozinha. Uma linha por autorização pedida.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pix_authorizations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('gateway', 30);
            $table->string('external_id', 100)->unique();
            // CREATED (esperando o primeiro pagamento), ACTIVE, CANCELLED, REFUSED, EXPIRED
            $table->string('status', 20)->default('CREATED');
            $table->string('frequency', 20);
            $table->decimal('amount', 12, 2);
            // Fatura paga pelo QR Code que criou a autorização
            $table->uuid('invoice_id')->nullable();
            $table->string('cancel_reason')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pix_authorizations');
    }
};
