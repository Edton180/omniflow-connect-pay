<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Broadcast\BroadcastService;
use App\Services\Broadcast\CampaignAccess;
use App\Services\Broadcast\TemplateAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Disparos em massa: broadcast {action}.
 *   access                      nível do usuário (full, creator, none) e se a empresa exige aprovação
 *   create                      tenant_id, channel_id, name, message, media_url, media_type, scheduled_at,
 *                               interval_seconds, contact_ids[] ou rows[] (planilha), send_days[], send_from,
 *                               send_until, ends_at, save_as (draft ou send)
 *   status | report | export    andamento, funil com a lista de envios, planilha de envios
 *   pause | resume | cancel | launch | approve | reject | archive | unarchive
 *   permissions                 (gestão completa) lista os usuários; com users[{id, level, templates}] e approval, grava
 * O envio é feito pelo servidor (broadcasts:run ou motor em Go).
 */
class Broadcast extends ServerFunction
{
    private const ACTIONS = ['pause', 'resume', 'cancel', 'launch', 'approve', 'reject', 'archive', 'unarchive'];

    public function __construct(private readonly BroadcastService $broadcasts) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $action = (string) $request->input('action', 'status');
        try {
            if ($action === 'access') {
                $tenant = (string) $request->input('tenant_id', '');
                if (! $viewer->canAccessTenant($tenant)) {
                    $this->fail('Empresa não encontrada.', 404);
                }

                return ['success' => true, 'level' => CampaignAccess::level($viewer, $tenant), 'approval' => CampaignAccess::approvalRequired($tenant), 'templates' => TemplateAccess::level($viewer, $tenant), 'user_id' => $viewer->id];
            }
            if ($action === 'permissions') {
                return $this->permissions($request, $viewer);
            }
            if ($action === 'create') {
                return ['success' => true, 'campaign' => $this->broadcasts->create($viewer, $request->all())];
            }
            $id = (string) $request->input('id', '');
            $tenant = DB::table('broadcast_campaigns')->where('id', $id)->value('tenant_id');
            if (! $tenant || CampaignAccess::level($viewer, $tenant) === 'none') {
                $this->fail('Campanha não encontrada.', 404);
            }

            return match (true) {
                $action === 'status' => ['success' => true, 'campaign' => $this->broadcasts->campaign($id)],
                $action === 'report' => ['success' => true] + $this->broadcasts->report($id, (array) $request->only(['status', 'search', 'page'])),
                $action === 'export' => ['success' => true, 'rows' => $this->broadcasts->exportRows($id)],
                in_array($action, self::ACTIONS, true) => ['success' => true, 'campaign' => $this->broadcasts->setStatus($id, $action, $viewer, $request->input('note'))],
                default => $this->fail('Ação inválida.'),
            };
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Níveis de acesso de cada usuário e a aprovação obrigatória (só quem tem gestão completa). */
    private function permissions(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenant_id', '');
        if (CampaignAccess::level($viewer, $tenant) !== 'full') {
            $this->fail('Só quem tem gestão completa de campanhas altera as permissões.', 403);
        }
        $admins = DB::table('user_roles')->where('tenant_id', $tenant)->where('role', 'tenant_admin')->pluck('user_id')->map(fn ($id) => (string) $id)->all();
        if ($request->has('approval')) {
            DB::table('tenants')->where('id', $tenant)->update(['broadcast_approval' => (bool) $request->input('approval')]);
        }
        foreach ((array) $request->input('users', []) as $u) {
            $id = (string) ($u['id'] ?? '');
            if (in_array($id, $admins, true)) {
                continue; // administrador sempre tem gestão completa
            }
            $set = [];
            if (in_array($level = (string) ($u['level'] ?? ''), CampaignAccess::LEVELS, true)) {
                $set['campaign_access'] = $level;
            }
            if (in_array($templates = (string) ($u['templates'] ?? ''), TemplateAccess::LEVELS, true)) {
                $set['template_access'] = $templates;
            }
            if ($set) {
                DB::table('profiles')->where('id', $id)->where('tenant_id', $tenant)->update($set);
            }
        }
        $users = DB::table('profiles')->where('tenant_id', $tenant)->orderBy('full_name')->get(['id', 'full_name', 'campaign_access', 'template_access'])
            ->map(fn ($p) => [
                'id' => (string) $p->id,
                'name' => (string) ($p->full_name ?: 'Sem nome'),
                'admin' => in_array((string) $p->id, $admins, true),
                'level' => in_array((string) $p->id, $admins, true) ? 'full' : (in_array($p->campaign_access, CampaignAccess::LEVELS, true) ? $p->campaign_access : 'none'),
                'templates' => in_array((string) $p->id, $admins, true) ? 'full' : (in_array($p->template_access, TemplateAccess::LEVELS, true) ? $p->template_access : 'full'),
            ])->all();

        return ['success' => true, 'approval' => CampaignAccess::approvalRequired($tenant), 'users' => $users];
    }
}
