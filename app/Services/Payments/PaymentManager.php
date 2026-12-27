<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Payments\Drivers\AsaasDriver;
use App\Services\Payments\Drivers\CaktoDriver;
use App\Services\Payments\Drivers\CryptomusDriver;
use App\Services\Payments\Drivers\EfiDriver;
use App\Services\Payments\Drivers\ManualDriver;
use App\Services\Payments\Drivers\MercadoPagoDriver;
use App\Services\Payments\Drivers\OpenPixDriver;
use App\Services\Payments\Drivers\PagarmeDriver;
use App\Services\Payments\Drivers\PagBankDriver;
use App\Services\Payments\Drivers\PaymentDriver;
use App\Services\Payments\Drivers\PayPalDriver;
use App\Services\Payments\Drivers\StripeDriver;
use App\Services\Payments\Drivers\SumUpDriver;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Cobranças das faturas da plataforma: gera o checkout no gateway escolhido,
 * confirma o pagamento consultando o gateway e baixa a fatura (renovando a
 * assinatura e a validade da empresa).
 */
class PaymentManager
{
    public const DRIVERS = [
        'asaas' => AsaasDriver::class,
        'mercadopago' => MercadoPagoDriver::class,
        'stripe' => StripeDriver::class,
        'paypal' => PayPalDriver::class,
        'pagbank' => PagBankDriver::class,
        'pagarme' => PagarmeDriver::class,
        'efi' => EfiDriver::class,
        'openpix' => OpenPixDriver::class,
        'cryptomus' => CryptomusDriver::class,
        'sumup' => SumUpDriver::class,
        'cakto' => CaktoDriver::class,
        'manual' => ManualDriver::class,
    ];

    public const LABELS = [
        'asaas' => 'Asaas', 'mercadopago' => 'Mercado Pago', 'stripe' => 'Stripe', 'paypal' => 'PayPal',
        'pagbank' => 'PagBank', 'pagarme' => 'Pagar.me', 'efi' => 'Efí', 'openpix' => 'OpenPix / Woovi',
        'cryptomus' => 'Cryptomus', 'sumup' => 'SumUp', 'cakto' => 'Cakto', 'manual' => 'Pagamento manual',
    ];

    public function driver(string $gateway): PaymentDriver
    {
        $class = self::DRIVERS[$gateway] ?? null;
        if (! $class) {
            throw new PaymentException("Gateway não suportado: {$gateway}.");
        }

        return app($class);
    }

    /**
     * Quem cobra a empresa: a empresa parceira dela (revenda) ou a plataforma (null).
     */
    public static function billingOwner(?string $tenantId): ?string
    {
        if (! $tenantId) {
            return null;
        }
        $parent = DB::table('tenants as t')->join('tenants as p', 'p.id', '=', 't.parent_tenant_id')
            ->where('t.id', $tenantId)->where('p.is_partner', true)->value('p.id');

        return $parent ?: null;
    }

    /**
     * Gateways do sistema que separam na hora a parte do parceiro (divisão automática).
     * shortcut: PagBank e Pagar.me também dividem, mas exigem a conta/recebedor da própria plataforma
     * na divisão (e o Pagar.me só para PSP); entram quando houver esse cadastro.
     */
    public const SPLIT_GATEWAYS = ['asaas', 'stripe', 'openpix'];

    /**
     * Onde a fatura da empresa é cobrada.
     *  - owner: dono do gateway (null = plataforma);
     *  - split: na divisão automática, a conta do parceiro em cada gateway (gateway => conta);
     *  - partner_percent: parte do parceiro em cada pagamento (100 - taxa da plataforma).
     *
     * @return array{owner: ?string, split: ?array<string, string>, partner_percent: float}
     */
    public static function account(?string $tenantId): array
    {
        $partner = self::billingOwner($tenantId);
        if ($partner === null) {
            return ['owner' => null, 'split' => null, 'partner_percent' => 0.0];
        }
        $p = DB::table('tenants')->where('id', $partner)->first(['partner_payout_mode', 'partner_split_accounts', 'partner_fee_percent']);
        if (($p->partner_payout_mode ?? null) !== 'split') {
            return ['owner' => $partner, 'split' => null, 'partner_percent' => 100.0];
        }
        $accounts = array_filter(
            array_intersect_key(GatewayConfig::decode($p->partner_split_accounts), array_flip(self::SPLIT_GATEWAYS)),
            fn ($v) => is_string($v) && trim($v) !== '',
        );

        return ['owner' => null, 'split' => array_map('trim', $accounts), 'partner_percent' => round(100 - (float) ($p->partner_fee_percent ?? 0), 2)];
    }

    /**
     * Configuração (decifrada) do gateway ativo: o global da plataforma ou, com $owner,
     * o que a empresa parceira cadastrou para receber dos clientes dela.
     */
    public function config(string $gateway, bool $onlyActive = true, ?string $owner = null): array
    {
        if ($owner !== null) {
            if (! CustomerCharges::supports($gateway)) {
                throw new PaymentException('Este gateway não está disponível para a revenda.');
            }
            $q = DB::table('payment_gateways')->where('tenant_id', $owner)->where('gateway_name', $gateway);
            if ($onlyActive) {
                $q->where('is_active', true);
            }
            $row = $q->first(['config']);
            if (! $row) {
                throw new PaymentException('Este gateway não está ativo no seu fornecedor. Peça para ele configurar o recebimento.');
            }

            return GatewayConfig::reveal(GatewayConfig::decode($row->config));
        }
        $q = DB::table('payment_gateways')->whereNull('tenant_id')->where('gateway_name', $gateway);
        if ($onlyActive) {
            $q->where('is_active', true);
        }
        $row = $q->first(['config']);
        if (! $row) {
            throw new PaymentException('Este gateway não está ativo. Configure em Pagamentos › Gateways.');
        }

        return GatewayConfig::reveal(GatewayConfig::decode($row->config));
    }

    /**
     * Gateways ativos para a tela de pagamento (sem credenciais); com $owner, os do parceiro;
     * com $split (divisão automática), só os da plataforma em que o parceiro tem conta.
     */
    public function available(?string $owner = null, ?array $split = null): array
    {
        $q = DB::table('payment_gateways')->where('is_active', true)->orderBy('created_at');
        $owner !== null ? $q->where('tenant_id', $owner) : $q->whereNull('tenant_id');

        return $q->pluck('gateway_name')
            ->filter(fn ($g) => isset(self::DRIVERS[$g]) && ($owner === null || CustomerCharges::supports($g)) && ($split === null || isset($split[$g])))
            ->map(fn ($g) => ['gateway_name' => $g, 'name' => self::LABELS[$g], 'methods' => $this->driver($g)->methods])
            ->values()->all();
    }

    public static function webhookUrl(string $gateway): string
    {
        return rtrim((string) config('app.url'), '/')."/api/webhooks/pagamentos/{$gateway}";
    }

    public static function returnUrl(string $status = 'retorno'): string
    {
        return rtrim((string) config('app.url'), '/').'/invoices?pagamento='.$status;
    }

    /**
     * Gera (ou reaproveita) a cobrança da fatura.
     *
     * @return array{gateway:string, method:string, external_id:string, checkout_url:?string, qr_code:?string, qr_code_image:?string, boleto_url:?string, boleto_line:?string, expires_at:?string}
     */
    public function checkout(array $invoice, string $gateway, ?string $method = null, ?string $pixAuthorization = null): array
    {
        if (in_array($invoice['status'] ?? '', ['paid', 'cancelled'], true)) {
            throw new PaymentException($invoice['status'] === 'paid' ? 'Esta fatura já está paga.' : 'Esta fatura foi cancelada.');
        }
        $driver = $this->driver($gateway);
        $account = self::account($invoice['tenant_id'] ?? null);
        $owner = $account['owner'];
        if ($account['split'] !== null && ! isset($account['split'][$gateway])) {
            throw new PaymentException('Este gateway não faz a divisão automática com o seu fornecedor. Escolha outro.');
        }
        $config = $this->config($gateway, true, $owner);
        $method = $method && in_array($method, $driver->methods, true) ? $method : $driver->methods[0];

        // Evita cobrança duplicada: reaproveita a sessão pendente recente
        $recent = DB::table('checkout_sessions')->where('invoice_id', $invoice['id'])->where('gateway', $gateway)
            ->where('status', 'pending')->where('created_at', '>=', now()->utc()->subHours(12)->format('Y-m-d H:i:s.u'))
            ->orderByDesc('created_at')->first();
        if ($recent && $gateway !== 'manual' && $pixAuthorization === null) {
            $meta = GatewayConfig::decode($recent->metadata);
            $notExpired = empty($recent->expires_at) || strtotime($recent->expires_at.' UTC') > time() + 300;
            if (($meta['method'] ?? null) === $method && $notExpired && (float) ($meta['amount'] ?? 0) === (float) $invoice['amount']) {
                return $this->present($gateway, $method, $recent->external_id, $recent->url, $meta, $recent->expires_at);
            }
        }

        $split = $account['split'] !== null ? [
            'account' => $account['split'][$gateway],
            'percent' => $account['partner_percent'],
            'amount' => round((float) $invoice['amount'] * $account['partner_percent'] / 100, 2),
        ] : null;
        $charge = $driver->charge($config, $this->context($invoice, $method, $gateway, $owner, $split, $pixAuthorization));
        $meta = [
            'method' => $method,
            'amount' => (float) $invoice['amount'],
            'pix_code' => $charge->pixCode,
            'pix_image' => $charge->pixImage,
            'boleto_url' => $charge->boletoUrl,
            'boleto_line' => $charge->boletoLine,
            'manual' => $gateway === 'manual' ? $charge->raw : null,
        ];
        $expires = $charge->expiresAt ? Carbon::parse($charge->expiresAt)->utc()->format('Y-m-d H:i:s.u') : null;
        DB::table('checkout_sessions')->insert([
            'id' => Schema::newId(),
            'invoice_id' => $invoice['id'],
            'gateway' => $gateway,
            'external_id' => $charge->externalId,
            'url' => $charge->checkoutUrl,
            'qr_code' => null,
            'status' => 'pending',
            'expires_at' => $expires,
            'metadata' => json_encode(array_filter($meta, fn ($v) => $v !== null), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            'updated_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);
        $this->mergeInvoiceMeta($invoice['id'], ['gateway' => $gateway, 'payment_method' => $method, 'checkout_external_id' => $charge->externalId]);

        return $this->present($gateway, $method, $charge->externalId, $charge->checkoutUrl, $meta, $expires);
    }

    private function present(string $gateway, string $method, ?string $externalId, ?string $url, array $meta, ?string $expires): array
    {
        return array_merge([
            'gateway' => $gateway,
            'method' => $method,
            'external_id' => $externalId,
            'checkout_url' => $url,
            'qr_code' => $meta['pix_code'] ?? null,
            'qr_code_image' => $meta['pix_image'] ?? null,
            'boleto_url' => $meta['boleto_url'] ?? null,
            'boleto_line' => $meta['boleto_line'] ?? null,
            'expires_at' => $expires ? Schema::isoDate($expires) : null,
        ], (array) ($meta['manual'] ?? []));
    }

    /** Monta os dados do pagador a partir da empresa e do seu administrador. */
    public function context(array $invoice, string $method, string $gateway, ?string $owner = null, ?array $split = null, ?string $pixAuthorization = null): PaymentContext
    {
        $tenant = DB::table('tenants')->where('id', $invoice['tenant_id'])->first();
        if (! $tenant) {
            throw new PaymentException('Empresa da fatura não encontrada.');
        }
        $adminId = DB::table('user_roles')->where('tenant_id', $tenant->id)->whereIn('role', ['tenant_admin', 'admin'])->orderBy('created_at')->value('user_id')
            ?? DB::table('user_roles')->where('tenant_id', $tenant->id)->orderBy('created_at')->value('user_id');
        $email = $adminId ? DB::table('users')->where('id', $adminId)->value('email') : null;
        if (! $email) {
            throw new PaymentException('A empresa não tem um usuário com e-mail para receber a cobrança.');
        }
        $due = Carbon::parse($invoice['due_date'] ?? now());
        if ($due->isPast()) {
            $due = now()->addDay();
        }
        $doc = preg_replace('/\D+/', '', (string) $tenant->cnpj_cpf) ?: null;

        return new PaymentContext(
            invoiceId: $invoice['id'],
            amount: round((float) $invoice['amount'], 2),
            currency: strtoupper((string) ($invoice['currency'] ?: 'BRL')),
            description: (string) ($invoice['description'] ?: 'Fatura OmniFlow - '.$tenant->name),
            method: $method,
            payerName: (string) $tenant->name,
            payerEmail: (string) $email,
            payerDocument: $doc,
            payerPhone: preg_replace('/\D+/', '', (string) $tenant->whatsapp) ?: null,
            // Revenda: o aviso do gateway volta para a conta do parceiro (mesmo endereço das cobranças dele)
            webhookUrl: $owner !== null ? CustomerCharges::webhookUrl($owner, $gateway) : self::webhookUrl($gateway),
            returnUrl: self::returnUrl(),
            dueDate: $due->format('Y-m-d'),
            address: array_filter(['street' => $tenant->address, 'city' => $tenant->city, 'state' => $tenant->state, 'zip' => preg_replace('/\D+/', '', (string) $tenant->zip_code)]),
            split: $split,
            pixAuthorization: $pixAuthorization,
        );
    }

    /**
     * Consulta o gateway e baixa a fatura se estiver paga.
     *
     * @return string situação normalizada
     */
    public function confirm(string $gateway, string $externalId, ?string $invoiceId = null, ?string $owner = null): string
    {
        $driver = $this->driver($gateway);
        $session = DB::table('checkout_sessions')->where('gateway', $gateway)->where('external_id', $externalId)->first();
        $invoiceId = $invoiceId ?? $session?->invoice_id;
        if ($invoiceId) {
            // Quem cobra é quem confirma: o aviso do parceiro não baixa fatura da plataforma (nem o contrário)
            $invoiceOwner = self::account(DB::table('invoices')->where('id', $invoiceId)->value('tenant_id'))['owner'];
            if ($owner !== null && $invoiceOwner !== $owner) {
                return 'unknown';
            }
            $owner = $invoiceOwner;
        }
        $config = $this->config($gateway, false, $owner);

        $status = $driver->status($config, $externalId);
        if ($status === 'approved' && $driver instanceof PayPalDriver) {
            $status = $driver->capture($config, $externalId);
        }
        if (! $invoiceId && method_exists($driver, 'invoiceOf')) {
            $invoiceId = $driver->invoiceOf($config, $externalId);
            if ($invoiceId && self::account(DB::table('invoices')->where('id', $invoiceId)->value('tenant_id'))['owner'] !== $owner) {
                return 'unknown';
            }
        }
        if (! $invoiceId) {
            return $status;
        }

        if ($status === 'paid') {
            $this->markPaid($invoiceId, $gateway, $externalId, $session ? (GatewayConfig::decode($session->metadata)['method'] ?? null) : null);
        } elseif (in_array($status, ['failed', 'expired', 'refunded'], true)) {
            DB::table('checkout_sessions')->where('invoice_id', $invoiceId)->where('gateway', $gateway)
                ->where(fn ($q) => $q->where('external_id', $externalId)->orWhere('external_id', 'like', '%:'.$invoiceId))
                ->where('status', 'pending')
                ->update(['status' => $status, 'updated_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
            if ($status === 'refunded') {
                DB::table('payments')->where('gateway_payment_id', $externalId)->update(['status' => 'refunded', 'refunded_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
            }
        }

        return $status;
    }

    /**
     * Baixa a fatura (uma única vez): registra o pagamento, marca a fatura
     * como paga e renova a assinatura e a validade da empresa.
     */
    public function markPaid(string $invoiceId, string $gateway, ?string $externalId = null, ?string $method = null, array $extra = []): bool
    {
        $done = DB::transaction(function () use ($invoiceId, $gateway, $externalId, $method, $extra) {
            $inv = DB::table('invoices')->where('id', $invoiceId)->lockForUpdate()->first();
            if (! $inv || $inv->status === 'paid') {
                return false;
            }
            $now = now()->utc()->format('Y-m-d H:i:s.u');
            $adminId = DB::table('user_roles')->where('tenant_id', $inv->tenant_id)->where('role', 'admin')->orderBy('created_at')->value('user_id');
            $user = $adminId ? DB::table('users')->where('id', $adminId)->first(['email']) : null;
            $tenantName = DB::table('tenants')->where('id', $inv->tenant_id)->value('name');
            $db = Store::system();
            $payment = $db->insert('payments', [
                'tenant_id' => $inv->tenant_id,
                'billed_by_tenant_id' => $inv->billed_by_tenant_id ?? null,
                'subscription_id' => $inv->subscription_id,
                'amount' => $inv->amount,
                'currency' => $inv->currency ?: 'BRL',
                'status' => 'completed',
                'payment_method' => $method ?? (GatewayConfig::decode($inv->metadata)['payment_method'] ?? null),
                'payment_gateway' => $gateway,
                'gateway_payment_id' => $externalId,
                'gateway_response' => $extra ?: null,
                'paid_at' => $now,
                'customer_email' => $user->email ?? null,
                'customer_name' => $tenantName,
            ]);
            $db->update('invoices', $invoiceId, ['status' => 'paid', 'paid_at' => $now, 'payment_id' => $payment['id']]);
            DB::table('checkout_sessions')->where('invoice_id', $invoiceId)->where('status', 'pending')
                ->update(['status' => 'cancelled', 'updated_at' => $now]);
            if ($externalId) {
                DB::table('checkout_sessions')->where('invoice_id', $invoiceId)->where('external_id', $externalId)
                    ->update(['status' => 'completed', 'updated_at' => $now]);
            }
            // Recarga da carteira do parceiro não renova a assinatura; fatura de cliente debita a taxa
            if (! PartnerWallet::onInvoicePaid($inv)) {
                $this->renew($inv);
            }

            return true;
        });
        if ($done) {
            Log::info('Fatura paga', ['invoice' => $invoiceId, 'gateway' => $gateway]);
        }

        return $done;
    }

    /** Estende a assinatura (a partir do vencimento atual ou de hoje) e libera a empresa. */
    private function renew(object $inv): void
    {
        $db = Store::system();
        $sub = $inv->subscription_id ? DB::table('subscriptions')->where('id', $inv->subscription_id)->first() : null;
        $meta = GatewayConfig::decode($inv->metadata);
        $period = $meta['billing_period'] ?? null;
        // Fatura avulsa de um plano (criada pelo Super Admin): passa a valer como assinatura desse plano
        $metaPlan = ! $sub && ! empty($meta['plan_id']) ? DB::table('plans')->where('id', $meta['plan_id'])->first() : null;
        if ($metaPlan) {
            $sub = DB::table('subscriptions')->where('tenant_id', $inv->tenant_id)->where('plan_id', $metaPlan->id)->orderByDesc('created_at')->first();
            if (! $sub) {
                $subId = $db->insert('subscriptions', ['tenant_id' => $inv->tenant_id, 'plan_id' => $metaPlan->id, 'status' => 'active', 'started_at' => now()->utc()->format('Y-m-d H:i:s.u'), 'payment_gateway' => $meta['gateway'] ?? 'manual'])['id'];
                $sub = DB::table('subscriptions')->where('id', $subId)->first();
            }
            DB::table('invoices')->where('id', $inv->id)->update(['subscription_id' => $sub->id]);
        }
        if ($sub) {
            $period = $period ?? DB::table('plans')->where('id', $sub->plan_id)->value('billing_period');
        }
        $base = $sub && $sub->expires_at && strtotime($sub->expires_at.' UTC') > time() ? Carbon::parse($sub->expires_at, 'UTC') : now()->utc();
        $until = in_array($period, ['yearly', 'annual', 'anual'], true) ? $base->copy()->addYear() : $base->copy()->addMonth();
        $iso = $until->format('Y-m-d H:i:s.u');

        if ($sub) {
            $db->update('subscriptions', $sub->id, ['status' => 'active', 'expires_at' => $iso]);
        }
        $tenant = ['subscription_status' => 'active', 'is_active' => true];
        if ($sub || $inv->subscription_id === null) {
            $tenant['expiry_date'] = $iso;
        }
        if ($sub) {
            $tenant['plan_id'] = $sub->plan_id;
            // Plano novo: os limites dele valem para a empresa. Renovação do mesmo plano mantém os limites
            // individuais que o administrador do sistema deu para a empresa.
            $changed = DB::table('tenants')->where('id', $inv->tenant_id)->value('plan_id') !== $sub->plan_id;
            $plan = $changed ? DB::table('plans')->where('id', $sub->plan_id)->first(['max_users', 'max_tickets']) : null;
            foreach (['max_users', 'max_tickets'] as $col) {
                if ($plan && $plan->{$col} !== null) {
                    $tenant[$col] = (int) $plan->{$col};
                }
            }
        }
        $db->update('tenants', $inv->tenant_id, $tenant);
    }

    public function mergeInvoiceMeta(string $invoiceId, array $patch): void
    {
        Store::system()->mergeJson('invoices', $invoiceId, 'metadata', $patch);
    }

    /** Consulta as cobranças pendentes (caso algum webhook se perca). */
    public function pollPending(int $limit = 50): int
    {
        $rows = DB::table('checkout_sessions')->where('status', 'pending')
            ->whereNotIn('gateway', ['manual', 'cakto'])
            ->where('created_at', '>=', now()->utc()->subDays(3)->format('Y-m-d H:i:s.u'))
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>=', now()->utc()->subDay()->format('Y-m-d H:i:s.u')))
            ->orderBy('updated_at')->limit($limit)->get();
        $paid = 0;
        foreach ($rows as $s) {
            try {
                if ($this->confirm($s->gateway, (string) $s->external_id, $s->invoice_id) === 'paid') {
                    $paid++;
                }
                DB::table('checkout_sessions')->where('id', $s->id)->update(['updated_at' => now()->utc()->format('Y-m-d H:i:s.u'), 'error_message' => null]);
            } catch (\Throwable $e) {
                DB::table('checkout_sessions')->where('id', $s->id)->update([
                    'retry_count' => (int) $s->retry_count + 1,
                    'error_message' => mb_substr($e->getMessage(), 0, 500),
                    'updated_at' => now()->utc()->format('Y-m-d H:i:s.u'),
                ]);
            }
        }

        return $paid;
    }
}
