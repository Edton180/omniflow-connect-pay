<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\DataException;
use App\Data\Viewer;
use App\Services\Sst\SstPortal;
use App\Support\MediaStorage;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * sst-portal {action, ...}
 *
 * Lado da clínica (administradores e gerentes): accesses, access_create, access_revoke, requests, decide,
 * threads, thread, reply, invite, links, link_revoke.
 * Lado da empresa cliente que ligou a conta (administradores e gerentes dela): client_links, client_accept,
 * client_view, client_aso, client_program, client_file, client_request, client_message, link_revoke.
 */
class SstPortalFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $action = (string) ($in['action'] ?? '');
        try {
            if (str_starts_with($action, 'client_') || $action === 'link_revoke') {
                return $this->client($action, $in, $viewer);
            }
            $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
            if (! $tenantId || ! ($viewer->isSuperAdmin || Access::manages($viewer, $tenantId))) {
                $this->fail('Não encontrado.', 404);
            }
            $company = fn () => (string) ($in['company_id'] ?? '');
            $employee = fn () => ($in['employee_id'] ?? null) ?: null;

            return match ($action) {
                'accesses' => ['accesses' => DB::table('sst_portal_access as a')->leftJoin('sst_employees as e', 'e.id', '=', 'a.employee_id')
                    ->where('a.tenant_id', $tenantId)->where('a.company_id', $company())->whereNull('a.revoked_at')->orderBy('a.kind')->orderBy('a.name')
                    ->get(['a.id', 'a.kind', 'a.name', 'a.employee_id', 'a.hint', 'a.last_used_at', 'a.created_at', 'e.name as employee'])],
                'access_create' => SstPortal::createAccess($tenantId, $company(), $employee(), $viewer->id, (bool) ($in['send'] ?? false)),
                'access_revoke' => SstPortal::revokeAccess($tenantId, (string) ($in['id'] ?? '')),
                'requests' => ['requests' => SstPortal::pendingRequests($tenantId, in_array($in['status'] ?? '', ['approved', 'rejected'], true) ? $in['status'] : 'pending'),
                    'pending' => DB::table('sst_portal_requests')->where('tenant_id', $tenantId)->where('status', 'pending')->count()],
                'request_file' => $this->requestFile($tenantId, (string) ($in['id'] ?? '')),
                'decide' => SstPortal::decide($viewer, $tenantId, (string) ($in['id'] ?? ''), (bool) ($in['approve'] ?? false), $in['reason'] ?? null, is_array($in['data'] ?? null) ? $in['data'] : []),
                'threads' => ['threads' => SstPortal::threads($tenantId)],
                'thread' => $this->thread($tenantId, $company(), $employee()),
                'reply' => SstPortal::reply($viewer, $tenantId, $company(), $employee(), (string) ($in['body'] ?? ''), (bool) ($in['notify'] ?? false)),
                'invite' => SstPortal::invite($tenantId, $company(), $viewer->id),
                'links' => ['links' => SstPortal::links($tenantId, false)],
                default => $this->fail('Ação inválida.', 400),
            };
        } catch (DataException $e) {
            $this->fail($e->getMessage(), $e->status);
        }
    }

    private function thread(string $tenantId, string $companyId, ?string $employeeId): array
    {
        if (! DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $companyId)->exists()) {
            $this->fail('Conversa não encontrada.', 404);
        }
        SstPortal::markRead($tenantId, $companyId, $employeeId);

        return ['messages' => SstPortal::thread($tenantId, $companyId, $employeeId)];
    }

    /** Arquivo enviado com o pedido (atestado), para a equipe conferir antes de aprovar. */
    private function requestFile(string $tenantId, string $id): array
    {
        $url = DB::table('sst_portal_requests')->where('tenant_id', $tenantId)->where('id', $id)->value('file_url');
        $path = MediaStorage::localPath($url);
        if (! $path || ! str_starts_with($path, 'sst-docs/'.$tenantId.'/')) {
            $this->fail('Arquivo não encontrado.', 404);
        }

        return ['url' => $url];
    }

    /** A empresa cliente, pela conta dela, vê o portal da clínica ligada. */
    private function client(string $action, array $in, Viewer $viewer): array
    {
        $mine = array_values(array_filter($viewer->tenantIds, fn ($t) => $viewer->isSuperAdmin || Access::manages($viewer, $t)));
        if (! $mine) {
            $this->fail('Só administradores e gerentes da empresa.', 403);
        }
        if ($action === 'link_revoke') {
            return SstPortal::revokeLink((string) ($in['id'] ?? ''), $mine);
        }
        if ($action === 'client_links') {
            return ['links' => collect($mine)->flatMap(fn ($t) => SstPortal::links($t, true))->values()->all()];
        }
        if ($action === 'client_accept') {
            $tenant = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
            if (! in_array($tenant, $mine, true)) {
                $this->fail('Só administradores e gerentes da empresa.', 403);
            }

            return SstPortal::accept($viewer, $tenant, (string) ($in['code'] ?? ''));
        }
        $author = (string) (DB::table('profiles')->where('id', $viewer->id)->value('full_name') ?: 'Empresa');
        $who = SstPortal::linkedWho((string) ($in['link_id'] ?? ''), $mine, $author);
        $id = (string) ($in['id'] ?? '');

        return match ($action) {
            'client_view' => SstPortal::view($who),
            'client_aso' => SstPortal::aso($who, $id),
            'client_program' => SstPortal::program($who, $id),
            'client_file' => $this->download($who, (string) ($in['kind'] ?? ''), $id),
            'client_request' => SstPortal::request($who, (string) ($in['kind'] ?? ''), is_array($in['data'] ?? null) ? $in['data'] : []),
            'client_message' => SstPortal::message($who, (string) ($in['body'] ?? '')),
            default => $this->fail('Ação inválida.', 400),
        };
    }

    private function download(array $who, string $kind, string $id): array
    {
        [$path, $name] = SstPortal::file($who, $kind === 'laudo' ? 'program' : 'document', $id);
        $disk = MediaStorage::disk();
        if ($disk->size($path) > 20_000_000) {
            $this->fail('Arquivo grande demais para abrir por aqui. Peça à clínica.', 413);
        }

        return ['name' => $name.'.'.pathinfo($path, PATHINFO_EXTENSION), 'mime' => $disk->mimeType($path) ?: 'application/octet-stream', 'data' => base64_encode((string) $disk->get($path))];
    }
}
