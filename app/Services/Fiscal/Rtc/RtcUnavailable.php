<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Rtc;

use RuntimeException;

/** A calculadora da Receita não está instalada ou não respondeu. */
final class RtcUnavailable extends RuntimeException {}
