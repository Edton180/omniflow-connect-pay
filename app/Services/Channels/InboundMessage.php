<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

/** Mensagem recebida de qualquer canal, já no formato do OmniFlow. */
final class InboundMessage
{
    public function __construct(
        public readonly array $channel,
        public readonly string $externalId,
        /** Identificador do contato no canal (telefone só com dígitos no WhatsApp) */
        public readonly string $from,
        public readonly string $text,
        public readonly ?string $contactName = null,
        public readonly ?string $mediaUrl = null,
        /** image | video | audio | document | sticker | location | contact */
        public readonly ?string $mediaType = null,
        /** true quando a mensagem foi enviada pelo próprio celular da empresa */
        public readonly bool $fromMe = false,
        public readonly ?string $avatarUrl = null,
        /** Dados extras salvos no contato (ex.: jid do WhatsApp) */
        public readonly array $contactMetadata = [],
        /**
         * Como achar o contato: null = pelo telefone ($from); "email" = pelo e-mail;
         * outra chave = pelos metadados (ex.: telegram_chat_id, facebook_psid).
         */
        public readonly ?string $identityKey = null,
        public readonly ?string $email = null,
        public readonly ?string $phone = null,
        /** Dados extras gravados em messages.payload (ex.: resposta de WhatsApp Flow) */
        public readonly array $payload = [],
    ) {}
}
