<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Rtc;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Conversa com a Calculadora de Tributos da Receita Federal (regime regular),
 * que roda como serviço interno (infra/calculadora-rtc, perfil "fiscal" do
 * docker-compose). Sem a calculadora o sistema funciona como antes: só a
 * estimativa de CBS/IBS deixa de aparecer. Ver docs/pdv/reforma-tributaria.md.
 */
class RtcClient
{
    public function baseUrl(): string
    {
        return rtrim((string) config('services.rtc.url', ''), '/');
    }

    public function configured(): bool
    {
        return $this->baseUrl() !== '';
    }

    /**
     * Situação da calculadora, guardada por um minuto para a tela não esperar
     * a cada venda quando o serviço não está instalado.
     *
     * @return array{available:bool, version:?string, tables:?string, message:?string}
     */
    public function status(bool $fresh = false): array
    {
        if (! $this->configured()) {
            return ['available' => false, 'version' => null, 'tables' => null, 'message' => 'A calculadora da Receita não está configurada neste servidor.'];
        }
        if ($fresh) {
            Cache::forget('rtc:status');
        }

        return Cache::remember('rtc:status', 60, function () {
            try {
                $v = $this->get('/calculadora/dados-abertos/versao');

                return [
                    'available' => true,
                    'version' => isset($v['versaoApp']) ? (string) $v['versaoApp'] : null,
                    'tables' => isset($v['versaoDb']) ? (string) $v['versaoDb'] : null,
                    'message' => null,
                ];
            } catch (RtcUnavailable $e) {
                return ['available' => false, 'version' => null, 'tables' => null, 'message' => $e->getMessage()];
            }
        });
    }

    /** @return array<mixed> */
    public function get(string $path, array $query = []): array
    {
        return $this->send(fn (PendingRequest $http) => $http->get($this->baseUrl().$path, $query));
    }

    /** @return array<mixed> */
    public function post(string $path, array $body): array
    {
        return $this->send(fn (PendingRequest $http) => $http->post($this->baseUrl().$path, $body));
    }

    /** @return array<mixed> */
    private function send(callable $call): array
    {
        if (! $this->configured()) {
            throw new RtcUnavailable('A calculadora da Receita não está configurada neste servidor.');
        }
        try {
            $res = $call(Http::acceptJson()->timeout((int) config('services.rtc.timeout', 15))->connectTimeout(3));
        } catch (ConnectionException) {
            throw new RtcUnavailable('A calculadora da Receita não respondeu. Veja se o serviço calculadora-rtc está ligado.');
        }
        if ($res->status() === 404) {
            return [];
        }
        if ($res->serverError()) {
            throw new RtcUnavailable('A calculadora da Receita respondeu com erro ('.$res->status().').');
        }
        $json = $res->json();
        if ($res->status() === 422 || $res->status() === 400) {
            $detail = '';
            if (is_array($json)) {
                $first = is_array($json['errors'] ?? null) ? ($json['errors'][0] ?? []) : [];
                $detail = (string) ($first['detail'] ?? $json['detail'] ?? $json['title'] ?? $json['message'] ?? '');
            }
            throw new \InvalidArgumentException($detail !== '' ? $detail : 'A calculadora da Receita recusou os dados enviados.');
        }

        return is_array($json) ? $json : [];
    }
}
