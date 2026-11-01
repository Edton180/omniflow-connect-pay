<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Broadcast;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\Drivers\EmailDriver;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Throwable;

/**
 * Disparos em massa feitos pelo servidor: a campanha é gravada com os destinatários e a tarefa
 * agendada (broadcasts:run, a cada minuto) envia respeitando o intervalo, mesmo com o navegador
 * fechado. Campanhas agendadas começam sozinhas no horário marcado.
 */
class BroadcastService
{
    public const MAX_RECIPIENTS = 50000;

    public const INTERVALS = [3, 5, 10, 20, 30, 60];

    public function __construct(private readonly ChannelManager $channels) {}

    /**
     * Cria a campanha e a fila de destinatários.
     *
     * @param  array{tenant_id: string, channel_id: string, name?: ?string, message?: ?string, media_url?: ?string,
     *               media_type?: ?string, scheduled_at?: ?string, interval_seconds?: int, contact_ids: list<string>}  $data
     */
    public function create(Viewer $viewer, array $data): array
    {
        $tenant = (string) ($data['tenant_id'] ?? '');
        if (! $viewer->canAccessTenant($tenant)) {
            throw new InvalidArgumentException('Empresa não encontrada.');
        }
        $channel = Store::system()->find('channels', (string) ($data['channel_id'] ?? ''));
        if (! $channel || $channel['tenant_id'] !== $tenant) {
            throw new InvalidArgumentException('Canal não encontrado.');
        }
        if (! ChannelManager::supports($channel['type'])) {
            throw new InvalidArgumentException("O canal do tipo {$channel['type']} não envia disparos.");
        }
        $message = trim((string) ($data['message'] ?? ''));
        $media = $data['media_url'] ?? null;
        if ($message === '' && ! $media) {
            throw new InvalidArgumentException('Escreva a mensagem ou anexe um arquivo.');
        }

        $ids = array_values(array_unique(array_filter(array_map('strval', (array) ($data['contact_ids'] ?? [])))));
        if ($ids === []) {
            throw new InvalidArgumentException('Selecione pelo menos um contato.');
        }
        if (count($ids) > self::MAX_RECIPIENTS) {
            throw new InvalidArgumentException('Limite de '.self::MAX_RECIPIENTS.' contatos por campanha.');
        }
        // Só contatos da própria empresa
        $valid = [];
        foreach (array_chunk($ids, 1000) as $chunk) {
            $valid = array_merge($valid, DB::table('contacts')->where('tenant_id', $tenant)->whereIn('id', $chunk)->pluck('id')->all());
        }
        if ($valid === []) {
            throw new InvalidArgumentException('Nenhum dos contatos pertence a esta empresa.');
        }

        $when = ! empty($data['scheduled_at']) ? Carbon::parse((string) $data['scheduled_at']) : null;
        $scheduled = $when !== null && $when->isFuture();
        $interval = (int) ($data['interval_seconds'] ?? 5);
        $interval = max(1, min(300, $interval));
        $now = now();

        $id = (string) Str::uuid();
        DB::transaction(function () use ($id, $tenant, $channel, $data, $message, $media, $valid, $scheduled, $when, $interval, $viewer, $now) {
            DB::table('broadcast_campaigns')->insert([
                'id' => $id,
                'tenant_id' => $tenant,
                'channel_id' => $channel['id'],
                'name' => trim((string) ($data['name'] ?? '')) ?: 'Campanha '.$now->format('d/m H:i'),
                'message' => $message,
                'media_url' => $media,
                'media_type' => $media ? ($data['media_type'] ?? 'document') : null,
                'status' => $scheduled ? 'scheduled' : 'running',
                'interval_seconds' => $interval,
                'scheduled_at' => $scheduled ? $when : null,
                'started_at' => $scheduled ? null : $now,
                'total_contacts' => count($valid),
                'sent_count' => 0,
                'failed_count' => 0,
                'created_by' => $viewer->id,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            foreach (array_chunk($valid, 500) as $chunk) {
                DB::table('broadcast_recipients')->insert(array_map(fn ($contact) => [
                    'id' => (string) Str::uuid(),
                    'campaign_id' => $id,
                    'contact_id' => $contact,
                    'status' => 'pending',
                    'created_at' => $now,
                ], $chunk));
            }
        });

        return $this->campaign($id);
    }

    public function campaign(string $id): array
    {
        $row = (array) DB::table('broadcast_campaigns')->where('id', $id)->first();
        if (! $row) {
            throw new InvalidArgumentException('Campanha não encontrada.');
        }
        $row['pending_count'] = DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->count();

        return $row;
    }

    /** Pausar, continuar ou cancelar. */
    public function setStatus(string $id, string $action): array
    {
        $c = $this->campaign($id);
        $now = now();
        switch ($action) {
            case 'pause':
                if (! in_array($c['status'], ['running', 'scheduled'], true)) {
                    throw new InvalidArgumentException('Só dá para pausar uma campanha em envio ou agendada.');
                }
                DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'paused', 'updated_at' => $now]);
                break;
            case 'resume':
                if ($c['status'] !== 'paused') {
                    throw new InvalidArgumentException('A campanha não está pausada.');
                }
                $future = $c['scheduled_at'] && Carbon::parse($c['scheduled_at'])->isFuture() && ! $c['started_at'];
                DB::table('broadcast_campaigns')->where('id', $id)->update([
                    'status' => $future ? 'scheduled' : 'running',
                    'started_at' => $c['started_at'] ?? ($future ? null : $now),
                    'updated_at' => $now,
                ]);
                break;
            case 'cancel':
                if (in_array($c['status'], ['completed', 'cancelled'], true)) {
                    throw new InvalidArgumentException('A campanha já terminou.');
                }
                DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->update(['status' => 'cancelled']);
                DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'cancelled', 'completed_at' => $now, 'updated_at' => $now]);
                break;
            default:
                throw new InvalidArgumentException('Ação inválida.');
        }

        return $this->campaign($id);
    }

    /**
     * Envia o que estiver na fila por até $seconds segundos. Retorna quantas mensagens saíram.
     */
    public function run(int $seconds = 50, ?callable $log = null): int
    {
        $deadline = microtime(true) + $seconds;
        $now = now();

        // Agendadas cujo horário chegou
        DB::table('broadcast_campaigns')->where('status', 'scheduled')->where('scheduled_at', '<=', $now)
            ->update(['status' => 'running', 'started_at' => $now, 'updated_at' => $now]);

        $sent = 0;
        $campaigns = DB::table('broadcast_campaigns')->where('status', 'running')->orderBy('started_at')->pluck('id');
        foreach ($campaigns as $id) {
            $sent += $this->runCampaign((string) $id, $deadline, $log);
            if (microtime(true) >= $deadline) {
                break;
            }
        }

        return $sent;
    }

    private function runCampaign(string $id, float $deadline, ?callable $log): int
    {
        $campaign = (array) DB::table('broadcast_campaigns')->where('id', $id)->first();
        $channel = Store::system()->find('channels', $campaign['channel_id']);
        if (! $channel || ! ChannelManager::supports($channel['type'] ?? null)) {
            $this->finish($id, 'failed', 'O canal da campanha foi excluído ou não envia mensagens.');

            return 0;
        }
        $driver = $this->channels->driver($channel['type']);
        $interval = max(1, (int) ($campaign['interval_seconds'] ?? 5));
        $sent = 0;

        while (microtime(true) < $deadline) {
            // O usuário pode ter pausado ou cancelado no meio
            if (DB::table('broadcast_campaigns')->where('id', $id)->value('status') !== 'running') {
                return $sent;
            }
            $recipient = DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->orderBy('created_at')->orderBy('id')->first();
            if (! $recipient) {
                $this->finish($id, 'completed');

                return $sent;
            }
            // Reserva o destinatário antes de enviar: nunca manda duas vezes
            if (DB::table('broadcast_recipients')->where('id', $recipient->id)->where('status', 'pending')->update(['status' => 'sending']) === 0) {
                continue;
            }

            $contact = Store::system()->find('contacts', $recipient->contact_id);
            try {
                if (! $contact) {
                    throw new InvalidArgumentException('Contato excluído.');
                }
                $external = $this->send($driver, $channel, $contact, $campaign);
                DB::table('broadcast_recipients')->where('id', $recipient->id)->update([
                    'status' => 'sent', 'sent_at' => now(), 'waba_message_id' => $external, 'error_message' => null,
                ]);
                DB::table('broadcast_campaigns')->where('id', $id)->increment('sent_count', 1, ['updated_at' => now()]);
                $sent++;
            } catch (Throwable $e) {
                $error = mb_substr($e->getMessage(), 0, 500);
                DB::table('broadcast_recipients')->where('id', $recipient->id)->update(['status' => 'failed', 'error_message' => $error]);
                DB::table('broadcast_campaigns')->where('id', $id)->increment('failed_count', 1, ['last_error' => $error, 'updated_at' => now()]);
                if ($log) {
                    $log("Falha para {$recipient->contact_id}: {$error}");
                }
            }

            // Intervalo com variação de até 30% (envio mais natural, menos risco de bloqueio)
            $wait = $interval * (1 + mt_rand(-30, 30) / 100);
            if (microtime(true) + $wait >= $deadline) {
                return $sent;
            }
            usleep((int) ($wait * 1_000_000));
        }

        return $sent;
    }

    private function send(object $driver, array $channel, array $contact, array $campaign): ?string
    {
        $text = self::personalize((string) ($campaign['message'] ?? ''), $contact);
        $media = $campaign['media_url'] ?? null;

        if ($driver instanceof EmailDriver) {
            return $driver->sendEmail($channel, $contact, $text, (string) $campaign['name'], $media ? [[$media, null]] : []);
        }
        if ($media) {
            return $driver->sendMedia($channel, $contact, $media, ChannelManager::mediaKind($campaign['media_type'] ?? null), $text !== '' ? $text : null, null);
        }

        return $driver->sendText($channel, $contact, $text);
    }

    /** {{nome}}, {{primeiro_nome}}, {{telefone}} e {{email}}. */
    public static function personalize(string $text, array $contact): string
    {
        $name = trim((string) ($contact['name'] ?? ''));

        return strtr($text, [
            '{{nome}}' => $name,
            '{{primeiro_nome}}' => $name === '' ? '' : explode(' ', $name)[0],
            '{{telefone}}' => (string) ($contact['phone'] ?? ''),
            '{{email}}' => (string) ($contact['email'] ?? ''),
        ]);
    }

    private function finish(string $id, string $status, ?string $error = null): void
    {
        $values = ['status' => $status, 'completed_at' => now(), 'updated_at' => now()];
        if ($error !== null) {
            $values['last_error'] = $error;
        }
        DB::table('broadcast_campaigns')->where('id', $id)->update($values);
    }

    /**
     * Destinatários presos em "sending" (o processo caiu no meio do envio) viram falha: a mensagem
     * pode ter saído, então não é reenviada para não duplicar.
     */
    public function recover(): int
    {
        $stuck = DB::table('broadcast_recipients')->where('status', 'sending')->get(['id', 'campaign_id']);
        foreach ($stuck as $r) {
            DB::table('broadcast_recipients')->where('id', $r->id)->update(['status' => 'failed', 'error_message' => 'Envio interrompido; confira se a mensagem chegou.']);
            DB::table('broadcast_campaigns')->where('id', $r->campaign_id)->increment('failed_count');
        }

        return $stuck->count();
    }
}
