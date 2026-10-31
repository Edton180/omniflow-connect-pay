<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use RuntimeException;

/**
 * Erro esperado de uma ação (mensagem para o usuário). Com status 200 a tela
 * recebe {success: false, error}, como as telas já tratam.
 */
class FunctionException extends RuntimeException
{
    public function __construct(string $message, public int $status = 200, public array $extra = [])
    {
        parent::__construct($message);
    }
}
