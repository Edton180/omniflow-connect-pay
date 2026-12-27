<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho: controle de vacinação dos funcionários. Catálogo de vacinas com o número de
 * doses, o intervalo entre elas e o reforço, e as doses aplicadas com a data da próxima.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_vaccines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 120);
            $table->unsignedTinyInteger('doses')->default(1);
            $table->json('intervals')->nullable(); // dias entre a dose n e a n+1
            $table->unsignedSmallInteger('booster_months')->nullable(); // reforço depois da última dose
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_employee_vaccines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('vaccine_id')->index();
            $table->unsignedTinyInteger('dose')->default(1);
            $table->date('applied_on');
            $table->string('lot', 40)->nullable();
            $table->string('place', 120)->nullable();
            $table->date('next_due')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_employee_vaccines');
        Schema::dropIfExists('sst_vaccines');
    }
};
