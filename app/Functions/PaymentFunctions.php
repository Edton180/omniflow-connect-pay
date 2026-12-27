<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Payments\GatewayConfig;
use App\Services\Payments\PaymentException;
use App\Services\Payments\PaymentManager;
use App\Services\Payments\PixAutomatic;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/**
 * Pagamentos das faturas da plataforma:
 *  init-checkout            {invoiceId, gateway?, method?}  gera Pix/boleto/link
 *  check-payment            {invoiceId}                     consulta o gateway agora
 *  process-invoice-payment  {invoiceId, action?: approve|reject, reason?}  baixa manual (Super Admin)
 *  manual-payment-webhook   {invoice_id, proof_file_url}    envio do comprovante
 *  test-gateway             {gateway, credentials}          confere credenciais (Super Admin)
 *  payment-gateways         {action: list|get|save|delete}  gateways ativos e configuração
 */
class PaymentFunctions extends ServerFunction
{
    public function __construct(private readonly PaymentManager $payments) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        try {
            return match ((string) $request->route('name')) {
                'init-checkout' => $this->initCheckout($request, $viewer),
                'check-payment' => $this->checkPayment($request, $viewer),
                'process-invoice-payment' => $this->processInvoice($request, $viewer),
                'manual-payment-webhook' => $this->manualProof($request, $viewer),
                'test-gateway' => $this->testGateway($request, $viewer),
                'pix-automatic' => $this->pixAutomatic($request, $viewer),
                default => $this->gateways($request, $viewer),
            };
        } catch (PaymentException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function invoice(Request $r, Viewer $viewer): array
    {
        $id = (string) ($r->input('invoiceId') ?? $r->input('invoice_id') ?? '');
        $invoice = $id ? Store::system()->find('invoices', $id) : null;
        if (! $invoice || ! $viewer->canAccessTenant($invoice['tenant_id'])) {
            $this->fail('Fatura não encontrada.', 404);
        }

        return $invoice;
    }

    private function initCheckout(Request $r, Viewer $viewer): array
    {
        $invoice = $this->invoice($r, $viewer);
        $gateway = (string) ($r->input('gateway') ?? '');
        if ($gateway === '') {
            $account = PaymentManager::account($invoice['tenant_id']);
            $available = $this->payments->available($account['owner'], $account['split']);
            if (! $available) {
                $this->fail('Nenhum gateway de pagamento ativo. Peça a quem cobra a sua empresa para configurar.');
            }
            $gateway = $available[0]['gateway_name'];
        }

        return ['success' => true] + $this->payments->checkout($invoice, $gateway, $r->input('method'));
    }

    private function checkPayment(Request $r, Viewer $viewer): array
    {
        $invoice = $this->invoice($r, $viewer);
        if ($invoice['status'] !== 'paid') {
            $session = DB::table('checkout_sessions')->where('invoice_id', $invoice['id'])->where('status', 'pending')
                ->whereNotIn('gateway', ['manual', 'cakto'])->orderByDesc('created_at')->first();
            if ($session) {
                $this->payments->confirm($session->gateway, (string) $session->external_id, $invoice['id']);
            }
        }
        $status = DB::table('invoices')->where('id', $invoice['id'])->value('status');

        return ['success' => true, 'status' => $status, 'paid' => $status === 'paid'];
    }

    private function processInvoice(Request $r, Viewer $viewer): array
    {
        $this->requirePlatform($viewer, 'financeiro');
        $invoice = $this->invoice($r, $viewer);
        if ($r->input('action') === 'reject') {
            $meta = (array) ($invoice['metadata'] ?? []);
            Store::system()->update('invoices', $invoice['id'], [
                'status' => strtotime((string) $invoice['due_date']) < time() ? 'overdue' : 'pending',
                'proof_file_url' => null,
                'proof_submitted_at' => null,
                'metadata' => array_merge($meta, ['proof_rejected_at' => now()->toIso8601String(), 'proof_rejection_reason' => mb_substr((string) $r->input('reason', ''), 0, 500)]),
            ]);

            return ['success' => true, 'message' => 'Comprovante recusado.'];
        }
        if ($invoice['status'] === 'paid') {
            return ['success' => true, 'message' => 'A fatura já estava paga.'];
        }
        $gateway = (string) ($r->input('gateway') ?: 'manual');
        $this->payments->markPaid($invoice['id'], isset(PaymentManager::DRIVERS[$gateway]) ? $gateway : 'manual', null, 'manual', ['approved_by' => $viewer->id]);

        return ['success' => true, 'message' => 'Fatura marcada como paga e assinatura renovada.'];
    }

    /** Pix Automático do plano: ver, ativar (QR Code da fatura aberta) e cancelar. Só o administrador da empresa. */
    private function pixAutomatic(Request $r, Viewer $viewer): array
    {
        $tenantId = (string) $r->input('tenant_id', '');
        if (! $viewer->isAdminOf($tenantId)) {
            $this->fail('Só o administrador da empresa pode mexer no Pix Automático.', 403);
        }
        $pix = app(PixAutomatic::class);

        $action = (string) $r->input('action', 'state');
        if ($action === 'start') {
            return ['success' => true] + $pix->start($tenantId);
        }
        if ($action === 'cancel') {
            $pix->cancel($tenantId);
        }

        return ['success' => true] + $pix->state($tenantId);
    }

    private function manualProof(Request $r, Viewer $viewer): array
    {
        $invoice = $this->invoice($r, $viewer);
        if (PaymentManager::billingOwner($invoice['tenant_id']) !== null) {
            // Revenda: quem confere o pagamento é o fornecedor (parceiro), não a plataforma
            $this->fail('Esta fatura é do seu fornecedor. Pague pelo botão Pagar da fatura ou fale com ele para dar baixa.');
        }
        $url = (string) $r->input('proof_file_url', '');
        if (! filter_var($url, FILTER_VALIDATE_URL)) {
            $this->fail('Envie o arquivo do comprovante.');
        }
        if ($invoice['status'] === 'paid') {
            $this->fail('Esta fatura já está paga.');
        }
        Store::system()->update('invoices', $invoice['id'], [
            'proof_file_url' => $url,
            'proof_submitted_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            'metadata' => array_merge((array) ($invoice['metadata'] ?? []), ['gateway' => 'manual', 'payment_method' => 'manual', 'proof_status' => 'pending']),
        ]);

        // Avisa por e-mail quem aprova os comprovantes (configurado no pagamento manual)
        $to = GatewayConfig::decode(DB::table('payment_gateways')->whereNull('tenant_id')->where('gateway_name', 'manual')->value('config'))['notification_email'] ?? null;
        if ($to && filter_var($to, FILTER_VALIDATE_EMAIL)) {
            $tenant = (string) DB::table('tenants')->where('id', $invoice['tenant_id'])->value('name');
            $link = rtrim((string) config('app.url'), '/').'/admin/payment-proofs';
            try {
                Mail::raw(
                    "A empresa {$tenant} enviou o comprovante da fatura de ".number_format((float) $invoice['amount'], 2, ',', '.')." {$invoice['currency']}.\n\nRevise e aprove em: {$link}",
                    fn ($m) => $m->to($to)->subject('Comprovante de pagamento enviado - '.$tenant)
                );
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return ['success' => true, 'message' => 'Comprovante enviado. Aguarde a aprovação.'];
    }

    private function testGateway(Request $r, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $gateway = (string) $r->input('gateway', '');
        $driver = $this->payments->driver($gateway);
        $saved = [];
        try {
            $saved = $this->payments->config($gateway, false);
        } catch (PaymentException) {
        }
        // Campos secretos vazios usam o valor já salvo
        $config = array_merge($saved, array_filter((array) $r->input('credentials', []), fn ($v) => $v !== '' && $v !== null));
        $info = $driver->test($config);

        return ['success' => true, 'message' => 'Conexão com '.PaymentManager::LABELS[$gateway].' confirmada.', 'details' => $info, 'webhook_url' => PaymentManager::webhookUrl($gateway)];
    }

    private function gateways(Request $r, Viewer $viewer): array
    {
        $action = (string) $r->input('action', 'list');
        if ($action === 'list') {
            // Fatura de empresa-cliente da revenda: mostra os gateways do parceiro
            $account = ['owner' => null, 'split' => null];
            if ($r->filled('invoice_id') || $r->filled('invoiceId')) {
                $account = PaymentManager::account($this->invoice($r, $viewer)['tenant_id']);
            }
            $list = $this->payments->available($account['owner'], $account['split']);
            // Dados públicos do pagamento manual (chave Pix, instruções)
            foreach ($list as &$g) {
                if ($g['gateway_name'] === 'manual') {
                    $c = GatewayConfig::decode(DB::table('payment_gateways')->whereNull('tenant_id')->where('gateway_name', 'manual')->value('config'));
                    $g['config'] = array_intersect_key($c, array_flip(['pix_key', 'pix_key_type', 'pix_name', 'bank_name', 'bank_agency', 'bank_account', 'payment_link', 'instructions']));
                }
            }

            return ['success' => true, 'gateways' => $list];
        }

        $this->requireSuperAdmin($viewer);
        $gateway = (string) $r->input('gateway', '');
        $this->payments->driver($gateway);
        $row = DB::table('payment_gateways')->whereNull('tenant_id')->where('gateway_name', $gateway)->first();

        if ($action === 'get') {
            return [
                'success' => true,
                'configured' => (bool) $row,
                'is_active' => (bool) ($row->is_active ?? false),
                'config' => GatewayConfig::mask(GatewayConfig::decode($row->config ?? null)),
                'webhook_url' => PaymentManager::webhookUrl($gateway),
            ];
        }
        if ($action === 'delete') {
            DB::table('payment_gateways')->whereNull('tenant_id')->where('gateway_name', $gateway)->delete();

            return ['success' => true];
        }
        if ($action === 'save') {
            $credentials = array_map(fn ($v) => is_string($v) ? trim($v) : $v, (array) $r->input('credentials', []));
            unset($credentials['_secrets_set']);
            $values = ['config' => $credentials, 'is_active' => (bool) $r->input('is_active', true)];
            $db = Store::system();
            $row ? $db->update('payment_gateways', $row->id, $values) : $db->insert('payment_gateways', $values + ['gateway_name' => $gateway, 'tenant_id' => null]);
            $config = $this->payments->config($gateway, false);
            $note = null;
            try {
                $note = $this->payments->driver($gateway)->setupWebhook($config, PaymentManager::webhookUrl($gateway));
            } catch (PaymentException $e) {
                $note = 'Gateway salvo, mas o webhook não foi cadastrado automaticamente: '.$e->getMessage();
            }

            return ['success' => true, 'message' => $note, 'webhook_url' => PaymentManager::webhookUrl($gateway)];
        }
        $this->fail('Ação inválida.');
    }
}
