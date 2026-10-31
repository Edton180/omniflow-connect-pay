<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Estrutura gerada a partir do banco original e revisada para MySQL 8 / MariaDB 10.6.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tenants', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('slug');
            $table->text('logo_url')->nullable();
            $table->string('primary_color')->default('#8B5CF6')->nullable();
            $table->string('secondary_color')->default('#3B82F6')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->string('subscription_status')->default('trial')->nullable();
            $table->integer('max_users')->default(5)->nullable();
            $table->integer('max_tickets')->default(100)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->string('custom_domain')->nullable();
            $table->json('custom_css')->default(DB::raw('(\'{}\')'))->nullable();
            $table->text('whatsapp')->nullable();
            $table->dateTime('expiry_date', 6)->nullable();
            $table->uuid('plan_id')->nullable();
            $table->string('cnpj_cpf')->nullable();
            $table->text('address')->nullable();
            $table->text('city')->nullable();
            $table->string('state')->nullable();
            $table->string('zip_code')->nullable();
            $table->boolean('allow_agent_signature')->default(true)->nullable();
            $table->boolean('force_agent_signature')->default(false)->nullable();
            $table->string('accent_color')->nullable();
            $table->string('login_bg_color')->default('#f8f9fa')->nullable();
            $table->text('login_welcome_text')->nullable();
            $table->text('font_family')->nullable();
            $table->text('slogan')->nullable();
            $table->unique(['slug'], 'tenants_slug_key');
        });

        Schema::create('profiles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->nullable();
            $table->text('full_name');
            $table->text('avatar_url')->nullable();
            $table->string('phone')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->boolean('setup_completed')->default(false)->nullable();
            $table->integer('max_concurrent_tickets')->default(10)->nullable();
            $table->integer('current_ticket_count')->default(0)->nullable();
            $table->uuid('department_id')->nullable();
            $table->index(['tenant_id', 'id'], 'idx_profiles_tenant_user');
        });

        Schema::create('user_roles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('tenant_id')->nullable();
            $table->string('role');
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->unique(['user_id', 'tenant_id', 'role'], 'user_roles_user_id_tenant_id_role_key');
            $table->index(['user_id', 'role'], 'idx_user_roles_user_role');
        });

        Schema::create('user_permissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('tenant_id')->nullable();
            $table->string('permission_key');
            $table->boolean('granted')->default(true);
            $table->uuid('granted_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['user_id', 'tenant_id', 'permission_key'], 'user_permissions_user_id_tenant_id_permission_key_key');
        });

        Schema::create('teams', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('team_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('team_id');
            $table->uuid('user_id');
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('departments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->uuid('supervisor_id')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });

        Schema::create('department_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('department_id');
            $table->uuid('user_id');
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->unique(['department_id', 'user_id'], 'department_members_department_id_user_id_key');
        });

        Schema::create('user_presence', function (Blueprint $table) {
            $table->uuid('user_id')->primary();
            $table->uuid('tenant_id');
            $table->dateTime('last_seen', 6)->useCurrent()->nullable();
            $table->boolean('is_online')->default(false)->nullable();
            $table->string('status')->default('available')->nullable();
        });

        Schema::create('typing_indicators', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('conversation_user_id')->nullable();
            $table->uuid('team_id')->nullable();
            $table->uuid('tenant_id');
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });

        Schema::create('calendar_integrations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('tenant_id');
            $table->text('google_refresh_token_encrypted')->nullable();
            $table->string('calendar_id')->default('primary')->nullable();
            $table->boolean('sync_enabled')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->string('sync_token')->nullable();
            $table->unique(['user_id', 'tenant_id'], 'calendar_integrations_user_id_tenant_id_key');
        });

        Schema::create('tenant_feature_overrides', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('feature_key');
            $table->boolean('enabled')->default(true);
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'feature_key'], 'tenant_feature_overrides_tenant_id_feature_key_key');
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id')->nullable();
            $table->uuid('tenant_id')->nullable();
            $table->text('action');
            $table->string('entity_type');
            $table->uuid('entity_id')->nullable();
            $table->json('old_data')->nullable();
            $table->json('new_data')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->index(['user_id'], 'idx_audit_logs_user_id');
            $table->index(['tenant_id'], 'idx_audit_logs_tenant_id');
            $table->index(['created_at'], 'idx_audit_logs_created_at');
            $table->index(['entity_type', 'entity_id'], 'idx_audit_logs_entity');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('tenant_feature_overrides');
        Schema::dropIfExists('calendar_integrations');
        Schema::dropIfExists('typing_indicators');
        Schema::dropIfExists('user_presence');
        Schema::dropIfExists('department_members');
        Schema::dropIfExists('departments');
        Schema::dropIfExists('team_members');
        Schema::dropIfExists('teams');
        Schema::dropIfExists('user_permissions');
        Schema::dropIfExists('user_roles');
        Schema::dropIfExists('profiles');
        Schema::dropIfExists('tenants');
    }
};
