<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Services\Fiscal\Sefaz\SefazCertificate;
use App\Services\Sst\Esocial\EsocialClient;
use App\Services\Sst\Esocial\EsocialEvents;
use App\Services\Sst\Esocial\EsocialXml;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use NFePHP\Common\Certificate;
use ZipArchive;

/**
 * Fila dos eventos de SST do eSocial: gerar a partir do ASO, da CAT e do inventário de riscos,
 * assinar com o certificado A1, enviar em lotes, consultar o recibo, retificar e excluir (S-3000).
 * Também o link de leitura do contador e a assinatura digital de arquivos (PDF) com o mesmo certificado.
 */
class SstEsocial
{
    /** Situações em que o evento ainda conta (os demais podem ser gerados de novo). */
    private const LIVE = ['ready', 'error', 'sent', 'accepted'];

    /** Lote do eSocial: até 50 eventos. */
    private const BATCH = 50;

    public const PFX_MAX = 100_000;

    // ------------------------------------------------------------------ configuração e certificado

    public static function config(string $tenantId): object
    {
        $row = DB::table('sst_esocial_config')->where('tenant_id', $tenantId)->first();
        if (! $row) {
            DB::table('sst_esocial_config')->insertOrIgnore(['id' => (string) Str::uuid(), 'tenant_id' => $tenantId, 'environment' => 2]);
            $row = DB::table('sst_esocial_config')->where('tenant_id', $tenantId)->first();
        }

        return $row;
    }

    public static function status(string $tenantId): array
    {
        $c = self::config($tenantId);
        $counts = DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');

        return [
            'environment' => (int) $c->environment,
            'certificate' => $c->certificate ? ['holder' => $c->cert_holder, 'document' => $c->cert_document, 'valid_to' => $c->cert_valid_to] : null,
            'counts' => $counts,
        ];
    }

    public static function setEnvironment(string $tenantId, int $env): array
    {
        if (! in_array($env, [1, 2], true)) {
            throw new DataException('Ambiente inválido.', 422);
        }
        self::config($tenantId);
        DB::table('sst_esocial_config')->where('tenant_id', $tenantId)->update(['environment' => $env, 'updated_at' => now()->utc()]);

        return self::status($tenantId);
    }

    public static function storeCertificate(string $tenantId, string $base64, string $password): array
    {
        $pfx = base64_decode((string) preg_replace('#^data:[^,]*,#', '', $base64), true);
        if ($pfx === false || $pfx === '' || strlen($pfx) > self::PFX_MAX) {
            throw new DataException('Envie o arquivo do certificado A1 (.pfx ou .p12).', 422);
        }
        if ($password === '') {
            throw new DataException('Informe a senha do certificado.', 422);
        }
        $pfx = (new SefazCertificate)->modern($pfx, $password);
        $cert = self::read($pfx, $password);
        if ($cert->isExpired()) {
            throw new DataException('Este certificado venceu em '.$cert->getValidTo()->format('d/m/Y').'. Renove com a certificadora.', 422);
        }
        [, $doc] = EsocialClient::transmitter($cert);
        self::config($tenantId);
        DB::table('sst_esocial_config')->where('tenant_id', $tenantId)->update([
            'certificate' => Crypt::encryptString(base64_encode($pfx)), 'cert_password' => Crypt::encryptString($password),
            'cert_holder' => mb_substr((string) $cert->getCompanyName(), 0, 255), 'cert_document' => $doc,
            'cert_valid_to' => $cert->getValidTo()->format('Y-m-d H:i:s'), 'updated_at' => now()->utc(),
        ]);

        return self::status($tenantId);
    }

    public static function removeCertificate(string $tenantId): array
    {
        self::config($tenantId);
        DB::table('sst_esocial_config')->where('tenant_id', $tenantId)->update(['certificate' => null, 'cert_password' => null, 'cert_holder' => null, 'cert_document' => null, 'cert_valid_to' => null, 'updated_at' => now()->utc()]);

        return self::status($tenantId);
    }

    /** Certificado pronto para assinar; null quando não há (exigir só quando precisa). */
    public static function certificate(string $tenantId, bool $required = true): ?Certificate
    {
        $c = self::config($tenantId);
        if (! $c->certificate || ! $c->cert_password) {
            if ($required) {
                throw new DataException('Envie o certificado digital A1 em eSocial › Certificado.', 422, 'no_certificate');
            }

            return null;
        }
        try {
            $cert = self::read((string) base64_decode(Crypt::decryptString($c->certificate), true), Crypt::decryptString($c->cert_password));
        } catch (DataException $e) {
            throw $e;
        } catch (\Throwable) {
            throw new DataException('O certificado guardado não pôde ser lido. Envie o certificado de novo.', 422, 'certificate');
        }
        if ($cert->isExpired()) {
            throw new DataException('O certificado digital venceu em '.$cert->getValidTo()->format('d/m/Y').'. Envie o novo.', 422, 'certificate');
        }

        return $cert;
    }

    private static function read(string $pfx, string $password): Certificate
    {
        try {
            return Certificate::readPfx($pfx, $password);
        } catch (\Throwable) {
            throw new DataException('Não foi possível abrir o certificado: confira o arquivo (.pfx) e a senha.', 422, 'certificate');
        }
    }

    // ------------------------------------------------------------------ pendências

    /** O que ainda falta mandar: ASO emitidos, CATs emitidas e exposições novas ou alteradas. */
    public static function pending(string $tenantId, ?string $companyId): array
    {
        $done = fn (string $event) => DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->where('event', $event)->whereIn('status', self::LIVE)->whereNotNull('source_id')->pluck('source_id')->flip();
        $q = fn (string $t) => DB::table($t)->where('tenant_id', $tenantId)->when($companyId, fn ($x) => $x->where('company_id', $companyId));
        $asoDone = $done('S-2220');
        $asos = $q('sst_asos')->where('status', 'issued')->orderByDesc('exam_date')->limit(500)->get(['id', 'company_id', 'employee_id', 'kind', 'exam_date'])
            ->reject(fn ($a) => isset($asoDone[$a->id]))->values();
        $catDone = $done('S-2210');
        $cats = $q('sst_accidents')->where('status', 'issued')->orderByDesc('occurred_at')->limit(500)->get(['id', 'company_id', 'employee_id', 'kind', 'cat_type', 'occurred_at'])
            ->reject(fn ($a) => isset($catDone[$a->id]))->values();
        $last = DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->where('event', 'S-2240')->whereIn('status', self::LIVE)
            ->orderBy('created_at')->orderByRaw("status = 'accepted' desc") // mesmo segundo: o aceito é sempre o anterior
            ->get(['employee_id', 'data'])->keyBy('employee_id');
        $exposures = [];
        $q('sst_employees')->where('status', '!=', 'dismissed')->orderBy('name')->limit(2000)->get()->each(function ($e) use ($last, &$exposures) {
            $prev = $last[$e->id] ?? null;
            $hash = EsocialEvents::exposureHash($e);
            if (! $prev || (json_decode((string) $prev->data, true)['hash'] ?? '') !== $hash) {
                $exposures[] = ['employee_id' => $e->id, 'company_id' => $e->company_id, 'name' => $e->name, 'changed' => (bool) $prev];
            }
        });

        return ['asos' => $asos, 'cats' => $cats, 'exposures' => $exposures];
    }

    // ------------------------------------------------------------------ gerar, retificar, excluir

    private const SOURCES = ['S-2220' => 'sst_asos', 'S-2210' => 'sst_accidents', 'S-2240' => 'sst_employees'];

    public static function generate(string $tenantId, ?string $userId, string $event, ?string $sourceId, array $data): object
    {
        if (! in_array($event, ['S-2210', 'S-2220', 'S-2221', 'S-2240'], true)) {
            throw new DataException('Evento inválido.', 422);
        }
        $data = self::clean($data);
        $table = self::SOURCES[$event] ?? null;
        $source = $table ? DB::table($table)->where('tenant_id', $tenantId)->where('id', (string) $sourceId)->first() : null;
        if ($table && ! $source) {
            throw new DataException('Registro não encontrado.', 404);
        }
        if ($event === 'S-2221') {
            $source = DB::table('sst_employees')->where('tenant_id', $tenantId)->where('id', (string) ($data['employee_id'] ?? ''))->first();
            if (! $source) {
                throw new DataException('Escolha o funcionário.', 422);
            }
        }
        $company = DB::table('sst_companies')->where('id', $source->company_id)->first();
        $existing = $table ? DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->where('event', $event)->where('source_id', $source->id)
            ->where('ind_retif', 1)->whereIn('status', ['ready', 'error', 'sent', 'accepted'])->orderByDesc('created_at')->first() : null;
        if ($existing && $existing->status === 'sent') {
            throw new DataException('Este evento já foi enviado e aguarda o retorno do eSocial.', 409, 'sent');
        }
        if ($existing && $existing->status === 'accepted') {
            if ($event !== 'S-2240') {
                throw new DataException('Este evento já foi aceito pelo eSocial: use Retificar.', 409, 'accepted');
            }
            $last = DB::table('sst_esocial_events')->where('event', 'S-2240')->where('employee_id', $source->id)->whereIn('status', self::LIVE)->orderByDesc('created_at')->first();
            if ($last && $last->status === 'accepted' && (json_decode((string) $last->data, true)['hash'] ?? '') === EsocialEvents::exposureHash($source) && empty($data['dt_ini'])) {
                throw new DataException('A exposição de '.$source->name.' não mudou desde o último envio.', 409, 'unchanged');
            }
            if ($last && $last->status !== 'accepted') {
                $existing = $last;
            } else {
                $existing = null; // nova condição ambiental: novo evento
            }
        }
        $built = self::builder($tenantId)->build($event, $company, $source, $data);

        return self::save($tenantId, $userId, $existing, [
            'company_id' => $company->id, 'employee_id' => $built['employee_id'], 'event' => $event,
            'source_table' => $event === 'S-2221' ? null : $table, 'source_id' => $event === 'S-2221' ? null : $source->id,
        ], $built);
    }

    /** Refaz um evento que voltou com erro ou foi recusado, com os dados novos da tela. */
    public static function rebuild(object $row, ?string $userId, array $data): object
    {
        if (! in_array($row->status, ['ready', 'error', 'rejected'], true)) {
            throw new DataException('Só dá para refazer evento que ainda não foi aceito nem está aguardando o eSocial.', 409);
        }
        $data = array_merge((array) json_decode((string) $row->data, true), self::clean($data));
        $company = DB::table('sst_companies')->where('id', $row->company_id)->first();
        if ($row->event === 'S-3000') {
            $built = self::builder($row->tenant_id)->build('S-3000', $company, null, $data);
        } else {
            $source = $row->source_table ? DB::table($row->source_table)->where('id', $row->source_id)->first() : null;
            $original = $row->original_id ? DB::table('sst_esocial_events')->where('id', $row->original_id)->first() : null;
            $built = self::builder($row->tenant_id)->build($row->event, $company, $source, $data, (int) $row->ind_retif, $original?->receipt);
        }

        return self::save($row->tenant_id, $userId, $row, [], $built);
    }

    public static function retify(object $row, ?string $userId, array $data): object
    {
        if ($row->status !== 'accepted' || ! $row->receipt || ! in_array($row->event, ['S-2210', 'S-2220', 'S-2221', 'S-2240'], true)) {
            throw new DataException('Só evento aceito pelo eSocial pode ser retificado.', 409);
        }
        if (DB::table('sst_esocial_events')->where('original_id', $row->id)->whereIn('status', ['ready', 'error', 'sent'])->exists()) {
            throw new DataException('Já existe uma retificação ou exclusão deste evento em andamento.', 409);
        }
        $data = array_merge((array) json_decode((string) $row->data, true), self::clean($data));
        $company = DB::table('sst_companies')->where('id', $row->company_id)->first();
        $source = $row->event === 'S-2221'
            ? DB::table('sst_employees')->where('id', $row->employee_id)->first()
            : DB::table($row->source_table)->where('id', $row->source_id)->first();
        if (! $source) {
            throw new DataException('O registro de origem foi apagado.', 404);
        }
        $built = self::builder($row->tenant_id)->build($row->event, $company, $source, $data, 2, $row->receipt);

        return self::save($row->tenant_id, $userId, null, [
            'company_id' => $row->company_id, 'employee_id' => $row->employee_id, 'event' => $row->event,
            'source_table' => $row->source_table, 'source_id' => $row->source_id, 'ind_retif' => 2, 'original_id' => $row->id,
        ], $built);
    }

    public static function exclude(object $row, ?string $userId): object
    {
        if ($row->status !== 'accepted' || ! $row->receipt || $row->event === 'S-3000') {
            throw new DataException('Só evento aceito pelo eSocial pode ser excluído.', 409);
        }
        if (DB::table('sst_esocial_events')->where('original_id', $row->id)->whereIn('status', ['ready', 'error', 'sent'])->exists()) {
            throw new DataException('Já existe uma retificação ou exclusão deste evento em andamento.', 409);
        }
        $emp = DB::table('sst_employees')->where('id', $row->employee_id)->first();
        $company = DB::table('sst_companies')->where('id', $row->company_id)->first();
        $data = ['tp_evento' => $row->event, 'receipt' => $row->receipt, 'cpf' => preg_replace('/\D/', '', (string) $emp?->cpf), 'employee_id' => $row->employee_id];
        $built = self::builder($row->tenant_id)->build('S-3000', $company, null, $data);

        return self::save($row->tenant_id, $userId, null, [
            'company_id' => $row->company_id, 'employee_id' => $row->employee_id, 'event' => 'S-3000', 'original_id' => $row->id,
        ], $built);
    }

    public static function remove(object $row): void
    {
        if (! in_array($row->status, ['ready', 'error', 'rejected'], true)) {
            throw new DataException('Evento enviado ou aceito não pode ser apagado: use Excluir (S-3000).', 409);
        }
        DB::table('sst_esocial_events')->where('id', $row->id)->delete();
    }

    private static function builder(string $tenantId): EsocialEvents
    {
        return new EsocialEvents((int) self::config($tenantId)->environment, mb_substr('OmniFlow '.config('app.version'), 0, 20));
    }

    private static function save(string $tenantId, ?string $userId, ?object $existing, array $fields, array $built): object
    {
        $now = now()->utc();
        $values = [
            'event_id' => $built['event_id'], 'xml' => $built['xml'], 'data' => json_encode($built['data'], JSON_UNESCAPED_UNICODE),
            'status' => $built['errors'] ? 'error' : 'ready', 'errors' => $built['errors'] ? json_encode($built['errors'], JSON_UNESCAPED_UNICODE) : null,
            'protocol' => null, 'environment' => (int) self::config($tenantId)->environment, 'updated_at' => $now,
        ];
        if ($existing) {
            DB::table('sst_esocial_events')->where('id', $existing->id)->update($values + ($built['employee_id'] ? ['employee_id' => $built['employee_id']] : []));
            $id = $existing->id;
        } else {
            $id = (string) Str::uuid();
            DB::table('sst_esocial_events')->insert($values + $fields + ['id' => $id, 'tenant_id' => $tenantId, 'created_by' => $userId, 'created_at' => $now]);
        }

        $row = DB::table('sst_esocial_events')->where('id', $id)->first();
        $row->errors = json_decode((string) $row->errors, true) ?: [];
        $row->data = json_decode((string) $row->data, true) ?: [];

        return $row;
    }

    /** Só textos e números simples vindos da tela. */
    private static function clean(array $data): array
    {
        $out = [];
        foreach ($data as $k => $v) {
            if (is_string($k) && preg_match('/^[a-z_]{1,30}$/', $k) && (is_scalar($v) || $v === null)) {
                $out[$k] = is_string($v) ? mb_substr(trim($v), 0, 300) : $v;
            }
        }

        return $out;
    }

    // ------------------------------------------------------------------ envio e consulta

    /** Assina e envia os eventos prontos, em lotes por empregador. */
    public static function send(string $tenantId, array $ids): array
    {
        $cert = self::certificate($tenantId);
        $env = (int) self::config($tenantId)->environment;
        $rows = DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->whereIn('id', $ids)->where('status', 'ready')->get();
        if ($rows->isEmpty()) {
            throw new DataException('Nenhum evento pronto para enviar.', 422);
        }
        $client = new EsocialClient($cert, $env);
        $sent = 0;
        $rejected = 0;
        foreach ($rows->groupBy('company_id') as $companyId => $group) {
            [$tp, $nr] = EsocialEvents::employer(DB::table('sst_companies')->where('id', $companyId)->first());
            foreach ($group->chunk(self::BATCH) as $chunk) {
                $signed = [];
                foreach ($chunk as $r) {
                    // Ambiente do XML precisa ser o atual
                    $xml = preg_replace('#<tpAmb>\d</tpAmb>#', '<tpAmb>'.$env.'</tpAmb>', (string) $r->xml, 1);
                    $s = EsocialXml::sign($xml, $cert);
                    $errors = EsocialXml::validate($r->event, $s, true);
                    if ($errors) {
                        self::mark($r->id, 'error', $errors);

                        continue;
                    }
                    $signed[$r->event_id] = $s;
                }
                if (! $signed) {
                    continue;
                }
                $res = $client->send($tp, $nr, $signed);
                $ids = $chunk->whereIn('event_id', array_keys($signed))->pluck('id');
                if ($res['ok'] && $res['protocol']) {
                    DB::table('sst_esocial_events')->whereIn('id', $ids)->update(['status' => 'sent', 'protocol' => $res['protocol'], 'environment' => $env, 'errors' => null, 'sent_at' => now()->utc(), 'updated_at' => now()->utc()]);
                    $sent += $ids->count();
                } else {
                    $msg = array_merge([trim($res['code'].' '.$res['message'])], $res['errors']);
                    DB::table('sst_esocial_events')->whereIn('id', $ids)->update(['status' => 'rejected', 'errors' => json_encode(array_values(array_filter($msg)), JSON_UNESCAPED_UNICODE), 'updated_at' => now()->utc()]);
                    $rejected += $ids->count();
                }
            }
        }

        return ['sent' => $sent, 'rejected' => $rejected];
    }

    /** Consulta os lotes enviados e grava recibo ou motivo da recusa. */
    public static function check(string $tenantId, ?array $ids = null): array
    {
        $rows = DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->where('status', 'sent')->whereNotNull('protocol')
            ->when($ids, fn ($q) => $q->whereIn('id', $ids))->get();
        if ($rows->isEmpty()) {
            return ['accepted' => 0, 'rejected' => 0, 'waiting' => 0];
        }
        $cert = self::certificate($tenantId);
        $out = ['accepted' => 0, 'rejected' => 0, 'waiting' => 0];
        foreach ($rows->groupBy('protocol') as $protocol => $group) {
            $res = (new EsocialClient($cert, (int) $group->first()->environment))->check((string) $protocol);
            if (! $res['done']) {
                $out['waiting'] += $group->count();

                continue;
            }
            foreach ($group as $r) {
                $ev = $res['events'][$r->event_id] ?? null;
                if ($ev && $ev['ok']) {
                    DB::transaction(function () use ($r, $ev) {
                        DB::table('sst_esocial_events')->where('id', $r->id)->update(['status' => 'accepted', 'receipt' => $ev['receipt'], 'errors' => $ev['errors'] ? json_encode($ev['errors'], JSON_UNESCAPED_UNICODE) : null, 'processed_at' => now()->utc(), 'updated_at' => now()->utc()]);
                        if ($r->original_id) {
                            DB::table('sst_esocial_events')->where('id', $r->original_id)->update(['status' => $r->event === 'S-3000' ? 'excluded' : 'replaced', 'updated_at' => now()->utc()]);
                        }
                    });
                    $out['accepted']++;
                } else {
                    $msg = $ev ? array_merge([trim($ev['code'].' '.$ev['message'])], $ev['errors']) : [trim($res['code'].' '.$res['message']) ?: 'O lote não trouxe o retorno deste evento.'];
                    self::mark($r->id, 'rejected', $msg, true);
                    $out['rejected']++;
                }
            }
        }

        return $out;
    }

    private static function mark(string $id, string $status, array $errors, bool $processed = false): void
    {
        DB::table('sst_esocial_events')->where('id', $id)->update(['status' => $status, 'errors' => json_encode(array_values(array_filter($errors)), JSON_UNESCAPED_UNICODE), 'updated_at' => now()->utc()] + ($processed ? ['processed_at' => now()->utc()] : []));
    }

    // ------------------------------------------------------------------ arquivos, contador e assinatura

    /** XML do evento: assinado quando há certificado. */
    public static function xml(object $row): string
    {
        $cert = self::certificate($row->tenant_id, false);
        $xml = (string) $row->xml;

        return '<?xml version="1.0" encoding="UTF-8"?>'.($cert ? EsocialXml::sign($xml, $cert) : $xml);
    }

    /** ZIP com os XML de uma empresa no período (para o contador ou para guardar). */
    public static function export(string $tenantId, string $companyId, ?string $from, ?string $to): array
    {
        $rows = DB::table('sst_esocial_events')->where('tenant_id', $tenantId)->where('company_id', $companyId)
            ->whereIn('status', ['ready', 'sent', 'accepted', 'replaced', 'excluded'])
            ->when($from, fn ($q) => $q->where('created_at', '>=', $from.' 00:00:00'))
            ->when($to, fn ($q) => $q->where('created_at', '<=', $to.' 23:59:59'))
            ->orderBy('created_at')->get();
        if ($rows->isEmpty()) {
            throw new DataException('Nenhum evento no período.', 404);
        }
        $file = tempnam(sys_get_temp_dir(), 'esocial');
        $zip = new ZipArchive;
        $zip->open($file, ZipArchive::OVERWRITE);
        foreach ($rows as $r) {
            $zip->addFromString($r->event.'_'.($r->receipt ?: $r->event_id).'.xml', self::xml($r));
        }
        $zip->close();
        $b64 = base64_encode((string) file_get_contents($file));
        @unlink($file);

        return ['name' => 'esocial-sst.zip', 'base64' => $b64, 'count' => $rows->count()];
    }

    public static function accountantKey(object $company, bool $revoke): ?string
    {
        // O banco guarda só o hash: quem lê empresas pela API não abre os XML (que trazem dados de saúde)
        $key = $revoke ? null : Str::random(32);
        DB::table('sst_companies')->where('id', $company->id)->update(['esocial_key' => $key ? hash('sha256', $key) : null, 'updated_at' => now()->utc()]);

        return $key;
    }

    /** Painel de leitura do contador: eventos da empresa, sem dados de saúde. */
    public static function panel(string $key): array
    {
        $company = DB::table('sst_companies')->where('esocial_key', hash('sha256', $key))->first();
        if (! $company) {
            throw new DataException('Link inválido ou desativado.', 404);
        }
        $names = DB::table('sst_employees')->where('company_id', $company->id)->pluck('name', 'id');
        $events = DB::table('sst_esocial_events')->where('company_id', $company->id)->whereIn('status', ['sent', 'accepted', 'replaced', 'excluded', 'rejected'])
            ->orderByDesc('created_at')->limit(1000)->get(['id', 'event', 'employee_id', 'status', 'receipt', 'ind_retif', 'environment', 'sent_at', 'processed_at', 'created_at'])
            ->map(fn ($e) => [
                'id' => $e->id, 'event' => $e->event, 'employee' => $names[$e->employee_id] ?? null, 'status' => $e->status, 'receipt' => $e->receipt,
                'retification' => (int) $e->ind_retif === 2, 'environment' => (int) $e->environment, 'sent_at' => $e->sent_at, 'processed_at' => $e->processed_at,
            ]);

        return ['company' => ['name' => $company->name, 'document' => $company->document, 'doc_type' => $company->doc_type], 'events' => $events];
    }

    public static function panelXml(string $key, string $id): array
    {
        $company = DB::table('sst_companies')->where('esocial_key', hash('sha256', $key))->first();
        $row = $company ? DB::table('sst_esocial_events')->where('company_id', $company->id)->where('id', $id)->whereIn('status', ['sent', 'accepted', 'replaced', 'excluded'])->first() : null;
        if (! $row) {
            throw new DataException('Evento não encontrado.', 404);
        }

        return ['name' => $row->event.'_'.($row->receipt ?: $row->event_id).'.xml', 'xml' => self::xml($row)];
    }

    /**
     * Assinatura digital ICP-Brasil de um arquivo (laudo em PDF, por exemplo): devolve a assinatura
     * destacada (.p7s, CAdES), que se confere no validador do ITI junto com o arquivo.
     */
    public static function signFile(string $tenantId, string $base64): array
    {
        $bytes = base64_decode((string) preg_replace('#^data:[^,]*,#', '', $base64), true);
        if ($bytes === false || $bytes === '' || strlen($bytes) > 20_000_000) {
            throw new DataException('Envie o arquivo (até 20 MB).', 422);
        }
        $cert = self::certificate($tenantId);
        $dir = sys_get_temp_dir().'/omniflow-sign-'.bin2hex(random_bytes(8));
        @mkdir($dir, 0700);
        try {
            file_put_contents($dir.'/in', $bytes);
            file_put_contents($dir.'/cert.pem', (string) $cert->publicKey);
            file_put_contents($dir.'/key.pem', (string) $cert->privateKey);
            chmod($dir.'/key.pem', 0600);
            $cmd = ['openssl', 'cms', '-sign', '-binary', '-md', 'sha256', '-in', 'in', '-signer', 'cert.pem', '-inkey', 'key.pem', '-outform', 'DER', '-out', 'out.p7s'];
            if (trim((string) $cert->chainKeys) !== '') {
                file_put_contents($dir.'/chain.pem', (string) $cert->chainKeys);
                array_push($cmd, '-certfile', 'chain.pem');
            }
            // openssl_cms_sign do PHP gera assinatura destacada que não confere: usa o openssl direto
            if (! Process::path($dir)->run($cmd)->successful() || ! is_file($dir.'/out.p7s')) {
                throw new DataException('Não foi possível assinar o arquivo.', 500);
            }

            return ['base64' => base64_encode((string) file_get_contents($dir.'/out.p7s')), 'holder' => $cert->getCompanyName(), 'sha256' => hash('sha256', $bytes)];
        } finally {
            foreach (glob($dir.'/*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir($dir);
        }
    }
}
