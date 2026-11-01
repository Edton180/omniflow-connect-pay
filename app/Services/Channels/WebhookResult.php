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

    /** @var array<string, string> ID da mensagem no canal => motivo da falha informado pelo provedor */
    public array $errors = [];

    /** @var array<string, string> ID da mensagem no canal => emoji da reação do cliente ('' = removeu) */
    public array $reactions = [];

    /** Resposta específica que o provedor espera (ex.: TwiML da Twilio). */
    public ?Response $response = null;

    /** Tipo do evento, para o registro em webhook_logs. */
    public string $event = 'message';

    public function add(InboundMessage $message): self
    {
        $this->messages[] = $message;

        return $this;
    }

    public function reaction(string $externalId, string $emoji): self
    {
        if ($externalId !== '') {
            $this->reactions[$externalId] = $emoji;
        }

        return $this;
    }

    public function status(string $externalId, string $status, ?string $error = null): self
    {
        if ($externalId !== '' && in_array($status, ['sent', 'delivered', 'read', 'failed'], true)) {
            $this->statuses[$externalId] = $status;
            if ($error) {
                $this->errors[$externalId] = mb_substr($error, 0, 500);
            }
        }

        return $this;
    }
}
