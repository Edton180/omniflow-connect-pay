<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\PdvService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Naturezas de operação e notas avulsas (NF-e que não nasce de venda): devolução de compra ao
 * fornecedor, remessa para conserto ou demonstração e o retorno, transferência entre filiais,
 * bonificação e outras saídas ou entradas. Usa o mesmo provedor e a mesma configuração da empresa.
 */
class FiscalNoteService
{
    /** Naturezas que toda empresa recebe na primeira vez. CFOP dentro do estado / fora. */
    public const DEFAULTS = [
        ['Devolução de compra', 'purchase_return', '1', '4', '5202', '6202', 'out', true, 'Devolução referente à NF-e de compra informada.'],
        ['Remessa para conserto', 'shipment', '1', '1', '5915', '6915', 'out', false, null],
        ['Retorno de conserto', 'shipment_return', '0', '1', '1916', '2916', 'in', true, null],
        ['Remessa em demonstração', 'shipment', '1', '1', '5912', '6912', 'out', false, null],
        ['Transferência entre filiais', 'transfer', '1', '1', '5152', '6152', 'out', false, null],
        ['Remessa em bonificação ou brinde', 'bonus', '1', '1', '5910', '6910', 'out', false, null],
        ['Devolução de venda (entrada)', 'sale_return', '0', '4', '1202', '2202', 'in', true, 'Devolução referente à NF-e de venda informada.'],
        ['Outra saída', 'other', '1', '1', '5949', '6949', 'none', false, null],
    ];

    public const RECIPIENT = ['nome', 'documento', 'ie', 'logradouro', 'numero', 'complemento', 'bairro', 'municipio', 'codigo_municipio', 'uf', 'cep', 'email', 'telefone'];

    public function __construct(private readonly FiscalService $fiscal, private readonly PdvService $pdv) {}

    // ------------------------------------------------------------ naturezas

    public function operations(string $tenantId): array
    {
        if (! DB::table('fiscal_operations')->where('tenant_id', $tenantId)->exists()) {
            foreach (self::DEFAULTS as [$name, $kind, $dir, $purpose, $cin, $cout, $stock, $ref, $notes]) {
                DB::table('fiscal_operations')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'name' => $name, 'kind' => $kind, 'direction' => $dir,
                    'purpose' => $purpose, 'cfop_internal' => $cin, 'cfop_interstate' => $cout, 'stock' => $stock, 'needs_reference' => $ref, 'notes' => $notes,
                    'is_active' => true, 'created_at' => now()->utc(), 'updated_at' => now()->utc()]);
            }
        }

        return DB::table('fiscal_operations')->where('tenant_id', $tenantId)->orderByDesc('is_active')->orderBy('name')->get()
            ->map(fn ($o) => ['needs_reference' => (bool) $o->needs_reference, 'is_active' => (bool) $o->is_active] + (array) $o)->all();
    }

    public function saveOperation(string $tenantId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 60);
        $cin = preg_replace('/\D/', '', (string) ($in['cfop_internal'] ?? ''));
        $cout = preg_replace('/\D/', '', (string) ($in['cfop_interstate'] ?? ''));
        $dir = (string) ($in['direction'] ?? '1') === '0' ? '0' : '1';
        if ($name === '') {
            throw new InvalidArgumentException('Dê um nome para a natureza da operação.');
        }
        if (strlen($cin) !== 4 || ($cout !== '' && strlen($cout) !== 4)) {
            throw new InvalidArgumentException('O CFOP tem 4 números.');
        }
        // Saída começa com 5 (dentro do estado) ou 6 (fora); entrada com 1 ou 2.
        if ($cin[0] !== ($dir === '1' ? '5' : '1') || ($cout !== '' && $cout[0] !== ($dir === '1' ? '6' : '2'))) {
            throw new InvalidArgumentException($dir === '1' ? 'Nota de saída usa CFOP começando com 5 (no estado) e 6 (fora do estado).' : 'Nota de entrada usa CFOP começando com 1 (no estado) e 2 (fora do estado).');
        }
        $row = ['name' => $name, 'kind' => in_array($in['kind'] ?? '', ['purchase_return', 'shipment', 'shipment_return', 'transfer', 'bonus', 'sale_return', 'other'], true) ? $in['kind'] : 'other',
            'direction' => $dir, 'purpose' => in_array($purpose = (string) ($in['purpose'] ?? '1'), ['1', '2', '3', '4'], true) ? $purpose : '1',
            'cfop_internal' => $cin, 'cfop_interstate' => $cout ?: null, 'cst' => preg_replace('/\D/', '', (string) ($in['cst'] ?? '')) ?: null,
            'stock' => in_array($in['stock'] ?? 'none', ['none', 'out', 'in'], true) ? $in['stock'] : 'none', 'needs_reference' => (bool) ($in['needs_reference'] ?? false),
            'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 2000) ?: null, 'is_active' => (bool) ($in['is_active'] ?? true), 'updated_at' => now()->utc()];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            if (! DB::table('fiscal_operations')->where('tenant_id', $tenantId)->where('id', $id)->update($row)) {
                throw new InvalidArgumentException('Natureza não encontrada.');
            }
        } else {
            $id = Schema::newId();
            DB::table('fiscal_operations')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'created_at' => now()->utc()]);
        }

        return (array) DB::table('fiscal_operations')->where('id', $id)->first();
    }

    // ------------------------------------------------------------ notas

    public function notes(string $tenantId, ?string $status = null): array
    {
        return DB::table('fiscal_notes as n')->join('fiscal_operations as o', 'o.id', '=', 'n.operation_id')
            ->where('n.tenant_id', $tenantId)->when($status, fn ($q) => $q->where('n.status', $status))
            ->orderByDesc('n.number')->limit(300)->get(['n.*', 'o.name as operation_name'])
            ->map(fn ($n) => $this->decode($n))->all();
    }

    /** Rascunho: cria ou atualiza. Só rascunho se edita. */
    public function save(Viewer $viewer, string $tenantId, array $in): array
    {
        $op = DB::table('fiscal_operations')->where('tenant_id', $tenantId)->where('id', (string) ($in['operation_id'] ?? ''))->where('is_active', true)->first();
        if (! $op) {
            throw new InvalidArgumentException('Escolha a natureza da operação.');
        }
        $recipient = [];
        foreach (self::RECIPIENT as $f) {
            $v = trim((string) ($in['recipient'][$f] ?? ''));
            if ($v !== '') {
                $recipient[$f] = mb_substr($f === 'uf' ? mb_strtoupper($v) : $v, 0, 120);
            }
        }
        $items = [];
        foreach ((array) ($in['items'] ?? []) as $i) {
            $qty = round((float) ($i['quantity'] ?? 0), 4);
            $price = round((float) ($i['unit_price'] ?? 0), 4);
            $pid = (string) ($i['product_id'] ?? '');
            if ($pid === '' || $qty <= 0 || $price < 0) {
                throw new InvalidArgumentException('Cada item precisa de produto, quantidade maior que zero e valor.');
            }
            $p = DB::table('products')->where('tenant_id', $tenantId)->where('id', $pid)->first(['id', 'name']);
            if (! $p) {
                throw new InvalidArgumentException('Produto não encontrado.');
            }
            $items[] = ['product_id' => $p->id, 'name' => $p->name, 'quantity' => $qty, 'unit_price' => $price, 'total' => round($qty * $price, 2)];
        }
        if (! $items) {
            throw new InvalidArgumentException('Adicione ao menos um item.');
        }
        $refs = array_values(array_unique(array_filter(array_map(fn ($k) => preg_replace('/\D/', '', (string) $k), (array) ($in['refs'] ?? [])))));
        foreach ($refs as $k) {
            if (strlen($k) !== 44) {
                throw new InvalidArgumentException('A chave da nota referenciada tem 44 números.');
            }
        }
        $row = ['operation_id' => $op->id, 'store_id' => ($in['store_id'] ?? null) ?: null, 'contact_id' => ($in['contact_id'] ?? null) ?: null,
            'supplier_return_id' => ($in['supplier_return_id'] ?? null) ?: null,
            'recipient' => json_encode($recipient, JSON_UNESCAPED_UNICODE), 'items' => json_encode($items, JSON_UNESCAPED_UNICODE), 'refs' => json_encode($refs),
            'info' => mb_substr(trim((string) ($in['info'] ?? '')), 0, 2000) ?: null, 'total' => round(array_sum(array_column($items, 'total')), 2), 'updated_at' => now()->utc()];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            $this->note($tenantId, $id, 'draft');
            DB::table('fiscal_notes')->where('id', $id)->update($row);
        } else {
            $id = Schema::newId();
            DB::transaction(function () use ($tenantId, $id, $row, $viewer) {
                $number = (int) DB::table('fiscal_notes')->where('tenant_id', $tenantId)->lockForUpdate()->max('number') + 1;
                DB::table('fiscal_notes')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'number' => $number, 'status' => 'draft',
                    'created_by' => $viewer->id ?: null, 'created_at' => now()->utc()]);
            });
        }

        return $this->get($id);
    }

    /** Rascunho a partir de uma devolução de compra: fornecedor, itens pelo custo e a chave da nota de compra. */
    public function fromSupplierReturn(Viewer $viewer, string $tenantId, string $returnId): array
    {
        $r = DB::table('supplier_returns')->where('tenant_id', $tenantId)->where('id', $returnId)->first();
        if (! $r) {
            throw new InvalidArgumentException('Devolução de compra não encontrada.');
        }
        if ($done = DB::table('fiscal_notes')->where('supplier_return_id', $r->id)->where('status', '!=', 'cancelled')->value('id')) {
            return $this->get($done);
        }
        $op = collect($this->operations($tenantId))->first(fn ($o) => $o['kind'] === 'purchase_return' && $o['is_active']);
        if (! $op) {
            throw new InvalidArgumentException('Cadastre uma natureza do tipo devolução de compra.');
        }
        $items = array_map(fn ($i) => ['product_id' => $i['product_id'], 'quantity' => $i['quantity'], 'unit_price' => (float) ($i['unit_cost'] ?? 0)], json_decode((string) $r->items, true) ?: []);

        return $this->save($viewer, $tenantId, ['operation_id' => $op['id'], 'store_id' => $r->store_id, 'supplier_return_id' => $r->id, 'items' => $items,
            'recipient' => ['nome' => $r->supplier_name, 'documento' => $r->supplier_document], 'refs' => $r->nf_key ? [$r->nf_key] : [],
            'info' => trim(($op['notes'] ?? '').($r->nf_number ? ' NF-e de compra nº '.$r->nf_number.'.' : '').' Motivo: '.$r->reason)]);
    }

    public function delete(string $tenantId, string $id): bool
    {
        $this->note($tenantId, $id, 'draft');

        return (bool) DB::table('fiscal_notes')->where('id', $id)->delete();
    }

    /** Emite a NF-e. Autorizada, mexe no estoque conforme a natureza (uma vez só). */
    public function issue(Viewer $viewer, string $tenantId, string $id): array
    {
        $note = $this->note($tenantId, $id);
        $fiscal = json_decode((string) $note->fiscal_data, true) ?: [];
        if ($note->status === 'cancelled') {
            throw new InvalidArgumentException('Nota cancelada.');
        }
        if (($fiscal['status'] ?? '') === 'autorizado') {
            return $this->get($id);
        }
        if (in_array($fiscal['status'] ?? '', FiscalService::QUERY_ONLY, true)) {
            return $this->refresh($viewer, $tenantId, $id);
        }
        $c = $this->fiscal->config($tenantId, $note->store_id);
        $driver = $this->fiscal->driver((string) $c->nfe_provider);
        if (! in_array('nfe', $driver->models, true)) {
            throw new InvalidArgumentException($driver->label.' não emite NF-e neste sistema. Escolha outro provedor em Configurações › Fiscal.');
        }
        $op = DB::table('fiscal_operations')->where('id', $note->operation_id)->first();
        $refs = json_decode((string) $note->refs, true) ?: [];
        if ($op->needs_reference && ! $refs) {
            throw new InvalidArgumentException('"'.$op->name.'" precisa da chave da nota referenciada.');
        }
        $sale = $this->sale($note, $c, $op, $refs);
        try {
            $result = $driver->issue($sale, 'nfe');
        } catch (ConnectionException) {
            $result = ['status' => 'pendente_comunicacao', 'modelo' => 'nfe', 'mensagem' => 'Sem comunicação com o provedor da nota. Tente de novo em alguns minutos.'];
        }

        return $this->store($viewer, $note, $op, $result);
    }

    public function refresh(Viewer $viewer, string $tenantId, string $id): array
    {
        $note = $this->note($tenantId, $id);
        $c = $this->fiscal->config($tenantId, $note->store_id);
        $op = DB::table('fiscal_operations')->where('id', $note->operation_id)->first();
        try {
            $result = $this->fiscal->driver((string) $c->nfe_provider)->refresh($this->pseudo($note), $c, json_decode((string) $note->fiscal_data, true) ?: []);
        } catch (ConnectionException) {
            throw new InvalidArgumentException('Sem comunicação com o provedor da nota. Tente de novo em alguns minutos.');
        }

        return $this->store($viewer, $note, $op, $result);
    }

    public function cancel(Viewer $viewer, string $tenantId, string $id, string $reason): array
    {
        $note = $this->note($tenantId, $id, 'issued');
        $reason = trim($reason);
        if (mb_strlen($reason) < 15 || mb_strlen($reason) > 255) {
            throw new InvalidArgumentException('A justificativa do cancelamento precisa ter entre 15 e 255 caracteres.');
        }
        $c = $this->fiscal->config($tenantId, $note->store_id);
        $op = DB::table('fiscal_operations')->where('id', $note->operation_id)->first();
        $result = $this->fiscal->driver((string) $c->nfe_provider)->cancel($this->pseudo($note), $c, json_decode((string) $note->fiscal_data, true) ?: [], $reason);

        return $this->store($viewer, $note, $op, $result);
    }

    /** Aviso do provedor (webhook) que fala de uma nota avulsa. */
    public function findByKey(string $tenantId, string $key): ?string
    {
        return DB::table('fiscal_notes')->where('tenant_id', $tenantId)
            ->where(fn ($q) => $q->where('id', $key)->orWhere('fiscal_data', 'like', '%'.$key.'%'))->value('id');
    }

    public function refreshSystem(string $tenantId, string $id): array
    {
        $v = new Viewer;

        return $this->refresh($v, $tenantId, $id);
    }

    // ------------------------------------------------------------ apoio

    private function sale(object $note, object $c, object $op, array $refs): FiscalSale
    {
        $r = json_decode((string) $note->recipient, true) ?: [];
        $doc = FiscalCodes::digits((string) ($r['documento'] ?? ''));
        $addr = json_decode((string) $c->endereco, true) ?: [];
        $interstate = ! empty($r['uf']) && ! empty($addr['state']) && mb_strtoupper((string) $r['uf']) !== mb_strtoupper((string) $addr['state']);
        $cfop = $interstate && $op->cfop_interstate ? $op->cfop_interstate : $op->cfop_internal;
        $rows = [];
        foreach (json_decode((string) $note->items, true) ?: [] as $n => $i) {
            $p = DB::table('products')->where('id', $i['product_id'])->first(['name', 'sku', 'internal_code', 'ncm', 'cst', 'origin', 'gtin', 'barcode', 'unit']);
            $ncm = FiscalCodes::digits((string) ($p->ncm ?? ''));
            if (strlen($ncm) !== 8) {
                throw new InvalidArgumentException('O item "'.($p->name ?? $i['name']).'" está sem NCM (8 dígitos). Preencha no cadastro do produto.');
            }
            $gtin = FiscalCodes::digits((string) (($p->gtin ?? '') ?: ($p->barcode ?? '')));
            $value = round((float) $i['quantity'] * (float) $i['unit_price'], 2);
            $rows[] = [
                'numero' => $n + 1, 'codigo' => (string) (($p->sku ?? '') ?: ($p->internal_code ?? '') ?: substr((string) $i['product_id'], 0, 20)),
                'descricao' => mb_substr((string) ($p->name ?? $i['name']), 0, 120), 'ncm' => $ncm, 'cfop' => $cfop, 'cest' => null,
                'unidade' => mb_strtoupper(mb_substr((string) (($p->unit ?? '') ?: 'UN'), 0, 6)), 'quantidade' => (float) $i['quantity'],
                'valor_unitario' => (float) $i['unit_price'], 'valor_bruto' => $value, 'desconto' => 0.0,
                'origem' => preg_match('/^[0-8]$/', (string) ($p->origin ?? '')) ? (string) $p->origin : '0',
                'cst' => (string) ($op->cst ?: (($p->cst ?? '') ?: '102')), 'gtin' => in_array(strlen($gtin), [8, 12, 13, 14], true) ? $gtin : null,
            ];
        }
        $total = round(array_sum(array_column($rows, 'valor_bruto')), 2);

        return new FiscalSale(
            order: $this->pseudo($note),
            config: $c,
            items: $rows,
            // Nota sem venda: "90 - sem pagamento".
            payments: [['tpag' => '90', 'valor' => 0.0, 'integrado' => false, 'bandeira' => null, 'autorizacao' => null, 'credenciadora' => null, 'terminal' => null, 'descricao' => null]],
            total: $total,
            discount: 0.0,
            document: in_array(strlen($doc), [11, 14], true) ? $doc : null,
            name: $r['nome'] ?? null,
            customer: array_intersect_key($r, array_flip(FiscalService::ADDRESS_FIELDS)),
            operation: ['natureza' => $op->name, 'tipo' => $op->direction, 'finalidade' => $op->purpose, 'referencias' => $refs,
                'informacoes' => $note->info, 'consumidor_final' => strlen($doc) !== 14],
        );
    }

    /** O provedor conhece a nota por uma "venda": aqui é a própria nota avulsa. */
    private function pseudo(object $note): object
    {
        return (object) ['id' => $note->id, 'tenant_id' => $note->tenant_id, 'order_number' => $note->number, 'created_at' => $note->created_at,
            'contact_id' => $note->contact_id, 'store_id' => $note->store_id, 'status' => 'completed', 'fiscal_data' => $note->fiscal_data,
            'total_value' => $note->total, 'discount_value' => 0];
    }

    private function store(Viewer $viewer, object $note, object $op, array $result): array
    {
        $data = array_replace(json_decode((string) $note->fiscal_data, true) ?: [], $result, ['modelo' => 'nfe', 'atualizado_em' => now()->utc()->toIso8601String()]);
        $status = match ($data['status'] ?? '') {
            'autorizado' => 'issued',
            'cancelado' => 'cancelled',
            default => $note->status === 'issued' ? 'issued' : 'draft',
        };
        DB::transaction(function () use ($viewer, $note, $op, $data, $status) {
            DB::table('fiscal_notes')->where('id', $note->id)->update(['fiscal_data' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'status' => $status, 'updated_at' => now()->utc()]);
            // Estoque: sai (ou entra) quando a nota é autorizada e volta se for cancelada. A devolução ao
            // fornecedor já baixou o estoque quando foi registrada, então a nota dela não mexe de novo.
            if ($op->stock !== 'none' && ! $note->supplier_return_id) {
                $sign = $op->stock === 'out' ? -1 : 1;
                $moved = (bool) DB::table('fiscal_notes')->where('id', $note->id)->value('stock_moved');
                if (($status === 'issued' && ! $moved) || ($status === 'cancelled' && $moved)) {
                    $back = $status === 'cancelled' ? -1 : 1;
                    foreach (json_decode((string) $note->items, true) ?: [] as $i) {
                        $this->pdv->moveStock($note->tenant_id, $i['product_id'], round($sign * $back * (float) $i['quantity'], 3), 'fiscal_note', $viewer, null, $note->store_id,
                            mb_substr($op->name.' · nota avulsa nº '.$note->number.($back < 0 ? ' (cancelada)' : ''), 0, 250));
                    }
                    DB::table('fiscal_notes')->where('id', $note->id)->update(['stock_moved' => $status === 'issued']);
                }
            }
        });

        return $this->get($note->id);
    }

    private function note(string $tenantId, string $id, ?string $status = null): object
    {
        $n = DB::table('fiscal_notes')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $n) {
            throw new InvalidArgumentException('Nota não encontrada.');
        }
        if ($status && $n->status !== $status) {
            throw new InvalidArgumentException(['draft' => 'Só o rascunho (antes de emitir) pode ser alterado ou apagado.', 'issued' => 'Só nota autorizada pode ser cancelada.'][$status] ?? 'Situação inválida.');
        }

        return $n;
    }

    private function get(string $id): array
    {
        $n = DB::table('fiscal_notes as n')->join('fiscal_operations as o', 'o.id', '=', 'n.operation_id')->where('n.id', $id)->first(['n.*', 'o.name as operation_name']);

        return $this->decode($n);
    }

    private function decode(object $n): array
    {
        $a = (array) $n;
        foreach (['recipient', 'items', 'refs', 'fiscal_data'] as $k) {
            $a[$k] = json_decode((string) ($a[$k] ?? ''), true) ?: ($k === 'fiscal_data' ? null : []);
        }
        $a['stock_moved'] = (bool) $a['stock_moved'];

        return $a;
    }
}
