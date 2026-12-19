<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;

/** Woovi / OpenPix: cobrança Pix. Configuração: app_id. */
class OpenPixDriver extends PaymentDriver
{
    protected string $label = 'OpenPix';

    public array $methods = ['pix'];

    private function api(array $c)
    {
        $this->need($c, ['app_id' => 'o App ID']);

        return $this->http()->withHeaders(['Authorization' => $c['app_id']])->baseUrl('https://api.openpix.com.br/api/v1');
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $correlation = $ctx->invoiceId.'-'.substr(bin2hex(random_bytes(4)), 0, 8);
        $r = $this->call(fn () => $this->api($c)->post('/charge', [
            'correlationID' => $correlation,
            'value' => $ctx->cents(),
            'comment' => mb_substr($ctx->description, 0, 140),
            'expiresIn' => 86400,
            // Revenda (divisão automática): a parte do parceiro vai para a subconta dele (chave Pix), em centavos
            ...($ctx->split ? ['splits' => [['pixKey' => $ctx->split['account'], 'value' => (int) round($ctx->split['amount'] * 100)]]] : []),
        ]));
        $ch = $r['charge'] ?? $r;

        return new Charge($correlation, $ch['paymentLinkUrl'] ?? null, $ch['brCode'] ?? $r['brCode'] ?? null, $ch['qrCodeImage'] ?? null, expiresAt: $ch['expiresDate'] ?? null, raw: $r);
    }

    public function status(array $c, string $id): string
    {
        $ch = $this->call(fn () => $this->api($c)->get('/charge/'.rawurlencode($id)))['charge'] ?? [];

        return match ($ch['status'] ?? '') {
            'COMPLETED' => 'paid',
            'EXPIRED' => 'expired',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $this->call(fn () => $this->api($c)->get('/charge', ['limit' => 1]));

        return ['ok' => true];
    }

    public function webhookIds(Request $r, array $c): array
    {
        return array_filter([(string) $r->input('charge.correlationID', '')]);
    }
}
