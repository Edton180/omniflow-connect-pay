<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * suggestions: botão "Sugerir melhoria".
 *   create {category, message, page} (qualquer pessoa logada; até 10 por dia)
 *   mine (as que a pessoa mandou, com a resposta)
 *   list {status?} · update {id, status, reply} (administrador do sistema)
 */
class SuggestionsFunction extends ServerFunction
{
    private const CATEGORIES = ['melhoria', 'problema', 'elogio'];

    private const STATUSES = ['nova', 'analise', 'planejada', 'feita', 'recusada'];

    private const PER_DAY = 10;

    public function handle(Request $request, Viewer $viewer): array
    {
        $action = (string) $request->input('action', 'create');

        if ($action === 'create') {
            $message = trim((string) $request->input('message', ''));
            $category = (string) $request->input('category', 'melhoria');
            if (mb_strlen($message) < 5 || mb_strlen($message) > 3000 || ! in_array($category, self::CATEGORIES, true)) {
                $this->fail('Escreva a sugestão (de 5 a 3.000 letras).', 422);
            }
            if (DB::table('suggestions')->where('user_id', $viewer->id)->where('created_at', '>=', now()->subDay())->count() >= self::PER_DAY) {
                $this->fail('Você já mandou muitas sugestões hoje. Tente amanhã.', 429);
            }
            $page = (string) $request->input('page', '');
            DB::table('suggestions')->insert([
                'id' => Schema::newId(), 'tenant_id' => $viewer->primaryTenantId(), 'user_id' => $viewer->id, 'category' => $category,
                'message' => $message, 'page' => preg_match('#^/[^\s]{0,199}$#', $page) ? $page : null, 'status' => 'nova',
                'created_at' => now(), 'updated_at' => now(),
            ]);

            return ['success' => true];
        }
        if ($action === 'mine') {
            return ['success' => true, 'suggestions' => DB::table('suggestions')->where('user_id', $viewer->id)
                ->orderByDesc('created_at')->limit(50)->get(['id', 'category', 'message', 'status', 'reply', 'created_at', 'updated_at'])];
        }

        $this->requireSuperAdmin($viewer);
        if ($action === 'update') {
            $status = (string) $request->input('status');
            if (! in_array($status, self::STATUSES, true)) {
                $this->fail('Situação inválida.', 422);
            }
            DB::table('suggestions')->where('id', (string) $request->input('id'))->update([
                'status' => $status, 'reply' => mb_substr(trim((string) $request->input('reply', '')), 0, 3000) ?: null, 'updated_at' => now(),
            ]);
        } elseif ($action !== 'list') {
            $this->fail('Ação desconhecida.', 422);
        }
        $q = DB::table('suggestions as s')->leftJoin('tenants as t', 't.id', '=', 's.tenant_id')->leftJoin('profiles as p', 'p.id', '=', 's.user_id')
            ->orderByDesc('s.created_at')->limit(300)
            ->select('s.*', 't.name as tenant_name', 'p.full_name as user_name');
        if (in_array($request->input('status'), self::STATUSES, true) && $action === 'list') {
            $q->where('s.status', $request->input('status'));
        }
        $counts = DB::table('suggestions')->select('status', DB::raw('count(*) as n'))->groupBy('status')->pluck('n', 'status');

        return ['success' => true, 'suggestions' => $q->get(), 'counts' => $counts];
    }
}
