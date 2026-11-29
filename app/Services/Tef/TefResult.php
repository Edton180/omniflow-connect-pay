<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef;

/**
 * Resposta normalizada do provedor. Nunca carrega dado sensível do cartão:
 * só bandeira, 4 últimos dígitos, NSU e autorização.
 */
final class TefResult
{
    public function __construct(
        public readonly string $status,
        public readonly ?string $reference = null,
        public readonly ?string $nsu = null,
        public readonly ?string $hostNsu = null,
        public readonly ?string $authorizationCode = null,
        public readonly ?string $brand = null,
        public readonly ?string $cardLast4 = null,
        public readonly ?string $acquirer = null,
        public readonly ?string $terminalSerial = null,
        public readonly ?string $method = null,
        public readonly ?int $installments = null,
        public readonly ?string $message = null,
        public readonly ?string $receiptCustomer = null,
        public readonly ?string $receiptMerchant = null,
        public readonly array $payload = [],
    ) {}

    public function finished(): bool
    {
        return $this->status !== 'pending';
    }

    /** Campos para gravar em tef_transactions. */
    public function columns(): array
    {
        return array_filter([
            'status' => $this->status,
            'provider_reference' => $this->reference,
            'nsu' => $this->nsu,
            'host_nsu' => $this->hostNsu,
            'authorization_code' => $this->authorizationCode,
            'brand' => $this->brand,
            'card_last4' => $this->cardLast4,
            'acquirer' => $this->acquirer,
            'terminal_serial' => $this->terminalSerial,
            'method' => $this->method,
            'installments' => $this->installments,
            'message' => $this->message,
            'receipt_customer' => $this->receiptCustomer,
            'receipt_merchant' => $this->receiptMerchant,
            'provider_payload' => $this->payload ? json_encode($this->payload, JSON_UNESCAPED_UNICODE) : null,
        ], fn ($v) => $v !== null);
    }
}
