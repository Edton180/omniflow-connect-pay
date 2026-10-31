<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use RuntimeException;

/** Erro de configuração ou cobrança no gateway, com mensagem pronta para a tela. */
class PaymentException extends RuntimeException {}
