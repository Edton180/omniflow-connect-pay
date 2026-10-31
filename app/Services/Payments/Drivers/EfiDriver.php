<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use App\Services\Payments\PaymentException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * Efí Bank (Gerencianet), API Pix com certificado (mTLS).
 * Configuração: client_id, client_secret, pix_key, certificate (.p12 em base64), mode.
 */
class EfiDriver extends PaymentDriver
{
    protected string $label = 'Efí';

    public array $methods = ['pix'];

    private function base(array $c): string
    {
        return $this->sandbox($c) ? 'https://pix-h.api.efipay.com.br' : 'https://pix.api.efipay.com.br';
    }

    /** Converte o .p12 em PEM (certificado + chave) guardado fora da pasta pública. */
    private function certFile(array $c): string
    {
        $this->need($c, ['client_id' => 'o Client ID', 'client_secret' => 'o Client Secret', 'certificate' => 'o certificado .p12']);
        $raw = (string) $c['certificate'];
        $path = storage_path('app/private/efi/'.hash('sha256', $raw).'.pem');
        if (is_file($path)) {
            return $path;
        }
        if (str_contains($raw, '-----BEGIN')) {
            $pem = $raw;
        } else {
            $p12 = base64_decode(preg_replace('#^data:[^,]+,#', '', $raw), true);
            if ($p12 === false || ! openssl_pkcs12_read($p12, $certs, (string) ($c['certificate_password'] ?? ''))) {
                throw new PaymentException('Efí: certificado inválido. Envie o arquivo .p12 da Efí e, se houver, a senha correta.');
            }
            $pem = $certs['cert'].$certs['pkey'];
        }
        @mkdir(dirname($path), 0700, true);
        file_put_contents($path, $pem);
        @chmod($path, 0600);

        return $path;
    }

    private function api(array $c)
    {
        $cert = $this->certFile($c);
        $key = 'efi_token_'.md5($c['client_id'].($c['mode'] ?? ''));
        $token = Cache::get($key);
        if (! $token) {
            $r = $this->call(fn () => $this->http()->withOptions(['cert' => $cert])->withBasicAuth($c['client_id'], $c['client_secret'])
                ->post($this->base($c).'/oauth/token', ['grant_type' => 'client_credentials']));
            $token = $r['access_token'];
            Cache::put($key, $token, max(60, (int) ($r['expires_in'] ?? 3600) - 120));
        }

        return $this->http()->withOptions(['cert' => $cert])->withToken($token)->baseUrl($this->base($c));
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $this->need($c, ['pix_key' => 'a chave Pix']);
        $doc = $ctx->document('Efí');
        $txid = substr(str_replace('-', '', $ctx->invoiceId).Str::lower(Str::random(8)), 0, 35);
        $cob = $this->call(fn () => $this->api($c)->put("/v2/cob/{$txid}", [
            'calendario' => ['expiracao' => 86400],
            'devedor' => [strlen($doc) === 14 ? 'cnpj' : 'cpf' => $doc, 'nome' => mb_substr($ctx->payerName, 0, 200)],
            'valor' => ['original' => $ctx->money()],
            'chave' => $c['pix_key'],
            'solicitacaoPagador' => mb_substr($ctx->description, 0, 140),
        ]));
        $qr = $this->call(fn () => $this->api($c)->get('/v2/loc/'.$cob['loc']['id'].'/qrcode'));

        return new Charge($txid, $qr['linkVisualizacao'] ?? null, $qr['qrcode'] ?? $cob['pixCopiaECola'] ?? null, $qr['imagemQrcode'] ?? null, raw: $cob);
    }

    public function status(array $c, string $txid): string
    {
        $r = $this->call(fn () => $this->api($c)->get("/v2/cob/{$txid}"));

        return match ($r['status'] ?? '') {
            'CONCLUIDA' => 'paid',
            'REMOVIDA_PELO_USUARIO_RECEBEDOR', 'REMOVIDA_PELO_PSP' => 'failed',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $this->api($c);

        return ['mode' => $this->sandbox($c) ? 'homologação' : 'produção'];
    }

    /** Cadastra o webhook da chave Pix (a Efí chama {url}/pix). */
    public function setupWebhook(array $c, string $url): ?string
    {
        if (empty($c['pix_key'])) {
            return null;
        }
        $this->call(fn () => $this->api($c)->withHeaders(['x-skip-mtls-checking' => 'true'])->put('/v2/webhook/'.rawurlencode($c['pix_key']), ['webhookUrl' => $url]));

        return 'Webhook da chave Pix cadastrado na Efí.';
    }

    public function webhookIds(Request $r, array $c): array
    {
        return array_values(array_filter(array_map(fn ($p) => (string) ($p['txid'] ?? ''), (array) $r->input('pix', []))));
    }
}
