<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Payments\CustomerCharges;
use App\Services\Payments\GatewayConfig;
use App\Services\Payments\PaymentException;
use App\Services\Payments\PaymentManager;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Cobranças da empresa aos seus clientes (customer-charges), por ação:
 *   gateways        lista os gateways de pagamento da empresa
 *   gateway-get     configuração de um gateway (sem os segredos)
 *   gateway-save    salva as credenciais (cifradas) e liga ou desliga
 *   gateway-delete  remove o gateway da empresa
 *   gateway-test    confere as credenciais no gateway
 *   charge          gera a cobrança da parcela no gateway (e envia, se pedido)
 *   send            manda (ou repete) a cobrança ao cliente pelo WhatsApp
 *   check           consulta o gateway agora e baixa se estiver paga
 *   pay             baixa manual (dinheiro, Pix na mão, cartão na maquininha)
 *   cancel          cancela a parcela
 */
class CustomerChargesFunction extends ServerFunction
{
    public function __construct(private readonly CustomerCharges $charges) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        try {
            return match ((string) $request->input('action', 'gateways')) {
                'gateways' => $this->gateways($request, $viewer),
                'gateway-get' => $this->gatewayGet($request, $viewer),
                'gateway-save' => $this->gatewaySave($request, $viewer),
                'gateway-delete' => $this->gatewayDelete($request, $viewer),
                'gateway-test' => $this->gatewayTest($request, $viewer),
                'charge' => $this->charge($request, $viewer),
                'send' => $this->send($request, $viewer),
                'check' => $this->check($request, $viewer),
                'pay' => $this->pay($request, $viewer),
                'cancel' => $this->cancel($request, $viewer),
                default => $this->fail('Ação inválida.'),
            };
        } catch (PaymentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Empresa da requisição, que o usuário precisa poder acessar. */
    private function tenant(Request $r, Viewer $viewer, bool $admin = false): string
    {
        $tenantId = (string) ($r->input('tenantId') ?? $r->input('tenant_id') ?? $viewer->primaryTenantId() ?? '');
        if ($tenantId === '' || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Empresa não encontrada.', 404);
        }
        if ($admin) {
            $this->requireAdmin($viewer, $tenantId);
        }

        return $tenantId;
    }

    /** Parcela (conta a receber) da empresa do usuário. */
    private function receivable(Request $r, Viewer $viewer): array
    {
        $id = (string) ($r->input('receivableId') ?? $r->input('id') ?? '');
        $row = $id ? Store::system()->find('accounts_receivable', $id) : null;
        if (! $row || ! $viewer->canAccessTenant($row['tenant_id'])) {
            $this->fail('Parcela não encontrada.', 404);
        }

        return $row;
    }

    private function gateway(Request $r): string
    {
        $gateway = (string) $r->input('gateway', '');
        if (! isset(PaymentManager::DRIVERS[$gateway]) || $gateway === 'manual') {
            $this->fail('Gateway não suportado para cobrar clientes.');
        }

        return $gateway;
    }

    private function gateways(Request $r, Viewer $viewer): array
    {
        $tenantId = $this->tenant($r, $viewer);

        return [
            'success' => true,
            'gateways' => $this->charges->gateways($tenantId, (bool) $r->input('onlyActive', false) ?: false),
            'supported' => collect(PaymentManager::DRIVERS)->keys()->reject(fn ($g) => $g === 'manual')
                ->map(fn ($g) => ['gateway_name' => $g, 'name' => PaymentManager::LABELS[$g], 'methods' => app(PaymentManager::class)->driver($g)->methods])
                ->values()->all(),
        ];
    }

    private function gatewayGet(Request $r, Viewer $viewer): array
    {
        $tenantId = $this->tenant($r, $viewer, admin: true);
        $gateway = $this->gateway($r);
        $row = DB::table('payment_gateways')->where('tenant_id', $tenantId)->where('gateway_name', $gateway)->first();

        return [
            'success' => true,
            'configured' => (bool) $row,
            'is_active' => (bool) ($row->is_active ?? false),
            'config' => GatewayConfig::mask(GatewayConfig::decode($row->config ?? null)),
            'webhook_url' => CustomerCharges::webhookUrl($tenantId, $gateway),
        ];
    }

    private function gatewaySave(Request $r, Viewer $viewer): array
    {
        $tenantId = $this->tenant($r, $viewer, admin: true);
        $gateway = $this->gateway($r);
        $this->charges->saveGateway($tenantId, $gateway, (array) $r->input('credentials', []), (bool) $r->input('is_active', true));

        return ['success' => true, 'webhook_url' => CustomerCharges::webhookUrl($tenantId, $gateway),
            'message' => 'Cadastre este endereço como webhook no painel do '.PaymentManager::LABELS[$gateway].' para a baixa ser automática.'];
    }

    private function gatewayDelete(Request $r, Viewer $viewer): array
    {
        $this->charges->deleteGateway($this->tenant($r, $viewer, admin: true), $this->gateway($r));

        return ['success' => true];
    }

    private function gatewayTest(Request $r, Viewer $viewer): array
    {
        $tenantId = $this->tenant($r, $viewer, admin: true);
        $gateway = $this->gateway($r);
        $saved = $this->charges->savedConfig($tenantId, $gateway);
        // Campo secreto vazio usa o valor já salvo
        $config = array_merge($saved, array_filter((array) $r->input('credentials', []), fn ($v) => $v !== '' && $v !== null));
        $details = app(PaymentManager::class)->driver($gateway)->test($config);

        return ['success' => true, 'message' => 'Conexão com '.PaymentManager::LABELS[$gateway].' confirmada.', 'details' => $details,
            'webhook_url' => CustomerCharges::webhookUrl($tenantId, $gateway)];
    }

    private function charge(Request $r, Viewer $viewer): array
    {
        $row = $this->receivable($r, $viewer);
        $gateway = (string) $r->input('gateway', '');
        if ($gateway === '') {
            $list = $this->charges->gateways($row['tenant_id']);
            if (! $list) {
                $this->fail('Nenhum gateway de pagamento ativo na sua empresa. Configure em Contas a Receber › Gateways.');
            }
            $gateway = $list[0]['gateway_name'];
        }
        if (! isset(PaymentManager::DRIVERS[$gateway]) || $gateway === 'manual') {
            $this->fail('Gateway não suportado para cobrar clientes.');
        }
        $charged = $this->charges->charge($row, $gateway, $r->input('method'), (array) $r->input('payer', []));
        $out = ['success' => true, 'receivable' => $charged, 'sent' => false];
        if ($r->boolean('send', true)) {
            try {
                $sent = $this->charges->send($charged, $viewer->id);
                $out['receivable'] = $sent['receivable'];
                $out['sent'] = true;
                $out['native'] = $sent['native'];
            } catch (\Throwable $e) {
                // A cobrança já existe no gateway: o envio pode ser repetido depois
                $out['sendError'] = $e->getMessage();
            }
        }

        return $out;
    }

    private function send(Request $r, Viewer $viewer): array
    {
        $row = $this->receivable($r, $viewer);
        if (($row['status'] ?? '') === 'paid') {
            $this->fail('Esta parcela já está paga.');
        }
        $sent = $this->charges->send($row, $viewer->id);

        return ['success' => true, 'receivable' => $sent['receivable'], 'sent' => true, 'native' => $sent['native']];
    }

    private function check(Request $r, Viewer $viewer): array
    {
        $row = $this->receivable($r, $viewer);
        if (($row['status'] ?? '') !== 'paid' && ! empty($row['gateway']) && ! empty($row['gateway_charge_id'])) {
            $this->charges->confirm($row['tenant_id'], (string) $row['gateway'], (string) $row['gateway_charge_id']);
        }
        $status = DB::table('accounts_receivable')->where('id', $row['id'])->value('status');

        return ['success' => true, 'status' => $status, 'paid' => $status === 'paid'];
    }

    private function pay(Request $r, Viewer $viewer): array
    {
        $row = $this->receivable($r, $viewer);
        $changed = $this->charges->markPaid($row, (string) $r->input('method', 'cash') ?: 'cash', $r->boolean('notify', false));

        return ['success' => true, 'changed' => $changed, 'status' => 'paid'];
    }

    private function cancel(Request $r, Viewer $viewer): array
    {
        $row = $this->receivable($r, $viewer);
        if (($row['status'] ?? '') === 'paid') {
            $this->fail('Esta parcela já está paga.');
        }
        $updated = Store::system()->update('accounts_receivable', $row['id'], ['status' => 'cancelled']);

        return ['success' => true, 'receivable' => $updated];
    }
}
