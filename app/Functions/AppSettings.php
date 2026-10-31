<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** app-settings: preferências públicas da interface (idioma padrão), lidas antes do login. */
class AppSettings extends ServerFunction
{
    protected bool $requiresAuth = false;

    private const PUBLIC_KEYS = ['default_language', 'auto_detect_language', 'available_languages'];

    public function handle(Request $request, Viewer $viewer): array
    {
        $rows = DB::table('system_settings')->whereIn('key', self::PUBLIC_KEYS)->pluck('value', 'key');
        $get = fn (string $k, mixed $default) => isset($rows[$k]) ? (json_decode((string) $rows[$k], true) ?? $default) : $default;

        return [
            'success' => true,
            'default_language' => (string) $get('default_language', 'pt-BR'),
            'auto_detect_language' => (bool) $get('auto_detect_language', false),
            'available_languages' => (array) $get('available_languages', []),
        ];
    }
}
