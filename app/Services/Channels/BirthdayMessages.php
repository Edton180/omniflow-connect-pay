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
 * Roda uma vez por dia. Cada contato recebe no máximo uma mensagem por ano, pelo canal em que
 * já conversou com a empresa. Contatos que pediram para sair da divulgação não recebem.
 * Marcas: {nome}, {primeiro_nome}, {idade}.
 */
class BirthdayMessages
{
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
                ->limit($limit - $sent)
                ->pluck('id');
            if ($contacts->isEmpty()) {
                continue;
            }
            $db = Store::system();
            $channel = $db->find('channels', (string) $row->id);
            foreach ($contacts as $id) {
                $contact = $db->find('contacts', (string) $id);
                if (! $contact) {
                    continue;
                }
                $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : (json_decode((string) ($contact['metadata'] ?? ''), true) ?: []);
                if ((int) ($meta['birthday_sent_year'] ?? 0) === $year) {
                    continue;
                }
                // Marca antes de enviar: nunca sai duas vezes no mesmo ano, nem por outro canal
                $db->update('contacts', $contact['id'], ['metadata' => array_merge($meta, ['birthday_sent_year' => $year])]);
                try {
                    $this->outbound->send($channel, $contact, $this->fill($template, $contact, $year));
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
