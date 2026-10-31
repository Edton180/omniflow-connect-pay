<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\Channels\Drivers\TwilioDriver;
use App\Services\Channels\Drivers\WabaDriver;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Modelos de mensagem aprovados.
 *  manage-waba-templates   {action: list|create|delete, channelId, templateData}
 *  manage-twilio-templates {action: list|create|delete, channelId, templateData}
 *
 * "list" sincroniza a tabela waba_templates com o provedor.
 */
class ManageTemplates extends ServerFunction
{
    public function __construct(private readonly WabaDriver $waba, private readonly TwilioDriver $twilio) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $channel = Store::system()->find('channels', (string) ($request->input('channelId') ?? $request->input('channel_id')));
        if (! $channel || ! $viewer->canAccessTenant($channel['tenant_id'])) {
            $this->fail('Canal não encontrado.', 404);
        }
        $twilio = $request->route('name') === 'manage-twilio-templates';
        $action = (string) $request->input('action', 'list');
        $data = (array) $request->input('templateData', []);
        if ($action !== 'list') {
            $this->requireAdmin($viewer, $channel['tenant_id']);
        }

        try {
            return $twilio ? $this->twilio($channel, $action, $data) : $this->waba($channel, $action, $data);
        } catch (ChannelException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function waba(array $channel, string $action, array $data): array
    {
        switch ($action) {
            case 'list':
                $items = $this->waba->listTemplates($channel);
                foreach ($items as $t) {
                    $this->save($channel, $t['id'] ?? null, $t['name'], $t['language'] ?? 'pt_BR', $t['category'] ?? null, $t['status'] ?? null, $t['components'] ?? [], $t['rejected_reason'] ?? null);
                }

                return ['success' => true, 'count' => count($items), 'templates' => $items];
            case 'create':
                if (empty($data['name']) || empty($data['components'])) {
                    $this->fail('Informe o nome e o conteúdo do modelo.');
                }
                $res = $this->waba->createTemplate($channel, [
                    'name' => $data['name'],
                    'category' => strtoupper((string) ($data['category'] ?? 'UTILITY')),
                    'language' => $data['language'] ?? 'pt_BR',
                    'components' => $data['components'],
                ]);
                $this->save($channel, $res['id'] ?? null, $data['name'], $data['language'] ?? 'pt_BR', $res['category'] ?? $data['category'] ?? null, $res['status'] ?? 'PENDING', $data['components']);

                return ['success' => true, 'template' => $res];
            case 'delete':
                $this->waba->deleteTemplate($channel, (string) ($data['name'] ?? ''));
                DB::table('waba_templates')->where('channel_id', $channel['id'])->where('template_name', $data['name'] ?? '')->delete();

                return ['success' => true];
        }
        $this->fail('Ação inválida.');
    }

    private function twilio(array $channel, string $action, array $data): array
    {
        switch ($action) {
            case 'list':
                $items = $this->twilio->listTemplates($channel);
                foreach ($items as $t) {
                    $this->save($channel, $t['sid'] ?? null, $t['friendly_name'] ?? $t['sid'], $t['language'] ?? 'pt_BR', null, 'APPROVED', $t['types'] ?? []);
                }

                return ['success' => true, 'count' => count($items), 'templates' => $items];
            case 'create':
                $res = $this->twilio->createTemplate($channel, $data);
                $this->save($channel, $res['sid'] ?? null, $res['friendly_name'] ?? ($data['friendly_name'] ?? 'modelo'), $res['language'] ?? 'pt_BR', null, 'PENDING', $res['types'] ?? []);

                return ['success' => true, 'template' => $res];
            case 'delete':
                $sid = (string) ($data['sid'] ?? $data['template_id'] ?? '');
                $this->twilio->deleteTemplate($channel, $sid);
                DB::table('waba_templates')->where('channel_id', $channel['id'])->where('template_id', $sid)->delete();

                return ['success' => true];
        }
        $this->fail('Ação inválida.');
    }

    private function save(array $channel, ?string $id, string $name, string $language, ?string $category, ?string $status, array $components, ?string $rejected = null): void
    {
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $values = [
            'tenant_id' => $channel['tenant_id'],
            'template_id' => $id,
            'category' => $category,
            'status' => $status,
            'components' => json_encode($components, JSON_UNESCAPED_UNICODE),
            'rejected_reason' => $rejected,
            'last_synced_at' => $now,
            'updated_at' => $now,
        ];
        $key = ['channel_id' => $channel['id'], 'template_name' => $name, 'language' => $language];
        if (DB::table('waba_templates')->where($key)->exists()) {
            DB::table('waba_templates')->where($key)->update($values);
        } else {
            DB::table('waba_templates')->insert($key + $values + ['id' => Schema::newId(), 'created_at' => $now]);
        }
    }
}
