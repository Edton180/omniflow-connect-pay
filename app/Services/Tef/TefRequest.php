<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef;

/** O que o PDV pede à maquininha. */
final class TefRequest
{
    public function __construct(
        public readonly string $kind,
        public readonly float $amount,
        public readonly string $method,
        public readonly int $installments = 1,
        public readonly string $idempotencyKey = '',
        public readonly ?string $serviceOrderId = null,
        public readonly ?string $description = null,
        public readonly ?object $parent = null,
    ) {}
}
