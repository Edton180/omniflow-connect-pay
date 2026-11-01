<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Broadcast\BroadcastService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Disparos em massa: broadcast {action: create|status|pause|resume|cancel}.
 * create: tenant_id, channel_id, name, message, media_url, media_type, scheduled_at,
 * interval_seconds, contact_ids[]. O envio é feito pelo servidor (broadcasts:run).
 */
class Broadcast extends ServerFunction
{
    public function __construct(private readonly BroadcastService $broadcasts) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $action = (string) $request->input('action', 'status');
        try {
            if ($action === 'create') {
                return ['success' => true, 'campaign' => $this->broadcasts->create($viewer, $request->all())];
            }
            $id = (string) $request->input('id', '');
            $tenant = DB::table('broadcast_campaigns')->where('id', $id)->value('tenant_id');
            if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
                $this->fail('Campanha não encontrada.', 404);
            }
            $campaign = $action === 'status' ? $this->broadcasts->campaign($id) : $this->broadcasts->setStatus($id, $action);

            return ['success' => true, 'campaign' => $campaign];
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }
}
