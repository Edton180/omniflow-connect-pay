<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef;

use RuntimeException;

/** Erro de comunicação ou de regra do TEF, com mensagem pronta para o operador. */
class TefException extends RuntimeException {}
