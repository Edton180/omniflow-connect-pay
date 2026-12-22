<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

/**
 * A venda pronta para virar nota, do jeito que o OmniFlow enxerga: itens com os
 * dados fiscais já conferidos, desconto já rateado, pagamentos já com os dados
 * da maquininha. Cada driver traduz isto para o formato do provedor dele.
 *
 * Nada aqui é de provedor nenhum: é o que a SEFAZ pede, não o que uma API pede.
 */
final class FiscalSale
{
    /**
     * @param  list<array{numero:int, codigo:string, descricao:string, ncm:string, cfop:string, cest:?string,
     *     unidade:string, quantidade:float, valor_unitario:float, valor_bruto:float, desconto:float,
     *     origem:string, cst:string, gtin:?string, nbs?:?string}>  $items
     * @param  list<array{tpag:string, valor:float, integrado:bool, bandeira:?string, autorizacao:?string,
     *     credenciadora:?string, terminal:?string, descricao:?string}>  $payments
     */
    public function __construct(
        public readonly object $order,
        public readonly object $config,
        public readonly array $items,
        public readonly array $payments,
        public readonly float $total,
        public readonly float $discount,
        public readonly ?string $document = null,
        public readonly ?string $name = null,
        public readonly array $customer = [],
        /** CBS/IBS calculados pela calculadora da Receita: items por número do item e totals. Vazio = não vai na nota. */
        public readonly array $ibsCbs = [],
    ) {}

    public function isCompany(): bool
    {
        return strlen((string) $this->document) === 14;
    }

    public function money(float $v): string
    {
        return number_format($v, 2, '.', '');
    }

    /** Alguma forma de pagamento foi capturada na maquininha? */
    public function hasIntegratedCard(): bool
    {
        foreach ($this->payments as $p) {
            if ($p['integrado'] && in_array($p['tpag'], FiscalCodes::CARD_TPAG, true)) {
                return true;
            }
        }

        return false;
    }
}
