<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Throwable;

/**
 * API para automações do n8n: POST /api/webhooks/n8n com o cabeçalho
 * x-n8n-api-key (cadastrado em Integrações › n8n) e {event, data}.
 * A empresa vem sempre da chave, nunca do corpo.
 */
class N8nController extends Controller
{
    public const EVENTS = [
        'create_ticket', 'update_ticket', 'close_ticket', 'assign_ticket', 'get_ticket', 'get_tickets',
        'get_ticket_messages', 'transfer_to_queue', 'send_message', 'create_contact', 'update_contact',
        'get_contact', 'get_contacts', 'add_tags', 'remove_tags', 'create_invoice', 'list_invoices',
        'get_agents', 'get_queues', 'webhook_test',
    ];

    private string $tenant;

    public function __invoke(Request $request): JsonResponse
    {
        $key = (string) $request->header('x-n8n-api-key', '');
        if ($key === '') {
            return response()->json(['error' => 'API Key obrigatória no header x-n8n-api-key'], 401);
        }
        $config = DB::table('n8n_configs')->where('api_key', $key)->where('is_active', true)->first(['tenant_id']);
        if (! $config || ! $config->tenant_id) {
            return response()->json(['error' => 'API Key inválida'], 401);
        }
        $this->tenant = $config->tenant_id;
        $event = (string) $request->input('event', '');
        $data = (array) $request->input('data', []);

        try {
            if (! in_array($event, self::EVENTS, true)) {
                throw new InvalidArgumentException("Evento desconhecido: {$event}. Eventos suportados: ".implode(', ', self::EVENTS));
            }
            $result = $this->{lcfirst(str_replace('_', '', ucwords($event, '_')))}($data);
            $this->log($event, true);

            return response()->json(['success' => true] + $result);
        } catch (Throwable $e) {
            $this->log($event ?: 'unknown', false, $e->getMessage());
            $message = $e instanceof InvalidArgumentException || $e instanceof DataException ? $e->getMessage() : 'Erro ao processar o evento.';
            if (! $e instanceof InvalidArgumentException) {
                report($e);
            }

            return response()->json(['error' => $message], 400);
        }
    }

    private function db(): Store
    {
        return Store::system();
    }

    private function need(array $data, string ...$fields): void
    {
        foreach ($fields as $f) {
            if (empty($data[$f])) {
                throw new InvalidArgumentException(implode(' e ', $fields).' obrigatório(s)');
            }
        }
    }

    /** Linha da empresa (ou erro). */
    private function own(string $table, ?string $id): array
    {
        $row = $id ? $this->db()->first($table, ['id' => $id, 'tenant_id' => $this->tenant]) : null;
        if (! $row) {
            throw new InvalidArgumentException("Registro não encontrado em {$table}");
        }

        return $row;
    }

    private function createTicket(array $d): array
    {
        $this->need($d, 'contact_id', 'channel');
        $this->own('contacts', $d['contact_id']);
        $ticket = $this->db()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $d['contact_id'], 'channel' => $d['channel'], 'status' => 'open', 'priority' => $d['priority'] ?? 'medium', 'last_message' => $d['message'] ?? null]);
        if (! empty($d['message'])) {
            $this->db()->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $d['contact_id'], 'content' => $d['message'], 'is_from_contact' => false, 'status' => 'sending']);
        }

        return ['ticket' => $ticket];
    }

    private function updateTicket(array $d): array
    {
        $this->need($d, 'ticket_id');
        $this->own('tickets', $d['ticket_id']);

        return ['ticket' => $this->db()->update('tickets', $d['ticket_id'], array_filter(['status' => $d['status'] ?? null, 'priority' => $d['priority'] ?? null, 'assigned_to' => $d['assigned_to'] ?? null]))];
    }

    private function closeTicket(array $d): array
    {
        $this->need($d, 'ticket_id');
        $this->own('tickets', $d['ticket_id']);

        return ['ticket' => $this->db()->update('tickets', $d['ticket_id'], ['status' => 'closed', 'closed_at' => now()->toIso8601String()])];
    }

    private function assignTicket(array $d): array
    {
        $this->need($d, 'ticket_id', 'agent_id');
        $this->own('tickets', $d['ticket_id']);

        return ['ticket' => $this->db()->update('tickets', $d['ticket_id'], ['assigned_to' => $d['agent_id']])];
    }

    private function getTicket(array $d): array
    {
        $this->need($d, 'ticket_id');
        $ticket = $this->own('tickets', $d['ticket_id']);
        $ticket['contact'] = $ticket['contact_id'] ? $this->db()->find('contacts', $ticket['contact_id']) : null;
        $ticket['messages'] = $this->db()->all('messages', ['ticket_id' => $ticket['id']], ['created_at' => 'asc'], 500);

        return ['ticket' => $ticket];
    }

    private function getTickets(array $d): array
    {
        $where = ['tenant_id' => $this->tenant] + (! empty($d['status']) ? ['status' => $d['status']] : []);
        $limit = min(200, max(1, (int) ($d['limit'] ?? 50)));
        $q = DB::table('tickets')->where($where);
        $count = (clone $q)->count();
        $ids = $q->orderByDesc('created_at')->offset((int) ($d['offset'] ?? 0))->limit($limit)->pluck('id')->all();
        $tickets = $ids ? $this->db()->all('tickets', ['id' => $ids], ['created_at' => 'desc'], null, '*, contact:contacts(id, name, phone, email)') : [];

        return ['tickets' => $tickets, 'count' => $count];
    }

    private function getTicketMessages(array $d): array
    {
        $this->need($d, 'ticket_id');
        $this->own('tickets', $d['ticket_id']);

        return ['messages' => $this->db()->all('messages', ['ticket_id' => $d['ticket_id']], ['created_at' => 'asc'], min(1000, (int) ($d['limit'] ?? 100)))];
    }

    private function transferToQueue(array $d): array
    {
        $this->need($d, 'ticket_id', 'queue_id');
        $this->own('tickets', $d['ticket_id']);
        $this->own('queues', $d['queue_id']);
        $this->db()->update('tickets', $d['ticket_id'], ['queue_id' => $d['queue_id']]);

        return ['message' => 'Ticket transferido para fila'];
    }

    /** Grava a mensagem com status "sending": o servidor envia pelo canal do ticket. */
    private function sendMessage(array $d): array
    {
        $this->need($d, 'ticket_id', 'content');
        $ticket = $this->own('tickets', $d['ticket_id']);
        $message = $this->db()->insert('messages', [
            'ticket_id' => $ticket['id'], 'contact_id' => $ticket['contact_id'], 'content' => $d['content'],
            'sender_id' => $d['sender_id'] ?? null, 'media_url' => $d['media_url'] ?? null, 'media_type' => $d['media_type'] ?? null,
            'is_from_contact' => false, 'status' => 'sending',
        ]);
        $this->db()->update('tickets', $ticket['id'], ['last_message' => mb_substr($d['content'], 0, 500)]);

        return ['message' => $message];
    }

    private function createContact(array $d): array
    {
        $this->need($d, 'name');

        return ['contact' => $this->db()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => $d['name'], 'phone' => $d['phone'] ?? null, 'email' => $d['email'] ?? null, 'tags' => $d['tags'] ?? [], 'metadata' => $d['metadata'] ?? []])];
    }

    private function updateContact(array $d): array
    {
        $this->need($d, 'contact_id');
        $this->own('contacts', $d['contact_id']);
        $patch = array_intersect_key($d, array_flip(['name', 'phone', 'email', 'tags', 'metadata']));

        return ['contact' => $this->db()->update('contacts', $d['contact_id'], $patch)];
    }

    private function getContact(array $d): array
    {
        $where = ['tenant_id' => $this->tenant];
        if (! empty($d['contact_id'])) {
            $where['id'] = $d['contact_id'];
        } elseif (! empty($d['phone'])) {
            $where['phone'] = $d['phone'];
        } elseif (! empty($d['email'])) {
            $where['email'] = $d['email'];
        } else {
            throw new InvalidArgumentException('contact_id, phone ou email obrigatório');
        }

        return ['contact' => $this->db()->first('contacts', $where)];
    }

    private function getContacts(array $d): array
    {
        $q = DB::table('contacts')->where('tenant_id', $this->tenant);
        if (! empty($d['search'])) {
            $s = '%'.$d['search'].'%';
            $q->where(fn ($w) => $w->where('name', 'like', $s)->orWhere('phone', 'like', $s)->orWhere('email', 'like', $s));
        }
        $count = (clone $q)->count();
        $ids = $q->orderBy('name')->offset((int) ($d['offset'] ?? 0))->limit(min(500, (int) ($d['limit'] ?? 100)))->pluck('id')->all();

        return ['contacts' => $ids ? $this->db()->all('contacts', ['id' => $ids], ['name' => 'asc']) : [], 'count' => $count];
    }

    private function addTags(array $d): array
    {
        return $this->tags($d, fn (array $old, array $new) => array_values(array_unique([...$old, ...$new])));
    }

    private function removeTags(array $d): array
    {
        return $this->tags($d, fn (array $old, array $new) => array_values(array_diff($old, $new)));
    }

    private function tags(array $d, callable $merge): array
    {
        $this->need($d, 'contact_id', 'tags');
        if (! is_array($d['tags'])) {
            throw new InvalidArgumentException('tags deve ser uma lista');
        }
        $contact = $this->own('contacts', $d['contact_id']);
        $tags = $merge((array) ($contact['tags'] ?? []), $d['tags']);
        $this->db()->update('contacts', $contact['id'], ['tags' => $tags]);

        return ['tags' => $tags];
    }

    private function createInvoice(array $d): array
    {
        $this->need($d, 'amount');

        return ['invoice' => $this->db()->insert('invoices', [
            'tenant_id' => $this->tenant, 'amount' => (float) $d['amount'], 'currency' => $d['currency'] ?? 'BRL',
            'due_date' => $d['due_date'] ?? now()->addDays(30)->toIso8601String(), 'description' => $d['description'] ?? 'Fatura n8n',
            'status' => 'pending', 'subscription_id' => $d['subscription_id'] ?? null,
        ])];
    }

    private function listInvoices(array $d): array
    {
        return ['invoices' => $this->db()->all('invoices', ['tenant_id' => $this->tenant] + (! empty($d['status']) ? ['status' => $d['status']] : []), ['created_at' => 'desc'], min(200, (int) ($d['limit'] ?? 50)))];
    }

    private function getAgents(array $d): array
    {
        return ['agents' => $this->db()->all('profiles', ['tenant_id' => $this->tenant], [], null, 'id, full_name, avatar_url, current_ticket_count, max_concurrent_tickets')];
    }

    private function getQueues(array $d): array
    {
        return ['queues' => $this->db()->all('queues', ['tenant_id' => $this->tenant])];
    }

    private function webhookTest(array $d): array
    {
        return ['message' => 'n8n conectado com sucesso!', 'timestamp' => now()->toIso8601String()];
    }

    private function log(string $event, bool $ok, ?string $error = null): void
    {
        DB::table('webhook_logs')->insert([
            'id' => Schema::newId(),
            'gateway' => 'n8n',
            'event_type' => mb_substr($event, 0, 100),
            'event_id' => $this->tenant ?? null,
            'payload' => json_encode(['tenant_id' => $this->tenant ?? null, 'event' => $event]),
            'status' => $ok ? 'processed' : 'failed',
            'error_message' => $error ? mb_substr($error, 0, 500) : null,
            'retry_count' => 0,
            'processed_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);
    }
}
