<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

/** Dados da cobrança e do pagador entregues ao driver. */
final class PaymentContext
{
    public function __construct(
        public readonly string $invoiceId,
        public readonly float $amount,
        public readonly string $currency,
        public readonly string $description,
        /** pix | boleto | card | checkout */
        public readonly string $method,
        public readonly string $payerName,
        public readonly string $payerEmail,
        /** CPF/CNPJ só com dígitos (pode faltar) */
        public readonly ?string $payerDocument,
        public readonly ?string $payerPhone,
        public readonly string $webhookUrl,
        public readonly string $returnUrl,
        public readonly string $dueDate,
        public readonly array $address = [],
        /** Empresa dona da cobrança (nas cobranças de clientes não existe fatura) */
        public readonly ?string $tenantId = null,
        /**
         * Divisão automática (revenda): conta do parceiro no gateway, parte dele em % e em reais.
         *
         * @var array{account: string, percent: float, amount: float}|null
         */
        public readonly ?array $split = null,
        /** Pix Automático: cobrança da renovação dentro da autorização que a empresa deu no banco */
        public readonly ?string $pixAuthorization = null,
    ) {}

    public function cents(): int
    {
        return (int) round($this->amount * 100);
    }

    public function money(): string
    {
        return number_format($this->amount, 2, '.', '');
    }

    public function document(string $gateway): string
    {
        if (! $this->payerDocument || ! in_array(strlen($this->payerDocument), [11, 14], true)) {
            throw new PaymentException("{$gateway}: cadastre o CPF ou CNPJ da empresa (Configurações › Empresa) para gerar Pix ou boleto.");
        }

        return $this->payerDocument;
    }

    public function isCompany(): bool
    {
        return strlen((string) $this->payerDocument) === 14;
    }
}
