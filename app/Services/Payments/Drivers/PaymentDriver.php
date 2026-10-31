<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use App\Services\Payments\PaymentException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

/**
 * Base dos gateways. Regra de segurança: o webhook só diz QUAL cobrança mudou;
 * a situação é sempre consultada de novo na API do gateway (status()).
 */
abstract class PaymentDriver
{
    protected string $label = 'Gateway';

    /** Métodos aceitos: pix, boleto, card. */
    public array $methods = ['pix', 'boleto', 'card'];

    abstract public function charge(array $config, PaymentContext $ctx): Charge;

    /** Situação normalizada: paid | pending | failed | refunded | expired. */
    abstract public function status(array $config, string $externalId): string;

    /** Confere as credenciais. */
    abstract public function test(array $config): array;

    /**
     * IDs de cobrança citados no webhook (o gestor consulta cada um).
     *
     * @return string[]
     */
    abstract public function webhookIds(Request $request, array $config): array;

    /** Assinatura do webhook (quando o gateway assina). */
    public function authenticate(Request $request, array $config): bool
    {
        return true;
    }

    /** Ajustes após criar a configuração (ex.: cadastrar webhook). */
    public function setupWebhook(array $config, string $url): ?string
    {
        return null;
    }

    protected function sandbox(array $c): bool
    {
        return in_array($c['mode'] ?? 'production', ['sandbox', 'test', 'homologacao'], true);
    }

    protected function need(array $c, array $fields): void
    {
        $missing = array_filter($fields, fn ($label, $k) => empty($c[$k]), ARRAY_FILTER_USE_BOTH);
        if ($missing) {
            throw new PaymentException("{$this->label}: preencha ".implode(', ', $missing).' na configuração do gateway.');
        }
    }

    protected function http(int $timeout = 30): PendingRequest
    {
        return Http::timeout($timeout)->connectTimeout(10)->acceptJson()->retry(2, 500, fn ($e) => $e instanceof ConnectionException, false);
    }

    protected function call(callable $request): array
    {
        try {
            $res = $request();
        } catch (ConnectionException) {
            throw new PaymentException("{$this->label}: não foi possível conectar ao gateway. Tente de novo em instantes.");
        }
        if ($res->failed()) {
            $j = $res->json();
            $msg = is_array($j) ? ($j['errors'][0]['description'] ?? $j['errors'][0]['message'] ?? $j['error_messages'][0]['description'] ?? $j['message'] ?? $j['error']['message'] ?? $j['error_description'] ?? $j['mensagem'] ?? $j['detail'] ?? $j['details'][0]['description'] ?? $j['error'] ?? null) : null;
            if (is_array($msg)) {
                $msg = json_encode($msg, JSON_UNESCAPED_UNICODE);
            }
            throw new PaymentException("{$this->label} [{$res->status()}]: ".mb_substr((string) ($msg ?: $res->body()), 0, 300));
        }

        return $res->json() ?? [];
    }

    protected static function digits(?string $v): string
    {
        return preg_replace('/\D+/', '', (string) $v);
    }
}
