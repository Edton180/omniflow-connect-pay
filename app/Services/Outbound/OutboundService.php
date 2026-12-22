<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Outbound;

use App\Data\Store;
use App\Services\Channels\ChannelManager;
use InvalidArgumentException;

/**
 * Mensagem iniciada pela empresa (API externa, mensagens agendadas): usa o ticket aberto do
 * contato naquele canal ou abre um, grava a mensagem na conversa e envia pela fila do canal,
 * igual a uma resposta do atendente.
 */
class OutboundService
{
    private const OPEN = ['open', 'in_progress', 'pending'];

    /** @return array{ticket: array, message: array} */
    public function send(array $channel, array $contact, string $text, ?string $mediaUrl = null, ?string $mediaType = null, ?string $senderId = null): array
    {
        if (! ChannelManager::supports($channel['type'] ?? null)) {
            throw new InvalidArgumentException("O canal do tipo {$channel['type']} não envia mensagens.");
        }
        if (($channel['tenant_id'] ?? null) !== ($contact['tenant_id'] ?? null)) {
            throw new InvalidArgumentException('Contato e canal são de empresas diferentes.');
        }
        if (trim($text) === '' && ! $mediaUrl) {
            throw new InvalidArgumentException('Escreva a mensagem ou informe um arquivo.');
        }
        $db = Store::system();
        $ticket = $this->ticket($channel, $contact, $senderId, trim($text) !== '' ? mb_substr($text, 0, 200) : '📎 Arquivo');

        $message = $db->insert('messages', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $contact['id'],
            'sender_id' => $senderId,
            'content' => $text,
            'media_url' => $mediaUrl,
            'media_type' => $mediaUrl ? ($mediaType ?: 'document') : null,
            'is_from_contact' => false,
            'status' => 'sending',
        ]);
        ChannelManager::queue($message['id']);

        return ['ticket' => $ticket, 'message' => $db->find('messages', $message['id']) ?? $message];
    }

    /** Atendimento aberto do contato neste canal; abre um se não houver. */
    public function ticket(array $channel, array $contact, ?string $senderId = null, ?string $preview = null): array
    {
        $db = Store::system();
        $ticket = $db->first('tickets', ['tenant_id' => $channel['tenant_id'], 'contact_id' => $contact['id'], 'channel_id' => $channel['id'], 'status' => self::OPEN], ['created_at' => 'desc']);
        if ($ticket) {
            return $preview === null ? $ticket : $db->update('tickets', $ticket['id'], ['last_message' => $preview]);
        }

        return $db->insert('tickets', [
            'tenant_id' => $channel['tenant_id'],
            'contact_id' => $contact['id'],
            'channel_id' => $channel['id'],
            'channel' => $channel['type'],
            'queue_id' => $channel['queue_id'] ?? null,
            'assigned_to' => $senderId,
            'status' => 'open',
            'priority' => 'medium',
            'last_message' => $preview,
        ]);
    }

    /** Contato da empresa pelo telefone ou e-mail; cria se não existir. */
    public function contact(string $tenantId, string $to, ?string $name = null): array
    {
        $db = Store::system();
        $to = trim($to);
        if (str_contains($to, '@')) {
            if (! filter_var($to, FILTER_VALIDATE_EMAIL)) {
                throw new InvalidArgumentException('E-mail inválido.');
            }
            $found = $db->first('contacts', ['tenant_id' => $tenantId, 'email' => mb_strtolower($to)]);

            return $found ?? $db->insert('contacts', ['tenant_id' => $tenantId, 'email' => mb_strtolower($to), 'name' => $name ?: $to]);
        }
        $digits = preg_replace('/\D+/', '', $to);
        if (strlen((string) $digits) < 8) {
            throw new InvalidArgumentException('Telefone inválido. Use o número com DDI e DDD, ex.: 5511999998888.');
        }
        $found = $db->first('contacts', ['tenant_id' => $tenantId, 'phone' => $digits]);

        return $found ?? $db->insert('contacts', ['tenant_id' => $tenantId, 'phone' => $digits, 'name' => $name ?: $digits]);
    }
}
