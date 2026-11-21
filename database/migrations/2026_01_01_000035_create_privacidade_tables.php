<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Privacidade (LGPD, no Brasil, e GDPR e leis equivalentes fora dele).
 *
 *  - privacy_settings: o que cada empresa precisa declarar (encarregado/DPO, política de
 *    privacidade, texto do aviso de cookies, palavras de descadastro, prazo de resposta).
 *  - consents: histórico de consentimento e de recusa por titular, finalidade e canal, com a
 *    prova (texto recebido, IP, navegador) e a versão da política aceita.
 *  - privacy_requests: pedidos dos titulares (acesso, portabilidade, correção, exclusão,
 *    descadastro), com prazo e quem atendeu.
 *  - contacts: marca de descadastro de marketing e de anonimização.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('privacy_settings')) {
            Schema::create('privacy_settings', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                // Encarregado de dados (LGPD art. 41) / Data Protection Officer
                $table->string('dpo_name')->nullable();
                $table->string('dpo_email', 190)->nullable();
                $table->string('dpo_phone', 40)->nullable();
                $table->text('privacy_policy_url')->nullable();
                $table->text('terms_url')->nullable();
                $table->string('policy_version', 40)->nullable();
                // Aviso de cookies e de tratamento no chat do site
                $table->boolean('cookie_banner_enabled')->default(true);
                $table->text('cookie_banner_text')->nullable();
                $table->boolean('chat_notice_enabled')->default(true);
                $table->text('chat_notice_text')->nullable();
                // Descadastro de marketing: palavras aceitas e resposta automática
                $table->json('optout_keywords')->nullable();
                $table->text('optout_reply')->nullable();
                $table->boolean('optout_auto')->default(true);
                // Prazo para responder um pedido do titular (LGPD: 15 dias; GDPR: 30)
                $table->integer('request_deadline_days')->default(15);
                // Anonimização automática de contatos sem atendimento (0 = desligado)
                $table->integer('anonymize_inactive_days')->default(0);
                $table->boolean('international_transfer')->default(false);
                $table->text('international_transfer_note')->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->dateTime('updated_at', 6)->useCurrent();
                $table->unique('tenant_id', 'privacy_settings_tenant_unique');
            });
        }

        if (! Schema::hasTable('consents')) {
            Schema::create('consents', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->nullable();
                $table->uuid('contact_id')->nullable();
                $table->uuid('user_id')->nullable();
                // Quem é o titular quando ainda não há contato cadastrado
                $table->string('subject_label', 190)->nullable();
                // marketing | atendimento | cookies | termos | ia | gravacao
                $table->string('purpose', 40);
                // granted | revoked
                $table->string('action', 16);
                // consentimento | contrato | legitimo_interesse | obrigacao_legal | ...
                $table->string('legal_basis', 40)->default('consentimento');
                // whatsapp | webchat | telegram | email | painel | importacao | cadastro
                $table->string('source', 30)->nullable();
                $table->text('evidence')->nullable();
                $table->string('policy_version', 40)->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->string('user_agent', 500)->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->index(['tenant_id', 'contact_id', 'purpose'], 'consents_tenant_contact_purpose_idx');
                $table->index(['tenant_id', 'created_at'], 'consents_tenant_created_idx');
                $table->index(['user_id'], 'consents_user_idx');
            });
        }

        if (! Schema::hasTable('privacy_requests')) {
            Schema::create('privacy_requests', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                $table->uuid('contact_id')->nullable();
                $table->uuid('user_id')->nullable();
                // acesso | portabilidade | correcao | exclusao | descadastro | oposicao | revisao_ia
                $table->string('type', 30);
                // aberto | em_andamento | concluido | recusado
                $table->string('status', 20)->default('aberto');
                $table->string('requester_name')->nullable();
                $table->string('requester_contact', 190)->nullable();
                $table->string('source', 30)->nullable();
                $table->text('notes')->nullable();
                $table->text('response_notes')->nullable();
                $table->uuid('handled_by')->nullable();
                $table->dateTime('due_at', 6)->nullable();
                $table->dateTime('completed_at', 6)->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->dateTime('updated_at', 6)->useCurrent();
                $table->index(['tenant_id', 'status', 'due_at'], 'privacy_requests_tenant_status_idx');
                $table->index(['contact_id'], 'privacy_requests_contact_idx');
            });
        }

        Schema::table('contacts', function (Blueprint $table) {
            if (! Schema::hasColumn('contacts', 'marketing_opt_out')) {
                $table->boolean('marketing_opt_out')->default(false);
            }
            if (! Schema::hasColumn('contacts', 'opt_out_at')) {
                $table->dateTime('opt_out_at', 6)->nullable();
            }
            if (! Schema::hasColumn('contacts', 'anonymized_at')) {
                $table->dateTime('anonymized_at', 6)->nullable();
            }
        });
        if (! Schema::hasIndex('contacts', 'contacts_tenant_optout_idx')) {
            Schema::table('contacts', fn (Blueprint $t) => $t->index(['tenant_id', 'marketing_opt_out'], 'contacts_tenant_optout_idx'));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('contacts', 'contacts_tenant_optout_idx')) {
            Schema::table('contacts', fn (Blueprint $t) => $t->dropIndex('contacts_tenant_optout_idx'));
        }
        Schema::table('contacts', function (Blueprint $table) {
            foreach (['marketing_opt_out', 'opt_out_at', 'anonymized_at'] as $column) {
                if (Schema::hasColumn('contacts', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
        Schema::dropIfExists('privacy_requests');
        Schema::dropIfExists('consents');
        Schema::dropIfExists('privacy_settings');
    }
};
