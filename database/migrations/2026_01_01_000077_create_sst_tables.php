<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança e Saúde do Trabalho (módulo opcional "sst"), fase 1: cadastros base.
 * A clínica ou consultoria (tenant) cadastra as empresas que atende, com unidades, setores,
 * cargos, grupos de exposição (GHE) e funcionários, além dos profissionais responsáveis.
 * Uma empresa com SESMT próprio cadastra só ela mesma como empresa atendida.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_professionals', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('user_id')->nullable();
            $table->string('name', 160);
            $table->string('kind', 20)->default('outro'); // medico, engenheiro, tecnico, enfermeiro, fonoaudiologo, outro
            $table->string('cpf', 11)->nullable();
            $table->string('council', 10)->nullable(); // CRM, CREA, MTE, COREN, CRFa...
            $table->string('council_number', 30)->nullable();
            $table->string('council_state', 2)->nullable();
            $table->string('email', 160)->nullable();
            $table->string('phone', 30)->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_companies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 200);
            $table->string('trade_name', 200)->nullable();
            $table->string('doc_type', 6)->default('cnpj'); // cnpj, cpf, caepf, cno
            $table->string('document', 14);
            $table->string('cnae', 10)->nullable();
            $table->unsignedTinyInteger('risk_grade')->nullable();
            $table->string('zip', 8)->nullable();
            $table->string('address', 200)->nullable();
            $table->string('number', 20)->nullable();
            $table->string('complement', 100)->nullable();
            $table->string('district', 100)->nullable();
            $table->string('city', 100)->nullable();
            $table->string('state', 2)->nullable();
            $table->string('contact_name', 160)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('email', 160)->nullable();
            $table->uuid('contact_id')->nullable();
            $table->uuid('pcmso_doctor_id')->nullable();
            $table->uuid('environment_responsible_id')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['tenant_id', 'document']);
        });

        foreach (['sst_units', 'sst_sectors', 'sst_roles', 'sst_ghes'] as $name) {
            Schema::create($name, function (Blueprint $table) use ($name) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('company_id')->index();
                $table->string('name', 160);
                if ($name === 'sst_units') {
                    $table->string('document', 14)->nullable();
                    $table->string('city', 100)->nullable();
                    $table->string('state', 2)->nullable();
                    $table->string('address', 200)->nullable();
                }
                if ($name === 'sst_sectors') {
                    $table->uuid('unit_id')->nullable();
                }
                if ($name === 'sst_roles') {
                    $table->string('cbo', 6)->nullable();
                }
                if ($name === 'sst_ghes') {
                    $table->string('code', 20)->nullable();
                }
                $table->text('description')->nullable();
                $table->boolean('is_active')->default(true);
                $table->timestamp('created_at')->nullable()->useCurrent();
                $table->timestamp('updated_at')->nullable()->useCurrent();
            });
        }

        Schema::create('sst_employees', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('unit_id')->nullable();
            $table->uuid('sector_id')->nullable();
            $table->uuid('role_id')->nullable();
            $table->uuid('ghe_id')->nullable();
            $table->uuid('contact_id')->nullable();
            $table->string('name', 160);
            $table->string('cpf', 11);
            $table->date('birth_date')->nullable();
            $table->string('gender', 1)->nullable();
            $table->string('registration', 30)->nullable();
            $table->date('admission_date')->nullable();
            $table->date('dismissal_date')->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('email', 160)->nullable();
            $table->string('status', 12)->default('active'); // active, away, dismissed
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['company_id', 'cpf']);
        });
    }

    public function down(): void
    {
        foreach (['sst_employees', 'sst_ghes', 'sst_roles', 'sst_sectors', 'sst_units', 'sst_companies', 'sst_professionals'] as $name) {
            Schema::dropIfExists($name);
        }
    }
};
