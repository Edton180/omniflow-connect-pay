<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\AI\KnowledgeFiles;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * knowledge-import: envia um arquivo para a base de conhecimento da IA.
 *  {tenant_id, file_name, content_base64}   TXT, MD, CSV, Word (.docx) ou Excel (.xlsx)
 *  {tenant_id, file_name, text}             PDF (texto lido no navegador)
 *  category?                                categoria (para escolher o que cada agente usa)
 */
class KnowledgeImport extends ServerFunction
{
    public const MAX_BYTES = 8 * 1024 * 1024;

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenant_id', '');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Empresa não encontrada.', 404);
        }
        $this->requireAdmin($viewer, $tenant);
        $name = mb_substr(basename(trim((string) $request->input('file_name', ''))), 0, 200);
        if ($name === '') {
            $this->fail('Escolha um arquivo.');
        }
        $bytes = $request->filled('text') ? (string) $request->input('text') : base64_decode((string) $request->input('content_base64', ''), true);
        if ($bytes === false || $bytes === '') {
            $this->fail('Arquivo vazio ou inválido.');
        }
        if (strlen($bytes) > self::MAX_BYTES) {
            $this->fail('Arquivo grande demais (máximo 8 MB).');
        }
        try {
            $item = KnowledgeFiles::store($tenant, $name, KnowledgeFiles::parse($name, $bytes),
                mb_substr(trim((string) $request->input('category', '')), 0, 100) ?: null);
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }

        return ['success' => true, 'item' => $item];
    }
}
