<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Support\SystemSecrets;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Grava chaves globais (criptografadas com a APP_KEY). */
class SaveSystemSecrets extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $this->requireSuperAdmin($viewer);
        $data = $request->validate([
            'secrets' => ['required', 'array', 'min:1'],
            'secrets.*.name' => ['required', 'string', 'max:120', 'regex:/^[A-Za-z0-9_\-.]+$/'],
            'secrets.*.value' => ['nullable', 'string', 'max:20000'],
        ]);
        foreach ($data['secrets'] as $s) {
            SystemSecrets::set($s['name'], (string) ($s['value'] ?? ''), $viewer->id);
        }

        return ['success' => true, 'message' => count($data['secrets']).' chave(s) salva(s) com sucesso'];
    }
}
