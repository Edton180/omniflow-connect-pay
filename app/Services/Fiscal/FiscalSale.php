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
        /**
         * Nota que não é venda (nota avulsa): natureza (texto da natureza da operação), tipo ('0' entrada,
         * '1' saída), finalidade ('1' normal, '2' complementar, '3' ajuste, '4' devolução), referencias
         * (chaves de 44 dígitos das notas referenciadas) e informacoes (informações complementares).
         * Vazio = venda comum.
         */
        public readonly array $operation = [],
    ) {}

    public function natureza(string $model): string
    {
        $n = trim((string) ($this->operation['natureza'] ?? ''));

        return $n !== '' ? mb_strtoupper(mb_substr($n, 0, 60)) : ($model === 'nfe' ? 'VENDA DE MERCADORIA' : 'VENDA AO CONSUMIDOR');
    }

    public function tipo(): string
    {
        return (string) ($this->operation['tipo'] ?? '1') === '0' ? '0' : '1';
    }

    public function finalidade(): string
    {
        $f = (string) ($this->operation['finalidade'] ?? '1');

        return in_array($f, ['1', '2', '3', '4'], true) ? $f : '1';
    }

    /** @return list<string> */
    public function referencias(): array
    {
        return array_values(array_filter(array_map(fn ($k) => FiscalCodes::digits((string) $k), (array) ($this->operation['referencias'] ?? [])), fn ($k) => strlen($k) === 44));
    }

    public function informacoes(): ?string
    {
        $t = trim((string) ($this->operation['informacoes'] ?? ''));

        return $t !== '' ? mb_substr($t, 0, 2000) : null;
    }

    /** Nota sem venda: o consumidor final só vale quando dito; o padrão da venda continua igual. */
    public function consumidorFinal(): bool
    {
        return ! array_key_exists('consumidor_final', $this->operation) || (bool) $this->operation['consumidor_final'];
    }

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
