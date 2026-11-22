<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use App\Services\Payments\GatewayConfig;
use App\Services\Payments\PaymentManager;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cobranças que a empresa faz aos seus clientes: as contas a receber passam a
 * guardar a cobrança gerada no gateway da própria empresa (Pix, link, boleto).
 *
 * As conexões de pagamento da empresa (tenant_payment_connections, que só a tela
 * usava e guardava a chave sem cifrar) passam para payment_gateways com
 * tenant_id preenchido — a mesma tabela dos gateways da plataforma, com as
 * credenciais cifradas e os mesmos drivers.
 */
return new class extends Migration
{
    private const COLUMNS = ['gateway', 'gateway_charge_id', 'payment_method_requested', 'payment_url', 'pix_code', 'pix_image', 'boleto_url', 'boleto_line', 'charge_expires_at', 'sent_at', 'sent_count', 'description', 'metadata'];

    public function up(): void
    {
        Schema::table('accounts_receivable', function (Blueprint $table) {
            if (! Schema::hasColumn('accounts_receivable', 'gateway')) {
                $table->string('gateway', 40)->nullable();
                $table->string('gateway_charge_id')->nullable();
                $table->string('payment_method_requested', 20)->nullable();
                $table->text('payment_url')->nullable();
                $table->text('pix_code')->nullable();
                $table->text('pix_image')->nullable();
                $table->text('boleto_url')->nullable();
                $table->string('boleto_line', 120)->nullable();
                $table->dateTime('charge_expires_at', 6)->nullable();
                $table->dateTime('sent_at', 6)->nullable();
                $table->integer('sent_count')->default(0);
                $table->text('description')->nullable();
                $table->json('metadata')->nullable();
            }
        });
        if (! $this->hasIndex('idx_accounts_receivable_charge')) {
            Schema::table('accounts_receivable', function (Blueprint $table) {
                $table->index(['gateway', 'gateway_charge_id'], 'idx_accounts_receivable_charge');
            });
        }

        // Origem do aviso: quando é o gateway de uma empresa, o endereço do
        // webhook termina com o id dela (e o reprocessamento precisa saber).
        Schema::table('webhook_logs', function (Blueprint $table) {
            if (! Schema::hasColumn('webhook_logs', 'tenant_id')) {
                $table->uuid('tenant_id')->nullable();
            }
        });

        if (Schema::hasTable('tenant_payment_connections')) {
            foreach (DB::table('tenant_payment_connections')->get() as $row) {
                $config = GatewayConfig::decode($row->config);
                if (! empty($row->api_key_encrypted) && empty($config['api_key'])) {
                    $config['api_key'] = $row->api_key_encrypted;
                }
                if (! isset(PaymentManager::DRIVERS[$row->gateway_name])) {
                    continue; // gateway que o servidor não sabe cobrar
                }
                $exists = DB::table('payment_gateways')->where('tenant_id', $row->tenant_id)->where('gateway_name', $row->gateway_name)->exists();
                if ($exists) {
                    continue;
                }
                DB::table('payment_gateways')->insert([
                    'id' => App\Data\Schema::newId(),
                    'tenant_id' => $row->tenant_id,
                    'gateway_name' => $row->gateway_name,
                    'is_active' => (bool) ($row->is_active ?? true),
                    'config' => json_encode(GatewayConfig::protect($config), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    'created_at' => $row->created_at ?? now()->utc()->format('Y-m-d H:i:s.u'),
                    'updated_at' => now()->utc()->format('Y-m-d H:i:s.u'),
                ]);
            }
            Schema::dropIfExists('tenant_payment_connections');
        }
    }

    public function down(): void
    {
        Schema::table('webhook_logs', function (Blueprint $table) {
            if (Schema::hasColumn('webhook_logs', 'tenant_id')) {
                $table->dropColumn('tenant_id');
            }
        });

        Schema::table('accounts_receivable', function (Blueprint $table) {
            if ($this->hasIndex('idx_accounts_receivable_charge')) {
                $table->dropIndex('idx_accounts_receivable_charge');
            }
            foreach (self::COLUMNS as $column) {
                if (Schema::hasColumn('accounts_receivable', $column)) {
                    $table->dropColumn($column);
                }
            }
        });

        if (! Schema::hasTable('tenant_payment_connections')) {
            Schema::create('tenant_payment_connections', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                $table->string('gateway_name');
                $table->text('api_key_encrypted')->nullable();
                $table->json('config')->nullable();
                $table->boolean('is_active')->default(true)->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->dateTime('updated_at', 6)->useCurrent()->nullable();
                $table->unique(['tenant_id', 'gateway_name'], 'tenant_payment_connections_tenant_id_gateway_name_key');
                $table->foreign(['tenant_id'], 'tenant_payment_connections_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            });
        }
    }

    private function hasIndex(string $name): bool
    {
        try {
            return in_array($name, array_map(
                fn ($i) => is_array($i) ? ($i['name'] ?? '') : $i->getName(),
                Schema::getIndexes('accounts_receivable')
            ), true);
        } catch (Throwable) {
            return false;
        }
    }
};
