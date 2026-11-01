<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Central de ajuda pública da empresa (/ajuda/{empresa}): só artigos publicados e só
 * quando a empresa ativou a central em Central de ajuda.
 */
class HelpCenterController extends Controller
{
    public function index(Request $request, string $tenant): JsonResponse
    {
        $t = $this->tenant($tenant);
        $q = trim((string) $request->query('q', ''));
        $articles = DB::table('help_articles')
            ->where('tenant_id', $t->id)->where('is_published', true)
            ->when($q !== '', fn ($w) => $w->where(fn ($s) => $s->where('title', 'like', '%'.addcslashes($q, '%_\\').'%')
                ->orWhere('summary', 'like', '%'.addcslashes($q, '%_\\').'%')
                ->orWhere('body', 'like', '%'.addcslashes($q, '%_\\').'%')))
            ->orderBy('category')->orderBy('position')->orderBy('title')
            ->limit(500)->get(['title', 'slug', 'category', 'summary', 'views', 'updated_at']);

        return response()->json(['center' => $this->center($t), 'articles' => $articles]);
    }

    public function show(string $tenant, string $article): JsonResponse
    {
        $t = $this->tenant($tenant);
        $row = DB::table('help_articles')->where('tenant_id', $t->id)->where('slug', $article)->where('is_published', true)
            ->first(['id', 'title', 'slug', 'category', 'summary', 'body', 'views', 'updated_at']);
        abort_unless($row, 404, 'Artigo não encontrado.');
        DB::table('help_articles')->where('id', $row->id)->increment('views');
        $related = DB::table('help_articles')->where('tenant_id', $t->id)->where('is_published', true)
            ->where('category', $row->category)->where('id', '!=', $row->id)->orderBy('position')->limit(5)->get(['title', 'slug']);
        unset($row->id);

        return response()->json(['center' => $this->center($t), 'article' => $row, 'related' => $related]);
    }

    private function tenant(string $slug): object
    {
        $t = DB::table('tenants')->where('slug', $slug)->where('is_active', true)->where('help_center_enabled', true)
            ->first(['id', 'name', 'slug', 'logo_url', 'primary_color', 'help_center_title', 'whatsapp']);
        abort_unless($t, 404, 'Central de ajuda não encontrada.');

        return $t;
    }

    private function center(object $t): array
    {
        return [
            'name' => $t->name, 'slug' => $t->slug, 'title' => $t->help_center_title ?: 'Central de ajuda de '.$t->name,
            'logo_url' => $t->logo_url, 'color' => $t->primary_color, 'whatsapp' => $t->whatsapp,
        ];
    }
}
