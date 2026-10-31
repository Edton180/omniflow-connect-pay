<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

/** Contrato de envio de cada canal de atendimento (WhatsApp, Telegram, etc.). */
interface ChannelDriver
{
    /** Envia texto e devolve o ID da mensagem no canal (quando houver). */
    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string;

    /**
     * Envia mídia.
     *
     * @param  string  $mediaType  image | video | audio | document
     */
    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string;
}
