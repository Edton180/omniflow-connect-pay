<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Admin;

use App\Data\Viewer;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Painel (manager) da Evolution Go aberto pelo OmniFlow, já logado.
 *
 * O manager e a API passam pelo próprio OmniFlow (só para o super admin): funciona mesmo quando a
 * Evolution Go não tem endereço público, e a chave global (GLOBAL_API_KEY) nunca vai para o navegador:
 * o OmniFlow coloca a chave em cada chamada do painel.
 */
class EvolutionGoManagerController extends Controller
{
    /** Valor que o navegador guarda no lugar da chave; o OmniFlow troca pela chave real. */
    private const PLACEHOLDER = 'omniflow-proxy';

    /** GET /evolution-go/painel: grava o login do manager e abre a lista de instâncias. */
    public function open(): Response
    {
        $this->authorize();
        $auth = json_encode(['state' => [
            'apiUrl' => url('/evolution-go/painel/api'),
            'apiKey' => self::PLACEHOLDER,
            'isAuthenticated' => true,
            'licenseState' => 'unchecked',
        ], 'version' => 0], JSON_UNESCAPED_SLASHES);

        $html = '<!doctype html><meta charset="utf-8"><title>Evolution Go</title>'
            .'<p style="font-family:sans-serif">Abrindo o painel da Evolution Go...</p>'
            .'<script>localStorage.setItem("evolution-auth",'.json_encode($auth).');location.replace("/manager/");</script>';

        return response($html, 200, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store']);
    }

    /** GET /manager/{arquivo}: telas e arquivos do manager. */
    public function asset(Request $request, string $path = ''): Response
    {
        $this->authorize();
        $res = $this->forward('GET', '/manager/'.$path, $request, false);
        // Rotas internas do manager (ex.: /manager/instances) devolvem a página principal
        if ($res->getStatusCode() === 404 && ! str_contains(basename($path), '.')) {
            $res = $this->forward('GET', '/manager/', $request, false);
        }

        return $res;
    }

    /** /evolution-go/painel/api/{caminho}: chamadas da API feitas pelo manager. */
    public function api(Request $request, string $path = ''): Response
    {
        $this->authorize();
        // Esta rota não usa o token CSRF (o painel é de terceiros). O cabeçalho "apikey", que o painel
        // sempre envia, não pode ser enviado por um formulário de outro site: sem ele, recusa.
        if (! $request->isMethodSafe() && (string) $request->header('apikey', '') === '') {
            abort(403, 'Chamada recusada.');
        }

        return $this->forward($request->method(), '/'.$path, $request, true);
    }

    private function forward(string $method, string $path, Request $request, bool $api): Response
    {
        $base = rtrim((string) config('evolution-go.url'), '/');
        $headers = ['Accept' => $request->header('Accept', '*/*')];
        if ($api) {
            $key = (string) $request->header('apikey', '');
            // A chave real só existe no servidor; um token de instância passa como veio
            $headers['apikey'] = ($key === '' || $key === self::PLACEHOLDER) ? (string) config('evolution-go.api_key') : $key;
        }
        try {
            $pending = Http::withHeaders($headers)->timeout(60)->withOptions(['http_errors' => false]);
            $query = $request->getQueryString();
            $url = $base.$path.($query ? '?'.$query : '');
            if (in_array($method, ['GET', 'HEAD', 'DELETE'], true) && $request->getContent() === '') {
                $res = $pending->send($method, $url);
            } else {
                $res = $pending->withBody($request->getContent(), (string) $request->header('Content-Type', 'application/json'))->send($method, $url);
            }
        } catch (Throwable) {
            return response()->json(['error' => 'Evolution Go fora do ar.'], 502);
        }

        return response($res->body(), $res->status(), array_filter([
            'Content-Type' => $res->header('Content-Type') ?: 'application/octet-stream',
            'Cache-Control' => str_contains($path, '/assets/') ? 'public, max-age=86400' : 'no-store',
        ]));
    }

    private function authorize(): void
    {
        abort_unless(Viewer::current()->isSuperAdmin, 403, 'Apenas o super admin abre o painel da Evolution Go.');
    }
}
