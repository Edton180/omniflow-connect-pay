<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Support\Audit;
use App\Support\Settings;
use Illuminate\Http\Request;

/**
 * system-settings (Super Admin): {action: "get"} ou {action: "save", settings: {...}}.
 * Cadastro aberto, confirmação de e-mail, tempo de sessão, manutenção e idiomas.
 */
class SystemSettings extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        if ($request->input('action') === 'save') {
            $values = (array) $request->input('settings', []);
            $saved = Settings::save($values);
            Audit::log('settings.updated', ['keys' => array_values(array_intersect(array_keys($values), array_keys(Settings::KEYS)))], 'system_settings', null, null, $viewer->id);

            return ['success' => true, 'settings' => $saved];
        }

        return ['success' => true, 'settings' => Settings::all()];
    }
}
