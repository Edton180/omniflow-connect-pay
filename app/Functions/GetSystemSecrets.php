<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** Lista as chaves globais configuradas (sem mostrar os valores). */
class GetSystemSecrets extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $this->requireSuperAdmin($viewer);
        $secrets = DB::table('system_secrets')->orderBy('secret_name')
            ->get(['id', 'secret_name', 'secret_value', 'description', 'created_at', 'updated_at'])
            ->map(fn ($s) => [
                'id' => $s->id,
                'secret_name' => $s->secret_name,
                'description' => $s->description,
                'created_at' => Schema::isoDate($s->created_at),
                'updated_at' => Schema::isoDate($s->updated_at),
                'is_configured' => (string) $s->secret_value !== '',
            ])->all();

        return ['secrets' => $secrets];
    }
}
