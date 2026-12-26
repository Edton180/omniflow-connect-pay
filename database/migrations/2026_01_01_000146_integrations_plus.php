<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Integrações (fase 10a): IPs autorizados e login integrado nos tokens da API, filtros dos webhooks,
 * ações personalizadas (botões e itens de menu que abrem o sistema do cliente com token assinado)
 * e os links de login de uso único.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('api_tokens', function (Blueprint $table) {
            $table->json('allowed_ips')->nullable();
            $table->boolean('allow_login')->default(false);
        });
        Schema::table('webhook_configs', function (Blueprint $table) {
            $table->json('filters')->nullable();
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('actions_secret', 64)->nullable();
        });
        Schema::create('custom_actions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 60);
            $table->string('url', 500);
            $table->string('placement', 12)->default('conversation'); // conversation | menu
            $table->string('open_mode', 8)->default('panel'); // panel | tab
            $table->string('icon', 30)->nullable();
            $table->json('roles')->nullable(); // vazio = todos
            $table->boolean('is_active')->default(true);
            $table->integer('position')->default(0);
            $table->timestamps();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::create('login_links', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('user_id');
            $table->char('token_hash', 64)->unique();
            $table->string('redirect', 200)->nullable();
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('login_links');
        Schema::dropIfExists('custom_actions');
        Schema::table('tenants', fn (Blueprint $t) => $t->dropColumn('actions_secret'));
        Schema::table('webhook_configs', fn (Blueprint $t) => $t->dropColumn('filters'));
        Schema::table('api_tokens', fn (Blueprint $t) => $t->dropColumn(['allowed_ips', 'allow_login']));
    }
};
