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
        Schema::create('system_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('key');
            $table->json('value')->default(DB::raw('(\'{}\')'));
            $table->text('description')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['key'], 'system_settings_key_key');
        });

        Schema::create('system_secrets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('secret_name');
            $table->text('secret_value');
            $table->text('description')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->uuid('created_by')->nullable();
            $table->unique(['secret_name'], 'system_secrets_secret_name_key');
        });

        Schema::create('landing_page_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('hero_title')->default(DB::raw('(\'OmniFlow - Plataforma de Atendimento Multicanal\')'));
            $table->text('hero_subtitle')->default(DB::raw('(\'Gerencie todos os seus canais de atendimento em um só lugar\')'));
            $table->text('hero_cta_text')->default(DB::raw('(\'Começar Agora\')'));
            $table->text('hero_image_url')->nullable();
            $table->text('feature_1_title')->default(DB::raw('(\'Atendimento Multicanal\')'));
            $table->text('feature_1_description')->default(DB::raw('(\'WhatsApp, Email, Telegram e mais\')'));
            $table->text('feature_1_icon')->default(DB::raw('(\'MessageSquare\')'));
            $table->text('feature_2_title')->default(DB::raw('(\'Gestão de Filas\')'));
            $table->text('feature_2_description')->default(DB::raw('(\'Organize e distribua atendimentos\')'));
            $table->text('feature_2_icon')->default(DB::raw('(\'Users\')'));
            $table->text('feature_3_title')->default(DB::raw('(\'Relatórios Detalhados\')'));
            $table->text('feature_3_description')->default(DB::raw('(\'Acompanhe métricas e performance\')'));
            $table->text('feature_3_icon')->default(DB::raw('(\'BarChart\')'));
            $table->text('pricing_title')->default(DB::raw('(\'Planos e Preços\')'));
            $table->text('pricing_subtitle')->default(DB::raw('(\'Escolha o melhor plano para seu negócio\')'));
            $table->text('footer_text')->default(DB::raw('(\'© 2025 OmniFlow. Todos os direitos reservados.\')'));
            $table->string('primary_color')->default('#8B5CF6');
            $table->string('secondary_color')->default('#3B82F6');
            $table->text('logo_url')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->text('stats_1_value')->default(DB::raw('(\'10K+\')'))->nullable();
            $table->text('stats_1_label')->default(DB::raw('(\'Empresas Ativas\')'))->nullable();
            $table->text('stats_2_value')->default(DB::raw('(\'99%\')'))->nullable();
            $table->text('stats_2_label')->default(DB::raw('(\'Satisfação\')'))->nullable();
            $table->text('stats_3_value')->default(DB::raw('(\'24/7\')'))->nullable();
            $table->text('stats_3_label')->default(DB::raw('(\'Suporte\')'))->nullable();
            $table->text('testimonial_1_text')->default(DB::raw('(\'Excelente plataforma! Aumentou nossa produtividade em 300%.\')'))->nullable();
            $table->text('testimonial_1_author')->default(DB::raw('(\'João Silva\')'))->nullable();
            $table->string('testimonial_1_role')->default('CEO, TechCorp')->nullable();
            $table->text('testimonial_1_avatar')->nullable();
            $table->text('testimonial_2_text')->default(DB::raw('(\'O melhor sistema de atendimento que já usei. Recomendo!\')'))->nullable();
            $table->text('testimonial_2_author')->default(DB::raw('(\'Maria Santos\')'))->nullable();
            $table->string('testimonial_2_role')->default('Gerente, StartupX')->nullable();
            $table->text('testimonial_2_avatar')->nullable();
            $table->text('testimonial_3_text')->default(DB::raw('(\'Suporte incrível e interface intuitiva. Vale cada centavo.\')'))->nullable();
            $table->text('testimonial_3_author')->default(DB::raw('(\'Pedro Costa\')'))->nullable();
            $table->string('testimonial_3_role')->default('CTO, FinTech')->nullable();
            $table->text('testimonial_3_avatar')->nullable();
            $table->text('cta_title')->default(DB::raw('(\'Pronto para transformar seu atendimento?\')'))->nullable();
            $table->text('cta_subtitle')->default(DB::raw('(\'Junte-se a milhares de empresas que já revolucionaram seu suporte\')'))->nullable();
            $table->text('cta_button_text')->default(DB::raw('(\'Começar Gratuitamente\')'))->nullable();
            $table->text('benefit_1_title')->default(DB::raw('(\'Integração Rápida\')'))->nullable();
            $table->text('benefit_1_description')->default(DB::raw('(\'Configure em minutos e comece a atender\')'))->nullable();
            $table->text('benefit_2_title')->default(DB::raw('(\'Multi-Canais\')'))->nullable();
            $table->text('benefit_2_description')->default(DB::raw('(\'WhatsApp, Email, Telegram em um só lugar\')'))->nullable();
            $table->text('benefit_3_title')->default(DB::raw('(\'Relatórios em Tempo Real\')'))->nullable();
            $table->text('benefit_3_description')->default(DB::raw('(\'Dashboards completos e insights poderosos\')'))->nullable();
            $table->text('benefit_4_title')->default(DB::raw('(\'Segurança Total\')'))->nullable();
            $table->text('benefit_4_description')->default(DB::raw('(\'Criptografia e proteção de dados garantida\')'))->nullable();
            $table->text('footer_company_description')->default(DB::raw('(\'A plataforma mais completa para gerenciar atendimento multicanal.\')'))->nullable();
            $table->text('footer_link_1_text')->default(DB::raw('(\'Sobre\')'))->nullable();
            $table->text('footer_link_1_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('footer_link_2_text')->default(DB::raw('(\'Recursos\')'))->nullable();
            $table->text('footer_link_2_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('footer_link_3_text')->default(DB::raw('(\'Preços\')'))->nullable();
            $table->text('footer_link_3_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('footer_link_4_text')->default(DB::raw('(\'Contato\')'))->nullable();
            $table->text('footer_link_4_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->string('accent_color')->default('#10B981')->nullable();
            $table->text('social_twitter_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('social_github_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('social_linkedin_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('support_help_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('support_docs_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('support_status_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('support_contact_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('legal_terms_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('legal_privacy_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('legal_cookies_url')->default(DB::raw('(\'#\')'))->nullable();
            $table->text('favicon_url')->nullable();
            $table->text('meta_description')->nullable();
            $table->text('og_image_url')->nullable();
            $table->text('feature_4_title')->default(DB::raw('(\'Automações Inteligentes\')'))->nullable();
            $table->text('feature_4_description')->default(DB::raw('(\'Fluxos automatizados com IA para respostas rápidas e eficientes\')'))->nullable();
            $table->text('feature_4_icon')->default(DB::raw('(\'Bot\')'))->nullable();
            $table->text('banner_1_image')->nullable();
            $table->text('banner_1_title')->nullable();
            $table->text('banner_1_link')->nullable();
            $table->text('banner_2_image')->nullable();
            $table->text('banner_2_title')->nullable();
            $table->text('banner_2_link')->nullable();
            $table->text('banner_3_image')->nullable();
            $table->text('banner_3_title')->nullable();
            $table->text('banner_3_link')->nullable();
            $table->json('banners')->default(DB::raw('(\'[]\')'))->nullable();
            $table->integer('banner_rotation_speed')->default(5)->nullable();
            $table->boolean('show_support_chat')->default(false)->nullable();
            $table->text('custom_webchat_script')->default(DB::raw('(\'\')'))->nullable();
            $table->string('support_chat_mode')->default('direct')->nullable();
        });

        Schema::create('global_themes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('slug');
            $table->text('description')->nullable();
            $table->string('primary_color');
            $table->string('secondary_color');
            $table->string('accent_color')->nullable();
            $table->text('background_gradient')->nullable();
            $table->text('icon')->nullable();
            $table->boolean('is_active')->default(false)->nullable();
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->json('css_overrides')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['slug'], 'global_themes_slug_key');
        });

        Schema::create('help_resources', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('title');
            $table->text('description')->nullable();
            $table->text('url')->nullable();
            $table->text('category')->default(DB::raw('(\'geral\')'));
            $table->uuid('tenant_id')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('help_resources');
        Schema::dropIfExists('global_themes');
        Schema::dropIfExists('landing_page_settings');
        Schema::dropIfExists('system_secrets');
        Schema::dropIfExists('system_settings');
    }
};
