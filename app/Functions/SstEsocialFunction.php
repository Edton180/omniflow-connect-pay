<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\DataException;
use App\Data\Viewer;
use App\Services\Sst\SstEsocial;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * sst-esocial {action, tenant_id, ...}: status, environment, certificate, remove_certificate, pending,
 * generate, rebuild, retify, exclude, delete, send, check, xml, export, accountant_key e sign_file.
 * Só administradores e gerentes da empresa.
 */
class SstEsocialFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $row = null;
        if (! empty($in['id'])) {
            $row = DB::table('sst_esocial_events')->where('id', (string) $in['id'])->first();
            $tenantId = $row?->tenant_id;
        } else {
            $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
        }
        if (! $tenantId || ! ($viewer->isSuperAdmin || Access::manages($viewer, $tenantId))) {
            $this->fail('Não encontrado.', 404);
        }
        $ids = array_values(array_filter((array) ($in['ids'] ?? []), 'is_string'));
        $data = is_array($in['data'] ?? null) ? $in['data'] : [];
        $need = function () use ($row) {
            if (! $row) {
                $this->fail('Evento não encontrado.', 404);
            }

            return $row;
        };
        $company = function () use ($in, $tenantId) {
            $c = DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', (string) ($in['company_id'] ?? ''))->first();
            if (! $c) {
                $this->fail('Empresa não encontrada.', 404);
            }

            return $c;
        };
        try {
            return match ((string) ($in['action'] ?? '')) {
                'status' => SstEsocial::status($tenantId),
                'environment' => SstEsocial::setEnvironment($tenantId, (int) ($in['environment'] ?? 0)),
                'certificate' => SstEsocial::storeCertificate($tenantId, (string) ($in['file'] ?? ''), (string) ($in['password'] ?? '')),
                'remove_certificate' => SstEsocial::removeCertificate($tenantId),
                'pending' => SstEsocial::pending($tenantId, ($in['company_id'] ?? null) ?: null),
                'generate' => ['event' => SstEsocial::generate($tenantId, $viewer->id, (string) ($in['event'] ?? ''), ($in['source_id'] ?? null) ?: null, $data)],
                'rebuild' => ['event' => SstEsocial::rebuild($need(), $viewer->id, $data)],
                'retify' => ['event' => SstEsocial::retify($need(), $viewer->id, $data)],
                'exclude' => ['event' => SstEsocial::exclude($need(), $viewer->id)],
                'delete' => SstEsocial::remove($need()) ?? ['ok' => true],
                'send' => SstEsocial::send($tenantId, $ids),
                'check' => SstEsocial::check($tenantId, $ids ?: null),
                'xml' => ['name' => $need()->event.'_'.($row->receipt ?: $row->event_id).'.xml', 'xml' => SstEsocial::xml($row)],
                'export' => SstEsocial::export($tenantId, $company()->id, ($in['from'] ?? null) ?: null, ($in['to'] ?? null) ?: null),
                'accountant_key' => ['key' => SstEsocial::accountantKey($company(), (bool) ($in['revoke'] ?? false))],
                'sign_file' => SstEsocial::signFile($tenantId, (string) ($in['file'] ?? '')),
                default => $this->fail('Ação inválida.', 400),
            };
        } catch (DataException $e) {
            $this->fail($e->getMessage(), $e->status);
        }
    }
}
