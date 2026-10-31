<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use Carbon\Carbon;

/**
 * Pesquisa de satisfação: envia a pergunta pelo canal do ticket e registra a
 * nota quando o cliente responde com um número da escala.
 */
class EvaluationService
{
    public function settings(string $tenantId): ?array
    {
        $s = Store::system()->first('evaluation_settings', ['tenant_id' => $tenantId]);

        return $s && ! empty($s['enabled']) ? $s : null;
    }

    /** Grava a pergunta na conversa (o servidor envia pelo canal) e aguarda a nota. */
    public function send(array $ticket): bool
    {
        $s = $this->settings($ticket['tenant_id']);
        if (! $s || empty($ticket['contact_id'])) {
            return false;
        }
        $scale = (int) ($s['rating_scale'] ?: 5);
        $text = trim((string) ($s['message_template'] ?: 'Como você avalia o nosso atendimento?'));
        $text .= match ($scale) {
            3 => "\n\n1 - Ruim 😞\n2 - Bom 😊\n3 - Ótimo 🌟",
            10 => "\n\nResponda com um número de 0 (muito insatisfeito) a 10 (muito satisfeito).",
            default => "\n\n1 ⭐\n2 ⭐⭐\n3 ⭐⭐⭐\n4 ⭐⭐⭐⭐\n5 ⭐⭐⭐⭐⭐",
        };
        $db = Store::system();
        $db->insert('messages', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $ticket['contact_id'],
            'content' => $text,
            'is_from_contact' => false,
            'status' => 'sending',
        ]);
        $db->mergeJson('contacts', $ticket['contact_id'], 'metadata', [
            'awaiting_evaluation' => ['ticket_id' => $ticket['id'], 'scale' => $scale, 'agent_id' => $ticket['assigned_to'] ?? null, 'at' => now()->toIso8601String()],
        ]);

        return true;
    }

    /**
     * Se o contato está respondendo a uma pesquisa (até 48 h) com uma nota
     * válida, registra e agradece. Devolve true quando a mensagem era a nota.
     */
    public function capture(array $contact, string $text, ChannelManager $channels): bool
    {
        $pending = $contact['metadata']['awaiting_evaluation'] ?? null;
        if (! is_array($pending) || empty($pending['ticket_id'])) {
            return false;
        }
        $db = Store::system();
        if (now()->diffInHours(Carbon::parse($pending['at'] ?? now()), true) > 48) {
            $db->mergeJson('contacts', $contact['id'], 'metadata', ['awaiting_evaluation' => null]);

            return false;
        }
        if (! preg_match('/^\s*(\d{1,2})\b(.*)$/su', $text, $m)) {
            return false;
        }
        $score = (int) $m[1];
        $scale = (int) ($pending['scale'] ?? 5);
        if ($score > $scale || ($scale !== 10 && $score < 1)) {
            return false;
        }
        $ticket = $db->find('tickets', $pending['ticket_id']);
        if (! $ticket) {
            return false;
        }
        $db->insert('evaluations', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $contact['id'],
            'agent_id' => $pending['agent_id'] ?? $ticket['assigned_to'] ?? null,
            'tenant_id' => $ticket['tenant_id'],
            'score' => $score,
            'feedback' => trim($m[2]) ?: null,
        ]);
        $db->mergeJson('contacts', $contact['id'], 'metadata', ['awaiting_evaluation' => null]);
        $db->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'content' => $text, 'is_from_contact' => true, 'status' => 'received']);
        $thanks = $this->settings($ticket['tenant_id'])['thank_you_message'] ?? null;
        $channels->reply($ticket, $thanks ?: 'Obrigado pela sua avaliação! 🙏');

        return true;
    }
}
