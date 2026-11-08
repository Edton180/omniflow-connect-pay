<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\Channels\MetaCosts;
use App\Services\Channels\WabaFlows;
use Illuminate\Http\Request;

/**
 * WhatsApp Flows: waba-flows {action}
 *  channels   tenant_id                          números do WhatsApp oficial
 *  list       tenant_id, channel_id?             Flows guardados (com total de respostas)
 *  get        id                                 um Flow com definição e JSON gerado
 *  preview    definition                         Flow JSON gerado (sem enviar à Meta)
 *  save       channel_id, id?, name, categories, definition, cta, body   cria ou atualiza na Meta
 *  sync | publish | deprecate | delete | duplicate   id
 *  import     channel_id                         traz os Flows criados no Gerenciador do WhatsApp
 *  responses  id                                 respostas dos clientes
 *  export     id                                 respostas em CSV
 *  send       id, ticket_id, message?            envia o Flow na conversa
 *  template   id, template_name?, category?, body?, button?   cria o modelo com botão do Flow (disparos)
 */
class WabaFlowsFunction extends ServerFunction
{
    private const ADMIN = ['save', 'publish', 'deprecate', 'delete', 'duplicate', 'import', 'template'];

    public function __construct(private readonly WabaFlows $flows) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $action = (string) $request->input('action', 'list');

        if ($action === 'preview') {
            return ['success' => true, 'flow_json' => WabaFlows::toFlowJson((array) $request->input('definition', []))];
        }
        if (in_array($action, ['channels', 'list'], true) && ! $request->filled('id')) {
            $tenant = (string) $request->input('tenant_id', '');
            if (! $viewer->canAccessTenant($tenant)) {
                $this->fail('Empresa não encontrada.', 404);
            }

            return $action === 'channels'
                ? ['success' => true, 'channels' => MetaCosts::channels($tenant)]
                : ['success' => true, 'flows' => WabaFlows::list($tenant, $request->input('channel_id') ?: null)];
        }

        $flow = $request->filled('id') ? WabaFlows::find((string) $request->input('id')) : null;
        $channelId = $flow['channel_id'] ?? (string) $request->input('channel_id', '');
        $channel = Store::system()->find('channels', $channelId);
        if (! $channel || ! $viewer->canAccessTenant($channel['tenant_id']) || ($request->filled('id') && ! $flow)) {
            $this->fail('Flow ou canal não encontrado.', 404);
        }
        if (! MetaCosts::isWaba($channel)) {
            $this->fail('WhatsApp Flows existe só no WhatsApp oficial (API da Meta).');
        }
        if (in_array($action, self::ADMIN, true)) {
            $this->requireAdmin($viewer, $channel['tenant_id']);
        }

        try {
            return match ($action) {
                'get' => ['success' => true, 'flow' => $flow],
                'save' => ['success' => true, 'flow' => $this->flows->save($channel, $flow['id'] ?? null, $request->only(['name', 'categories', 'definition', 'cta', 'body']))],
                'sync' => ['success' => true, 'flow' => $this->flows->sync($channel, $flow['id'])],
                'publish', 'deprecate', 'delete' => ['success' => true, 'flow' => $this->flows->action($channel, $flow['id'], $action)],
                'duplicate' => ['success' => true, 'flow' => $this->flows->duplicate($channel, $flow['id'])],
                'template' => ['success' => true, 'template' => $this->flows->createTemplate($channel, $flow['id'] ?? '', $request->only(['template_name', 'category', 'language', 'body', 'button']))],
                'import' => ['success' => true, 'imported' => $this->flows->import($channel)],
                'responses' => ['success' => true, 'responses' => WabaFlows::responses($flow['id'])],
                'export' => ['success' => true, 'filename' => 'respostas-'.WabaFlows::fieldName($flow['name']).'.csv', 'csv' => WabaFlows::csv($flow)],
                'send' => $this->send($request, $viewer, $flow, $channel),
                default => $this->fail('Ação inválida.'),
            };
        } catch (ChannelException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Grava a mensagem na conversa; o envio sai pela fila, como as outras mensagens. */
    private function send(Request $request, Viewer $viewer, ?array $flow, array $channel): array
    {
        $db = Store::as($viewer);
        $ticket = $db->find('tickets', (string) $request->input('ticket_id', ''));
        if (! $flow || ! $ticket || $ticket['tenant_id'] !== $channel['tenant_id']) {
            $this->fail('Atendimento não encontrado.', 404);
        }
        if (($ticket['channel_id'] ?? null) && $ticket['channel_id'] !== $channel['id']) {
            $this->fail('Este Flow é de outro número do WhatsApp. Escolha um Flow do número deste atendimento.');
        }
        $rich = WabaFlows::richPayload($flow, trim((string) $request->input('message', '')) ?: null);
        $message = $db->insert('messages', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $ticket['contact_id'],
            'sender_id' => $viewer->id,
            'content' => $rich['message'],
            'is_from_contact' => false,
            'status' => 'sending',
            'payload' => ['rich' => $rich, 'flow_name' => $flow['name']],
        ]);
        $db->update('tickets', $ticket['id'], ['last_message' => '[Flow] '.$flow['name']]);

        return ['success' => true, 'message_id' => $message['id']];
    }
}
