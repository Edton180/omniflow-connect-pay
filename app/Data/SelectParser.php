<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Data;

/**
 * Interpreta o texto do select no formato usado pelas telas:
 *   "*, contact:contacts(name, phone), assigned:profiles!tickets_assigned_to_fkey(full_name)"
 */
class SelectParser
{
    /**
     * @return array{columns: array<int, array{name: string, alias: string}>, star: bool, embeds: array<int, array>}
     */
    public static function parse(?string $select): array
    {
        $select = trim((string) $select);
        if ($select === '') {
            $select = '*';
        }
        $out = ['columns' => [], 'star' => false, 'embeds' => []];
        foreach (self::split($select) as $part) {
            $part = trim($part);
            if ($part === '') {
                continue;
            }
            if ($part === '*') {
                $out['star'] = true;

                continue;
            }
            $paren = strpos($part, '(');
            if ($paren !== false && str_ends_with($part, ')')) {
                $head = trim(substr($part, 0, $paren));
                $inner = substr($part, $paren + 1, -1);
                $alias = null;
                if (str_contains($head, ':')) {
                    [$alias, $head] = array_map('trim', explode(':', $head, 2));
                }
                $bits = explode('!', $head);
                $name = array_shift($bits);
                $inner_join = false;
                $hint = null;
                foreach ($bits as $b) {
                    if ($b === 'inner') {
                        $inner_join = true;
                    } elseif ($b !== 'left') {
                        $hint = $b;
                    }
                }
                $out['embeds'][] = [
                    'alias' => $alias ?? $name,
                    'name' => $name,
                    'hint' => $hint,
                    'inner' => $inner_join,
                    'select' => self::parse($inner),
                ];

                continue;
            }
            // coluna, "alias:coluna" ou "coluna::tipo"
            $alias = null;
            if (preg_match('/^([a-zA-Z0-9_]+):(?!:)(.+)$/', $part, $m)) {
                $alias = $m[1];
                $part = $m[2];
            }
            $part = preg_replace('/::[a-z0-9_ ]+$/i', '', $part);
            $out['columns'][] = ['name' => $part, 'alias' => $alias ?? $part];
        }

        return $out;
    }

    /** Divide por vírgula fora de parênteses. */
    public static function split(string $s): array
    {
        $parts = [];
        $depth = 0;
        $cur = '';
        $len = strlen($s);
        for ($i = 0; $i < $len; $i++) {
            $c = $s[$i];
            if ($c === '(') {
                $depth++;
            } elseif ($c === ')') {
                $depth--;
            }
            if ($c === ',' && $depth === 0) {
                $parts[] = $cur;
                $cur = '';

                continue;
            }
            $cur .= $c;
        }
        $parts[] = $cur;

        return $parts;
    }
}
