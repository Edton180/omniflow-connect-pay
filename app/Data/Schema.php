<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Support\Str;

/**
 * Mapa das tabelas (app/Data/schema.php): colunas, tipos e relações.
 */
class Schema
{
    private static ?array $tables = null;

    public static function tables(): array
    {
        return self::$tables ??= require __DIR__.'/schema.php';
    }

    public static function has(string $table): bool
    {
        return isset(self::tables()[$table]);
    }

    public static function table(string $table): array
    {
        $t = self::tables()[$table] ?? null;
        if (! $t) {
            throw new DataException("Tabela desconhecida: {$table}", 404);
        }

        return $t;
    }

    public static function columns(string $table): array
    {
        return self::table($table)['columns'];
    }

    public static function hasColumn(string $table, string $column): bool
    {
        return isset(self::table($table)['columns'][$column]);
    }

    public static function type(string $table, string $column): ?string
    {
        return self::table($table)['columns'][$column] ?? null;
    }

    public static function pk(string $table): string
    {
        return self::table($table)['pk'] ?? 'id';
    }

    public static function isView(string $table): bool
    {
        return (bool) (self::table($table)['view'] ?? false);
    }

    /**
     * Encontra a relação entre $from e o nome usado no select (tabela ou coluna).
     *
     * @return array{table: string, local: string, foreign: string, many: bool}
     */
    public static function relation(string $from, string $name, ?string $hint = null): array
    {
        $base = self::table($from);

        // "alias:coluna_fk(...)": a coluna da tabela base aponta para outra tabela
        foreach ($base['fks'] as $fk) {
            if ($fk['column'] === $name) {
                return ['table' => self::alias($fk['table']), 'local' => $fk['column'], 'foreign' => $fk['ref'], 'many' => false];
            }
        }

        $target = $name;
        if (! self::has($target)) {
            throw new DataException("Relação desconhecida: {$from} → {$name}", 400);
        }
        $targetDef = self::table($target);
        $matches = fn (string $t) => $t === $target || ($target === 'profiles' && $t === 'users');

        if ($hint) {
            foreach ($base['fks'] as $fk) {
                if (($fk['name'] === $hint || $fk['column'] === $hint) && $matches($fk['table'])) {
                    return ['table' => $target, 'local' => $fk['column'], 'foreign' => $fk['ref'], 'many' => false];
                }
            }
            foreach ($targetDef['fks'] as $fk) {
                if (($fk['name'] === $hint || $fk['column'] === $hint) && ($fk['table'] === $from || ($from === 'profiles' && $fk['table'] === 'users'))) {
                    return ['table' => $target, 'local' => $fk['ref'], 'foreign' => $fk['column'], 'many' => true];
                }
            }
        }

        // muitos-para-um: base.coluna → alvo.id. Com mais de uma coluna para o mesmo alvo
        // (ex.: invoices.tenant_id e invoices.billed_by_tenant_id), vale a coluna "<alvo>_id".
        $toTarget = array_values(array_filter($base['fks'], fn ($fk) => $matches($fk['table'])));
        if ($toTarget) {
            $natural = \Illuminate\Support\Str::singular($target).'_id';
            $fk = collect($toTarget)->firstWhere('column', $natural) ?? $toTarget[0];

            return ['table' => $target, 'local' => $fk['column'], 'foreign' => $fk['ref'], 'many' => false];
        }
        // um-para-muitos: alvo.coluna → base.id
        foreach ($targetDef['fks'] as $fk) {
            if ($fk['table'] === $from || ($from === 'profiles' && $fk['table'] === 'users')) {
                return ['table' => $target, 'local' => $fk['ref'], 'foreign' => $fk['column'], 'many' => true];
            }
        }

        throw new DataException("Sem relação entre {$from} e {$target}", 400);
    }

    /** Os perfis usam o mesmo id do usuário: relações com "users" são lidas em "profiles". */
    private static function alias(string $table): string
    {
        return $table === 'users' ? 'profiles' : $table;
    }

    /** Valor do banco → JSON para a interface. */
    public static function castOut(string $table, string $column, mixed $value): mixed
    {
        if ($value === null) {
            return null;
        }

        return match (self::type($table, $column)) {
            'bool' => (bool) $value,
            'int' => (int) $value,
            'float' => (float) $value,
            'json', 'array' => is_string($value) ? json_decode($value, true) : $value,
            'datetime' => self::isoDate($value),
            default => $value,
        };
    }

    /** Valor recebido da interface → valor para o banco. */
    public static function castIn(string $table, string $column, mixed $value): mixed
    {
        if ($value === null) {
            return null;
        }

        return match (self::type($table, $column)) {
            'bool' => filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) ? 1 : 0,
            'int' => is_numeric($value) ? (int) $value : ($value === '' ? null : $value),
            'float' => is_numeric($value) ? $value : ($value === '' ? null : $value),
            'json', 'array' => is_string($value) && self::looksLikeJson($value) ? $value : json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'datetime' => self::dbDate($value),
            'date' => $value === '' ? null : substr((string) $value, 0, 10),
            'uuid' => $value === '' ? null : $value,
            default => is_array($value) || is_object($value) ? json_encode($value, JSON_UNESCAPED_UNICODE) : $value,
        };
    }

    private static function looksLikeJson(string $v): bool
    {
        $t = ltrim($v);

        return $t !== '' && ($t[0] === '{' || $t[0] === '[') && json_decode($v) !== null;
    }

    public static function isoDate(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        $d = $value instanceof DateTimeInterface ? CarbonImmutable::instance($value) : CarbonImmutable::parse((string) $value, 'UTC');

        return $d->utc()->format('Y-m-d\TH:i:s.uP');
    }

    public static function dbDate(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        try {
            $d = $value instanceof DateTimeInterface ? CarbonImmutable::instance($value) : CarbonImmutable::parse((string) $value, 'UTC');
        } catch (\Throwable) {
            throw new DataException("Data inválida: {$value}", 400);
        }

        return $d->utc()->format('Y-m-d H:i:s.u');
    }

    public static function newId(): string
    {
        return (string) Str::uuid();
    }
}
