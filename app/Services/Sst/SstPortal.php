<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Support\MediaStorage;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Segurança do Trabalho, fase 9: portais da empresa cliente e do funcionário.
 *
 * Acesso sem senha: a empresa entra por um link secreto e o funcionário por um código de 10 letras e
 * números, os dois mandados pelo WhatsApp. Só o SHA-256 do segredo fica no banco. Pelo portal a empresa
 * vê documentos, exames a vencer, agenda, plano de ação, treinamentos e eventos do eSocial, pede
 * cadastros e exames (a clínica aprova) e conversa com a clínica; o funcionário vê ASO, certificados,
 * ficha de EPI e laudos, assina a entrega de EPI, envia atestado e responde a pesquisa psicossocial.
 * Uma empresa cliente que também usa o sistema pode ligar a conta dela à da clínica e ver o mesmo
 * portal dentro do próprio sistema, sem usuário na conta da clínica.
 *
 * "Quem" ($who) é sempre: tenant_id e company_id (da clínica), employee_id (só no portal do
 * funcionário), kind (company ou employee) e author (nome mostrado nas mensagens e pedidos).
 */
class SstPortal
{
    public const TABLES = ['sst_documents'];

    public const REQUEST_KINDS = ['sector', 'role', 'employee', 'exam', 'atestado'];

    public const CATEGORIES = ['documento', 'laudo', 'contrato', 'atestado', 'aso_externo', 'outros'];

    private const URL = '#^(https://|/)\S{1,499}$#';

    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O e 1/I, que se confundem

    private const PROGRAMS = ['pgr', 'pgrtr', 'pae', 'pcmso', 'ltcat', 'ltip', 'aep', 'aet', 'ppr', 'pca'];

    private const LEAVE_REASONS = ['doenca', 'acidente_trabalho', 'doenca_ocupacional', 'acidente_trajeto', 'maternidade', 'outros'];

    private const ASO_KINDS = ['admissional', 'periodico', 'retorno', 'mudanca', 'demissional', 'monitoracao'];

    /** Usado pela assinatura remota: só ela marca a entrega como assinada "pelo portal". */
    public static bool $signingFromPortal = false;

    // ------------------------------------------------------------------ documentos (GED)

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        if ($table !== 'sst_documents') {
            return $changes;
        }
        unset($changes['version'], $changes['created_by']);
        if (array_key_exists('file_url', $changes) && ! preg_match(self::URL, (string) $changes['file_url'])) {
            throw new DataException('Arquivo inválido.', 422, 'invalid_value');
        }
        if (isset($changes['category']) && ! in_array($changes['category'], self::CATEGORIES, true)) {
            throw new DataException('Categoria inválida.', 422, 'invalid_value');
        }
        if ($old === null) {
            $changes['created_by'] = Viewer::current()->id ?? null;
            if (! empty($changes['group_id'])) {
                // Nova versão: fica no mesmo grupo, com a mesma empresa e o mesmo funcionário
                $prev = DB::table('sst_documents')->where('tenant_id', $changes['tenant_id'] ?? '')->where('group_id', $changes['group_id'])->orderByDesc('version')->first();
                if (! $prev) {
                    throw new DataException('Documento não encontrado.', 404, 'not_found');
                }
                $changes['version'] = $prev->version + 1;
                $changes['company_id'] = $prev->company_id;
                $changes['employee_id'] = $prev->employee_id;
            } else {
                $changes['group_id'] = Schema::newId();
                $changes['version'] = 1;
            }
        } else {
            // O arquivo de uma versão não muda: troca de arquivo é nova versão
            unset($changes['group_id'], $changes['company_id'], $changes['file_url']);
        }
        $merged = array_merge($old ?? [], $changes);
        if (! empty($merged['employee_id']) && ! DB::table('sst_employees')->where('id', $merged['employee_id'])->where('company_id', $merged['company_id'] ?? '')->exists()) {
            throw new DataException('O funcionário precisa ser da empresa do documento.', 422, 'invalid_reference');
        }

        return $changes;
    }

    // ------------------------------------------------------------------ acessos

    /** Cria o acesso (link da empresa ou código do funcionário) e, se pedido, manda pelo WhatsApp. */
    public static function createAccess(string $tenantId, string $companyId, ?string $employeeId, ?string $userId, bool $send): array
    {
        $c = DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $companyId)->first();
        if (! $c) {
            throw new DataException('Empresa não encontrada.', 404, 'not_found');
        }
        $e = null;
        if ($employeeId) {
            $e = DB::table('sst_employees')->where('company_id', $c->id)->where('id', $employeeId)->first();
            if (! $e) {
                throw new DataException('Funcionário não encontrado.', 404, 'not_found');
            }
        }
        $base = rtrim((string) config('app.url'), '/');
        if ($e) {
            $secret = '';
            for ($i = 0; $i < 10; $i++) {
                $secret .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
            $url = $base.'/portal?codigo='.$secret;
        } else {
            $secret = Str::random(40);
            $url = $base.'/portal/empresa/'.$secret;
        }
        $id = Schema::newId();
        DB::transaction(function () use ($id, $tenantId, $c, $e, $secret, $userId) {
            if ($e) {
                // Um código por funcionário: o novo cancela o anterior
                DB::table('sst_portal_access')->where('employee_id', $e->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
            }
            DB::table('sst_portal_access')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'company_id' => $c->id, 'employee_id' => $e?->id, 'kind' => $e ? 'employee' : 'company',
                'name' => $e ? $e->name : ($c->contact_name ?: ($c->trade_name ?: $c->name)), 'phone' => $e ? $e->phone : $c->phone,
                'secret_hash' => hash('sha256', $secret), 'hint' => substr($secret, -4), 'created_by' => $userId, 'created_at' => now(), 'updated_at' => now(),
            ]);
        });
        $out = ['id' => $id, 'url' => $url, 'code' => $e ? substr($secret, 0, 5).'-'.substr($secret, 5) : null, 'sent' => false, 'note' => null];
        if ($send) {
            $who = $e ? explode(' ', trim($e->name))[0] : ($c->contact_name ?: 'tudo bem');
            $clinic = (string) DB::table('tenants')->where('id', $tenantId)->value('name');
            $body = $e
                ? "Olá, {$who}! Este é o seu acesso ao portal de saúde e segurança do trabalho da {$clinic}: ASO, certificados, ficha de EPI e laudos. Entre por {$base}/portal com o código {$out['code']} ou direto pelo link: {$url}"
                : "Olá, {$who}! Este é o acesso da ".($c->trade_name ?: $c->name)." ao portal de saúde e segurança do trabalho da {$clinic}: documentos, exames, agenda e pedidos. Guarde este link, ele é o seu acesso: {$url}";
            $note = self::whatsapp($tenantId, $e ? fn () => SstSchedule::contactFor($e) : fn () => self::companyContact($c), $body, $userId);
            $out['sent'] = $note === null;
            $out['note'] = $note;
        }

        return $out;
    }

    public static function revokeAccess(string $tenantId, string $id): array
    {
        $n = DB::table('sst_portal_access')->where('tenant_id', $tenantId)->where('id', $id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
        if (! $n) {
            throw new DataException('Acesso não encontrado.', 404, 'not_found');
        }

        return ['ok' => true];
    }

    /** Confere o link ou o código e devolve "quem" está no portal. */
    public static function resolve(string $secret): array
    {
        $secret = trim($secret);
        // Código do funcionário: 10 letras e números, com ou sem o traço, maiúsculas ou minúsculas
        $code = strtoupper(preg_replace('/[\s-]/', '', $secret));
        if (strlen($code) === 10) {
            $secret = $code;
        }
        $a = $secret === '' ? null : DB::table('sst_portal_access')->where('secret_hash', hash('sha256', $secret))->whereNull('revoked_at')->first();
        if (! $a) {
            throw new DataException('Acesso inválido ou cancelado. Peça um novo à clínica.', 401, 'invalid_access');
        }
        if (! $a->last_used_at || strtotime($a->last_used_at) < time() - 300) {
            DB::table('sst_portal_access')->where('id', $a->id)->update(['last_used_at' => now()]);
        }

        return ['tenant_id' => $a->tenant_id, 'company_id' => $a->company_id, 'employee_id' => $a->employee_id, 'kind' => $a->kind, 'author' => $a->name, 'access_id' => $a->id];
    }

    // ------------------------------------------------------------------ o que o portal mostra

    public static function view(array $who): array
    {
        $c = DB::table('sst_companies')->where('id', $who['company_id'])->first(['id', 'name', 'trade_name', 'document', 'doc_type']);
        $brand = DB::table('tenants')->where('id', $who['tenant_id'])->first(['name', 'logo_url']);
        $base = ['kind' => $who['kind'], 'author' => $who['author'], 'company' => $c, 'clinic' => ['name' => $brand->name ?? '', 'logo_url' => $brand->logo_url ?? null]];

        return $base + ($who['kind'] === 'employee' ? self::employeeView($who) : self::companyView($who));
    }

    private static function employeeView(array $who): array
    {
        $eid = $who['employee_id'];
        $e = DB::table('sst_employees as e')->leftJoin('sst_roles as r', 'r.id', '=', 'e.role_id')->leftJoin('sst_sectors as s', 's.id', '=', 'e.sector_id')
            ->where('e.id', $eid)->first(['e.id', 'e.name', 'e.cpf', 'e.registration', 'e.sector_id', 'r.name as role', 's.name as sector']);
        $today = now()->toDateString();
        $surveys = DB::table('sst_psy_surveys')->where('company_id', $who['company_id'])->where('status', 'open')->where(fn ($q) => $q->whereNull('closes_on')->orWhere('closes_on', '>=', $today))
            ->get(['title', 'token', 'sector_ids', 'closes_on'])
            ->filter(function ($s) use ($e) {
                $sectors = json_decode((string) $s->sector_ids, true) ?: [];

                return ! $sectors || in_array($e->sector_id, $sectors, true);
            })
            ->map(fn ($s) => ['title' => $s->title, 'closes_on' => $s->closes_on, 'url' => '/psicossocial/'.$s->token.'?c=link'.($e->sector_id ? '&s='.$e->sector_id : '')])->values();

        return [
            'employee' => $e,
            'asos' => DB::table('sst_asos')->where('employee_id', $eid)->where('status', 'issued')->orderByDesc('exam_date')->get(['id', 'kind', 'exam_date', 'result', 'issued_at', 'auth_code']),
            'schedules' => DB::table('sst_exam_schedules')->where('employee_id', $eid)->where('status', 'scheduled')->where('scheduled_at', '>=', $today)->orderBy('scheduled_at')->get(['id', 'kind', 'scheduled_at', 'place']),
            'exams_due' => self::examsDue($who['company_id'], $eid),
            'certificates' => DB::table('sst_training_participants as p')->join('sst_trainings as t', 't.id', '=', 'p.training_id')->leftJoin('sst_courses as k', 'k.id', '=', 't.course_id')
                ->where('p.employee_id', $eid)->whereNotNull('p.cert_code')->orderByDesc('t.starts_at')
                ->get(['p.cert_code', 'p.valid_until', 't.kind', 't.title', 't.starts_at', 'k.name as course', 'k.nr']),
            'ppe' => DB::table('sst_ppe_deliveries as d')->join('sst_ppe as p', 'p.id', '=', 'd.ppe_id')->where('d.employee_id', $eid)->orderByDesc('d.delivered_at')->limit(200)
                ->get(['d.id', 'p.name', 'd.quantity', 'd.reason', 'd.ca_number', 'd.delivered_at', 'd.next_change_on', 'd.signed_at', 'd.signed_via', 'd.returned_at']),
            'programs' => self::programs($who['company_id']),
            'documents' => self::documents($who),
            'surveys' => $surveys,
            'requests' => self::requests($who),
            'messages' => self::thread($who['tenant_id'], $who['company_id'], $eid),
        ];
    }

    private static function companyView(array $who): array
    {
        $cid = $who['company_id'];
        $today = now()->toDateString();
        $names = DB::table('sst_employees')->where('company_id', $cid)->pluck('name', 'id');

        return [
            'employees' => DB::table('sst_employees as e')->leftJoin('sst_roles as r', 'r.id', '=', 'e.role_id')->leftJoin('sst_sectors as s', 's.id', '=', 'e.sector_id')
                ->where('e.company_id', $cid)->orderBy('e.name')->get(['e.id', 'e.name', 'e.cpf', 'e.registration', 'e.status', 'e.admission_date', 'r.name as role', 's.name as sector']),
            'sectors' => DB::table('sst_sectors')->where('company_id', $cid)->where('is_active', true)->orderBy('name')->get(['id', 'name']),
            'roles' => DB::table('sst_roles')->where('company_id', $cid)->where('is_active', true)->orderBy('name')->get(['id', 'name', 'cbo']),
            'exams_due' => self::examsDue($cid),
            'schedules' => DB::table('sst_exam_schedules')->where('company_id', $cid)->where('status', 'scheduled')->where('scheduled_at', '>=', $today)->orderBy('scheduled_at')->limit(200)
                ->get(['id', 'employee_id', 'kind', 'scheduled_at', 'place'])->map(fn ($s) => (array) $s + ['employee' => $names[$s->employee_id] ?? '']),
            'asos' => DB::table('sst_asos')->where('company_id', $cid)->where('status', 'issued')->orderByDesc('exam_date')->limit(300)
                ->get(['id', 'employee_id', 'kind', 'exam_date', 'result', 'auth_code'])->map(fn ($a) => (array) $a + ['employee' => $names[$a->employee_id] ?? '']),
            'actions' => DB::table('sst_actions')->where('company_id', $cid)->whereIn('status', ['pending', 'doing'])->orderByRaw('due_date is null')->orderBy('due_date')
                ->get(['id', 'title', 'control', 'responsible', 'due_date', 'status']),
            'trainings' => DB::table('sst_trainings as t')->leftJoin('sst_courses as k', 'k.id', '=', 't.course_id')
                ->where(fn ($q) => $q->where('t.company_id', $cid)->orWhereExists(fn ($x) => $x->from('sst_training_participants')->whereColumn('training_id', 't.id')->where('company_id', $cid)))
                ->where('t.status', 'planned')->where('t.starts_at', '>=', $today)->orderBy('t.starts_at')->get(['t.id', 't.kind', 't.title', 'k.name as course', 'k.nr', 't.starts_at', 't.place']),
            'certificates_due' => DB::table('sst_training_participants as p')->join('sst_trainings as t', 't.id', '=', 'p.training_id')->leftJoin('sst_courses as k', 'k.id', '=', 't.course_id')
                ->where('p.company_id', $cid)->whereNotNull('p.valid_until')->where('p.valid_until', '<=', now()->addDays(60)->toDateString())->orderBy('p.valid_until')
                ->get(['p.employee_id', 'p.valid_until', 'p.cert_code', 't.title', 'k.name as course'])->map(fn ($p) => (array) $p + ['employee' => $names[$p->employee_id] ?? '']),
            'programs' => self::programs($cid),
            'documents' => self::documents($who),
            'esocial' => DB::table('sst_esocial_events')->where('company_id', $cid)->orderByDesc('created_at')->limit(200)
                ->get(['id', 'event', 'employee_id', 'status', 'receipt', 'sent_at', 'created_at'])->map(fn ($v) => (array) $v + ['employee' => $names[$v->employee_id] ?? '']),
            'requests' => self::requests($who),
            'messages' => self::thread($who['tenant_id'], $cid, null),
        ];
    }

    /** Último exame de cada tipo, por funcionário, que vence nos próximos 60 dias ou já venceu. */
    private static function examsDue(string $companyId, ?string $employeeId = null): array
    {
        $limit = now()->addDays(60)->toDateString();
        $q = DB::table('sst_employee_exams as x')->join('sst_exams as k', 'k.id', '=', 'x.exam_id')->join('sst_employees as e', 'e.id', '=', 'x.employee_id')
            ->where('x.company_id', $companyId)->where('e.status', '!=', 'dismissed')->whereNotNull('x.next_due')->orderByDesc('x.performed_at');
        if ($employeeId) {
            $q->where('x.employee_id', $employeeId);
        }
        $seen = [];
        $out = [];
        foreach ($q->get(['x.employee_id', 'x.exam_id', 'x.next_due', 'k.name as exam', 'e.name as employee']) as $r) {
            $k = $r->employee_id.'|'.$r->exam_id;
            if (isset($seen[$k])) {
                continue;
            }
            $seen[$k] = true;
            if ($r->next_due <= $limit) {
                $out[] = ['employee_id' => $r->employee_id, 'employee' => $r->employee, 'exam' => $r->exam, 'next_due' => $r->next_due, 'late' => $r->next_due < now()->toDateString()];
            }
        }
        usort($out, fn ($a, $b) => strcmp($a['next_due'], $b['next_due']));

        return $out;
    }

    /** Programas e laudos emitidos e em vigor (os trabalhadores têm direito de conhecer os riscos e os laudos). */
    private static function programs(string $companyId): array
    {
        return DB::table('sst_programs')->where('company_id', $companyId)->where('status', 'issued')->whereIn('kind', self::PROGRAMS)
            ->orderBy('kind')->orderByDesc('issued_at')->get(['id', 'kind', 'title', 'version', 'issued_at', 'valid_until', 'auth_code', 'external'])->all();
    }

    /** Última versão de cada documento liberado para quem está no portal. */
    private static function documents(array $who): array
    {
        $q = DB::table('sst_documents as d')->where('d.company_id', $who['company_id'])
            ->whereRaw('d.version = (select max(v.version) from sst_documents v where v.group_id = d.group_id)');
        if ($who['kind'] === 'employee') {
            $q->where('d.share_employee', true)->where(fn ($w) => $w->whereNull('d.employee_id')->orWhere('d.employee_id', $who['employee_id']));
        } else {
            $q->where('d.share_company', true);
        }

        return $q->leftJoin('sst_employees as e', 'e.id', '=', 'd.employee_id')->orderBy('d.title')
            ->get(['d.id', 'd.title', 'd.category', 'd.version', 'd.file_name', 'd.valid_until', 'd.created_at', 'e.name as employee'])->all();
    }

    private static function requests(array $who): array
    {
        $q = DB::table('sst_portal_requests')->where('company_id', $who['company_id'])->orderByDesc('created_at')->limit(100);
        $who['kind'] === 'employee' ? $q->where('employee_id', $who['employee_id']) : $q->where('kind', '!=', 'atestado');

        return $q->get(['id', 'kind', 'payload', 'status', 'reason', 'created_at', 'decided_at'])
            ->map(fn ($r) => ['payload' => json_decode((string) $r->payload, true)] + (array) $r)->all();
    }

    public static function thread(string $tenantId, string $companyId, ?string $employeeId): array
    {
        return DB::table('sst_portal_messages')->where('tenant_id', $tenantId)->where('company_id', $companyId)
            ->where(fn ($q) => $employeeId ? $q->where('employee_id', $employeeId) : $q->whereNull('employee_id'))
            ->orderByDesc('created_at')->limit(100)->get(['id', 'from_portal', 'author', 'body', 'read_at', 'created_at'])->reverse()->values()->all();
    }

    // ------------------------------------------------------------------ documentos para abrir ou imprimir

    public static function aso(array $who, string $id): array
    {
        $q = DB::table('sst_asos')->where('id', $id)->where('company_id', $who['company_id'])->where('status', 'issued');
        if ($who['kind'] === 'employee') {
            $q->where('employee_id', $who['employee_id']);
        }
        $a = $q->first(['id', 'company_id', 'employee_id', 'kind', 'exam_date', 'doctor_id', 'result', 'restrictions', 'status', 'issued_at', 'auth_code', 'snapshot']);
        if (! $a) {
            throw new DataException('ASO não encontrado.', 404, 'not_found');
        }
        $a->snapshot = json_decode((string) $a->snapshot, true);

        return (array) $a;
    }

    /** Programa ou laudo emitido, com o retrato congelado na emissão e as versões anteriores. */
    public static function program(array $who, string $id): array
    {
        $p = DB::table('sst_programs')->where('id', $id)->where('company_id', $who['company_id'])->where('status', 'issued')->whereIn('kind', self::PROGRAMS)->first();
        if (! $p) {
            throw new DataException('Documento não encontrado.', 404, 'not_found');
        }
        $history = [];
        $cur = $p;
        while ($cur && count($history) < 50) {
            array_unshift($history, ['version' => $cur->version, 'issued_at' => $cur->issued_at, 'revision_note' => $cur->revision_note, 'status' => $cur->status]);
            $cur = $cur->previous_id ? DB::table('sst_programs')->where('id', $cur->previous_id)->where('company_id', $p->company_id)->first() : null;
        }
        $row = (array) $p;
        foreach (['sections', 'snapshot'] as $k) {
            $row[$k] = json_decode((string) $row[$k], true);
        }
        unset($row['review_task_id'], $row['reviewer_id'], $row['review_note'], $row['issued_by'], $row['attachment_url']);

        return ['program' => $row, 'history' => array_values(array_filter($history, fn ($h) => $h['status'] !== 'canceled'))];
    }

    /** Arquivo de um documento do GED ou de um laudo externo: [caminho no disco, nome]. */
    public static function file(array $who, string $kind, string $id): array
    {
        if ($kind === 'program') {
            $p = DB::table('sst_programs')->where('id', $id)->where('company_id', $who['company_id'])->where('status', 'issued')->whereIn('kind', self::PROGRAMS)->first(['title', 'attachment_url']);
            $url = $p?->attachment_url;
            $name = $p ? $p->title : '';
        } else {
            $d = collect(self::documents($who))->firstWhere('id', $id);
            $url = $d ? DB::table('sst_documents')->where('id', $id)->value('file_url') : null;
            $name = $d ? ($d->file_name ?: $d->title) : '';
        }
        $path = MediaStorage::localPath($url);
        // O arquivo precisa estar na pasta da clínica dona do documento
        if (! $path || ! str_starts_with($path, 'sst-docs/'.$who['tenant_id'].'/') || ! MediaStorage::disk()->exists($path)) {
            throw new DataException('Arquivo não encontrado.', 404, 'not_found');
        }

        return [$path, $name];
    }

    // ------------------------------------------------------------------ ações do portal

    /** Assinatura remota da entrega de EPI pelo funcionário (desenho da assinatura, selfie opcional e local). */
    public static function sign(array $who, string $deliveryId, string $signature, ?string $photo, ?string $geo): array
    {
        if ($who['kind'] !== 'employee') {
            throw new DataException('Só o funcionário assina a entrega.', 403, 'forbidden');
        }
        $d = DB::table('sst_ppe_deliveries')->where('id', $deliveryId)->where('employee_id', $who['employee_id'])->first(['id', 'tenant_id', 'signed_at', 'returned_at']);
        if (! $d) {
            throw new DataException('Entrega não encontrada.', 404, 'not_found');
        }
        if ($d->signed_at || $d->returned_at) {
            throw new DataException('Esta entrega já foi assinada ou devolvida.', 409, 'signed');
        }
        $sig = self::image($signature, ['image/png'], 600_000);
        $pic = $photo ? self::image($photo, ['image/jpeg', 'image/png', 'image/webp'], 6_000_000) : null;
        if ($geo !== null && ! preg_match('/^-?\d{1,2}\.\d{1,6},-?\d{1,3}\.\d{1,6}$/', $geo)) {
            $geo = null;
        }
        $values = ['signature_url' => self::store($d->tenant_id, 'epi', $sig), 'photo_url' => $pic ? self::store($d->tenant_id, 'epi', $pic) : null, 'geo' => $geo];
        self::$signingFromPortal = true;
        try {
            Store::system()->update('sst_ppe_deliveries', $d->id, $values);
        } finally {
            self::$signingFromPortal = false;
        }

        return ['signed_at' => DB::table('sst_ppe_deliveries')->where('id', $d->id)->value('signed_at')];
    }

    /** Pedido feito pelo portal; a clínica aprova ou recusa. */
    public static function request(array $who, string $kind, array $data, ?array $file = null): array
    {
        $allowed = $who['kind'] === 'employee' ? ['atestado'] : ['sector', 'role', 'employee', 'exam'];
        if (! in_array($kind, $allowed, true)) {
            throw new DataException('Pedido inválido.', 422, 'invalid_value');
        }
        $payload = self::payload($who, $kind, $data);
        $url = null;
        if ($kind === 'atestado') {
            if (! $file) {
                throw new DataException('Envie a foto ou o PDF do atestado.', 422, 'missing_fields');
            }
            $url = self::store($who['tenant_id'], 'atestados', $file);
        }
        $id = Schema::newId();
        DB::table('sst_portal_requests')->insert([
            'id' => $id, 'tenant_id' => $who['tenant_id'], 'company_id' => $who['company_id'], 'employee_id' => $who['kind'] === 'employee' ? $who['employee_id'] : null,
            'kind' => $kind, 'payload' => json_encode($payload, JSON_UNESCAPED_UNICODE), 'file_url' => $url, 'author' => $who['author'], 'status' => 'pending',
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return ['id' => $id];
    }

    public static function message(array $who, string $body): array
    {
        $body = trim($body);
        if ($body === '' || mb_strlen($body) > 2000) {
            throw new DataException('Escreva a mensagem (até 2.000 caracteres).', 422, 'invalid_value');
        }
        $id = Schema::newId();
        DB::table('sst_portal_messages')->insert([
            'id' => $id, 'tenant_id' => $who['tenant_id'], 'company_id' => $who['company_id'], 'employee_id' => $who['kind'] === 'employee' ? $who['employee_id'] : null,
            'from_portal' => true, 'author' => $who['author'], 'body' => $body, 'created_at' => now()->format('Y-m-d H:i:s.u'),
        ]);

        return ['id' => $id];
    }

    // ------------------------------------------------------------------ lado da clínica

    public static function pendingRequests(string $tenantId, string $status): array
    {
        return DB::table('sst_portal_requests as r')->join('sst_companies as c', 'c.id', '=', 'r.company_id')->leftJoin('sst_employees as e', 'e.id', '=', 'r.employee_id')
            ->where('r.tenant_id', $tenantId)->where('r.status', $status)->orderBy($status === 'pending' ? 'r.created_at' : 'r.decided_at', $status === 'pending' ? 'asc' : 'desc')->limit(300)
            ->get(['r.*', 'c.name as company', 'c.trade_name', 'e.name as employee'])
            ->map(fn ($r) => ['payload' => json_decode((string) $r->payload, true)] + (array) $r)->all();
    }

    /** Aprova (cria o cadastro, o agendamento ou o afastamento) ou recusa um pedido do portal. */
    public static function decide(Viewer $viewer, string $tenantId, string $id, bool $approve, ?string $reason, array $data): array
    {
        $r = DB::table('sst_portal_requests')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $r) {
            throw new DataException('Pedido não encontrado.', 404, 'not_found');
        }
        if ($r->status !== 'pending') {
            throw new DataException('Este pedido já foi respondido.', 409, 'decided');
        }
        $reason = trim((string) $reason) ?: null;
        if (! $approve && ! $reason) {
            throw new DataException('Diga o motivo da recusa: ele aparece no portal.', 422, 'missing_fields');
        }
        $p = array_merge(json_decode((string) $r->payload, true) ?: [], array_intersect_key($data, array_flip(['name', 'description', 'cbo', 'cpf', 'birth_date', 'admission_date', 'registration', 'sector_id', 'role_id', 'phone', 'email', 'kind', 'starts_on', 'days', 'cid', 'reason', 'notes'])));
        $recordId = null;
        DB::transaction(function () use ($viewer, $r, $p, $approve, $reason, $data, &$recordId) {
            if ($approve) {
                $store = Store::as($viewer);
                $base = ['tenant_id' => $r->tenant_id, 'company_id' => $r->company_id];
                $recordId = match ($r->kind) {
                    'sector' => $store->insert('sst_sectors', $base + ['name' => $p['name'], 'description' => $p['description'] ?? null])['id'],
                    'role' => $store->insert('sst_roles', $base + ['name' => $p['name'], 'cbo' => $p['cbo'] ?? null, 'description' => $p['description'] ?? null])['id'],
                    'employee' => self::newEmployee($store, $base, $p),
                    'exam' => self::newSchedule($store, $base, $p, (string) ($data['scheduled_at'] ?? ''), $data['place'] ?? null),
                    'atestado' => self::newLeave($store, $base, $r, $p),
                };
            }
            DB::table('sst_portal_requests')->where('id', $r->id)->update([
                'status' => $approve ? 'approved' : 'rejected', 'reason' => $reason, 'record_id' => $recordId, 'payload' => json_encode($p, JSON_UNESCAPED_UNICODE),
                'decided_by' => $viewer->id, 'decided_at' => now(), 'updated_at' => now(),
            ]);
            // Resposta aparece na conversa do portal
            $what = ['sector' => 'cadastro do setor', 'role' => 'cadastro do cargo', 'employee' => 'cadastro do funcionário', 'exam' => 'agendamento do exame', 'atestado' => 'atestado'][$r->kind];
            $label = ($p['name'] ?? '') !== '' ? " ({$p['name']})" : '';
            DB::table('sst_portal_messages')->insert([
                'id' => Schema::newId(), 'tenant_id' => $r->tenant_id, 'company_id' => $r->company_id, 'employee_id' => $r->employee_id, 'from_portal' => false,
                'author' => (string) DB::table('tenants')->where('id', $r->tenant_id)->value('name'),
                'body' => 'Pedido de '.$what.$label.($approve ? ' aprovado.' : ' recusado: '.$reason), 'created_at' => now()->format('Y-m-d H:i:s.u'),
            ]);
        });

        return ['ok' => true, 'record_id' => $recordId];
    }

    public static function reply(Viewer $viewer, string $tenantId, string $companyId, ?string $employeeId, string $body, bool $notify): array
    {
        $body = trim($body);
        if ($body === '' || mb_strlen($body) > 2000) {
            throw new DataException('Escreva a mensagem (até 2.000 caracteres).', 422, 'invalid_value');
        }
        $c = DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $companyId)->first();
        $e = $employeeId ? DB::table('sst_employees')->where('company_id', $companyId)->where('id', $employeeId)->first() : null;
        if (! $c || ($employeeId && ! $e)) {
            throw new DataException('Conversa não encontrada.', 404, 'not_found');
        }
        $author = (string) (DB::table('profiles')->where('id', $viewer->id)->value('full_name') ?: DB::table('tenants')->where('id', $tenantId)->value('name'));
        DB::table('sst_portal_messages')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'company_id' => $companyId, 'employee_id' => $employeeId,
            'from_portal' => false, 'author' => $author, 'body' => $body, 'created_at' => now()->format('Y-m-d H:i:s.u')]);
        self::markRead($tenantId, $companyId, $employeeId);
        $note = null;
        if ($notify) {
            $clinic = (string) DB::table('tenants')->where('id', $tenantId)->value('name');
            $note = self::whatsapp($tenantId, $e ? fn () => SstSchedule::contactFor($e) : fn () => self::companyContact($c),
                "Você tem uma nova mensagem da {$clinic} no portal de saúde e segurança do trabalho. Entre pelo seu link ou código de acesso para ler.", $viewer->id);
        }

        return ['ok' => true, 'note' => $note];
    }

    /** Conversas com mensagens, as que têm mensagem não lida primeiro. */
    public static function threads(string $tenantId): array
    {
        return DB::table('sst_portal_messages as m')->join('sst_companies as c', 'c.id', '=', 'm.company_id')->leftJoin('sst_employees as e', 'e.id', '=', 'm.employee_id')
            ->where('m.tenant_id', $tenantId)
            ->groupBy('m.company_id', 'm.employee_id', 'c.name', 'c.trade_name', 'e.name')
            ->selectRaw('m.company_id, m.employee_id, c.name as company, c.trade_name, e.name as employee, max(m.created_at) as last_at, sum(case when m.from_portal = 1 and m.read_at is null then 1 else 0 end) as unread')
            ->orderByDesc('unread')->orderByDesc('last_at')->limit(300)->get()->all();
    }

    public static function markRead(string $tenantId, string $companyId, ?string $employeeId): void
    {
        DB::table('sst_portal_messages')->where('tenant_id', $tenantId)->where('company_id', $companyId)->where('from_portal', true)->whereNull('read_at')
            ->where(fn ($q) => $employeeId ? $q->where('employee_id', $employeeId) : $q->whereNull('employee_id'))->update(['read_at' => now()]);
    }

    // ------------------------------------------------------------------ ligação entre contas

    /** Convite para a empresa cliente que também usa o sistema ligar a conta dela (vale 7 dias). */
    public static function invite(string $tenantId, string $companyId, ?string $userId): array
    {
        if (! DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $companyId)->exists()) {
            throw new DataException('Empresa não encontrada.', 404, 'not_found');
        }
        $code = '';
        for ($i = 0; $i < 12; $i++) {
            $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
        }
        DB::table('sst_account_links')->where('company_id', $companyId)->where('status', 'pending')->delete();
        DB::table('sst_account_links')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'company_id' => $companyId, 'invite_hash' => hash('sha256', $code),
            'status' => 'pending', 'invite_expires_at' => now()->addDays(7), 'created_by' => $userId, 'created_at' => now(), 'updated_at' => now()]);
        $pretty = implode('-', str_split($code, 4));

        return ['code' => $pretty, 'url' => rtrim((string) config('app.url'), '/').'/clinica-sst?convite='.$pretty];
    }

    public static function accept(Viewer $viewer, string $clientTenantId, string $code): array
    {
        $code = strtoupper(preg_replace('/[\s-]/', '', $code));
        $l = DB::table('sst_account_links')->where('invite_hash', hash('sha256', $code))->where('status', 'pending')->where('invite_expires_at', '>', now())->first();
        if (! $l) {
            throw new DataException('Convite inválido ou vencido. Peça um novo à clínica.', 404, 'not_found');
        }
        if ($l->tenant_id === $clientTenantId) {
            throw new DataException('O convite é para a conta da empresa cliente, não para a da clínica.', 422, 'invalid_value');
        }
        if (DB::table('sst_account_links')->where('company_id', $l->company_id)->where('client_tenant_id', $clientTenantId)->where('status', 'active')->exists()) {
            throw new DataException('Esta conta já está ligada a esta empresa.', 409, 'duplicate');
        }
        DB::table('sst_account_links')->where('id', $l->id)->update(['client_tenant_id' => $clientTenantId, 'status' => 'active', 'invite_hash' => null,
            'linked_at' => now(), 'linked_by' => $viewer->id, 'updated_at' => now()]);

        return ['id' => $l->id];
    }

    /** Ligações da clínica (tenant_id) ou da empresa cliente (client_tenant_id). */
    public static function links(string $tenantId, bool $asClient): array
    {
        return DB::table('sst_account_links as l')->join('sst_companies as c', 'c.id', '=', 'l.company_id')
            ->leftJoin('tenants as cl', 'cl.id', '=', 'l.tenant_id')->leftJoin('tenants as ct', 'ct.id', '=', 'l.client_tenant_id')
            ->where($asClient ? 'l.client_tenant_id' : 'l.tenant_id', $tenantId)->where('l.status', $asClient ? 'active' : '!=', $asClient ? 'active' : 'revoked')
            ->orderBy('c.name')->get(['l.id', 'l.company_id', 'l.status', 'l.linked_at', 'l.invite_expires_at', 'c.name as company', 'c.trade_name', 'cl.name as clinic', 'ct.name as client'])->all();
    }

    public static function revokeLink(string $id, array $tenantIds): array
    {
        $n = DB::table('sst_account_links')->where('id', $id)->where('status', '!=', 'revoked')
            ->where(fn ($q) => $q->whereIn('tenant_id', $tenantIds ?: ['-'])->orWhereIn('client_tenant_id', $tenantIds ?: ['-']))
            ->update(['status' => 'revoked', 'invite_hash' => null, 'updated_at' => now()]);
        if (! $n) {
            throw new DataException('Ligação não encontrada.', 404, 'not_found');
        }

        return ['ok' => true];
    }

    /** "Quem" da empresa cliente que entra pela conta ligada. */
    public static function linkedWho(string $linkId, array $clientTenantIds, string $author): array
    {
        $l = DB::table('sst_account_links')->where('id', $linkId)->where('status', 'active')->whereIn('client_tenant_id', $clientTenantIds ?: ['-'])->first();
        if (! $l) {
            throw new DataException('Ligação não encontrada.', 404, 'not_found');
        }

        return ['tenant_id' => $l->tenant_id, 'company_id' => $l->company_id, 'employee_id' => null, 'kind' => 'company', 'author' => $author, 'access_id' => null];
    }

    // ------------------------------------------------------------------ apoio

    private static function payload(array $who, string $kind, array $d): array
    {
        $str = fn (string $k, int $max) => ($v = trim((string) ($d[$k] ?? ''))) === '' ? null : mb_substr($v, 0, $max);
        $date = function (string $k) use ($d) {
            $v = (string) ($d[$k] ?? '');

            return preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) ? $v : null;
        };
        $need = function (array $p, array $keys) {
            foreach ($keys as $k => $label) {
                if (empty($p[$k])) {
                    throw new DataException("Preencha: {$label}.", 422, 'missing_fields');
                }
            }

            return $p;
        };
        $own = function (?string $table, ?string $id) use ($who) {
            return $id && DB::table($table)->where('id', $id)->where('company_id', $who['company_id'])->exists() ? $id : null;
        };
        $cpf = preg_replace('/\D/', '', (string) ($d['cpf'] ?? '')) ?: null;
        if ($cpf !== null && ! SstRules::validCpf($cpf)) {
            throw new DataException('CPF inválido.', 422, 'invalid_value');
        }

        return match ($kind) {
            'sector' => $need(['name' => $str('name', 160), 'description' => $str('description', 1000)], ['name' => 'nome do setor']),
            'role' => $need(['name' => $str('name', 160), 'cbo' => preg_match('/^\d{6}$/', (string) ($d['cbo'] ?? '')) ? $d['cbo'] : null, 'description' => $str('description', 1000)], ['name' => 'nome do cargo']),
            'employee' => $need(['name' => $str('name', 160), 'cpf' => $cpf, 'birth_date' => $date('birth_date'), 'admission_date' => $date('admission_date'),
                'registration' => $str('registration', 30), 'sector_id' => $own('sst_sectors', $d['sector_id'] ?? null), 'role_id' => $own('sst_roles', $d['role_id'] ?? null),
                'phone' => $str('phone', 30), 'email' => $str('email', 160), 'notes' => $str('notes', 1000)], ['name' => 'nome', 'cpf' => 'CPF']),
            'exam' => (function () use ($d, $str, $date, $own, $cpf, $need) {
                $emp = $own('sst_employees', $d['employee_id'] ?? null);
                $p = ['employee_id' => $emp, 'name' => $emp ? null : $str('name', 160), 'cpf' => $emp ? null : $cpf, 'birth_date' => $emp ? null : $date('birth_date'),
                    'sector_id' => $own('sst_sectors', $d['sector_id'] ?? null), 'role_id' => $own('sst_roles', $d['role_id'] ?? null), 'phone' => $str('phone', 30),
                    'kind' => in_array($d['kind'] ?? '', self::ASO_KINDS, true) ? $d['kind'] : null, 'preferred_date' => $date('preferred_date'), 'notes' => $str('notes', 1000)];
                if (! $emp) {
                    $need($p, ['name' => 'nome do funcionário', 'cpf' => 'CPF do funcionário']);
                }

                return $need($p, ['kind' => 'tipo do exame']);
            })(),
            'atestado' => (function () use ($d, $str, $date, $need) {
                $days = (int) ($d['days'] ?? 0);
                if ($days < 1 || $days > 365) {
                    throw new DataException('Dias de afastamento entre 1 e 365.', 422, 'invalid_value');
                }

                return $need(['starts_on' => $date('starts_on'), 'days' => $days, 'cid' => preg_match('/^[A-Za-z]\d{2}(\.?\d{1,2})?$/', (string) ($d['cid'] ?? '')) ? strtoupper(str_replace('.', '', $d['cid'])) : null, 'notes' => $str('notes', 1000)],
                    ['starts_on' => 'data de início']);
            })(),
        };
    }

    private static function newEmployee(Store $store, array $base, array $p): string
    {
        $row = array_filter(['name' => $p['name'] ?? null, 'cpf' => $p['cpf'] ?? null, 'birth_date' => $p['birth_date'] ?? null, 'admission_date' => $p['admission_date'] ?? null,
            'registration' => $p['registration'] ?? null, 'sector_id' => $p['sector_id'] ?? null, 'role_id' => $p['role_id'] ?? null, 'phone' => $p['phone'] ?? null, 'email' => $p['email'] ?? null,
            'notes' => $p['notes'] ?? null], fn ($v) => $v !== null && $v !== '');

        return $store->insert('sst_employees', $base + $row + ['status' => 'active'])['id'];
    }

    private static function newSchedule(Store $store, array $base, array $p, string $when, ?string $place): string
    {
        if (! $when || ! strtotime($when)) {
            throw new DataException('Escolha a data e a hora do exame para aprovar.', 422, 'missing_fields');
        }
        $emp = $p['employee_id'] ?? null;
        if (! $emp) {
            // Funcionário ainda não cadastrado: entra no cadastro com o pedido
            $emp = DB::table('sst_employees')->where('company_id', $base['company_id'])->where('cpf', $p['cpf'] ?? '')->value('id') ?: self::newEmployee($store, $base, $p);
        }

        return $store->insert('sst_exam_schedules', $base + ['employee_id' => $emp, 'kind' => $p['kind'], 'scheduled_at' => date('Y-m-d H:i:s', strtotime($when)),
            'place' => $place ? mb_substr((string) $place, 0, 255) : null, 'notes' => $p['notes'] ?? null])['id'];
    }

    private static function newLeave(Store $store, array $base, object $r, array $p): string
    {
        $days = max(1, (int) $p['days']);
        $ends = date('Y-m-d', strtotime($p['starts_on'].' +'.($days - 1).' days'));
        $leave = $store->insert('sst_leaves', $base + ['employee_id' => $r->employee_id, 'reason' => in_array($p['reason'] ?? '', self::LEAVE_REASONS, true) ? $p['reason'] : 'doenca',
            'cid' => $p['cid'] ?? null, 'starts_on' => $p['starts_on'], 'ends_on' => $ends, 'notes' => $p['notes'] ?? null])['id'];
        if ($r->file_url) {
            $store->insert('sst_documents', $base + ['employee_id' => $r->employee_id, 'title' => 'Atestado de '.date('d/m/Y', strtotime($p['starts_on'])),
                'category' => 'atestado', 'file_url' => $r->file_url, 'share_company' => false, 'share_employee' => true]);
        }

        return $leave;
    }

    /** Valida uma imagem em data URL: [conteúdo, tipo]. */
    private static function image(string $dataUrl, array $types, int $max): array
    {
        if (! preg_match('#^data:([a-z/+-]+);base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m) || ! in_array($m[1], $types, true)) {
            throw new DataException('Imagem inválida.', 422, 'invalid_value');
        }
        $bin = base64_decode($m[2], true);
        if ($bin === false || strlen($bin) > $max || ! @getimagesizefromstring($bin)) {
            throw new DataException('Imagem inválida ou grande demais.', 422, 'invalid_value');
        }

        return ['contents' => $bin, 'mime' => $m[1], 'name' => null];
    }

    /** Grava no bucket privado da clínica e devolve a URL interna (/files/sst-docs/...). */
    private static function store(string $tenantId, string $folder, array $f): string
    {
        SstPlan::assertRoom($tenantId, strlen($f['contents']));
        [$path] = MediaStorage::put('sst-docs', $tenantId.'/'.$folder, $f['contents'], $f['mime'], $f['name'] ?? null);
        SstPlan::added($tenantId, strlen($f['contents']));

        return '/files/sst-docs/'.$path;
    }

    /** Contato do responsável da empresa: o ligado a ela ou um pelo telefone do cadastro. */
    public static function companyContact(object $c): ?string
    {
        if ($c->contact_id && DB::table('contacts')->where('id', $c->contact_id)->exists()) {
            return $c->contact_id;
        }
        $phone = preg_replace('/\D/', '', (string) $c->phone);
        if (strlen($phone) < 10) {
            return null;
        }
        if (strlen($phone) <= 11) {
            $phone = '55'.$phone;
        }
        $id = DB::table('contacts')->where('tenant_id', $c->tenant_id)->where('phone', $phone)->value('id');
        if (! $id) {
            $id = Schema::newId();
            DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $c->tenant_id, 'name' => $c->contact_name ?: ($c->trade_name ?: $c->name), 'phone' => $phone, 'created_at' => now(), 'updated_at' => now()]);
        }
        DB::table('sst_companies')->where('id', $c->id)->update(['contact_id' => $id]);

        return $id;
    }

    /** Agenda o envio pelo WhatsApp; devolve null se agendou ou o motivo de não ter agendado. */
    public static function whatsapp(string $tenantId, callable $contact, string $body, ?string $userId): ?string
    {
        $ch = SstSchedule::whatsappChannel($tenantId);
        if (! $ch) {
            return 'Conecte um canal de WhatsApp em Canais para enviar.';
        }
        $to = $contact();
        if (! $to) {
            return 'Cadastre o celular para enviar pelo WhatsApp.';
        }
        DB::table('scheduled_messages')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'contact_id' => $to, 'channel_id' => $ch->id, 'body' => $body,
            'send_at' => now(), 'status' => 'pending', 'created_by' => $userId, 'created_at' => now(), 'updated_at' => now()]);

        return null;
    }
}
