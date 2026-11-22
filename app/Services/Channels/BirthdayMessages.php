<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use App\Services\Outbound\OutboundService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Parabéns no aniversário do contato (Canais › Configurar › Atendimento › birthday_message).
 *
 * Roda de hora em hora durante o dia (9h às 20h): cada rodada continua de onde a anterior parou
 * e tenta de novo os envios que falharam. Cada contato recebe no máximo uma mensagem por ano,
 * pelo canal em que já conversou com a empresa. Contatos que pediram para sair da divulgação não recebem.
 * Marcas: {nome}, {primeiro_nome}, {idade}.
 */
class BirthdayMessages
{
    /** Tentativas por ano quando o envio falha. */
    public const MAX_ATTEMPTS = 3;

    public function __construct(private OutboundService $outbound) {}

    /** Envia os parabéns do dia. Devolve quantos foram enviados. */
    public function sendToday(int $limit = 500): int
    {
        $today = now()->setTimezone((string) config('app.business_timezone', 'America/Sao_Paulo'));
        $year = (int) $today->format('Y');
        $sent = 0;
        $channels = DB::table('channels')->whereNotNull('chatbot_config')->get(['id', 'tenant_id', 'type', 'chatbot_config']);
        foreach ($channels as $row) {
            $cfg = json_decode((string) $row->chatbot_config, true) ?: [];
            $template = trim((string) ($cfg['birthday_message'] ?? ''));
            if ($template === '' || ! ChannelManager::supports($row->type)) {
                continue;
            }
            $contacts = DB::table('contacts')
                ->where('tenant_id', $row->tenant_id)
                ->whereNotNull('birth_date')
                ->whereMonth('birth_date', $today->format('m'))
                ->whereDay('birth_date', $today->format('d'))
                ->where(fn ($q) => $q->whereNull('marketing_opt_out')->orWhere('marketing_opt_out', false))
                ->whereNull('anonymized_at')
                ->whereExists(fn ($q) => $q->from('tickets')->whereColumn('tickets.contact_id', 'contacts.id')->where('tickets.channel_id', $row->id))
                ->orderBy('id')
                ->pluck('id'); // sem limite aqui: quem já recebeu é pulado abaixo e o lote continua
            if ($contacts->isEmpty()) {
                continue;
            }
            $db = Store::system();
            $channel = $db->find('channels', (string) $row->id);
            foreach ($contacts as $id) {
                if ($sent >= $limit) {
                    break;
                }
                $contact = $db->find('contacts', (string) $id);
                if (! $contact) {
                    continue;
                }
                $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : (json_decode((string) ($contact['metadata'] ?? ''), true) ?: []);
                if (! $this->due($meta, $year)) {
                    continue;
                }
                $attempts = (int) ($meta['birthday_year'] ?? 0) === $year ? (int) ($meta['birthday_attempts'] ?? 0) : 0;
                // Marca antes de enviar: nunca sai duas vezes no mesmo ano, nem por outro canal
                $meta = array_merge($meta, ['birthday_year' => $year, 'birthday_attempts' => $attempts + 1, 'birthday_message_id' => null]);
                $db->update('contacts', $contact['id'], ['metadata' => $meta]);
                try {
                    $result = $this->outbound->send($channel, $contact, $this->fill($template, $contact, $year));
                    $db->update('contacts', $contact['id'], ['metadata' => array_merge($meta, ['birthday_message_id' => $result['message']['id'] ?? null])]);
                    $sent++;
                } catch (Throwable $e) {
                    Log::warning('Mensagem de aniversário falhou', ['contact_id' => $contact['id'], 'error' => $e->getMessage()]);
                }
            }
            if ($sent >= $limit) {
                break;
            }
        }

        return $sent;
    }

    /**
     * Ainda precisa mandar os parabéns deste ano? Sim quando não saiu nenhum, ou quando o envio
     * anterior falhou (ex.: canal fora do ar), até MAX_ATTEMPTS tentativas.
     */
    private function due(array $meta, int $year): bool
    {
        if ((int) ($meta['birthday_year'] ?? 0) !== $year) {
            return true;
        }
        if ((int) ($meta['birthday_attempts'] ?? 0) >= self::MAX_ATTEMPTS) {
            return false;
        }
        $id = $meta['birthday_message_id'] ?? null;
        $status = $id ? DB::table('messages')->where('id', $id)->value('status') : 'failed';

        return $status === 'failed';
    }

    public function fill(string $template, array $contact, int $year): string
    {
        $name = trim((string) ($contact['name'] ?? ''));
        $born = (int) substr((string) ($contact['birth_date'] ?? ''), 0, 4);

        return trim(strtr($template, [
            '{nome}' => $name,
            '{name}' => $name,
            '{primeiro_nome}' => (string) strtok($name, ' '),
            '{idade}' => $born > 1900 && $born <= $year ? (string) ($year - $born) : '',
        ]));
    }
}
