<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Privacy\PrivacyService;
use App\Support\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * privacy: a central de privacidade da empresa (LGPD e GDPR).
 *  {action: settings}                      → configuração (encarregado, política, descadastro)
 *  {action: save-settings, ...campos}      → grava (administrador da empresa)
 *  {action: requests, status?, type?}      → pedidos dos titulares, com os atrasados primeiro
 *  {action: open-request, type, ...}       → abre um pedido
 *  {action: update-request, id, status}    → anda com o pedido (administrador)
 *  {action: export-contact, contact_id}    → acesso e portabilidade: JSON com tudo do titular
 *  {action: erase-contact, contact_id}     → apaga/anonimiza os dados do titular (administrador)
 *  {action: opt-out|opt-in, contact_id}    → descadastro de divulgação
 *  {action: consents, contact_id?}         → histórico de consentimento (prova)
 *  {action: my-data}                       → o próprio usuário baixa os seus dados
 *  {action: delete-my-account}             → o próprio usuário pede a exclusão da conta
 *  {action: summary}                       → números para o painel de privacidade
 */
class PrivacyFunction extends ServerFunction
{
    public function __construct(private PrivacyService $privacy) {}

    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $action = (string) $request->input('action', 'settings');

        // Estes dois valem para qualquer usuário logado, sobre ele mesmo
        if ($action === 'my-data') {
            return $this->myData($viewer);
        }
        if ($action === 'delete-my-account') {
            return $this->deleteMyAccount($request, $viewer);
        }

        $tenantId = $this->tenant($request, $viewer);

        return match ($action) {
            'settings' => ['success' => true, 'settings' => $this->privacy->settings($tenantId)],
            'save-settings' => $this->saveSettings($request, $viewer, $tenantId),
            'requests' => $this->requests($request, $viewer, $tenantId),
            'open-request' => $this->openRequest($request, $viewer, $tenantId),
            'update-request' => $this->updateRequest($request, $viewer, $tenantId),
            'export-contact' => $this->exportContact($request, $viewer, $tenantId),
            'erase-contact' => $this->eraseContact($request, $viewer, $tenantId),
            'opt-out', 'opt-in' => $this->optOut($request, $viewer, $tenantId, $action === 'opt-out'),
            'consents' => $this->consents($request, $viewer, $tenantId),
            'summary' => $this->summary($tenantId),
            default => $this->fail("Ação de privacidade desconhecida: {$action}"),
        };
    }

    /** A empresa da requisição, confirmando que o usuário alcança ela. */
    private function tenant(Request $request, Viewer $viewer): string
    {
        $tenantId = (string) ($request->input('tenant_id') ?: $viewer->primaryTenantId());
        if ($tenantId === '') {
            $this->fail('Escolha a empresa.');
        }
        if (! $viewer->isSuperAdmin && ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Acesso negado a esta empresa.', 403);
        }

        return $tenantId;
    }

    private function saveSettings(Request $request, Viewer $viewer, string $tenantId): array
    {
        $this->requireAdmin($viewer, $tenantId);
        $values = $request->input('settings');
        if (! is_array($values)) {
            $values = $request->except(['action', 'tenant_id']);
        }

        return ['success' => true, 'settings' => $this->privacy->saveSettings($tenantId, $values, $viewer->id)];
    }

    private function requests(Request $request, Viewer $viewer, string $tenantId): array
    {
        // Contatos e anotações dos titulares: só o administrador da empresa vê
        $this->requireAdmin($viewer, $tenantId);
        $query = DB::table('privacy_requests as r')
            ->leftJoin('contacts as c', 'c.id', '=', 'r.contact_id')
            ->where('r.tenant_id', $tenantId);
        if ($status = $request->input('status')) {
            $query->where('r.status', $status);
        }
        if ($type = $request->input('type')) {
            $query->where('r.type', $type);
        }
        $rows = $query->orderByRaw("r.status in ('aberto','em_andamento') desc")
            ->orderBy('r.due_at')
            ->limit(500)
            ->get(['r.*', 'c.name as contact_name', 'c.phone as contact_phone']);
        $now = now();

        return [
            'success' => true,
            'requests' => $rows->map(function ($r) use ($now) {
                $r->overdue = $r->due_at && in_array($r->status, ['aberto', 'em_andamento'], true) && $r->due_at < $now->format('Y-m-d H:i:s');

                return $r;
            })->all(),
        ];
    }

    private function openRequest(Request $request, Viewer $viewer, string $tenantId): array
    {
        $data = $request->validate([
            'type' => ['required', 'string', 'max:30'],
            'contact_id' => ['nullable', 'uuid'],
            'requester_name' => ['nullable', 'string', 'max:190'],
            'requester_contact' => ['nullable', 'string', 'max:190'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        if (! empty($data['contact_id']) && ! DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $data['contact_id'])->exists()) {
            $this->fail('Este contato não é desta empresa.');
        }

        return [
            'success' => true,
            'request' => $this->privacy->openRequest($tenantId, $data['type'], $data + ['source' => 'painel', 'user_id' => $viewer->id]),
        ];
    }

    private function updateRequest(Request $request, Viewer $viewer, string $tenantId): array
    {
        $this->requireAdmin($viewer, $tenantId);
        $data = $request->validate([
            'id' => ['required', 'uuid'],
            'status' => ['required', 'string', 'max:20'],
            'response_notes' => ['nullable', 'string', 'max:2000'],
        ]);
        if (! DB::table('privacy_requests')->where('tenant_id', $tenantId)->where('id', $data['id'])->exists()) {
            $this->fail('Pedido não encontrado.', 404);
        }

        return [
            'success' => true,
            'request' => $this->privacy->updateRequest($tenantId, $data['id'], $data['status'], $data + ['handled_by' => $viewer->id]),
        ];
    }

    private function exportContact(Request $request, Viewer $viewer, string $tenantId): array
    {
        $this->requireAdmin($viewer, $tenantId);
        $contactId = (string) $request->input('contact_id');
        $data = $contactId ? $this->privacy->exportContact($tenantId, $contactId) : [];
        if ($data === []) {
            $this->fail('Contato não encontrado nesta empresa.', 404);
        }
        Audit::log('privacy.contact_exported', [], 'contacts', $contactId, $tenantId, $viewer->id);

        return [
            'success' => true,
            'filename' => 'dados-do-titular-'.substr($contactId, 0, 8).'-'.now()->format('Y-m-d').'.json',
            'data' => $data,
        ];
    }

    private function eraseContact(Request $request, Viewer $viewer, string $tenantId): array
    {
        $this->requireAdmin($viewer, $tenantId);
        $contactId = (string) $request->input('contact_id');
        if (! $contactId || ! DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->exists()) {
            $this->fail('Contato não encontrado nesta empresa.', 404);
        }
        $result = $this->privacy->eraseContact($tenantId, $contactId, $viewer->id, (string) $request->input('reason', 'pedido do titular'));
        if ($requestId = $request->input('request_id')) {
            $this->privacy->updateRequest($tenantId, (string) $requestId, 'concluido', [
                'handled_by' => $viewer->id,
                'response_notes' => 'Dados apagados pelo sistema: '.json_encode($result, JSON_UNESCAPED_UNICODE),
            ]);
        }

        return ['success' => true, 'result' => $result, 'message' => 'Dados pessoais apagados. Os atendimentos continuam nos relatórios sem identificar o titular.'];
    }

    private function optOut(Request $request, Viewer $viewer, string $tenantId, bool $optOut): array
    {
        // Qualquer atendente registra o descadastro; voltar a receber divulgação só o administrador
        if (! $optOut) {
            $this->requireAdmin($viewer, $tenantId);
        }
        $contactId = (string) $request->input('contact_id');
        if (! $contactId || ! DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->exists()) {
            $this->fail('Contato não encontrado nesta empresa.', 404);
        }
        $this->privacy->setMarketingOptOut($tenantId, $contactId, $optOut, [
            'source' => 'painel',
            'user_id' => $viewer->id,
            'evidence' => (string) $request->input('evidence', $optOut ? 'Descadastro registrado por um atendente.' : 'Titular voltou a aceitar divulgação.'),
        ]);

        return ['success' => true, 'marketing_opt_out' => $optOut];
    }

    private function consents(Request $request, Viewer $viewer, string $tenantId): array
    {
        // A prova tem IP e navegador: só o administrador da empresa vê
        $this->requireAdmin($viewer, $tenantId);
        $query = DB::table('consents')->where('tenant_id', $tenantId);
        if ($contactId = $request->input('contact_id')) {
            $query->where('contact_id', $contactId);
        }
        if ($purpose = $request->input('purpose')) {
            $query->where('purpose', $purpose);
        }

        return ['success' => true, 'consents' => $query->orderByDesc('created_at')->limit(500)->get()->all()];
    }

    private function summary(string $tenantId): array
    {
        $now = now()->format('Y-m-d H:i:s');

        return [
            'success' => true,
            'settings' => $this->privacy->settings($tenantId),
            'summary' => [
                'requests_open' => DB::table('privacy_requests')->where('tenant_id', $tenantId)->whereIn('status', ['aberto', 'em_andamento'])->count(),
                'requests_overdue' => DB::table('privacy_requests')->where('tenant_id', $tenantId)->whereIn('status', ['aberto', 'em_andamento'])->where('due_at', '<', $now)->count(),
                'opt_outs' => DB::table('contacts')->where('tenant_id', $tenantId)->where('marketing_opt_out', true)->count(),
                'anonymized' => DB::table('contacts')->where('tenant_id', $tenantId)->whereNotNull('anonymized_at')->count(),
                'consents' => DB::table('consents')->where('tenant_id', $tenantId)->count(),
                'contacts' => DB::table('contacts')->where('tenant_id', $tenantId)->count(),
            ],
        ];
    }

    /** O usuário baixa os próprios dados (GDPR art. 15 e 20; LGPD art. 18). */
    private function myData(Viewer $viewer): array
    {
        if ($viewer->isGuest()) {
            $this->fail('Entre no sistema para continuar.', 401);
        }
        $user = DB::table('users')->where('id', $viewer->id)->first(['id', 'name', 'email', 'created_at', 'email_verified_at', 'last_sign_in_at', 'is_active']);
        $data = [
            'gerado_em' => now()->toIso8601String(),
            'conta' => $user ? (array) $user : [],
            'perfil' => (array) (DB::table('profiles')->where('id', $viewer->id)->first() ?? []),
            'perfis_de_acesso' => DB::table('user_roles')->where('user_id', $viewer->id)->get(['tenant_id', 'role', 'created_at'])->all(),
            'empresas' => DB::table('tenants')->whereIn('id', $viewer->tenantIds ?: ['-'])->get(['id', 'name', 'slug'])->all(),
            'consentimentos' => DB::table('consents')->where('user_id', $viewer->id)->orderBy('created_at')->get()->all(),
            'acessos_registrados' => DB::table('audit_logs')->where('user_id', $viewer->id)
                ->orderByDesc('created_at')->limit(500)->get(['action', 'entity_type', 'ip_address', 'created_at'])->all(),
        ];
        Audit::log('privacy.my_data_exported', [], 'users', $viewer->id, null, $viewer->id);

        return ['success' => true, 'filename' => 'meus-dados-'.now()->format('Y-m-d').'.json', 'data' => $data];
    }

    /** Pedido de exclusão da própria conta: abre o pedido para o administrador tratar. */
    private function deleteMyAccount(Request $request, Viewer $viewer): array
    {
        if ($viewer->isGuest()) {
            $this->fail('Entre no sistema para continuar.', 401);
        }
        $email = (string) DB::table('users')->where('id', $viewer->id)->value('email');
        $opened = [];
        foreach (($viewer->tenantIds ?: []) as $tenantId) {
            $opened[] = $this->privacy->openRequest($tenantId, 'exclusao', [
                'user_id' => $viewer->id,
                'requester_name' => (string) DB::table('profiles')->where('id', $viewer->id)->value('full_name'),
                'requester_contact' => $email,
                'source' => 'painel',
                'notes' => mb_substr((string) $request->input('notes', 'Pedido de exclusão da conta feito pelo próprio usuário.'), 0, 2000),
            ]);
        }
        if ($opened === []) {
            $this->fail('Sua conta não está ligada a nenhuma empresa. Fale com o administrador do sistema.');
        }

        return [
            'success' => true,
            'requests' => $opened,
            'message' => 'Pedido registrado. O administrador da empresa tem o prazo da lei para responder, e você recebe a confirmação por e-mail.',
        ];
    }
}
