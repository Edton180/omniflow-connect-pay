<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

/** Só os dígitos de um texto (telefone, CPF/CNPJ, CEP, códigos fiscais). Um lugar só para todo o sistema. */
final class Digits
{
    public static function only(?string $value): string
    {
        return preg_replace('/\D+/', '', (string) $value) ?? '';
    }
}
