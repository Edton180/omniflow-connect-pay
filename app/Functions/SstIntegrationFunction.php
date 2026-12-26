<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\DataException;
use App\Data\Viewer;
use App\Services\Sst\SstEmployeeImport;
use App\Services\Sst\SstPlan;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * sst-integration {action, tenant_id, ...}
 *
 * overview: espaço de documentos do plano, histórico da pasta de importação e tokens da API.
 * import {company_id, file_name, file (base64)}: põe um arquivo na pasta de importação. Só administradores e gerentes.
 */
class SstIntegrationFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
        if (! $tenantId || ! ($viewer->isSuperAdmin || Access::manages($viewer, $tenantId))) {
            $this->fail('Só administradores e gerentes cuidam da integração.', 403);
        }
        try {
            return match ((string) ($in['action'] ?? '')) {
                'overview' => [
                    'storage' => SstPlan::storage($tenantId),
                    'imports' => SstEmployeeImport::history($tenantId),
                    'tokens' => DB::table('api_tokens')->where('tenant_id', $tenantId)->whereNull('revoked_at')->count(),
                ],
                'import' => $this->import($viewer, $tenantId, $in),
                default => $this->fail('Ação inválida.', 400),
            };
        } catch (DataException $e) {
            $this->fail($e->getMessage(), $e->status);
        }
    }

    private function import(Viewer $viewer, string $tenantId, array $in): array
    {
        $raw = (string) ($in['file'] ?? '');
        $raw = str_contains($raw, ',') && str_starts_with($raw, 'data:') ? substr($raw, strpos($raw, ',') + 1) : $raw;
        if (strlen($raw) > (int) ceil(SstEmployeeImport::MAX_BYTES * 4 / 3) + 8) {
            $this->fail('Arquivo maior que 10 MB.', 413);
        }
        $contents = base64_decode($raw, true);
        if ($contents === false || $contents === '') {
            $this->fail('Mande o arquivo da planilha ou do XML.', 422);
        }
        $name = mb_substr(basename(str_replace('\\', '/', (string) ($in['file_name'] ?? 'arquivo.csv'))), 0, 190) ?: 'arquivo.csv';
        [$format, $rows] = SstEmployeeImport::parse($contents, $name);

        return SstEmployeeImport::run($tenantId, (string) ($in['company_id'] ?? ''), $rows,
            ['source' => 'upload', 'file_name' => $name, 'format' => $format, 'contents' => $contents, 'user_id' => $viewer->id]);
    }
}
