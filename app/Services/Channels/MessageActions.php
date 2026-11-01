<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

/**
 * Recursos extras que alguns canais oferecem além de enviar texto e mídia.
 * $externalId é o ID da mensagem no próprio canal (messages.external_message_id).
 * Retorne false em canPerform() para o que a API do canal não permite.
 */
interface MessageActions
{
    /** react | read | delete | edit */
    public function canPerform(string $action, array $channel): bool;

    public function sendReaction(array $channel, array $contact, string $externalId, string $emoji, bool $fromMe = false): void;

    public function markRead(array $channel, array $contact, string $externalId): void;

    public function deleteMessage(array $channel, array $contact, string $externalId): void;

    public function editMessage(array $channel, array $contact, string $externalId, string $text): void;
}
