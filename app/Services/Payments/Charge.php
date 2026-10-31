<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

/** Cobrança criada no gateway. */
final class Charge
{
    public function __construct(
        public readonly string $externalId,
        public readonly ?string $checkoutUrl = null,
        /** Pix copia e cola */
        public readonly ?string $pixCode = null,
        /** Imagem do QR Code (data URI ou URL) */
        public readonly ?string $pixImage = null,
        public readonly ?string $boletoUrl = null,
        public readonly ?string $boletoLine = null,
        public readonly ?string $expiresAt = null,
        public readonly array $raw = [],
    ) {}
}
