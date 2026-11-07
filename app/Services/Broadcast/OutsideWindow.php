<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Broadcast;

/** Contato fora da janela de 24 h do WhatsApp oficial e a campanha não tem modelo aprovado. */
class OutsideWindow extends \RuntimeException {}
