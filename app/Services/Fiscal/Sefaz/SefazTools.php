<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Sefaz;

use NFePHP\Common\Certificate;
use NFePHP\NFe\Tools;

/**
 * Comunicação com a SEFAZ. O emitente aqui é sempre a empresa (CNPJ da configuração
 * fiscal), mesmo quando o certificado não traz o CNPJ no campo que a biblioteca lê:
 * sem isto, os eventos (cancelamento, carta de correção) sairiam com o CNPJ no campo de CPF.
 */
class SefazTools extends Tools
{
    public function __construct(string $configJson, Certificate $certificate)
    {
        parent::__construct($configJson, $certificate);
        $this->typePerson = 'J';
    }
}
