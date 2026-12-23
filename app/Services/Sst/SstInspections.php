<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Fase 6c: checklists e inspeções (feitas no celular, também sem internet, com fotos; item não
 * conforme vira ação no plano e tarefa), investigação de acidentes e canal de denúncias anônimo
 * (Lei 14.457/2022): quem denuncia não é identificado e tudo o que a equipe faz fica registrado.
 */
class SstInspections
{
    public const TABLES = ['sst_checklists', 'sst_inspections', 'sst_reports', 'sst_report_events', 'sst_accidents', 'sst_companies'];

    public const CATEGORIES = ['assedio_moral', 'assedio_sexual', 'discriminacao', 'violencia', 'seguranca', 'outro'];

    private const URL = '#^(https://|/)\S{1,499}$#';

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);

        if ($table === 'sst_companies') {
            // O link do canal de denúncias é sempre gerado aqui; vazio desliga o canal
            if (array_key_exists('report_key', $changes)) {
                $changes['report_key'] = $changes['report_key'] ? Str::random(32) : null;
            }

            return $changes;
        }

        if ($table === 'sst_checklists') {
            if (trim((string) ($merged['name'] ?? '')) === '') {
                throw new DataException('Dê um nome ao checklist.', 422, 'missing_fields');
            }
            if (array_key_exists('items', $changes)) {
                $changes['items'] = self::enc(self::items($changes['items']));
            }

            return $changes;
        }

        if ($table === 'sst_inspections') {
            if ($old && ($old['status'] ?? null) === 'done') {
                throw new DataException('Inspeção concluída não muda. Faça uma nova inspeção.', 422, 'locked');
            }
            if ($old) {
                unset($changes['client_uid']);
            }
            if (trim((string) ($merged['title'] ?? '')) === '') {
                throw new DataException('Informe o título da inspeção.', 422, 'missing_fields');
            }
            if (array_key_exists('answers', $changes) || ! $old) {
                $changes['answers'] = self::answers($merged['answers'] ?? []);
            }
            $answers = $changes['answers'] ?? self::json($old['answers'] ?? null) ?? [];
            $ok = count(array_filter($answers, fn ($a) => $a['answer'] === 'ok'));
            $nok = count(array_filter($answers, fn ($a) => $a['answer'] === 'nok'));
            $changes['ok_count'] = $ok;
            $changes['nok_count'] = $nok;
            $changes['score'] = $ok + $nok ? round($ok * 100 / ($ok + $nok), 1) : null;
            if (($merged['status'] ?? 'draft') === 'done') {
                if (! $answers) {
                    throw new DataException('A inspeção não tem itens.', 422, 'missing_fields');
                }
                if (array_filter($answers, fn ($a) => $a['answer'] === null)) {
                    throw new DataException('Responda todos os itens antes de concluir.', 422, 'missing_fields');
                }
                $changes['performed_at'] = ($merged['performed_at'] ?? null) ?: now()->toDateTimeString();
            }
            if (isset($changes['answers'])) {
                $changes['answers'] = self::enc($changes['answers']);
            }

            return $changes;
        }

        if ($table === 'sst_reports') {
            if (! $old) {
                throw new DataException('Denúncias chegam só pelo link do canal de denúncias.', 403, 'forbidden');
            }
            // A equipe só muda a situação e a resposta; o relato fica como chegou
            $changes = array_intersect_key($changes, array_flip(['status', 'public_reply', 'updated_at']));
            if (isset($changes['status'])) {
                $changes['closed_at'] = in_array($changes['status'], ['closed', 'dismissed'], true) ? now()->toDateTimeString() : null;
            }

            return $changes;
        }

        if ($table === 'sst_report_events') {
            if ($old) {
                throw new DataException('O histórico da denúncia não pode ser alterado.', 403, 'forbidden');
            }
            if (! in_array($changes['kind'] ?? null, ['note', 'viewed'], true)) {
                throw new DataException('Tipo de registro inválido.', 422, 'invalid_value');
            }
            if (($changes['kind'] === 'note') && trim((string) ($changes['body'] ?? '')) === '') {
                throw new DataException('Escreva a anotação.', 422, 'missing_fields');
            }
            if (empty($changes['report_id']) || ! DB::table('sst_reports')->where('id', $changes['report_id'])->where('tenant_id', $changes['tenant_id'] ?? null)->exists()) {
                throw new DataException('Denúncia não encontrada.', 422, 'invalid_reference');
            }
            $changes['user_id'] = Viewer::current()->id ?? null;
            $changes['created_at'] = now()->toDateTimeString();

            return $changes;
        }

        if ($table === 'sst_accidents') {
            if (array_key_exists('investigation', $changes)) {
                $inv = self::investigation($changes['investigation']);
                $changes['investigation'] = $inv === null ? null : self::enc($inv);
            }
            $was = $old['investigation_status'] ?? null;
            $to = $merged['investigation_status'] ?? null;
            if ($to === 'done' && $was !== 'done') {
                $inv = self::json($merged['investigation'] ?? null) ?? [];
                if (trim((string) ($inv['root_cause'] ?? '')) === '') {
                    throw new DataException('Informe a causa raiz antes de concluir a investigação.', 422, 'missing_fields');
                }
                $changes['investigated_at'] = now()->toDateTimeString();
            }
            if ($to !== 'done' && $was === 'done') {
                $changes['investigated_at'] = null;
            }

            return $changes;
        }

        return $changes;
    }

    public static function checkDelete(string $table, array $old): void
    {
        if ($table === 'sst_reports' || $table === 'sst_report_events') {
            throw new DataException('Denúncias e o histórico delas não são excluídos.', 403, 'forbidden');
        }
        if ($table === 'sst_inspections' && ($old['status'] ?? null) === 'done') {
            throw new DataException('Inspeção concluída não é excluída.', 422, 'in_use');
        }
    }

    /** Inspeção concluída: cada item não conforme marcado vira ação no plano, com tarefa. */
    public static function afterInspectionSave(array $row, ?array $old): void
    {
        if (($row['status'] ?? null) !== 'done' || ($old['status'] ?? null) === 'done') {
            return;
        }
        if (DB::table('sst_actions')->where('inspection_id', $row['id'])->exists()) {
            return;
        }
        $company = DB::table('sst_companies')->where('id', $row['company_id'])->first(['name', 'trade_name']);
        $due = now()->addDays(15)->toDateString();
        foreach (self::json($row['answers'] ?? null) ?? [] as $a) {
            if ($a['answer'] !== 'nok' || ! ($a['action'] ?? true)) {
                continue;
            }
            $title = mb_substr('Inspeção: '.$a['text'], 0, 200);
            $desc = trim(($row['title'] ?? '').($row['place'] ? ' ('.$row['place'].')' : '').'. '.($a['note'] ?? ''));
            $task = Schema::newId();
            DB::table('tasks')->insert([
                'id' => $task, 'tenant_id' => $row['tenant_id'], 'title' => mb_substr(($company->trade_name ?? $company->name ?? '').': '.$title, 0, 255),
                'description' => $desc, 'due_at' => $due.' 12:00:00', 'status' => 'pending', 'priority' => 'medium', 'assigned_to' => self::owner($row['tenant_id']),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('sst_actions')->insert([
                'id' => Schema::newId(), 'tenant_id' => $row['tenant_id'], 'company_id' => $row['company_id'], 'inspection_id' => $row['id'],
                'title' => $title, 'description' => $desc, 'due_date' => $due, 'status' => 'pending', 'task_id' => $task, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    /** Mudança de situação ou resposta da denúncia fica no histórico. */
    public static function afterReportUpdate(array $new, array $old): void
    {
        $user = Viewer::current()->id ?? null;
        if (($new['status'] ?? null) !== ($old['status'] ?? null)) {
            self::event($new, 'status', $new['status'], $user);
        }
        if (($new['public_reply'] ?? null) !== ($old['public_reply'] ?? null)) {
            self::event($new, 'reply', $new['public_reply'], $user);
        }
    }

    // ------------------------------------------------------------------ canal público

    /** Dados do canal pelo link da empresa (sem login). */
    public static function channel(string $key): array
    {
        $c = DB::table('sst_companies')->where('report_key', $key)->where('is_active', true)->first(['id', 'tenant_id', 'name', 'trade_name']);
        if (! $c) {
            throw new DataException('Canal de denúncias não encontrado.', 404, 'not_found');
        }
        $t = DB::table('tenants')->where('id', $c->tenant_id)->first(['name', 'logo_url']);

        return ['company' => $c->trade_name ?: $c->name, 'by' => $t->name ?? '', 'logo_url' => $t->logo_url ?? null, 'categories' => self::CATEGORIES, '_company' => $c];
    }

    /** Recebe a denúncia. Devolve o protocolo e a senha de acompanhamento (mostrados uma vez). */
    public static function submit(string $key, array $in): array
    {
        $c = self::channel($key)['_company'];
        $category = in_array($in['category'] ?? null, self::CATEGORIES, true) ? $in['category'] : null;
        $text = trim((string) ($in['description'] ?? ''));
        if (! $category || mb_strlen($text) < 20) {
            throw new DataException('Escolha o assunto e conte o que aconteceu (pelo menos 20 letras).', 422, 'missing_fields');
        }
        $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($in['occurred_on'] ?? '')) && $in['occurred_on'] <= now()->toDateString() ? $in['occurred_on'] : null;
        do {
            $protocol = self::code(10);
        } while (DB::table('sst_reports')->where('protocol', $protocol)->exists());
        $secret = self::code(8);
        $row = [
            'id' => Schema::newId(), 'tenant_id' => $c->tenant_id, 'company_id' => $c->id, 'protocol' => $protocol, 'secret_hash' => hash('sha256', $secret),
            'category' => $category, 'description' => mb_substr($text, 0, 10000), 'place' => mb_substr(trim((string) ($in['place'] ?? '')), 0, 255) ?: null,
            'occurred_on' => $date, 'status' => 'received', 'created_at' => now(), 'updated_at' => now(),
        ];
        DB::table('sst_reports')->insert($row);
        self::event($row, 'received', null, null);
        // Aviso à equipe sem nada do relato: o conteúdo só aparece para administradores e gerentes
        DB::table('tasks')->insert([
            'id' => Schema::newId(), 'tenant_id' => $c->tenant_id, 'title' => 'Nova denúncia no canal de denúncias ('.($c->trade_name ?: $c->name).')',
            'description' => 'Protocolo '.$protocol.'. Veja em Segurança do Trabalho › Inspeções e denúncias.', 'due_at' => now()->addDays(7),
            'status' => 'pending', 'priority' => 'high', 'assigned_to' => self::owner($c->tenant_id), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return ['protocol' => $protocol, 'secret' => $secret];
    }

    /** Acompanhamento pelo protocolo e senha. */
    public static function follow(string $protocol, string $secret): array
    {
        $r = DB::table('sst_reports')->where('protocol', strtoupper($protocol))->first(['status', 'public_reply', 'secret_hash', 'created_at', 'updated_at']);
        if (! $r || ! hash_equals($r->secret_hash, hash('sha256', strtoupper(trim($secret))))) {
            throw new DataException('Protocolo ou senha não conferem.', 404, 'not_found');
        }

        return ['status' => $r->status, 'reply' => $r->public_reply, 'created_at' => $r->created_at, 'updated_at' => $r->updated_at];
    }

    // ------------------------------------------------------------------ apoio

    private static function event(array $report, string $kind, ?string $body, ?string $user): void
    {
        DB::table('sst_report_events')->insert(['id' => Schema::newId(), 'tenant_id' => $report['tenant_id'], 'report_id' => $report['id'], 'user_id' => $user, 'kind' => $kind, 'body' => $body, 'created_at' => now()]);
    }

    private static function code(int $n): string
    {
        $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $s = '';
        for ($i = 0; $i < $n; $i++) {
            $s .= $abc[random_int(0, strlen($abc) - 1)];
        }

        return $s;
    }

    private static function items(mixed $items): array
    {
        $items = self::json($items) ?? [];
        if (! is_array($items) || count($items) > 300) {
            throw new DataException('O checklist aceita até 300 itens.', 422, 'invalid_value');
        }
        $out = [];
        foreach ($items as $i) {
            $text = trim((string) ($i['text'] ?? ''));
            if ($text === '') {
                continue;
            }
            $out[] = ['id' => preg_match('/^[A-Za-z0-9_-]{1,20}$/', (string) ($i['id'] ?? '')) ? $i['id'] : Str::random(8), 'section' => mb_substr(trim((string) ($i['section'] ?? '')), 0, 120) ?: null, 'text' => mb_substr($text, 0, 500)];
        }
        if (! $out) {
            throw new DataException('Inclua ao menos um item no checklist.', 422, 'missing_fields');
        }

        return $out;
    }

    private static function answers(mixed $answers): array
    {
        $out = [];
        foreach (self::items($answers) as $k => $item) {
            $a = (self::json($answers) ?? [])[$k] ?? [];
            $photos = array_values(array_filter(array_slice((array) ($a['photos'] ?? []), 0, 6), fn ($u) => is_string($u) && preg_match(self::URL, $u)));
            $out[] = $item + [
                'answer' => in_array($a['answer'] ?? null, ['ok', 'nok', 'na'], true) ? $a['answer'] : null,
                'note' => mb_substr(trim((string) ($a['note'] ?? '')), 0, 1000) ?: null,
                'photos' => $photos,
                'action' => ($a['action'] ?? true) !== false,
            ];
        }

        return $out;
    }

    private static function investigation(mixed $v): ?array
    {
        $v = self::json($v);
        if (! is_array($v)) {
            return null;
        }
        $s = fn ($k, $n = 4000) => mb_substr(trim((string) ($v[$k] ?? '')), 0, $n) ?: null;

        return [
            'team' => $s('team', 500), 'sequence' => $s('sequence'), 'immediate' => $s('immediate'),
            'whys' => array_values(array_slice(array_filter(array_map(fn ($w) => mb_substr(trim((string) $w), 0, 500), (array) ($v['whys'] ?? []))), 0, 5)),
            'root_cause' => $s('root_cause', 1000), 'conclusion' => $s('conclusion'),
        ];
    }

    private static function owner(string $tenantId): ?string
    {
        $id = Viewer::current()->id ?? null;

        return $id ?: DB::table('user_roles')->where('tenant_id', $tenantId)->where('role', 'admin')->orderBy('id')->value('user_id');
    }

    private static function enc(array $v): string
    {
        return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    private static function json(mixed $v): mixed
    {
        return is_string($v) ? json_decode($v, true) : $v;
    }
}
