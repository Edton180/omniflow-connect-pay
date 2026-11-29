<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;

/**
 * Base dos provedores de nota fiscal.
 *
 * O driver fala com a API do provedor e devolve sempre o mesmo formato, para o
 * resto do sistema não saber de quem é a nota. As situações são as nossas:
 *
 * - autorizado: a SEFAZ autorizou. É prova fiscal.
 * - processando_autorizacao: enviada, aguardando a SEFAZ.
 * - contingencia: emitida em contingência, com documento válido para entregar
 *   ao cliente agora; o provedor transmite à SEFAZ depois.
 * - pendente_comunicacao: nem chegou ao provedor (internet caiu). O sistema reenvia.
 * - erro_autorizacao / erro / denegado: rejeitada.
 * - cancelado / processando_cancelamento.
 *
 * Quem lança ConnectionException é tratado pelo FiscalService como
 * pendente_comunicacao: a venda nunca trava por causa da nota.
 */
abstract class FiscalDriver
{
    public string $label = 'Provedor fiscal';

    /** Documentos que este driver emite: nfce, nfe, nfse. */
    public array $models = ['nfce'];

    /** Campos de credencial que a tela de Configurações › Fiscal pede. */
    public array $fields = [];

    /** O provedor emite em contingência offline sozinho quando a SEFAZ cai? */
    public bool $offlineContingency = false;

    abstract public function issue(FiscalSale $sale, string $model): array;

    abstract public function refresh(object $order, object $config, array $fiscal): array;

    abstract public function cancel(object $order, object $config, array $fiscal, string $reason): array;

    /** Confere as credenciais. */
    abstract public function test(object $config): array;

    /** Referência única do documento no provedor (uma por venda e modelo). */
    public function ref(object $order, string $model): string
    {
        return ($model === 'nfce' ? 'of' : 'of'.$model).'-'.$order->id;
    }

    protected function supports(string $model): void
    {
        if (! in_array($model, $this->models, true)) {
            throw new InvalidArgumentException($this->label.' não emite '.mb_strtoupper($model).' neste sistema.');
        }
    }

    protected function http(int $timeout = 60): PendingRequest
    {
        return Http::acceptJson()->timeout($timeout)->connectTimeout(15);
    }

    /** Erro de credencial ou de configuração, que a tela mostra ao lojista. */
    protected function misconfigured(string $what): never
    {
        throw new InvalidArgumentException($this->label.': '.$what.' Ajuste em Configurações › Fiscal.');
    }
}
