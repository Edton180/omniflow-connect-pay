<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\EvolutionGo;

use App\Data\Store;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Provisionamento zero-touch: confere se a Evolution Go do servidor está no ar e
 * licenciada, cria o canal padrão na empresa principal, cria a instância e
 * registra o webhook. Roda na instalação, a cada 5 minutos pela rotina agendada
 * (até concluir) e pelo botão "Provisionar agora" no painel do super admin.
 *
 * Idempotente: rodar de novo não duplica canal nem instância.
 */
class EvolutionGoProvisioner
{
    public const SETTING_KEY = 'evolution_go';

    public function __construct(protected readonly EvolutionGoService $service) {}

    /**
     * @return array{status: string, message: string, channel_id?: string, connection_state?: string}
     *                                                                                                status: disabled | offline | license_required | no_tenant | provisioned | connected | error
     */
    public function run(): array
    {
        $result = $this->attempt();
        $this->remember($result);

        return $result;
    }

    /** Estado salvo da última execução (para o painel). */
    public static function lastResult(): ?array
    {
        $value = DB::table('system_settings')->where('key', static::SETTING_KEY)->value('value');

        return $value ? json_decode((string) $value, true) : null;
    }

    private function attempt(): array
    {
        $svc = $this->service;
        if (! config($svc::CONFIG.'.enabled')) {
            return ['status' => 'disabled', 'message' => $svc::LABEL.' desligada ('.$svc::ENV.'_ENABLED=false).'];
        }
        if (config($svc::CONFIG.'.api_key') === '') {
            return ['status' => 'error', 'message' => $svc::ENV.'_API_KEY vazio no .env.'];
        }
        $client = EvolutionGoClient::fromConfig($svc::CONFIG);
        if (! $client->isOnline()) {
            return ['status' => 'offline', 'message' => 'A '.$svc::LABEL.' não respondeu em '.config($svc::CONFIG.'.url').'/server/ok.'];
        }
        if (! $client->licenseIsActive()) {
            return ['status' => 'license_required', 'message' => $svc::LABEL.' no ar, aguardando ativação da licença da Evolution Go.'];
        }

        $tenantId = config($this->service::CONFIG.'.provision.tenant_id')
            ?: DB::table('tenants')->orderBy('created_at')->value('id');
        if (! $tenantId) {
            return ['status' => 'no_tenant', 'message' => 'Nenhuma empresa cadastrada ainda. O canal padrão será criado assim que a primeira empresa existir.'];
        }

        try {
            $channel = $this->defaultChannel($tenantId);
            $channel = $this->service->connect($channel);
            $synced = $this->resyncWebhooks($channel['id']);
            $state = $channel['config']['connection_state'] ?? 'close';

            return [
                'status' => $state === 'open' ? 'connected' : 'provisioned',
                'message' => $state === 'open'
                    ? 'Canal padrão conectado ao WhatsApp.'
                    : 'Canal padrão pronto. Leia o QR Code em Canais para conectar o número.',
                'channel_id' => $channel['id'],
                'instance' => $channel['config']['instance_name'] ?? null,
                'connection_state' => $state,
                'webhooks_resynced' => $synced,
            ];
        } catch (EvolutionGoException $e) {
            return ['status' => $e->isLicenseRequired() ? 'license_required' : 'error', 'message' => $e->friendly()];
        } catch (Throwable $e) {
            report($e);

            return ['status' => 'error', 'message' => $e->getMessage()];
        }
    }

    private function defaultChannel(string $tenantId): array
    {
        $db = Store::system();
        $instance = (string) config($this->service::CONFIG.'.provision.instance');
        $channel = $db->first('channels', ['type' => $this->service::TYPE, 'config->>provisioned' => 'true'])
            ?? $db->first('channels', ['type' => $this->service::TYPE, 'config->>instance_name' => $instance]);
        if ($channel) {
            return $channel;
        }

        return $db->insert('channels', [
            'tenant_id' => $tenantId,
            'name' => (string) config($this->service::CONFIG.'.provision.channel_name'),
            'type' => $this->service::TYPE,
            'status' => 'pending',
            'is_default' => ! $db->exists('channels', ['tenant_id' => $tenantId, 'is_default' => true]),
            'config' => [
                'server' => 'local',
                'instance_name' => $instance,
                'provisioned' => true,
            ],
        ]);
    }

    /** Reaplica o webhook dos canais locais quando o endereço do OmniFlow mudou. */
    private function resyncWebhooks(string $skipId): int
    {
        $count = 0;
        $base = config($this->service::CONFIG.'.webhook_base_url') ?: rtrim((string) config('app.url'), '/');
        foreach (Store::system()->all('channels', ['type' => $this->service::TYPE]) as $channel) {
            if ($channel['id'] === $skipId || ($channel['config']['server'] ?? 'local') !== 'local' || empty($channel['config']['instance_id'])) {
                continue;
            }
            if (($channel['config']['webhook_base'] ?? null) === $base) {
                continue;
            }
            try {
                $channel = $this->service->syncWebhook($channel);
                $this->service->mergeConfig($channel, ['webhook_base' => $base]);
                $count++;
            } catch (Throwable $e) {
                report($e);
            }
        }

        return $count;
    }

    private function remember(array $result): void
    {
        $value = json_encode($result + ['ran_at' => now()->toIso8601String()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $exists = DB::table('system_settings')->where('key', static::SETTING_KEY)->exists();
        if ($exists) {
            DB::table('system_settings')->where('key', static::SETTING_KEY)->update(['value' => $value, 'updated_at' => $now]);
        } else {
            DB::table('system_settings')->insert([
                'id' => \App\Data\Schema::newId(),
                'key' => static::SETTING_KEY,
                'value' => $value,
                'description' => 'Estado do provisionamento automático da '.$this->service::LABEL,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }
}
