<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Importação por planilha: produtos, saldo de estoque e clientes. A tela lê o .xlsx/.csv, troca os
 * cabeçalhos pelos nomes dos campos e manda as linhas. Primeiro vem a prévia (o que será criado,
 * atualizado ou recusado, linha a linha); depois a mesma chamada com apply grava tudo numa transação.
 */
class ImportService
{
    public const MAX_ROWS = 5000;

    private const PRODUCT_TEXT = ['name', 'sku', 'barcode', 'gtin', 'internal_code', 'category', 'description', 'unit', 'ncm', 'cfop', 'cst', 'cest', 'supplier_name', 'supplier_code', 'stock_location'];

    private const PRODUCT_NUM = ['unit_price', 'cost_price', 'stock_min', 'wholesale_price', 'wholesale_min_qty', 'commission_percent'];

    public function __construct(private PdvService $pdv) {}

    /**
     * @param  'products'|'stock'|'customers'  $kind
     * @param  array<int, array<string, mixed>>  $rows  linhas já com os nomes dos campos; `_line` é a linha na planilha
     * @return array{kind:string, applied:bool, created:int, updated:int, errors:int, lines:array}
     */
    public function run(Viewer $viewer, string $tenantId, string $kind, array $rows, bool $apply): array
    {
        if (! in_array($kind, ['products', 'stock', 'customers'], true)) {
            throw new InvalidArgumentException('Escolha o que importar: produtos, estoque ou clientes.');
        }
        if (! $rows) {
            throw new InvalidArgumentException('A planilha não tem linhas.');
        }
        if (count($rows) > self::MAX_ROWS) {
            throw new InvalidArgumentException('Mande no máximo '.self::MAX_ROWS.' linhas por vez.');
        }
        $rows = array_values(array_map(fn ($r) => is_array($r) ? $r : [], $rows));

        $work = function () use ($viewer, $tenantId, $kind, $rows, $apply) {
            $lines = match ($kind) {
                'products' => $this->products($tenantId, $rows, $apply),
                'stock' => $this->stock($viewer, $tenantId, $rows, $apply),
                'customers' => $this->customers($tenantId, $rows, $apply),
            };
            $count = fn ($a) => count(array_filter($lines, fn ($l) => $l['action'] === $a));

            return ['kind' => $kind, 'applied' => $apply, 'created' => $count('create'), 'updated' => $count('update'),
                'errors' => $count('error'), 'unchanged' => $count('skip'), 'lines' => $lines];
        };

        return $apply ? DB::transaction($work) : $work();
    }

    // ------------------------------------------------------------------ produtos

    private function products(string $tenantId, array $rows, bool $apply): array
    {
        $index = $this->productIndex($tenantId);
        $seen = [];
        $out = [];
        foreach ($rows as $i => $r) {
            $line = (int) ($r['_line'] ?? $i + 2);
            $d = [];
            foreach (self::PRODUCT_TEXT as $f) {
                if (array_key_exists($f, $r) && trim((string) $r[$f]) !== '') {
                    $d[$f] = mb_substr(trim((string) $r[$f]), 0, $f === 'description' ? 2000 : 255);
                }
            }
            $error = null;
            foreach (self::PRODUCT_NUM as $f) {
                if (array_key_exists($f, $r) && trim((string) $r[$f]) !== '') {
                    $n = $this->number($r[$f]);
                    if ($n === null || $n < 0) {
                        $error = 'Valor inválido em '.$this->label($f).': "'.$r[$f].'".';
                        break;
                    }
                    $d[$f] = $n;
                }
            }
            if (array_key_exists('is_active', $r) && trim((string) $r['is_active']) !== '') {
                $d['is_active'] = $this->bool($r['is_active']);
            }
            $id = $this->findProduct($index, $d);
            $key = $id ?? (isset($d['sku']) || isset($d['barcode']) || isset($d['gtin']) || isset($d['name']) ? mb_strtolower((string) ($d['sku'] ?? $d['barcode'] ?? $d['gtin'] ?? $this->norm($d['name']))) : null);
            if (! $error && $key !== null && isset($seen[$key])) {
                $error = 'Repetido na planilha (mesmo produto da linha '.$seen[$key].').';
            }
            if (! $error && ! $id && empty($d['name'])) {
                $error = 'Produto novo precisa de nome.';
            }
            if ($error) {
                $out[] = ['line' => $line, 'action' => 'error', 'name' => $d['name'] ?? ($d['sku'] ?? ''), 'message' => $error];

                continue;
            }
            $seen[$key] = $line;
            $name = $d['name'] ?? $index['names'][$id] ?? '';
            if ($id) {
                $changes = $this->diff('products', $id, $d);
                if (! $changes) {
                    $out[] = ['line' => $line, 'action' => 'skip', 'name' => $name, 'message' => 'Já está igual.'];

                    continue;
                }
                if ($apply) {
                    DB::table('products')->where('id', $id)->update($changes + ['updated_at' => now()->utc()]);
                }
                $out[] = ['line' => $line, 'action' => 'update', 'name' => $name, 'message' => 'Muda: '.implode(', ', array_map(fn ($f) => $this->label($f), array_keys($changes))).'.'];
            } else {
                if ($apply) {
                    $newId = Schema::newId();
                    DB::table('products')->insert($d + ['id' => $newId, 'tenant_id' => $tenantId, 'product_type' => 'product', 'is_active' => $d['is_active'] ?? true,
                        'unit_price' => $d['unit_price'] ?? 0, 'cost_price' => $d['cost_price'] ?? 0, 'stock_quantity' => 0,
                        'created_at' => now()->utc(), 'updated_at' => now()->utc()]);
                    $this->remember($index, $newId, $d);
                    $seen[$newId] = $line;
                }
                $out[] = ['line' => $line, 'action' => 'create', 'name' => $name, 'message' => 'Produto novo (estoque zero: use a importação de estoque).'];
            }
        }

        return $out;
    }

    // ------------------------------------------------------------------ estoque

    /** Saldo contado: o estoque passa a ser o número da planilha, com movimentação "Importação" da diferença. */
    private function stock(Viewer $viewer, string $tenantId, array $rows, bool $apply): array
    {
        $index = $this->productIndex($tenantId);
        $stores = DB::table('stores')->where('tenant_id', $tenantId)->where('is_active', true)->get(['id', 'name'])
            ->mapWithKeys(fn ($s) => [$this->norm($s->name) => $s->id])->all();
        $seen = [];
        $out = [];
        foreach ($rows as $i => $r) {
            $line = (int) ($r['_line'] ?? $i + 2);
            $code = ['sku' => trim((string) ($r['sku'] ?? '')), 'barcode' => trim((string) ($r['barcode'] ?? '')), 'gtin' => trim((string) ($r['gtin'] ?? '')),
                'internal_code' => trim((string) ($r['internal_code'] ?? '')), 'name' => trim((string) ($r['name'] ?? ''))];
            $code = array_filter($code, fn ($v) => $v !== '');
            $id = $this->findProduct($index, $code);
            $qty = $this->number($r['quantity'] ?? null);
            $storeName = trim((string) ($r['store'] ?? ''));
            $storeId = $storeName !== '' ? ($stores[$this->norm($storeName)] ?? null) : null;
            $label = $id ? $index['names'][$id] : ($code['name'] ?? $code['sku'] ?? $code['barcode'] ?? '');
            $error = match (true) {
                ! $code => 'Informe o código, o código de barras ou o nome do produto.',
                ! $id => 'Produto não encontrado.',
                $qty === null || $qty < 0 => 'Quantidade inválida: "'.($r['quantity'] ?? '').'".',
                $storeName !== '' && ! $storeId => 'Loja "'.$storeName.'" não encontrada.',
                isset($seen[$id.'|'.$storeId]) => 'Repetido na planilha (linha '.($seen[$id.'|'.$storeId] ?? '').').',
                default => null,
            };
            if (! $error && in_array($index['types'][$id] ?? 'product', ['kit', 'variable', 'service'], true)) {
                $error = 'Kit, serviço e produto com variações não têm saldo próprio.';
            }
            if ($error) {
                $out[] = ['line' => $line, 'action' => 'error', 'name' => $label, 'message' => $error];

                continue;
            }
            $seen[$id.'|'.$storeId] = $line;
            $current = $storeId
                ? (float) (DB::table('store_inventory')->where('store_id', $storeId)->where('product_id', $id)->value('quantity') ?? 0)
                : (float) DB::table('products')->where('id', $id)->value('stock_quantity');
            $delta = round($qty - $current, 3);
            if (abs($delta) < 0.0005) {
                $out[] = ['line' => $line, 'action' => 'skip', 'name' => $label, 'message' => 'Saldo já é '.$this->fmt($qty).'.'];

                continue;
            }
            if ($apply) {
                $cost = $this->number($r['cost_price'] ?? null);
                $this->pdv->moveStock($tenantId, $id, $delta, 'import', $viewer, null, $storeId, 'Importação por planilha', $cost !== null && $delta > 0 ? $cost : null);
            }
            $out[] = ['line' => $line, 'action' => 'update', 'name' => $label,
                'message' => 'Saldo '.$this->fmt($current).' → '.$this->fmt($qty).($storeName !== '' ? ' na loja '.$storeName : '').'.'];
        }

        return $out;
    }

    // ------------------------------------------------------------------ clientes

    private function customers(string $tenantId, array $rows, bool $apply): array
    {
        $byPhone = [];
        $byDoc = [];
        $byEmail = [];
        DB::table('contacts')->where('tenant_id', $tenantId)->orderBy('created_at')->select(['id', 'phone', 'email', 'metadata'])
            ->chunk(2000, function ($chunk) use (&$byPhone, &$byDoc, &$byEmail) {
                foreach ($chunk as $c) {
                    if ($p = $this->phoneKey((string) $c->phone)) {
                        $byPhone[$p] ??= $c->id;
                    }
                    if ($c->email) {
                        $byEmail[mb_strtolower(trim($c->email))] ??= $c->id;
                    }
                    $doc = preg_replace('/\D/', '', (string) ((json_decode((string) $c->metadata, true) ?: [])['cpf_cnpj'] ?? ''));
                    if ($doc !== '') {
                        $byDoc[$doc] ??= $c->id;
                    }
                }
            });
        $seen = [];
        $out = [];
        foreach ($rows as $i => $r) {
            $line = (int) ($r['_line'] ?? $i + 2);
            $name = mb_substr(trim((string) ($r['name'] ?? '')), 0, 255);
            $phone = $this->phone((string) ($r['phone'] ?? ''));
            $email = mb_strtolower(trim((string) ($r['email'] ?? '')));
            $doc = preg_replace('/\D/', '', (string) ($r['cpf_cnpj'] ?? ''));
            $birth = trim((string) ($r['birth_date'] ?? '')) !== '' ? $this->date($r['birth_date']) : null;
            $limit = trim((string) ($r['credit_limit'] ?? '')) !== '' ? $this->number($r['credit_limit']) : null;
            $error = match (true) {
                $name === '' && ! $phone && $doc === '' => 'Linha sem nome, WhatsApp ou CPF/CNPJ.',
                trim((string) ($r['phone'] ?? '')) !== '' && ! $phone => 'WhatsApp inválido: "'.$r['phone'].'".',
                $doc !== '' && ! in_array(strlen($doc), [11, 14], true) => 'CPF/CNPJ inválido: "'.$r['cpf_cnpj'].'".',
                $email !== '' && ! filter_var($email, FILTER_VALIDATE_EMAIL) => 'E-mail inválido: "'.$email.'".',
                trim((string) ($r['birth_date'] ?? '')) !== '' && ! $birth => 'Data de nascimento inválida: "'.$r['birth_date'].'".',
                trim((string) ($r['credit_limit'] ?? '')) !== '' && ($limit === null || $limit < 0) => 'Limite de crédito inválido.',
                default => null,
            };
            $id = $error ? null : (($doc !== '' ? ($byDoc[$doc] ?? null) : null) ?? ($phone ? ($byPhone[$this->phoneKey($phone)] ?? null) : null) ?? ($email !== '' ? ($byEmail[$email] ?? null) : null));
            $key = $id ?? ($doc ?: ($phone ?: ($email ?: $name)));
            if (! $error && isset($seen[$key])) {
                $error = 'Repetido na planilha (mesmo cliente da linha '.$seen[$key].').';
            }
            if (! $error && ! $id && $name === '') {
                $error = 'Cliente novo precisa de nome.';
            }
            if ($error) {
                $out[] = ['line' => $line, 'action' => 'error', 'name' => $name, 'message' => $error];

                continue;
            }
            $seen[$key] = $line;
            $address = [];
            foreach (['logradouro', 'numero', 'complemento', 'bairro', 'municipio', 'uf', 'cep', 'ie'] as $f) {
                $v = trim((string) ($r[$f] ?? ''));
                if ($v !== '') {
                    $address[$f] = mb_substr($f === 'uf' ? mb_strtoupper($v) : $v, 0, 120);
                }
            }
            $tags = array_values(array_filter(array_map('trim', preg_split('/[;,|]/', (string) ($r['tags'] ?? '')) ?: [])));
            $current = $id ? DB::table('contacts')->where('id', $id)->first(['name', 'phone', 'email', 'metadata', 'tags', 'birth_date', 'credit_limit']) : null;
            $meta = $current ? (json_decode((string) $current->metadata, true) ?: []) : [];
            $newMeta = $meta;
            if ($doc !== '') {
                $newMeta['cpf_cnpj'] = $doc;
            }
            if ($address) {
                $newMeta['endereco'] = array_replace(is_array($meta['endereco'] ?? null) ? $meta['endereco'] : [], $address);
            }
            $oldTags = $current ? (json_decode((string) $current->tags, true) ?: []) : [];
            $d = array_filter([
                'name' => $name !== '' ? $name : null,
                'phone' => $phone,
                'email' => $email !== '' ? $email : null,
                'birth_date' => $birth,
                'credit_limit' => $limit,
            ], fn ($v) => $v !== null);
            if ($id) {
                $changes = [];
                foreach ($d as $f => $v) {
                    if ((string) ($current->{$f} ?? '') !== (string) $v && ! ($f === 'credit_limit' && (float) $current->{$f} === (float) $v)) {
                        $changes[$f] = $v;
                    }
                }
                if ($newMeta !== $meta) {
                    $changes['metadata'] = json_encode($newMeta, JSON_UNESCAPED_UNICODE);
                }
                $allTags = array_values(array_unique([...$oldTags, ...$tags]));
                if ($allTags !== $oldTags) {
                    $changes['tags'] = json_encode($allTags, JSON_UNESCAPED_UNICODE);
                }
                if (! $changes) {
                    $out[] = ['line' => $line, 'action' => 'skip', 'name' => $current->name, 'message' => 'Já está igual.'];

                    continue;
                }
                if ($apply) {
                    DB::table('contacts')->where('id', $id)->update($changes + ['updated_at' => now()->utc()]);
                }
                $labels = ['name' => 'nome', 'phone' => 'WhatsApp', 'email' => 'e-mail', 'birth_date' => 'nascimento', 'credit_limit' => 'limite', 'metadata' => 'CPF/CNPJ ou endereço', 'tags' => 'etiquetas'];
                $out[] = ['line' => $line, 'action' => 'update', 'name' => $current->name, 'message' => 'Muda: '.implode(', ', array_map(fn ($f) => $labels[$f], array_keys($changes))).'.'];
            } else {
                if ($apply) {
                    $newId = Schema::newId();
                    DB::table('contacts')->insert($d + ['id' => $newId, 'tenant_id' => $tenantId, 'metadata' => json_encode($newMeta ?: new \stdClass, JSON_UNESCAPED_UNICODE),
                        'tags' => json_encode($tags, JSON_UNESCAPED_UNICODE), 'created_at' => now()->utc(), 'updated_at' => now()->utc()]);
                    $seen[$newId] = $line;
                    if ($doc !== '') {
                        $byDoc[$doc] = $newId;
                    }
                    if ($phone) {
                        $byPhone[$this->phoneKey($phone)] = $newId;
                    }
                }
                $out[] = ['line' => $line, 'action' => 'create', 'name' => $name, 'message' => 'Cliente novo.'];
            }
        }

        return $out;
    }

    // ------------------------------------------------------------------ apoio

    private function productIndex(string $tenantId): array
    {
        $index = ['sku' => [], 'barcode' => [], 'gtin' => [], 'internal_code' => [], 'name' => [], 'names' => [], 'types' => []];
        DB::table('products')->where('tenant_id', $tenantId)->orderBy('created_at')->select(['id', 'name', 'sku', 'barcode', 'gtin', 'internal_code', 'product_type'])
            ->chunk(2000, function ($chunk) use (&$index) {
                foreach ($chunk as $p) {
                    $this->remember($index, $p->id, (array) $p);
                    $index['types'][$p->id] = $p->product_type ?? 'product';
                }
            });

        return $index;
    }

    private function remember(array &$index, string $id, array $d): void
    {
        foreach (['sku', 'barcode', 'gtin', 'internal_code'] as $f) {
            if (! empty($d[$f])) {
                $index[$f][mb_strtolower(trim((string) $d[$f]))] ??= $id;
            }
        }
        if (! empty($d['name'])) {
            $index['name'][$this->norm((string) $d['name'])] ??= $id;
            $index['names'][$id] = $d['name'];
        }
        $index['types'][$id] ??= 'product';
    }

    /** Acha pelo código (SKU, barras, GTIN, código interno); o nome só vale quando não veio código nenhum. */
    private function findProduct(array $index, array $d): ?string
    {
        foreach (['sku', 'barcode', 'gtin', 'internal_code'] as $f) {
            if (! empty($d[$f]) && ($id = $index[$f][mb_strtolower(trim((string) $d[$f]))] ?? null)) {
                return $id;
            }
        }
        foreach (['sku', 'barcode', 'gtin', 'internal_code'] as $f) {
            if (! empty($d[$f])) {
                return null;
            }
        }

        return ! empty($d['name']) ? ($index['name'][$this->norm((string) $d['name'])] ?? null) : null;
    }

    private function diff(string $table, string $id, array $d): array
    {
        $row = (array) DB::table($table)->where('id', $id)->first(array_keys($d));
        $changes = [];
        foreach ($d as $f => $v) {
            $old = $row[$f] ?? null;
            $same = is_float($v) || is_int($v) ? abs((float) $old - (float) $v) < 0.0001 && $old !== null
                : (is_bool($v) ? (bool) $old === $v : (in_array($f, ['sku', 'barcode', 'gtin', 'internal_code'], true)
                    ? mb_strtolower((string) $old) === mb_strtolower((string) $v) : (string) $old === (string) $v));
            if (! $same) {
                $changes[$f] = $v;
            }
        }

        return $changes;
    }

    /** Aceita 1.234,56 · 1234,56 · 1234.56 · R$ 12,00. */
    private function number(mixed $v): ?float
    {
        if (is_int($v) || is_float($v)) {
            return (float) $v;
        }
        $s = preg_replace('/[^\d,.\-]/', '', (string) $v);
        if ($s === '' || $s === '-') {
            return null;
        }
        if (str_contains($s, ',')) {
            $s = str_replace(['.', ','], ['', '.'], $s);
        }

        return is_numeric($s) ? round((float) $s, 4) : null;
    }

    private function bool(mixed $v): bool
    {
        return ! in_array($this->norm((string) $v), ['0', 'nao', 'n', 'false', 'inativo', 'no'], true);
    }

    /** dd/mm/aaaa, aaaa-mm-dd ou número de série do Excel. */
    private function date(mixed $v): ?string
    {
        $s = trim((string) $v);
        if (is_numeric($s) && (float) $s > 1000 && (float) $s < 80000) {
            return gmdate('Y-m-d', (int) round(((float) $s - 25569) * 86400));
        }
        if (preg_match('#^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$#', $s, $m) && checkdate((int) $m[2], (int) $m[1], (int) $m[3])) {
            return sprintf('%04d-%02d-%02d', $m[3], $m[2], $m[1]);
        }
        if (preg_match('#^(\d{4})-(\d{2})-(\d{2})#', $s, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return "$m[1]-$m[2]-$m[3]";
        }

        return null;
    }

    /** Mesmo formato do cadastro de contatos: +55 e só dígitos. */
    private function phone(string $v): ?string
    {
        $d = preg_replace('/\D/', '', $v);
        if ($d === '') {
            return null;
        }
        if (strlen($d) === 10 || strlen($d) === 11) {
            $d = '55'.$d;
        }

        return strlen($d) >= 12 && strlen($d) <= 15 ? '+'.$d : null;
    }

    /** Chave para achar o mesmo número com ou sem +, com ou sem o 9. */
    private function phoneKey(string $v): ?string
    {
        $d = preg_replace('/\D/', '', $v);
        if (strlen($d) < 10) {
            return null;
        }
        if (str_starts_with($d, '55') && strlen($d) === 13) {
            $d = substr($d, 0, 4).substr($d, 5);
        }

        return substr($d, -10);
    }

    private function norm(string $s): string
    {
        $s = mb_strtolower(trim($s));

        return preg_replace('/\s+/', ' ', strtr($s, ['á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ú' => 'u', 'ç' => 'c']));
    }

    private function fmt(float $n): string
    {
        return rtrim(rtrim(number_format($n, 3, ',', '.'), '0'), ',');
    }

    private function label(string $f): string
    {
        return [
            'name' => 'nome', 'sku' => 'código', 'barcode' => 'código de barras', 'gtin' => 'GTIN', 'internal_code' => 'código interno', 'category' => 'categoria',
            'description' => 'descrição', 'unit' => 'unidade', 'ncm' => 'NCM', 'cfop' => 'CFOP', 'cst' => 'CST', 'cest' => 'CEST', 'supplier_name' => 'fornecedor',
            'supplier_code' => 'código no fornecedor', 'stock_location' => 'localização', 'unit_price' => 'preço', 'cost_price' => 'custo', 'stock_min' => 'estoque mínimo',
            'wholesale_price' => 'preço de atacado', 'wholesale_min_qty' => 'atacado a partir de', 'commission_percent' => 'comissão', 'is_active' => 'ativo',
        ][$f] ?? $f;
    }
}
