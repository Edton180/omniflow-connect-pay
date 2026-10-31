<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

/**
 * Acesso aos dados pelo código do servidor (webhooks, rotinas, serviços).
 * Usa o mesmo caminho da API das telas (RestQuery), então as regras automáticas
 * de Hooks e as permissões valem igual. Os registros voltam já convertidos
 * (booleanos, JSON, datas ISO).
 *
 *   Store::system()->first('channels', ['id' => $id]);
 *   Store::system()->insert('messages', [...]);
 *   Store::as($viewer)->update('tickets', $id, ['status' => 'closed']);
 */
class Store
{
    public function __construct(private Viewer $viewer) {}

    public static function as(Viewer $viewer): self
    {
        return new self($viewer);
    }

    /** Usuário de sistema: acesso total, sem limite de empresa. */
    public static function system(): self
    {
        return new self(Viewer::service());
    }

    public function find(string $table, ?string $id): ?array
    {
        if (! $id) {
            return null;
        }

        return $this->first($table, [Schema::pk($table) => $id]);
    }

    public function first(string $table, array $where = [], array $order = [], string $select = '*'): ?array
    {
        $rows = $this->all($table, $where, $order, 1, $select);

        return $rows[0] ?? null;
    }

    public function all(string $table, array $where = [], array $order = [], ?int $limit = null, string $select = '*'): array
    {
        $req = [
            'table' => $table,
            'op' => 'select',
            'select' => $select,
            'filters' => self::filters($where),
            'order' => self::order($order),
        ];
        if ($limit !== null) {
            $req['limit'] = $limit;
        }

        return RestQuery::as($this->viewer)->run($req)['data'] ?? [];
    }

    public function exists(string $table, array $where): bool
    {
        $res = RestQuery::as($this->viewer)->run([
            'table' => $table, 'op' => 'select', 'filters' => self::filters($where), 'count' => true, 'head' => true,
        ]);

        return ($res['count'] ?? 0) > 0;
    }

    public function insert(string $table, array $values): array
    {
        return RestQuery::as($this->viewer)->run([
            'table' => $table, 'op' => 'insert', 'values' => $values, 'select' => '*', 'single' => 'single',
        ])['data'];
    }

    public function update(string $table, string $id, array $values): ?array
    {
        $rows = $this->updateWhere($table, [Schema::pk($table) => $id], $values);

        return $rows[0] ?? null;
    }

    public function updateWhere(string $table, array $where, array $values): array
    {
        return RestQuery::as($this->viewer)->run([
            'table' => $table, 'op' => 'update', 'values' => $values, 'filters' => self::filters($where), 'select' => '*',
        ])['data'] ?? [];
    }

    public function delete(string $table, string $id): void
    {
        RestQuery::as($this->viewer)->run([
            'table' => $table, 'op' => 'delete', 'filters' => self::filters([Schema::pk($table) => $id]),
        ]);
    }

    /** Mescla chaves num campo JSON sem apagar as demais. */
    public function mergeJson(string $table, string $id, string $column, array $patch): ?array
    {
        $row = $this->find($table, $id);
        if (! $row) {
            return null;
        }
        $current = is_array($row[$column] ?? null) ? $row[$column] : [];

        return $this->update($table, $id, [$column => array_replace($current, $patch)]);
    }

    /**
     * ['coluna' => valor] → igual; valor lista → "in"; null → "is null";
     * ['coluna' => ['op' => 'gte', 'value' => 10]] → operador explícito.
     */
    private static function filters(array $where): array
    {
        $out = [];
        foreach ($where as $col => $value) {
            if (is_array($value) && isset($value['op'])) {
                $out[] = ['column' => $col, 'op' => $value['op'], 'value' => $value['value'] ?? null, 'not' => $value['not'] ?? false];
            } elseif (is_array($value)) {
                $out[] = ['column' => $col, 'op' => 'in', 'value' => array_values($value)];
            } elseif ($value === null) {
                $out[] = ['column' => $col, 'op' => 'is', 'value' => null];
            } else {
                $out[] = ['column' => $col, 'op' => 'eq', 'value' => $value];
            }
        }

        return $out;
    }

    /** ['created_at' => 'desc'] */
    private static function order(array $order): array
    {
        $out = [];
        foreach ($order as $col => $dir) {
            $out[] = ['column' => $col, 'ascending' => strtolower((string) $dir) !== 'desc'];
        }

        return $out;
    }
}
