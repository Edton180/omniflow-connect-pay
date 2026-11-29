<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

/**
 * Códigos da nota fiscal que valem para qualquer provedor, porque são do layout
 * da NF-e e não da API de ninguém: forma de pagamento (tPag) e bandeira do
 * cartão (tBand).
 */
final class FiscalCodes
{
    /** Forma de pagamento do PDV → código tPag. */
    public const TPAG = [
        'cash' => '01', 'credit_card' => '03', 'credit_installments' => '03', 'debit_card' => '04',
        'internal_credit' => '05', 'store_credit' => '05', 'carne' => '05', 'boleto' => '15',
        'pix_gateway' => '17', 'pix_manual' => '17', 'transfer' => '18',
    ];

    /** Bandeira informada pela maquininha → código tBand. 99 é "outros". */
    public const TBAND = [
        'visa' => '01', 'mastercard' => '02', 'master' => '02', 'amex' => '03', 'american express' => '03',
        'sorocred' => '04', 'diners' => '05', 'diners club' => '05', 'elo' => '06', 'hipercard' => '07',
        'hiper' => '17', 'aura' => '08', 'cabal' => '09', 'alelo' => '10', 'banes card' => '11',
        'calcard' => '12', 'credz' => '13', 'discover' => '14', 'goodcard' => '15', 'greencard' => '16',
        'jcb' => '18', 'mais' => '19', 'maxvan' => '20', 'policard' => '21', 'redecompras' => '22',
        'sodexo' => '23', 'valecard' => '24', 'verocheque' => '25', 'vr' => '26', 'ticket' => '27',
    ];

    /** Formas em que a SEFAZ espera bandeira, autorização e credenciadora. */
    public const CARD_TPAG = ['03', '04', '17'];

    public static function tpag(?string $method): string
    {
        return self::TPAG[(string) $method] ?? '99';
    }

    public static function tband(?string $brand): ?string
    {
        $key = mb_strtolower(trim((string) $brand));

        return $key === '' ? null : (self::TBAND[$key] ?? '99');
    }

    public static function digits(?string $v): string
    {
        return preg_replace('/\D+/', '', (string) $v) ?? '';
    }
}
