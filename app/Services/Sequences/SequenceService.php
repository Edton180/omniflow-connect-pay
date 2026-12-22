<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sequences;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Broadcast\BroadcastService;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\MetaCosts;
use App\Services\Flows\FlowRunner;
use App\Services\Outbound\OutboundService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Throwable;

/**
 * Sequências: cada contato inscrito recebe as etapas em ordem. A primeira sai depois do intervalo dela
 * (contado da inscrição) e cada uma das outras depois do intervalo dela (contado da anterior). Fora da
 * janela de horário ou dos dias marcados, a etapa espera o próximo horário permitido.
 */
class SequenceService
{
    public const MAX_ENROLL = 5000;

    public function __construct(private readonly OutboundService $outbound, private readonly FlowRunner $flows) {}

    /**
     * Inscreve os contatos. Quem já está ativo continua onde está; quem terminou, respondeu ou foi
     * tirado volta para o começo.
     *
     * @return int quantos foram inscritos (novos ou reiniciados)
     */
    public function enroll(string $sequenceId, array $contactIds, string $source = 'manual'): int
    {
        $seq = DB::table('sequences')->where('id', $sequenceId)->first();
        if (! $seq) {
            throw new InvalidArgumentException('Sequência não encontrada.');
        }
        $first = DB::table('sequence_steps')->where('sequence_id', $sequenceId)->orderBy('position')->first();
        if (! $first) {
            throw new InvalidArgumentException('A sequência não tem etapas.');
        }
        $ids = DB::table('contacts')->where('tenant_id', $seq->tenant_id)->whereIn('id', array_slice(array_values(array_unique($contactIds)), 0, self::MAX_ENROLL))->pluck('id');
        $nextAt = $this->window((array) $seq, CarbonImmutable::now()->addMinutes((int) $first->delay_minutes));
        $done = 0;
        foreach ($ids as $contactId) {
            $row = DB::table('sequence_enrollments')->where('sequence_id', $sequenceId)->where('contact_id', $contactId)->first();
            if ($row && $row->status === 'active') {
                continue;
            }
            $values = ['step' => 0, 'next_at' => $nextAt->utc()->format('Y-m-d H:i:s'), 'status' => 'active', 'last_error' => null, 'source' => $source, 'updated_at' => now()];
            if ($row) {
                DB::table('sequence_enrollments')->where('id', $row->id)->update($values);
            } else {
                DB::table('sequence_enrollments')->insert($values + ['id' => Schema::newId(), 'tenant_id' => $seq->tenant_id, 'sequence_id' => $sequenceId, 'contact_id' => $contactId, 'created_at' => now()]);
            }
            $done++;
        }

        return $done;
    }

    /** Envia as etapas que chegaram na hora. */
    public function run(int $limit = 200): int
    {
        $now = now()->utc()->format('Y-m-d H:i:s');
        $sent = 0;
        foreach (DB::table('sequence_enrollments')->where('status', 'active')->where('next_at', '<=', $now)->orderBy('next_at')->limit($limit)->get() as $row) {
            // Reserva: duas rodadas ao mesmo tempo não mandam a mesma etapa duas vezes
            if (! DB::table('sequence_enrollments')->where('id', $row->id)->where('status', 'active')->where('next_at', $row->next_at)->update(['next_at' => null, 'updated_at' => now()])) {
                continue;
            }
            try {
                $sent += $this->step($row) ? 1 : 0;
            } catch (Throwable $e) {
                DB::table('sequence_enrollments')->where('id', $row->id)->update(['status' => 'failed', 'last_error' => mb_substr($e->getMessage(), 0, 500), 'updated_at' => now()]);
            }
        }

        return $sent;
    }

    /** O contato respondeu: sai das sequências marcadas para parar na resposta. */
    public static function replied(string $contactId): void
    {
        DB::table('sequence_enrollments')->where('contact_id', $contactId)->where('status', 'active')
            ->whereIn('sequence_id', DB::table('sequences')->where('exit_on_reply', true)->select('id'))
            ->update(['status' => 'replied', 'next_at' => null, 'updated_at' => now()]);
    }

    /** Contagem por situação e envios por etapa. */
    public function stats(string $sequenceId): array
    {
        $byStatus = DB::table('sequence_enrollments')->where('sequence_id', $sequenceId)->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');

        return [
            'enrollments' => array_map('intval', $byStatus->all()),
            'steps' => DB::table('sequence_steps')->where('sequence_id', $sequenceId)->orderBy('position')->get(['id', 'position', 'sent_count'])->map(fn ($s) => (array) $s)->all(),
        ];
    }

    private function step(object $row): bool
    {
        $seq = DB::table('sequences')->where('id', $row->sequence_id)->first();
        if (! $seq || ! $seq->is_active) {
            // Sequência pausada: a etapa fica esperando, sem perder a vez
            DB::table('sequence_enrollments')->where('id', $row->id)->update(['next_at' => now()->addMinutes(15)->utc()->format('Y-m-d H:i:s'), 'updated_at' => now()]);

            return false;
        }
        $allowed = $this->window((array) $seq, CarbonImmutable::now());
        if ($allowed->greaterThan(CarbonImmutable::now()->addMinute())) {
            DB::table('sequence_enrollments')->where('id', $row->id)->update(['next_at' => $allowed->utc()->format('Y-m-d H:i:s'), 'updated_at' => now()]);

            return false;
        }
        $steps = DB::table('sequence_steps')->where('sequence_id', $seq->id)->orderBy('position')->get()->values();
        $step = $steps[(int) $row->step] ?? null;
        if (! $step) {
            DB::table('sequence_enrollments')->where('id', $row->id)->update(['status' => 'finished', 'updated_at' => now()]);

            return false;
        }
        $db = Store::system();
        $channel = $seq->channel_id ? $db->find('channels', (string) $seq->channel_id) : null;
        $contact = $db->find('contacts', (string) $row->contact_id);
        if (! $channel || ! $contact || $channel['tenant_id'] !== $seq->tenant_id || $contact['tenant_id'] !== $seq->tenant_id) {
            throw new InvalidArgumentException('Canal da sequência ou contato não encontrado.');
        }
        // WhatsApp oficial: fora da janela de 24 h só sai modelo aprovado; sem modelo, falha aqui (antes de contar)
        $closed = MetaCosts::isWaba($channel) && ! MetaCosts::inWindow((string) $contact['id']);
        if ($closed && $step->template_name) {
            $this->template($channel, $contact, $step);
        } elseif ($closed) {
            throw new InvalidArgumentException('Fora da janela de 24 h do WhatsApp oficial: escolha um modelo aprovado nesta etapa.');
        } elseif ($step->flow_id) {
            $this->flows->start((string) $step->flow_id, $channel, $this->outbound->ticket($channel, $contact), $contact);
        } else {
            $this->outbound->send($channel, $contact, BroadcastService::personalize((string) $step->message, $contact));
        }
        DB::table('sequence_steps')->where('id', $step->id)->increment('sent_count');

        $next = (int) $row->step + 1;
        if (! isset($steps[$next]) && $seq->on_finish === 'restart') {
            $next = 0;
        }
        if (isset($steps[$next])) {
            // Recomeçar: no mínimo um dia até a primeira etapa de novo, para não virar envio sem parar
            $delay = (int) $steps[$next]->delay_minutes;
            $at = $this->window((array) $seq, CarbonImmutable::now()->addMinutes($next === 0 ? max($delay, 1440) : $delay));
            DB::table('sequence_enrollments')->where('id', $row->id)->where('status', 'active')
                ->update(['step' => $next, 'next_at' => $at->utc()->format('Y-m-d H:i:s'), 'last_error' => null, 'updated_at' => now()]);
        } else {
            DB::table('sequence_enrollments')->where('id', $row->id)->where('status', 'active')->update(['step' => $next, 'status' => 'finished', 'updated_at' => now()]);
        }

        return true;
    }

    /** Modelo aprovado na conversa do contato; variáveis aceitam {{nome}}, {{primeiro_nome}}... */
    private function template(array $channel, array $contact, object $step): void
    {
        // shortcut: só variáveis do corpo; modelo com mídia ou variável no cabeçalho não entra na lista da tela
        $params = [];
        foreach ((array) json_decode((string) ($step->template_params ?? '[]'), true) as $key => $value) {
            $params[] = ['type' => 'text', 'text' => BroadcastService::personalize((string) $value, $contact) ?: '-'] + (ctype_digit((string) $key) ? [] : ['parameter_name' => (string) $key]);
        }
        $ticket = $this->outbound->ticket($channel, $contact, null, '[Template] '.$step->template_name);
        $message = Store::system()->insert('messages', [
            'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'is_from_contact' => false, 'status' => 'sending',
            'content' => '[Template '.$step->template_name.']',
            'payload' => ['rich' => ['type' => 'template', 'templateName' => $step->template_name, 'languageCode' => $step->template_language ?: 'pt_BR',
                'components' => $params ? [['type' => 'body', 'parameters' => $params]] : []]],
        ]);
        ChannelManager::queue($message['id']);
    }

    /** Primeiro momento a partir de $at dentro da janela de horário e dos dias da sequência. */
    public function window(array $seq, CarbonImmutable $at): CarbonImmutable
    {
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $days = is_string($seq['days'] ?? null) ? json_decode($seq['days'], true) : ($seq['days'] ?? null);
        $days = is_array($days) && $days ? array_map('intval', $days) : [0, 1, 2, 3, 4, 5, 6];
        [$sh, $sm] = array_map('intval', explode(':', (string) ($seq['window_start'] ?? '00:00')) + [1 => 0]);
        [$eh, $em] = array_map('intval', explode(':', (string) ($seq['window_end'] ?? '23:59')) + [1 => 0]);
        $local = $at->setTimezone($tz);
        for ($i = 0; $i < 8; $i++) {
            $day = $local->addDays($i)->startOfDay();
            if (! in_array($day->dayOfWeek, $days, true)) {
                continue;
            }
            $open = $day->setTime($sh, $sm);
            $close = $day->setTime($eh, $em);
            $candidate = $i === 0 ? $local->max($open) : $open;
            if ($candidate->lessThanOrEqualTo($close)) {
                return $candidate;
            }
        }

        return $local;
    }
}
