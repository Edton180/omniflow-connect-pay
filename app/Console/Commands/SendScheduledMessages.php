<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Data\Store;
use App\Services\Broadcast\BroadcastService;
use App\Services\Flows\FlowRunner;
use App\Services\Outbound\OutboundService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Envia as mensagens agendadas (texto ou fluxo do robô) cujo horário chegou (rodado a cada minuto). */
class SendScheduledMessages extends Command
{
    protected $signature = 'messages:send-scheduled';

    protected $description = 'Envia as mensagens agendadas para contatos';

    public function handle(OutboundService $outbound, FlowRunner $flows): int
    {
        $db = Store::system();
        $due = DB::table('scheduled_messages')->where('status', 'pending')->where('send_at', '<=', now())->orderBy('send_at')->limit(200)->pluck('id');
        $sent = 0;
        foreach ($due as $id) {
            // Reserva antes de enviar: nunca sai duas vezes
            if (DB::table('scheduled_messages')->where('id', $id)->where('status', 'pending')->update(['status' => 'sending', 'updated_at' => now()]) === 0) {
                continue;
            }
            $row = $db->find('scheduled_messages', $id);
            try {
                $channel = $db->find('channels', $row['channel_id']);
                $contact = $db->find('contacts', $row['contact_id']);
                if (! $channel || ! $contact) {
                    throw new \InvalidArgumentException('Canal ou contato excluído.');
                }
                if ($channel['tenant_id'] !== $row['tenant_id'] || $contact['tenant_id'] !== $row['tenant_id']) {
                    throw new \InvalidArgumentException('Canal ou contato de outra empresa.');
                }
                if (! empty($row['flow_id'])) {
                    // Fluxo do robô: abre (ou usa) a conversa sem dono, senão o robô sai ao esperar a resposta
                    $ticket = $outbound->ticket($channel, $contact);
                    $flows->start((string) $row['flow_id'], $channel, $ticket, $contact);
                } else {
                    $text = BroadcastService::personalize((string) $row['body'], $contact);
                    $ticket = $outbound->send($channel, $contact, $text, $row['media_url'], $row['media_type'], $row['created_by'])['ticket'];
                }
                DB::table('scheduled_messages')->where('id', $id)->update(['status' => 'sent', 'sent_at' => now(), 'ticket_id' => $ticket['id'], 'error_message' => null, 'updated_at' => now()]);
                $sent++;
            } catch (Throwable $e) {
                DB::table('scheduled_messages')->where('id', $id)->update(['status' => 'failed', 'error_message' => mb_substr($e->getMessage(), 0, 500), 'updated_at' => now()]);
                $this->warn("Falha na mensagem {$id}: {$e->getMessage()}");
            }
        }
        if ($sent > 0) {
            $this->info("{$sent} mensagem(ns) agendada(s) enviada(s).");
        }

        return self::SUCCESS;
    }
}
