<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use RuntimeException;

/** Erro de consulta ou permissão, devolvido à interface com o código HTTP. */
class DataException extends RuntimeException
{
    public function __construct(string $message, public int $status = 400, public ?string $codeName = null)
    {
        parent::__construct($message);
    }
}
