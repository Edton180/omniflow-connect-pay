<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Fiscal\Rtc\RtcClient;
use App\Services\Fiscal\Rtc\RtcUnavailable;
use App\Services\Fiscal\Rtc\TaxEstimator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * fiscal-rtc {action}: status, classifications, nbs, estimate.
 *
 * Reforma tributária do consumo: consulta as tabelas oficiais e estima CBS/IBS
 * pela Calculadora de Tributos da Receita Federal. Ver docs/pdv/reforma-tributaria.md.
 */
class FiscalRtc extends ServerFunction
{
    public function __construct(private readonly RtcClient $rtc, private readonly TaxEstimator $estimator) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $action = (string) ($in['action'] ?? '');
        try {
            return match ($action) {
                'status' => ['status' => $this->rtc->status((bool) ($in['fresh'] ?? false)), 'regimes' => TaxEstimator::REGIMES],
                'classifications' => ['classifications' => $this->estimator->classifications((string) ($in['search'] ?? ''), (int) ($in['limit'] ?? 50))],
                'nbs' => ['nbs' => $this->estimator->nbs((string) ($in['search'] ?? ''), (int) ($in['limit'] ?? 50))],
                'estimate' => ['estimate' => $this->estimate($viewer, $in)],
                default => $this->fail('Ação inválida.'),
            } + ['success' => true];
        } catch (RtcUnavailable $e) {
            $this->fail($e->getMessage(), 200, ['unavailable' => true]);
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function estimate(Viewer $viewer, array $in): array
    {
        if (! empty($in['order_id'])) {
            $tenant = DB::table('service_orders')->where('id', (string) $in['order_id'])->value('tenant_id');
            if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
                $this->fail('Venda não encontrada.', 404);
            }

            return $this->estimator->forOrder((string) $in['order_id']);
        }
        $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
        if (! $tenantId || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Empresa não encontrada.', 403);
        }
        $items = array_values(array_filter((array) ($in['items'] ?? []), 'is_array'));
        if (count($items) > 500) {
            $this->fail('Itens demais para estimar de uma vez.');
        }

        return $this->estimator->estimate($tenantId, $items, (float) ($in['discount'] ?? 0));
    }
}
