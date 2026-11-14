<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use Illuminate\Support\Facades\DB;
use App\Data\Store;

/**
 * Acha o contato da empresa pelo telefone, mesmo quando o número foi salvo de outro jeito.
 *
 * O WhatsApp entrega o número só com dígitos e com o código do país (5511988887777). O contato
 * pode ter sido cadastrado à mão como "(11) 98888-7777", "+55 11 98888-7777" ou "11988887777".
 * No Brasil ainda há o nono dígito: contas antigas chegam como 55 + DDD + 8 dígitos, e o mesmo
 * cliente costuma estar salvo com o 9 na frente (ou o contrário). Sem isso, a mensagem criava
 * um contato duplicado e a conversa não aparecia no cadastro certo.
 */
final class ContactMatcher
{
    public static function digits(?string $phone): string
    {
        return preg_replace('/\D+/', '', (string) $phone) ?? '';
    }

    /**
     * Formas equivalentes do mesmo número (só dígitos).
     *
     * @return list<string>
     */
    public static function variants(?string $phone): array
    {
        $d = ltrim(self::digits($phone), '0');
        if (strlen($d) < 8) {
            return $d === '' ? [] : [$d];
        }
        $out = [$d];
        // Brasil: com e sem o código do país, com e sem o nono dígito dos celulares
        $national = null;
        if (str_starts_with($d, '55') && in_array(strlen($d), [12, 13], true)) {
            $national = substr($d, 2);
        } elseif (in_array(strlen($d), [10, 11], true)) {
            $national = $d;
        }
        if ($national !== null) {
            $ddd = substr($national, 0, 2);
            $local = substr($national, 2);
            $locals = [$local];
            if (strlen($local) === 9 && $local[0] === '9') {
                $locals[] = substr($local, 1);
            } elseif (strlen($local) === 8 && in_array($local[0], ['6', '7', '8', '9'], true)) {
                $locals[] = '9'.$local;
            }
            foreach ($locals as $l) {
                $out[] = $ddd.$l;
                $out[] = '55'.$ddd.$l;
            }
        }

        return array_values(array_unique($out));
    }

    /** Contato da empresa com este telefone (igual ou equivalente). */
    public static function findByPhone(string $tenantId, ?string $phone): ?array
    {
        $digits = self::digits($phone);
        if ($digits === '') {
            return null;
        }
        $db = Store::system();
        $exact = $db->first('contacts', ['tenant_id' => $tenantId, 'phone' => $digits]);
        if ($exact) {
            return $exact;
        }
        $variants = self::variants($digits);
        // Candidatos pelos 4 últimos dígitos (funciona em qualquer banco e com número formatado);
        // a comparação exata é feita aqui, só com dígitos.
        $rows = DB::table('contacts')->where('tenant_id', $tenantId)->whereNotNull('phone')
            ->where('phone', 'like', '%'.substr($digits, -4))
            ->orderBy('created_at')->limit(500)->get(['id', 'phone']);
        foreach ($rows as $row) {
            if (array_intersect(self::variants($row->phone), $variants)) {
                return $db->find('contacts', $row->id);
            }
        }

        return null;
    }
}
