<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use App\Data\Schema;
use App\Services\Payments\Drivers\AsaasDriver;
use App\Support\Billing;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Pix Automático do plano da empresa (pelo Asaas).
 *
 * 1. A empresa paga a fatura aberta por um QR Code que, no mesmo passo, autoriza no
 *    banco dela as próximas cobranças (status CREATED).
 * 2. O banco confirma (webhook ACTIVATED): a fatura do QR Code é baixada e a
 *    autorização fica ACTIVE.
 * 3. A cada renovação, o billing:check cria a cobrança dentro da autorização entre
 *    3 e 13 dias antes do vencimento (o Pix Automático pede de 2 a 10 dias úteis).
 *    O banco paga sozinho e o aviso de pagamento baixa a fatura como qualquer Pix.
 *
 * Fora da revenda com divisão automática: o QR Code da autorização não faz a divisão.
 */
class PixAutomatic
{
    public const GATEWAY = 'asaas';

    /** Dias antes do vencimento em que a cobrança automática pode ser criada. */
    public const MIN_DAYS = 3;

    public const MAX_DAYS = 13;

    public function __construct(private readonly PaymentManager $payments) {}

    /** Autorização em uso (a última que não foi encerrada) e se a empresa pode pedir uma. */
    public function state(string $tenantId): array
    {
        $row = DB::table('pix_authorizations')->where('tenant_id', $tenantId)
            ->whereIn('status', ['CREATED', 'ACTIVE'])->orderByDesc('created_at')->first();

        return [
            'available' => $this->config($tenantId) !== null,
            'authorization' => $row ? ['id' => $row->id, 'status' => $row->status, 'amount' => (float) $row->amount,
                'frequency' => $row->frequency, 'created_at' => Schema::isoDate($row->created_at)] : null,
        ];
    }

    /**
     * Pede a autorização pagando a fatura aberta.
     *
     * @return array{status: string, qr_code: ?string, qr_code_image: ?string}
     */
    public function start(string $tenantId): array
    {
        $config = $this->config($tenantId) ?? throw new PaymentException('O Pix Automático não está disponível para a sua empresa.');
        if (DB::table('pix_authorizations')->where('tenant_id', $tenantId)->where('status', 'ACTIVE')->exists()) {
            throw new PaymentException('O Pix Automático já está ativo.');
        }
        $invoice = Billing::openInvoice($tenantId) ?? throw new PaymentException('Não há fatura em aberto. O Pix Automático é ativado junto com o pagamento da próxima fatura.');
        $inv = (array) $invoice;
        $inv['metadata'] = GatewayConfig::decode($invoice->metadata);
        $ctx = $this->payments->context($inv, 'pix', self::GATEWAY);
        $period = $inv['metadata']['billing_period'] ?? Billing::plan($tenantId)?->billing_period;
        $yearly = in_array($period, ['yearly', 'annual', 'anual'], true);
        $start = Carbon::parse($ctx->dueDate)->addMonths($yearly ? 12 : 1)->format('Y-m-d');

        /** @var AsaasDriver $driver */
        $driver = $this->payments->driver(self::GATEWAY);
        $a = $driver->authorizeAutomatic($config, $ctx, $tenantId, $yearly ? 'ANNUALLY' : 'MONTHLY', $start);

        // Um pedido novo substitui o que ficou sem pagar
        DB::table('pix_authorizations')->where('tenant_id', $tenantId)->where('status', 'CREATED')
            ->update(['status' => 'EXPIRED', 'updated_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
        DB::table('pix_authorizations')->insert([
            'id' => Schema::newId(), 'tenant_id' => $tenantId, 'gateway' => self::GATEWAY, 'external_id' => $a['id'],
            'status' => $a['status'], 'frequency' => $yearly ? 'ANNUALLY' : 'MONTHLY', 'amount' => $ctx->amount,
            'invoice_id' => $invoice->id,
        ]);

        return ['status' => $a['status'], 'qr_code' => $a['payload'], 'qr_code_image' => $a['image']];
    }

    public function cancel(string $tenantId): void
    {
        $row = DB::table('pix_authorizations')->where('tenant_id', $tenantId)->whereIn('status', ['CREATED', 'ACTIVE'])->orderByDesc('created_at')->first()
            ?? throw new PaymentException('Não há Pix Automático ativo.');
        $config = $this->config($tenantId) ?? throw new PaymentException('O gateway do Pix Automático foi desligado. Cancele pelo app do seu banco.');
        /** @var AsaasDriver $driver */
        $driver = $this->payments->driver(self::GATEWAY);
        $driver->cancelAutomatic($config, $row->external_id);
        DB::table('pix_authorizations')->where('id', $row->id)->update(['status' => 'CANCELLED', 'cancel_reason' => 'REQUESTED_BY_RECEIVER_USER', 'updated_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
    }

    /**
     * Aviso do Asaas sobre a autorização. Devolve null quando o aviso não é de autorização.
     */
    public function webhook(Request $request): ?string
    {
        $id = (string) $request->input('authorization.id', '');
        if ($id === '') {
            // Aviso de pagamento: o do QR Code da autorização é ligado à fatura e segue o caminho normal
            $this->linkInitialPayment($request);

            return null;
        }
        $row = DB::table('pix_authorizations')->where('gateway', self::GATEWAY)->where('external_id', $id)->first();
        if (! $row) {
            return "autorização $id desconhecida";
        }
        $status = strtoupper((string) $request->input('authorization.status', ''));
        if (! in_array($status, ['CREATED', 'ACTIVE', 'CANCELLED', 'REFUSED', 'EXPIRED'], true)) {
            return "autorização $id=$row->status";
        }
        if ($status !== $row->status) {
            DB::table('pix_authorizations')->where('id', $row->id)->update([
                'status' => $status,
                'cancel_reason' => $request->input('authorization.cancellationReason') ? mb_substr((string) $request->input('authorization.cancellationReason'), 0, 255) : $row->cancel_reason,
                'updated_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            ]);
        }
        // Ativa só depois que o QR Code foi pago. A baixa é idempotente: aviso repetido tenta de novo sem duplicar.
        if ($status === 'ACTIVE' && $row->invoice_id) {
            $this->payments->markPaid($row->invoice_id, self::GATEWAY, $id, 'pix', ['pix_automatic' => true]);
        }

        return "autorização $id=$status";
    }

    /**
     * O QR Code da autorização é uma cobrança criada pelo Asaas, fora do checkout. Quando chega
     * o aviso dela, registra a sessão ligando o pagamento à fatura, para a baixa sair mesmo se o
     * banco depois recusar a autorização (o valor inicial continua recebido).
     */
    private function linkInitialPayment(Request $request): void
    {
        $paymentId = (string) $request->input('payment.id', '');
        if ($paymentId === '' || DB::table('checkout_sessions')->where('gateway', self::GATEWAY)->where('external_id', $paymentId)->exists()) {
            return;
        }
        $auth = (string) $request->input('payment.pixAutomaticAuthorizationId', '');
        $q = DB::table('pix_authorizations')->where('gateway', self::GATEWAY)->whereNotNull('invoice_id');
        if ($auth !== '') {
            $row = $q->where('external_id', $auth)->first();
        } else {
            // Sem o vínculo no aviso: mesmo cliente Asaas, Pix, mesmo valor e autorização ainda pendente
            $tenantId = DB::table('gateway_customers')->whereIn('gateway', ['asaas', 'asaas_sandbox'])
                ->where('gateway_customer_id', (string) $request->input('payment.customer', ''))->value('tenant_id');
            $row = $tenantId && strtoupper((string) $request->input('payment.billingType')) === 'PIX'
                ? $q->where('tenant_id', $tenantId)->where('status', 'CREATED')->orderByDesc('created_at')->first() : null;
            if ($row && abs((float) $row->amount - (float) $request->input('payment.value', 0)) > 0.009) {
                $row = null;
            }
        }
        if (! $row) {
            return;
        }
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        DB::table('checkout_sessions')->insert([
            'id' => Schema::newId(), 'invoice_id' => $row->invoice_id, 'gateway' => self::GATEWAY, 'external_id' => $paymentId,
            'status' => 'pending', 'metadata' => json_encode(['method' => 'pix', 'amount' => (float) $row->amount, 'pix_automatic' => $row->external_id]),
            'created_at' => $now, 'updated_at' => $now,
        ]);
    }

    /** Cria as cobranças automáticas das faturas de renovação (billing:check). */
    public function schedule(): int
    {
        $made = 0;
        $from = now()->utc()->addDays(self::MIN_DAYS)->format('Y-m-d H:i:s.u');
        $to = now()->utc()->addDays(self::MAX_DAYS)->format('Y-m-d H:i:s.u');
        foreach (DB::table('pix_authorizations')->where('status', 'ACTIVE')->get() as $a) {
            $inv = Billing::openInvoice($a->tenant_id);
            if (! $inv || $inv->status !== 'pending' || $inv->id === $a->invoice_id || $inv->due_date < $from || $inv->due_date > $to) {
                continue;
            }
            $meta = GatewayConfig::decode($inv->metadata);
            if (! empty($meta['pix_automatic_charge']) || ! $this->config($a->tenant_id)) {
                continue;
            }
            try {
                $invoice = (array) $inv;
                $invoice['metadata'] = $meta;
                $c = $this->payments->checkout($invoice, self::GATEWAY, 'pix', $a->external_id);
                $this->payments->mergeInvoiceMeta($inv->id, ['pix_automatic_charge' => $c['external_id']]);
                $made++;
            } catch (\Throwable $e) {
                // A fatura segue aberta e pode ser paga do jeito normal; tenta de novo na próxima rodada
                $this->payments->mergeInvoiceMeta($inv->id, ['pix_automatic_error' => mb_substr($e->getMessage(), 0, 300)]);
            }
        }

        return $made;
    }

    /** Configuração do Asaas de quem cobra a empresa, ou null quando não dá para usar. */
    private function config(string $tenantId): ?array
    {
        $account = PaymentManager::account($tenantId);
        if ($account['split'] !== null) {
            return null;
        }
        try {
            return $this->payments->config(self::GATEWAY, true, $account['owner']);
        } catch (PaymentException) {
            return null;
        }
    }
}
