<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

/**
 * Promoções do produto aplicadas no PDV (mesma regra em src/lib/priceRules.ts):
 * - oferta: promo_price entre promo_start e promo_end (datas vazias = sem limite);
 * - atacarejo: wholesale_price quando a quantidade chega a wholesale_min_qty;
 * - leve X pague Y: a cada take_qty unidades, take_qty - pay_qty saem de graça (vale no período da oferta).
 * Fica o menor preço; o leve-pague vira desconto do item.
 */
final class PriceRules
{
    /** @return array{unit_price: float, discount: float, rule: ?string} */
    public static function apply(object $p, float $qty, ?string $today = null): array
    {
        $today ??= now()->toDateString();
        $start = $p->promo_start ?? null;
        $end = $p->promo_end ?? null;
        $inPeriod = (! $start || substr((string) $start, 0, 10) <= $today) && (! $end || substr((string) $end, 0, 10) >= $today);

        $price = round((float) $p->unit_price, 2);
        $rule = null;
        $promo = (float) ($p->promo_price ?? 0);
        if ($inPeriod && $promo > 0 && $promo < $price) {
            [$price, $rule] = [$promo, 'promo'];
        }
        $wholesale = (float) ($p->wholesale_price ?? 0);
        $min = (float) ($p->wholesale_min_qty ?? 0);
        if ($wholesale > 0 && $min > 0 && $qty + 0.0001 >= $min && $wholesale < $price) {
            [$price, $rule] = [$wholesale, 'wholesale'];
        }
        $discount = 0.0;
        $take = (int) ($p->take_qty ?? 0);
        $pay = (int) ($p->pay_qty ?? 0);
        if ($inPeriod && $pay >= 1 && $take > $pay && $qty + 0.0001 >= $take) {
            $discount = round(floor(($qty + 0.0001) / $take) * ($take - $pay) * $price, 2);
            $rule = 'take_pay';
        }

        return ['unit_price' => $price, 'discount' => $discount, 'rule' => $rule];
    }
}
