<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Executa as consultas da API de dados (/api/data/{tabela}): leitura com filtros,
 * ordenação, contagem e tabelas relacionadas; inclusão, alteração, upsert e exclusão.
 * Todas as operações passam pelas regras de acesso (Access) e pelos gatilhos (Hooks).
 */
class RestQuery
{
    private const OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in', 'contains', 'containedBy', 'cs', 'cd', 'overlaps', 'ov', 'match', 'fts', 'plfts', 'phfts', 'wfts'];

    /** @var list<string>|null empresas com dados do cliente mascarados para este usuário */
    private ?array $maskedTenants = null;

    public function __construct(private Viewer $viewer) {}

    public static function as(Viewer $viewer): self
    {
        return new self($viewer);
    }

    /**
     * @param  array  $req  {table, op, select, filters, order, limit, offset, single, count, head, values, onConflict, ignoreDuplicates, returning}
     * @return array{data: mixed, count: ?int}
     */
    public function run(array $req): array
    {
        $table = (string) ($req['table'] ?? '');
        Schema::table($table);
        $op = $req['op'] ?? 'select';

        return match ($op) {
            'select' => $this->select($table, $req),
            'insert' => $this->insert($table, $req),
            'upsert' => $this->upsert($table, $req),
            'update' => $this->update($table, $req),
            'delete' => $this->delete($table, $req),
            default => throw new DataException("Operação inválida: {$op}"),
        };
    }

    // ------------------------------------------------------------------ leitura

    public function select(string $table, array $req): array
    {
        $parsed = SelectParser::parse($req['select'] ?? '*');
        $q = DB::table($table);
        Access::scope($q, $table, 'select', $this->viewer);
        $this->applyFilters($q, $table, $req['filters'] ?? [], $parsed);
        $this->applyInnerEmbeds($q, $table, $parsed);

        $count = null;
        if (! empty($req['count'])) {
            $count = (clone $q)->count();
        }
        if (! empty($req['head'])) {
            return ['data' => null, 'count' => $count];
        }

        foreach ($req['order'] ?? [] as $o) {
            if (! empty($o['foreignTable'])) {
                continue;
            }
            $col = $this->column($table, $o['column'] ?? '');
            $asc = ($o['ascending'] ?? true) !== false;
            if (array_key_exists('nullsFirst', $o) && $o['nullsFirst'] !== null) {
                $q->orderByRaw("{$col} IS NULL ".($o['nullsFirst'] ? 'DESC' : 'ASC'));
            }
            $q->orderByRaw($col.($asc ? ' ASC' : ' DESC'));
        }
        if (isset($req['offset'])) {
            $q->offset(max(0, (int) $req['offset']));
        }
        $single = $req['single'] ?? null;
        if (isset($req['limit'])) {
            $q->limit(max(0, (int) $req['limit']));
        } elseif ($single) {
            $q->limit(2);
        } elseif (isset($req['offset'])) {
            $q->limit(PHP_INT_MAX);
        }

        $rows = $q->get()->map(fn ($r) => (array) $r)->all();
        $rows = $this->shape($table, $rows, $parsed);

        if ($single) {
            if (count($rows) > 1) {
                throw new DataException('A consulta retornou mais de um registro.', 406, 'PGRST116');
            }
            if (! $rows) {
                if ($single === 'single') {
                    throw new DataException('Nenhum registro encontrado.', 406, 'PGRST116');
                }

                return ['data' => null, 'count' => $count];
            }

            return ['data' => $rows[0], 'count' => $count];
        }

        return ['data' => $rows, 'count' => $count];
    }

    /** Monta o resultado: colunas pedidas, tipos convertidos e tabelas relacionadas. */
    private function shape(string $table, array $rows, array $parsed): array
    {
        if (! $rows) {
            return [];
        }
        $out = [];
        foreach ($rows as $row) {
            $item = [];
            if ($parsed['star'] || (! $parsed['columns'] && ! $parsed['embeds'])) {
                foreach ($row as $k => $v) {
                    $item[$k] = Schema::castOut($table, $k, $v);
                }
            }
            foreach ($parsed['columns'] as $c) {
                $name = $c['name'];
                if (str_contains($name, '->')) {
                    $item[$c['alias'] === $name ? $this->jsonAlias($name) : $c['alias']] = $this->jsonPath($table, $row, $name);

                    continue;
                }
                if (! Schema::hasColumn($table, $name)) {
                    throw new DataException("Coluna desconhecida: {$table}.{$name}", 400, '42703');
                }
                $item[$c['alias']] = Schema::castOut($table, $name, $row[$name] ?? null);
            }
            $out[] = in_array($table, ['contacts', 'crm_leads'], true) ? $this->maskContact($row, $item, $parsed) : $item;
        }

        foreach ($parsed['embeds'] as $e) {
            $rel = Schema::relation($table, $e['name'], $e['hint']);
            $keys = array_values(array_unique(array_filter(array_column($rows, $rel['local']), fn ($v) => $v !== null)));
            $related = [];
            if ($keys) {
                $q = DB::table($rel['table'])->whereIn($rel['foreign'], $keys);
                Access::scope($q, $rel['table'], 'select', $this->viewer);
                $sub = $e['select'];
                $relRows = $q->get()->map(fn ($r) => (array) $r)->all();
                $shaped = $this->shape($rel['table'], $relRows, $sub);
                foreach ($relRows as $i => $rr) {
                    $related[(string) $rr[$rel['foreign']]][] = $shaped[$i];
                }
            }
            foreach ($rows as $i => $row) {
                $k = $row[$rel['local']] ?? null;
                $list = $k !== null ? ($related[(string) $k] ?? []) : [];
                $out[$i][$e['alias']] = $rel['many'] ? $list : ($list[0] ?? null);
            }
            if ($e['inner']) {
                $out = array_values(array_filter($out, fn ($r) => $rel['many'] ? ! empty($r[$e['alias']]) : $r[$e['alias']] !== null));
            }
        }

        return $out;
    }

    /**
     * LGPD: telefone e e-mail mascarados para atendentes quando a empresa pede (Access::maskedContactTenants).
     * Vale para o contato e para a cópia no lead do CRM, e pela coluna de origem (um apelido não escapa).
     */
    private function maskContact(array $row, array $item, array $parsed): array
    {
        $this->maskedTenants ??= Access::maskedContactTenants($this->viewer);
        if (! in_array((string) ($row['tenant_id'] ?? ''), $this->maskedTenants, true)) {
            return $item;
        }
        $keys = ['phone' => [], 'email' => []];
        if ($parsed['star'] || (! $parsed['columns'] && ! $parsed['embeds'])) {
            $keys = ['phone' => ['phone'], 'email' => ['email']];
        }
        foreach ($parsed['columns'] as $c) {
            if (isset($keys[$c['name']])) {
                $keys[$c['name']][] = $c['alias'];
            }
        }
        foreach ($keys['phone'] as $k) {
            if (array_key_exists($k, $item)) {
                $item[$k] = Access::maskPhone($item[$k]);
            }
        }
        foreach ($keys['email'] as $k) {
            if (array_key_exists($k, $item)) {
                $item[$k] = Access::maskEmail($item[$k]);
            }
        }

        return $item;
    }

    private function jsonAlias(string $expr): string
    {
        $parts = preg_split('/->>?/', $expr);

        return end($parts);
    }

    private function jsonPath(string $table, array $row, string $expr): mixed
    {
        $parts = preg_split('/->>?/', $expr);
        $col = array_shift($parts);
        $val = Schema::castOut($table, $col, $row[$col] ?? null);
        foreach ($parts as $p) {
            $p = trim($p, "'\"");
            $val = is_array($val) ? ($val[$p] ?? null) : null;
        }

        return $val;
    }

    /** Embeds com !inner: só traz registros que têm o relacionado. */
    private function applyInnerEmbeds(Builder $q, string $table, array $parsed): void
    {
        foreach ($parsed['embeds'] as $e) {
            if (! $e['inner']) {
                continue;
            }
            $rel = Schema::relation($table, $e['name'], $e['hint']);
            $q->whereExists(function (Builder $sub) use ($rel, $table) {
                $sub->selectRaw('1')->from($rel['table'].' as __r')
                    ->whereColumn('__r.'.$rel['foreign'], $table.'.'.$rel['local']);
                Access::scope($sub, $rel['table'], 'select', $this->viewer, '__r');
            });
        }
    }

    // ------------------------------------------------------------------ filtros

    private function column(string $table, string $name, string $prefix = ''): string
    {
        if (str_contains($name, '->')) {
            $parts = preg_split('/(->>?)/', $name, -1, PREG_SPLIT_DELIM_CAPTURE);
            $col = array_shift($parts);
            if (! Schema::hasColumn($table, $col)) {
                throw new DataException("Coluna desconhecida: {$table}.{$col}", 400, '42703');
            }
            $path = '$';
            $unquote = false;
            for ($i = 0; $i < count($parts); $i += 2) {
                $unquote = $parts[$i] === '->>';
                $key = trim($parts[$i + 1] ?? '', "'\"");
                if (! preg_match('/^[a-zA-Z0-9_]+$/', $key)) {
                    throw new DataException("Caminho JSON inválido: {$name}");
                }
                $path .= ctype_digit($key) ? "[{$key}]" : ".{$key}";
            }
            $expr = "JSON_EXTRACT({$prefix}`{$col}`, '{$path}')";

            return $unquote ? "JSON_UNQUOTE({$expr})" : $expr;
        }
        if (! preg_match('/^[a-zA-Z0-9_]+$/', $name) || ! Schema::hasColumn($table, $name)) {
            throw new DataException("Coluna desconhecida: {$table}.{$name}", 400, '42703');
        }

        return "{$prefix}`{$name}`";
    }

    public function applyFilters(Builder $q, string $table, array $filters, ?array $parsed = null): void
    {
        foreach ($filters as $f) {
            if (isset($f['or'])) {
                $q->where(fn (Builder $w) => $this->applyOrString($w, $table, (string) $f['or']));

                continue;
            }
            $col = (string) ($f['column'] ?? '');
            $op = (string) ($f['op'] ?? 'eq');
            $value = $f['value'] ?? null;
            $negate = ! empty($f['not']);

            if ($op === 'match' && is_array($value)) {
                foreach ($value as $k => $v) {
                    $this->condition($q, $table, (string) $k, 'eq', $v, false);
                }

                continue;
            }

            // filtro em tabela relacionada: "ticket.tenant_id"
            if (str_contains($col, '.') && ! str_contains($col, '->')) {
                [$alias, $relCol] = explode('.', $col, 2);
                $embed = null;
                foreach ($parsed['embeds'] ?? [] as $e) {
                    if ($e['alias'] === $alias || $e['name'] === $alias) {
                        $embed = $e;
                    }
                }
                $rel = Schema::relation($table, $embed['name'] ?? $alias, $embed['hint'] ?? null);
                $q->whereExists(function (Builder $sub) use ($rel, $table, $relCol, $op, $value, $negate) {
                    $sub->selectRaw('1')->from($rel['table'])
                        ->whereColumn($rel['table'].'.'.$rel['foreign'], $table.'.'.$rel['local']);
                    // O filtro só enxerga o que a pessoa pode ler na tabela relacionada (senão daria
                    // para descobrir, por tentativa, valores de colunas que ela não pode ver)
                    Access::scope($sub, $rel['table'], 'select', $this->viewer, $rel['table']);
                    $this->condition($sub, $rel['table'], $relCol, $op, $value, $negate, $rel['table'].'.');
                });

                continue;
            }

            $this->condition($q, $table, $col, $op, $value, $negate);
        }
    }

    private function condition(Builder $q, string $table, string $col, string $op, mixed $value, bool $negate, string $prefix = '', string $boolean = 'and'): void
    {
        if (! in_array($op, self::OPS, true)) {
            throw new DataException("Operador inválido: {$op}");
        }
        $expr = $this->column($table, $col, $prefix ? '`'.rtrim($prefix, '.').'`.' : '');
        $plain = preg_match('/^[a-zA-Z0-9_]+$/', $col) === 1;
        $cast = fn ($v) => $plain ? Schema::castIn($table, $col, $v) : $v;
        $not = $negate ? 'NOT ' : '';

        $sql = null;
        $bindings = [];
        switch ($op) {
            case 'eq': case 'neq': case 'gt': case 'gte': case 'lt': case 'lte':
                $sym = ['eq' => '=', 'neq' => '<>', 'gt' => '>', 'gte' => '>=', 'lt' => '<', 'lte' => '<='][$op];
                if ($value === null) {
                    $sql = $expr.($op === 'neq' ? ' IS NOT NULL' : ' IS NULL');
                } else {
                    $sql = "{$expr} {$sym} ?";
                    $bindings[] = $cast($value);
                }
                break;
            case 'like': case 'ilike':
                $sql = $op === 'ilike' ? "LOWER({$expr}) LIKE LOWER(?)" : "{$expr} LIKE ?";
                $bindings[] = str_replace('*', '%', (string) $value);
                break;
            case 'is':
                $v = is_string($value) ? strtolower($value) : $value;
                if ($v === null || $v === 'null') {
                    $sql = "{$expr} IS NULL";
                } elseif ($v === true || $v === 'true') {
                    $sql = "{$expr} = 1";
                } elseif ($v === false || $v === 'false') {
                    $sql = "{$expr} = 0";
                } else {
                    throw new DataException('Valor inválido para "is"');
                }
                break;
            case 'in':
                $list = is_array($value) ? $value : array_map('trim', explode(',', trim((string) $value, '()')));
                $list = array_values(array_map($cast, $list));
                if (! $list) {
                    $sql = '1 = 0';
                } else {
                    $sql = $expr.' IN ('.implode(',', array_fill(0, count($list), '?')).')';
                    $bindings = $list;
                }
                break;
            case 'contains': case 'cs':
                if (is_string($value) && ! in_array(Schema::type($table, $col), ['json', 'array'], true)) {
                    $sql = "{$expr} LIKE ?";
                    $bindings[] = '%'.$value.'%';
                } else {
                    $sql = "JSON_CONTAINS({$expr}, ?)";
                    $bindings[] = json_encode($this->pgArray($value), JSON_UNESCAPED_UNICODE);
                }
                break;
            case 'containedBy': case 'cd':
                $sql = "JSON_CONTAINS(?, {$expr})";
                $bindings[] = json_encode($this->pgArray($value), JSON_UNESCAPED_UNICODE);
                break;
            case 'overlaps': case 'ov':
                $sql = "JSON_OVERLAPS({$expr}, ?)";
                $bindings[] = json_encode($this->pgArray($value), JSON_UNESCAPED_UNICODE);
                break;
            case 'fts': case 'plfts': case 'phfts': case 'wfts':
                $sql = "{$expr} LIKE ?";
                $bindings[] = '%'.trim((string) $value, "'").'%';
                break;
        }
        $q->whereRaw($not.'('.$sql.')', $bindings, $boolean);
    }

    /** Converte "{a,b}" (formato de array do Postgres) para lista. */
    private function pgArray(mixed $v): mixed
    {
        if (is_string($v) && str_starts_with($v, '{') && str_ends_with($v, '}') && json_decode($v) === null) {
            return array_map(fn ($x) => trim($x, '"'), array_filter(explode(',', substr($v, 1, -1)), 'strlen'));
        }

        return $v;
    }

    /** Filtro "or" no formato "coluna.op.valor,coluna.op.valor" (aceita and(...) aninhado). */
    private function applyOrString(Builder $q, string $table, string $expr, string $boolean = 'or'): void
    {
        foreach (SelectParser::split($expr) as $part) {
            $part = trim($part);
            if ($part === '') {
                continue;
            }
            if (preg_match('/^(and|or)\((.*)\)$/', $part, $m)) {
                $inner = $m[2];
                $mode = $m[1];
                $q->where(function (Builder $w) use ($table, $inner, $mode) {
                    $this->applyOrString($w, $table, $inner, $mode);
                }, null, null, $boolean);

                continue;
            }
            if (! preg_match('/^(.+?)\.(not\.)?([a-zA-Z]+)\.(.*)$/s', $part, $m)) {
                throw new DataException("Filtro inválido: {$part}");
            }
            [, $col, $not, $op, $val] = $m;
            if ($op === 'in') {
                $val = array_map(fn ($x) => trim($x, '"'), explode(',', trim($val, '()')));
            } elseif ($op === 'is') {
                $val = $val === 'null' ? null : $val;
            } elseif (in_array($op, ['like', 'ilike'], true)) {
                $val = str_replace('*', '%', $val);
            }
            $this->condition($q, $table, $col, $op, $val, $not !== '', '', $boolean);
        }
    }

    // ------------------------------------------------------------------ escrita

    private function rowsFromValues(mixed $values): array
    {
        if (! is_array($values) || ! $values) {
            throw new DataException('Nenhum dado enviado.');
        }

        return array_is_list($values) ? $values : [$values];
    }

    private function prepareRow(string $table, array $row, bool $isInsert): array
    {
        $clean = [];
        foreach ($row as $k => $v) {
            if (! Schema::hasColumn($table, $k)) {
                throw new DataException("Coluna desconhecida: {$table}.{$k}", 400, 'PGRST204');
            }
            $clean[$k] = Schema::castIn($table, $k, $v);
        }
        $def = Schema::table($table);
        $pk = Schema::pk($table);
        if ($isInsert && ! empty($def['uuid_pk']) && empty($clean[$pk])) {
            $clean[$pk] = Schema::newId();
        }

        return $clean;
    }

    public function insert(string $table, array $req): array
    {
        if (Schema::isView($table)) {
            throw new DataException('Somente leitura.', 405);
        }
        $rows = $this->rowsFromValues($req['values'] ?? null);
        $pk = Schema::pk($table);
        $ids = DB::transaction(function () use ($table, $rows, $pk) {
            $ids = [];
            foreach ($rows as $row) {
                $clean = $this->prepareRow($table, (array) $row, true);
                $clean = Hooks::beforeInsert($table, $clean, $this->viewer);
                DB::table($table)->insert($clean);
                $ids[] = $clean[$pk];
                // Confere a permissão antes dos efeitos (envio de mensagem, webhooks): nada sai sem ela
                Access::verify($table, 'insert', $this->viewer, [$clean[$pk]]);
                Hooks::afterInsert($table, $this->fetch($table, $clean[$pk]), $this->viewer);
            }

            return $ids;
        });

        return $this->returning($table, $ids, $req, count($rows) > 1 || array_is_list($req['values']));
    }

    public function upsert(string $table, array $req): array
    {
        if (Schema::isView($table)) {
            throw new DataException('Somente leitura.', 405);
        }
        $rows = $this->rowsFromValues($req['values'] ?? null);
        $pk = Schema::pk($table);
        $conflict = array_filter(array_map('trim', explode(',', (string) ($req['onConflict'] ?? $pk))));
        $ignore = ! empty($req['ignoreDuplicates']);

        $ids = DB::transaction(function () use ($table, $rows, $pk, $conflict, $ignore) {
            $ids = [];
            foreach ($rows as $row) {
                $row = (array) $row;
                $find = DB::table($table);
                $hasKeys = true;
                foreach ($conflict as $c) {
                    if (! array_key_exists($c, $row)) {
                        $hasKeys = false;
                        break;
                    }
                    $row[$c] === null ? $find->whereNull($c) : $find->where($c, Schema::castIn($table, $c, $row[$c]));
                }
                $existing = $hasKeys ? $find->first() : null;
                if ($existing) {
                    $id = $existing->{$pk};
                    if (! $ignore) {
                        Access::verify($table, 'update', $this->viewer, [$id]);
                        $clean = $this->prepareRow($table, $row, false);
                        unset($clean[$pk]);
                        $old = (array) $existing;
                        $clean = Hooks::beforeUpdate($table, $clean, $old, $this->viewer);
                        if ($clean) {
                            DB::table($table)->where($pk, $id)->update($clean);
                        }
                        Access::verify($table, 'update', $this->viewer, [$id]);
                        Hooks::afterUpdate($table, $this->fetch($table, $id), $old, $this->viewer);
                    }
                    $ids[] = $id;
                } else {
                    $clean = $this->prepareRow($table, $row, true);
                    $clean = Hooks::beforeInsert($table, $clean, $this->viewer);
                    DB::table($table)->insert($clean);
                    Access::verify($table, 'insert', $this->viewer, [$clean[$pk]]);
                    Hooks::afterInsert($table, $this->fetch($table, $clean[$pk]), $this->viewer);
                    $ids[] = $clean[$pk];
                }
            }

            return $ids;
        });

        return $this->returning($table, $ids, $req, array_is_list($req['values']));
    }

    public function update(string $table, array $req): array
    {
        if (Schema::isView($table)) {
            throw new DataException('Somente leitura.', 405);
        }
        $values = $req['values'] ?? null;
        if (! is_array($values) || ! $values || array_is_list($values)) {
            throw new DataException('Envie os campos a alterar.');
        }
        $pk = Schema::pk($table);
        $ids = DB::transaction(function () use ($table, $req, $values, $pk) {
            $q = DB::table($table);
            Access::scope($q, $table, 'update', $this->viewer);
            $this->applyFilters($q, $table, $req['filters'] ?? []);
            $olds = $q->lockForUpdate()->get()->map(fn ($r) => (array) $r)->all();
            $ids = array_column($olds, $pk);
            foreach ($olds as $old) {
                $clean = $this->prepareRow($table, $values, false);
                $clean = Hooks::beforeUpdate($table, $clean, $old, $this->viewer);
                if ($clean) {
                    DB::table($table)->where($pk, $old[$pk])->update($clean);
                }
                Access::verify($table, 'update', $this->viewer, [$old[$pk]]);
                $new = $this->fetch($table, $old[$pk]);
                Hooks::afterUpdate($table, $new, $old, $this->viewer);
            }

            return $ids;
        });

        return $this->returning($table, $ids, $req, true);
    }

    public function delete(string $table, array $req): array
    {
        if (Schema::isView($table)) {
            throw new DataException('Somente leitura.', 405);
        }
        if (empty($req['filters'])) {
            throw new DataException('Exclusão sem filtro não é permitida.', 400);
        }
        $pk = Schema::pk($table);
        $data = DB::transaction(function () use ($table, $req, $pk) {
            $q = DB::table($table);
            Access::scope($q, $table, 'delete', $this->viewer);
            $this->applyFilters($q, $table, $req['filters']);
            $olds = $q->get()->map(fn ($r) => (array) $r)->all();
            $ids = array_column($olds, $pk);
            if ($ids) {
                foreach ($olds as $old) {
                    Hooks::beforeDelete($table, $old, $this->viewer);
                }
                DB::table($table)->whereIn($pk, $ids)->delete();
                foreach ($olds as $old) {
                    Hooks::afterDelete($table, $old, $this->viewer);
                }
            }

            return array_map(fn ($r) => $this->castRow($table, $r), $olds);
        });

        if (! array_key_exists('select', $req) || $req['select'] === null) {
            return ['data' => null, 'count' => count($data)];
        }

        return ['data' => $this->single($data, $req), 'count' => count($data)];
    }

    private function fetch(string $table, mixed $id): array
    {
        return (array) DB::table($table)->where(Schema::pk($table), $id)->first();
    }

    private function castRow(string $table, array $row): array
    {
        foreach ($row as $k => $v) {
            $row[$k] = Schema::castOut($table, $k, $v);
        }

        return $row;
    }

    /** Depois de gravar: devolve os registros quando a tela pediu .select(). */
    private function returning(string $table, array $ids, array $req, bool $list): array
    {
        if (! array_key_exists('select', $req) || $req['select'] === null) {
            return ['data' => null, 'count' => count($ids)];
        }
        if (! $ids) {
            return ['data' => $this->single([], $req, $list), 'count' => 0];
        }
        $parsed = SelectParser::parse($req['select']);
        $pk = Schema::pk($table);
        $rows = DB::table($table)->whereIn($pk, $ids)->get()->map(fn ($r) => (array) $r)->all();
        // preserva a ordem de gravação
        $pos = array_flip(array_map('strval', $ids));
        usort($rows, fn ($a, $b) => ($pos[(string) $a[$pk]] ?? 0) <=> ($pos[(string) $b[$pk]] ?? 0));
        $shaped = $this->shape($table, $rows, $parsed);

        return ['data' => $this->single($shaped, $req, $list), 'count' => count($ids)];
    }

    private function single(array $rows, array $req, bool $list = true): mixed
    {
        $single = $req['single'] ?? null;
        if (! $single) {
            return $rows;
        }
        if (count($rows) > 1) {
            throw new DataException('A operação afetou mais de um registro.', 406, 'PGRST116');
        }
        if (! $rows && $single === 'single') {
            throw new DataException('Nenhum registro encontrado.', 406, 'PGRST116');
        }

        return $rows[0] ?? null;
    }
}
