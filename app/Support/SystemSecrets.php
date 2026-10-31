<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Schema;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * Chaves e segredos globais (tela Super admin › Configurações de API).
 * Ficam criptografados com a APP_KEY. Variáveis de ambiente de mesmo nome têm
 * prioridade.
 */
class SystemSecrets
{
    public static function get(string $name): ?string
    {
        $env = env($name);
        if (is_string($env) && trim($env) !== '') {
            return $env;
        }
        $value = DB::table('system_secrets')->where('secret_name', $name)->value('secret_value');
        if ($value === null || $value === '') {
            return null;
        }
        try {
            $plain = Crypt::decryptString($value);
        } catch (DecryptException) {
            $plain = $value; // valor antigo, gravado sem criptografia
        }

        return trim($plain) !== '' ? $plain : null;
    }

    public static function set(string $name, string $value, ?string $userId = null): void
    {
        $now = now();
        $encrypted = $value === '' ? '' : Crypt::encryptString($value);
        $exists = DB::table('system_secrets')->where('secret_name', $name)->exists();
        $row = [
            'secret_value' => $encrypted,
            'description' => 'Configurado pela interface em '.$now->format('d/m/Y H:i'),
            'updated_at' => $now,
        ];
        if ($exists) {
            DB::table('system_secrets')->where('secret_name', $name)->update($row);
        } else {
            DB::table('system_secrets')->insert($row + [
                'id' => Schema::newId(),
                'secret_name' => $name,
                'created_by' => $userId,
                'created_at' => $now,
            ]);
        }
    }
}
