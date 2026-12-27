<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\ApiV1;

use App\Data\Store;
use App\Http\Controllers\Controller;
use App\Services\Outbound\OutboundService;
use App\Services\Sequences\SequenceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Services\Integrations\Integrations;
use InvalidArgumentException;
use RuntimeException;

/**
 * API externa v1 (integrações, N8N, Make, sistemas próprios). Tudo fica restrito à empresa do token.
 * Documentação na tela Integrações › API e em docs/manual.
 */
class ApiController extends Controller
{
    public function __construct(private readonly OutboundService $outbound) {}

    private function tenant(Request $r): string
    {
        return (string) $r->attributes->get('tenant_id');
    }

    /** GET /api/v1/canais */
    public function channels(Request $r): JsonResponse
    {
        $rows = DB::table('channels')->where('tenant_id', $this->tenant($r))->orderBy('name')->get(['id', 'name', 'type', 'status', 'is_default']);

        return response()->json(['data' => $rows]);
    }

    /** POST /api/v1/mensagens {to, message, media_url?, media_type?, channel_id?, name?} */
    public function send(Request $r): JsonResponse
    {
        $data = $r->validate([
            'to' => ['required', 'string', 'max:190'],
            'message' => ['nullable', 'string', 'max:4096'],
            'media_url' => ['nullable', 'url', 'max:2000'],
            'media_type' => ['nullable', 'in:image,video,audio,document'],
            'channel_id' => ['nullable', 'uuid'],
            'name' => ['nullable', 'string', 'max:190'],
        ]);
        $tenant = $this->tenant($r);
        $channel = $this->channel($tenant, $data['channel_id'] ?? null, str_contains($data['to'], '@'));
        try {
            $contact = $this->outbound->contact($tenant, $data['to'], $data['name'] ?? null);
            $result = $this->outbound->send($channel, $contact, (string) ($data['message'] ?? ''), $data['media_url'] ?? null, $data['media_type'] ?? null);
        } catch (InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }

        return response()->json(['data' => [
            'message_id' => $result['message']['id'],
            'status' => $result['message']['status'],
            'ticket_id' => $result['ticket']['id'],
            'contact_id' => $contact['id'],
            'channel_id' => $channel['id'],
        ]], 201);
    }

    /** GET /api/v1/mensagens/{id}: status do envio (sending, sent, failed). */
    public function message(Request $r, string $id): JsonResponse
    {
        $row = DB::table('messages')->join('tickets', 'tickets.id', '=', 'messages.ticket_id')
            ->where('messages.id', $id)->where('tickets.tenant_id', $this->tenant($r))
            ->first(['messages.id', 'messages.ticket_id', 'messages.content', 'messages.status', 'messages.error_message', 'messages.is_from_contact', 'messages.created_at']);

        return $row ? response()->json(['data' => $row]) : response()->json(['error' => 'Mensagem não encontrada.'], 404);
    }

    /** GET /api/v1/contatos?busca=&pagina= */
    public function contacts(Request $r): JsonResponse
    {
        $q = DB::table('contacts')->where('tenant_id', $this->tenant($r));
        if ($term = trim((string) $r->query('busca', ''))) {
            $digits = preg_replace('/\D+/', '', $term);
            $q->where(function ($w) use ($term, $digits) {
                $w->where('name', 'like', "%{$term}%")->orWhere('email', 'like', "%{$term}%");
                if ($digits !== '') {
                    $w->orWhere('phone', 'like', "%{$digits}%");
                }
            });
        }

        return $this->page($r, $q->orderBy('name'), ['id', 'name', 'phone', 'email', 'tags', 'custom_fields', 'created_at']);
    }

    /** POST /api/v1/contatos {name, phone?, email?, tags?, campos?} (atualiza se o telefone/e-mail já existir) */
    public function saveContact(Request $r): JsonResponse
    {
        $data = $r->validate([
            'name' => ['required', 'string', 'max:190'],
            'phone' => ['nullable', 'string', 'max:30', 'required_without:email'],
            'email' => ['nullable', 'email', 'max:190'],
            'tags' => ['nullable', 'array'],
            'tags.*' => ['string', 'max:50'],
            'campos' => ['nullable', 'array'],
        ]);
        try {
            $contact = $this->outbound->contact($this->tenant($r), $data['phone'] ?? $data['email'], $data['name']);
        } catch (InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
        $patch = ['name' => $data['name']];
        if (! empty($data['email'])) {
            $patch['email'] = mb_strtolower($data['email']);
        }
        if (isset($data['tags'])) {
            $patch['tags'] = array_values(array_unique($data['tags']));
        }
        if (! empty($data['campos'])) {
            // Só grava chaves definidas em Contatos › Campos
            $keys = DB::table('contact_fields')->where('tenant_id', $this->tenant($r))->pluck('key')->all();
            $current = is_array($contact['custom_fields'] ?? null) ? $contact['custom_fields'] : [];
            $patch['custom_fields'] = array_replace($current, array_intersect_key($data['campos'], array_flip($keys)));
        }
        $contact = Store::system()->update('contacts', $contact['id'], $patch);

        return response()->json(['data' => array_intersect_key($contact, array_flip(['id', 'name', 'phone', 'email', 'tags', 'custom_fields', 'created_at']))], 201);
    }

    /** GET /api/v1/tickets?status=open&pagina= */
    public function tickets(Request $r): JsonResponse
    {
        $q = DB::table('tickets')->leftJoin('contacts', 'contacts.id', '=', 'tickets.contact_id')->where('tickets.tenant_id', $this->tenant($r));
        if ($status = $r->query('status')) {
            $q->where('tickets.status', $status);
        }

        return $this->page($r, $q->orderByDesc('tickets.updated_at'), ['tickets.id', 'tickets.status', 'tickets.priority', 'tickets.channel', 'tickets.last_message', 'tickets.assigned_to', 'tickets.created_at', 'tickets.updated_at', 'contacts.name as contact_name', 'contacts.phone as contact_phone']);
    }

    /** PATCH /api/v1/tickets/{id} {status} */
    public function updateTicket(Request $r, string $id): JsonResponse
    {
        $data = $r->validate(['status' => ['required', 'in:open,pending,in_progress,closed']]);
        $ticket = DB::table('tickets')->where('id', $id)->where('tenant_id', $this->tenant($r))->first();
        if (! $ticket) {
            return response()->json(['error' => 'Ticket não encontrado.'], 404);
        }
        $row = Store::system()->update('tickets', $id, ['status' => $data['status'], 'closed_at' => $data['status'] === 'closed' ? now() : null]);

        return response()->json(['data' => ['id' => $row['id'], 'status' => $row['status']]]);
    }

    /** GET /api/v1/sequencias */
    public function sequences(Request $r): JsonResponse
    {
        return $this->page($r, DB::table('sequences')->where('tenant_id', $this->tenant($r))->orderBy('name'), ['id', 'name', 'is_active', 'created_at']);
    }

    /** POST /api/v1/sequencias/{id}/inscrever: contact_id ou to (telefone/e-mail; cria o contato se não existir) */
    public function enrollSequence(Request $r, string $id): JsonResponse
    {
        $data = $r->validate([
            'contact_id' => ['nullable', 'uuid', 'required_without:to'],
            'to' => ['nullable', 'string', 'max:190'],
            'name' => ['nullable', 'string', 'max:190'],
        ]);
        $tenant = $this->tenant($r);
        if (! DB::table('sequences')->where('id', $id)->where('tenant_id', $tenant)->exists()) {
            return response()->json(['error' => 'Sequência não encontrada.'], 404);
        }
        try {
            $contactId = $data['contact_id'] ?? $this->outbound->contact($tenant, (string) $data['to'], $data['name'] ?? null)['id'];
            if (! DB::table('contacts')->where('id', $contactId)->where('tenant_id', $tenant)->exists()) {
                return response()->json(['error' => 'Contato não encontrado.'], 404);
            }
            $done = app(SequenceService::class)->enroll($id, [$contactId], 'api');
        } catch (InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }

        return response()->json(['data' => ['contact_id' => $contactId, 'enrolled' => $done === 1]], 201);
    }

    private function channel(string $tenant, ?string $id, bool $email): array
    {
        $db = Store::system();
        $channel = $id
            ? $db->first('channels', ['id' => $id, 'tenant_id' => $tenant])
            : $db->first('channels', ['tenant_id' => $tenant, 'status' => 'active', 'type' => $email ? ['email'] : ['evolution_go', 'whatsapp_bob', 'evolution', 'whatsapp', 'waba', 'zapi', 'twilio']], ['is_default' => 'desc', 'created_at' => 'asc']);
        if (! $channel) {
            abort(response()->json(['error' => $id ? 'Canal não encontrado.' : 'Nenhum canal ativo para este envio. Informe channel_id.'], 422));
        }

        return $channel;
    }

    private function page(Request $r, $query, array $columns): JsonResponse
    {
        $per = max(1, min(100, (int) $r->query('por_pagina', 50)));
        $page = max(1, (int) $r->query('pagina', 1));
        $total = (clone $query)->count();
        $rows = $query->forPage($page, $per)->get($columns);

        return response()->json(['data' => $rows, 'meta' => ['pagina' => $page, 'por_pagina' => $per, 'total' => $total]]);
    }

    /**
     * POST /api/v1/login-link {email, redirect?}: link de uso único (2 minutos) para a pessoa entrar sem senha.
     * Só com token marcado como "login integrado".
     */
    public function loginLink(Request $r): JsonResponse
    {
        if (! DB::table('api_tokens')->where('id', $r->attributes->get('api_token_id'))->value('allow_login')) {
            return response()->json(['error' => 'Este token não tem o login integrado ligado (Integrações › API).'], 403);
        }
        try {
            return response()->json(['data' => Integrations::loginLink($this->tenant($r), (string) $r->input('email'), $r->input('redirect'))]);
        } catch (RuntimeException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    }

    /**
     * POST /api/v1/empresas {name, admin_name, admin_email, admin_password, whatsapp?, plan_id?, trial_days?}:
     * empresa parceira (revenda) cria um cliente, com as mesmas regras de Meus clientes.
     */
    public function createClient(Request $r): JsonResponse
    {
        $tenant = $this->tenant($r);
        if (! DB::table('tenants')->where('id', $tenant)->value('is_partner')) {
            return response()->json(['error' => 'Só empresas parceiras (revenda) criam clientes pela API.'], 403);
        }
        $req = Request::create('/', 'POST', ['action' => 'create', 'tenant_id' => $tenant] + $r->only(['name', 'admin_name', 'admin_email', 'admin_password', 'whatsapp', 'plan_id', 'trial_days']));
        try {
            $out = app(\App\Functions\PartnerClientsFunction::class)->handle($req, \App\Data\Viewer::service());
        } catch (\App\Functions\FunctionException $e) {
            return response()->json(['error' => $e->getMessage()], $e->status >= 400 ? $e->status : 422);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json(['error' => collect($e->errors())->flatten()->first()], 422);
        }

        return response()->json(['data' => $out['client']], 201);
    }
}
