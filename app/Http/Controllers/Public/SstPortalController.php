<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstPortal;
use App\Support\MediaStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Portais de SST (/portal e /portal/empresa/{link}), sem login: o link da empresa ou o código do
 * funcionário vai no cabeçalho X-Portal-Key a cada chamada.
 */
class SstPortalController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return $this->run($request, fn (array $who) => SstPortal::view($who));
    }

    public function aso(Request $request, string $id): JsonResponse
    {
        return $this->run($request, fn (array $who) => SstPortal::aso($who, $id));
    }

    public function program(Request $request, string $id): JsonResponse
    {
        return $this->run($request, fn (array $who) => SstPortal::program($who, $id));
    }

    public function file(Request $request, string $kind, string $id): Response
    {
        try {
            [$path, $name] = SstPortal::file(SstPortal::resolve((string) $request->header('X-Portal-Key')), $kind === 'laudo' ? 'program' : 'document', $id);
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
        $ext = pathinfo($path, PATHINFO_EXTENSION);
        $file = preg_replace('/[^\pL\pN ._-]/u', '', $name) ?: 'documento';

        return MediaStorage::disk()->download($path, str_ends_with(strtolower($file), '.'.$ext) ? $file : $file.'.'.$ext, [
            'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function sign(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['signature' => ['required', 'string', 'max:900000'], 'photo' => ['nullable', 'string', 'max:8500000'], 'geo' => ['nullable', 'string', 'max:40']]);

        return $this->run($request, fn (array $who) => SstPortal::sign($who, $id, $data['signature'], $data['photo'] ?? null, $data['geo'] ?? null));
    }

    public function request(Request $request): JsonResponse
    {
        $request->validate(['kind' => ['required', 'string'], 'data' => ['nullable'], 'file' => ['nullable', 'file', 'max:10240', 'mimes:pdf,jpg,jpeg,png,webp']]);
        $data = $request->input('data');
        if (is_string($data)) {
            $data = json_decode($data, true); // vem como texto quando há arquivo junto (multipart)
        }
        $f = $request->file('file');
        $file = $f ? ['contents' => (string) file_get_contents($f->getRealPath()), 'mime' => $f->getMimeType(), 'name' => $f->getClientOriginalName()] : null;

        return $this->run($request, fn (array $who) => SstPortal::request($who, (string) $request->input('kind'), is_array($data) ? $data : [], $file));
    }

    public function message(Request $request): JsonResponse
    {
        return $this->run($request, fn (array $who) => SstPortal::message($who, (string) $request->input('body')));
    }

    private function run(Request $request, callable $fn): JsonResponse
    {
        try {
            return response()->json($fn(SstPortal::resolve((string) $request->header('X-Portal-Key'))));
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}
