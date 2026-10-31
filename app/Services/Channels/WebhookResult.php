<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use Symfony\Component\HttpFoundation\Response;

/** O que um webhook de canal trouxe: mensagens novas e mudanças de status. */
final class WebhookResult
{
    /** @var InboundMessage[] */
    public array $messages = [];

    /** @var array<string, string> ID da mensagem no canal => sent | delivered | read | failed */
    public array $statuses = [];

    /** Resposta específica que o provedor espera (ex.: TwiML da Twilio). */
    public ?Response $response = null;

    /** Tipo do evento, para o registro em webhook_logs. */
    public string $event = 'message';

    public function add(InboundMessage $message): self
    {
        $this->messages[] = $message;

        return $this;
    }

    public function status(string $externalId, string $status): self
    {
        if ($externalId !== '' && in_array($status, ['sent', 'delivered', 'read', 'failed'], true)) {
            $this->statuses[$externalId] = $status;
        }

        return $this;
    }
}
