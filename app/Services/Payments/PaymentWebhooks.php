<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use App\Data\Schema;
use App\Services\Payments\Drivers\AsaasDriver;
use App\Services\Payments\Drivers\CaktoDriver;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\InputBag;

/**
 * Webhooks dos gateways em /api/webhooks/pagamentos/{gateway}. O aviso só diz
 * qual cobrança mudou: a situação é sempre consultada no gateway antes de
 * baixar a fatura. Tudo fica registrado em webhook_logs (com reprocessamento).
 */
class PaymentWebhooks
{
    public function __construct(
        private readonly PaymentManager $payments,
        private readonly CustomerCharges $customerCharges,
    ) {}

    /**
     * @param  string|null  $extra  trecho final do endereço: o id da empresa nas
     *                              cobranças de clientes (gateway da própria
     *                              empresa) ou um sufixo do gateway (ex.: /pix).
     * @return array{ok:bool, status:int, message:string}
     */
    public function receive(string $gateway, Request $request, ?string $extra = null): array
    {
        if (! isset(PaymentManager::DRIVERS[$gateway]) || $gateway === 'manual') {
            return ['ok' => false, 'status' => 404, 'message' => 'gateway desconhecido'];
        }
        $tenantId = $extra && preg_match('/^[0-9a-f-]{36}$/i', $extra) ? $extra : null;
        if ($tenantId && ! CustomerCharges::supports($gateway)) {
            return ['ok' => false, 'status' => 404, 'message' => 'gateway desconhecido'];
        }
        try {
            $config = $tenantId
                ? $this->customerCharges->config($tenantId, $gateway, false)
                : $this->payments->config($gateway, false);
        } catch (PaymentException) {
            return ['ok' => false, 'status' => 404, 'message' => 'gateway não configurado'];
        }
        $driver = $this->payments->driver($gateway);
        $logId = $this->log($gateway, $request, $tenantId);

        if (! $driver->authenticate($request, $config)) {
            $this->finish($logId, 'rejected', 'Assinatura do webhook inválida.');

            return ['ok' => false, 'status' => 401, 'message' => 'assinatura inválida'];
        }

        return $this->process($gateway, $request, $config, $logId, $tenantId);
    }

    /** Reprocessa um webhook registrado (Super Admin › Webhooks). */
    public function retry(object $log, array $payload): void
    {
        if ($log->status === 'rejected') {
            throw new PaymentException('Este webhook foi recusado por assinatura inválida e não pode ser reprocessado.');
        }
        $gateway = (string) $log->gateway;
        $tenantId = $log->tenant_id ?? null;
        $config = $tenantId ? $this->customerCharges->config($tenantId, $gateway, false) : $this->payments->config($gateway, false);
        $request = Request::create(PaymentManager::webhookUrl($gateway), 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode($payload));
        $request->setJson(new InputBag($payload));
        $result = $this->process($gateway, $request, $config, $log->id, $tenantId);
        if (! $result['ok']) {
            throw new PaymentException($result['message']);
        }
    }

    private function process(string $gateway, Request $request, array $config, string $logId, ?string $tenantId = null): array
    {
        $driver = $this->payments->driver($gateway);
        try {
            if ($driver instanceof AsaasDriver && ($pix = app(PixAutomatic::class)->webhook($request)) !== null) {
                $message = $pix;
            } elseif ($driver instanceof CaktoDriver && $tenantId === null) {
                $message = $this->cakto($driver, $request);
            } else {
                $ids = $driver->webhookIds($request, $config);
                $statuses = [];
                foreach (array_unique($ids) as $id) {
                    $status = $tenantId
                        ? $this->customerCharges->confirm($tenantId, $gateway, $id)
                        : $this->payments->confirm($gateway, $id);
                    if ($tenantId && $status === 'unknown') {
                        // Revenda: a cobrança pode ser a fatura de uma empresa-cliente deste parceiro
                        $status = $this->payments->confirm($gateway, $id, null, $tenantId);
                    }
                    $statuses[] = $id.'='.$status;
                }
                $message = $statuses ? implode(', ', $statuses) : 'evento sem cobrança';
            }
            $this->finish($logId, 'processed', null);

            return ['ok' => true, 'status' => 200, 'message' => $message];
        } catch (\Throwable $e) {
            if (! $e instanceof PaymentException) {
                report($e);
            }
            $this->finish($logId, 'failed', $e->getMessage());

            // Cakto não tem consulta posterior: pede o reenvio
            return ['ok' => false, 'status' => $driver instanceof CaktoDriver ? 500 : 200, 'message' => $e instanceof PaymentException ? $e->getMessage() : 'erro ao processar'];
        }
    }

    /** Cakto: a compra aprovada já vem validada pelo segredo do webhook. */
    private function cakto(CaktoDriver $driver, Request $request): string
    {
        $data = $driver->approved($request);
        if (! $data) {
            return 'evento ignorado';
        }
        $invoice = null;
        if (! empty($data['ref']) && preg_match('/^[0-9a-f-]{36}$/i', (string) $data['ref'])) {
            $invoice = DB::table('invoices')->where('id', $data['ref'])->first();
        }
        if (! $invoice && ! empty($data['email'])) {
            $userIds = DB::table('users')->where('email', $data['email'])->pluck('id');
            $tenantIds = DB::table('user_roles')->whereIn('user_id', $userIds)->whereNotNull('tenant_id')->pluck('tenant_id');
            $invoice = DB::table('invoices')->whereIn('tenant_id', $tenantIds)->whereIn('status', ['pending', 'overdue'])->orderBy('due_date')->first();
        }
        if (! $invoice) {
            throw new PaymentException('Cakto: fatura da compra não encontrada (referência ou e-mail).');
        }
        if ($data['amount'] > 0 && (float) $invoice->amount > $data['amount'] + 0.01) {
            throw new PaymentException('Cakto: valor pago menor que o valor da fatura.');
        }
        $this->payments->markPaid($invoice->id, 'cakto', $data['id'] ?: null, 'checkout', ['cakto_id' => $data['id']]);

        return 'fatura '.$invoice->id.' paga';
    }

    private function log(string $gateway, Request $request, ?string $tenantId = null): string
    {
        $id = Schema::newId();
        $body = $request->json()->all() ?: $request->all();
        unset($body['secret']);
        $json = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
        if (strlen($json) > 60000) {
            $json = json_encode(['truncated' => true, 'bytes' => strlen($json)]);
        }
        DB::table('webhook_logs')->insert([
            'id' => $id,
            'tenant_id' => $tenantId,
            'gateway' => $gateway,
            'event_type' => mb_substr((string) ($request->input('event') ?? $request->input('type') ?? $request->input('event_type') ?? $request->input('action') ?? 'payment'), 0, 100),
            'event_id' => mb_substr((string) ($request->input('id') ?? $request->input('data.id') ?? ''), 0, 255) ?: null,
            'payload' => $json,
            'status' => 'received',
            'retry_count' => 0,
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        return $id;
    }

    private function finish(string $logId, string $status, ?string $error): void
    {
        DB::table('webhook_logs')->where('id', $logId)->update([
            'status' => $status,
            'error_message' => $error ? mb_substr($error, 0, 500) : null,
            'processed_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);
    }
}
