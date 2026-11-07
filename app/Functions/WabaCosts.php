<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\Channels\MetaCosts;
use Illuminate\Http\Request;

/**
 * Custos do WhatsApp oficial: waba-costs {action: channels|summary|refresh|save|estimate}.
 *  channels  tenant_id                          números do WhatsApp oficial da empresa
 *  summary   channel_id, period (AAAA-MM)       mensagens, franquia, custo estimado e real
 *  refresh   channel_id, period                 busca o custo real na Meta (pricing_analytics)
 *  save      channel_id, currency, prices{}, monthly_budget, free_service_limit, block_on_budget
 *  estimate  channel_id, contact_ids[], template_category, has_text   prévia de um disparo
 */
class WabaCosts extends ServerFunction
{
    public function __construct(private readonly MetaCosts $costs) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $action = (string) $request->input('action', 'summary');

        if ($action === 'channels') {
            $tenant = (string) $request->input('tenant_id', '');
            if (! $viewer->canAccessTenant($tenant)) {
                $this->fail('Empresa não encontrada.', 404);
            }

            return ['success' => true, 'channels' => MetaCosts::channels($tenant)];
        }

        $channel = Store::system()->find('channels', (string) $request->input('channel_id', ''));
        if (! $channel || ! $viewer->canAccessTenant($channel['tenant_id'])) {
            $this->fail('Canal não encontrado.', 404);
        }
        if (! MetaCosts::isWaba($channel)) {
            $this->fail('Os custos por mensagem existem só no WhatsApp oficial (API da Meta).');
        }
        $period = $request->input('period');

        try {
            return match ($action) {
                'summary' => ['success' => true, 'summary' => $this->costs->summary($channel, $period)],
                'refresh' => ['success' => true, 'summary' => $this->costs->refresh($channel, $period)],
                'save' => $this->save($request, $viewer, $channel),
                'estimate' => ['success' => true, 'estimate' => $this->costs->estimate(
                    $channel,
                    array_values(array_filter(array_map('strval', (array) $request->input('contact_ids', [])))),
                    $request->input('template_category') ? (string) $request->input('template_category') : null,
                    (bool) $request->input('has_text', false),
                )],
                default => $this->fail('Ação inválida.'),
            };
        } catch (ChannelException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function save(Request $request, Viewer $viewer, array $channel): array
    {
        $this->requireAdmin($viewer, $channel['tenant_id']);
        $this->costs->saveSettings($channel, $request->only(['currency', 'prices', 'monthly_budget', 'free_service_limit', 'block_on_budget']));
        $this->costs->checkAlerts($channel);

        return ['success' => true, 'summary' => $this->costs->summary($channel, $request->input('period'))];
    }
}
