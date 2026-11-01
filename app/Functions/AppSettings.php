<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use App\Support\Settings;

/** app-settings: preferências públicas da interface (idioma, cadastro aberto, manutenção), lidas antes do login. */
class AppSettings extends ServerFunction
{
    protected bool $requiresAuth = false;

    public function handle(Request $request, Viewer $viewer): array
    {
        $s = Settings::all();

        return [
            'success' => true,
            'default_language' => (string) $s['default_language'],
            'auto_detect_language' => (bool) $s['auto_detect_language'],
            'available_languages' => (array) $s['available_languages'],
            'allow_signups' => (bool) $s['allow_signups'],
            'require_email_verification' => (bool) $s['require_email_verification'],
            'maintenance_mode' => (bool) $s['maintenance_mode'],
            'maintenance_message' => (string) $s['maintenance_message'],
        ];
    }
}
