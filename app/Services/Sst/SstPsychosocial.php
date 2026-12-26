<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Viewer;
use App\Services\AI\AiProviders;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Fase 7: avaliação de riscos psicossociais (NR-1, GRO/PGR). Questionário anônimo por link, QR Code,
 * WhatsApp, e-mail, SMS, papel ou planilha. A resposta guarda só o setor e o dia; o resultado sai por
 * setor e fator, com semáforo, e setor com menos respostas que o mínimo não aparece (para ninguém ser
 * identificado). Fator em amarelo ou vermelho vai para o PGR como risco psicossocial, com ação e tarefa.
 */
class SstPsychosocial
{
    public const TABLES = ['sst_psy_surveys'];

    public const INSTRUMENTS = ['copsoq', 'hseit', 'custom'];

    public const CHANNELS = ['link', 'qr', 'whatsapp', 'email', 'sms', 'paper', 'sheet'];

    /** Escala de 5 pontos usada em todas as perguntas (1 = Nunca ... 5 = Sempre). */
    public const SCALE = ['Nunca', 'Raramente', 'Às vezes', 'Frequentemente', 'Sempre'];

    /** Faixas do semáforo, na nota de risco de 0 a 100. */
    public const YELLOW = 33.4;

    public const RED = 66.7;

    /** Campos que só o servidor grava. */
    private const SERVER = ['token', 'response_count', 'invited_count', 'results', 'ai_summary', 'ai_at', 'pgr_at'];

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        foreach (self::SERVER as $col) {
            unset($changes[$col]);
        }
        $merged = array_merge($old ?? [], $changes);
        $answered = (int) ($old['response_count'] ?? 0) > 0;

        if (trim((string) ($merged['title'] ?? '')) === '') {
            throw new DataException('Dê um nome à avaliação.', 422, 'missing_fields');
        }
        if (array_key_exists('instrument', $changes) && ! in_array($changes['instrument'], self::INSTRUMENTS, true)) {
            throw new DataException('Questionário inválido.', 422, 'invalid_value');
        }
        if ($old && $answered && (array_key_exists('company_id', $changes) && $changes['company_id'] !== $old['company_id'])) {
            throw new DataException('A avaliação já tem respostas: a empresa não muda.', 422, 'locked');
        }
        if (array_key_exists('questions', $changes)) {
            $q = self::questions($changes['questions']);
            if ($answered && $q !== self::json($old['questions'] ?? null)) {
                throw new DataException('A avaliação já tem respostas: as perguntas não mudam. Faça uma nova avaliação.', 422, 'locked');
            }
            $changes['questions'] = self::enc($q);
        }
        if (array_key_exists('sector_ids', $changes)) {
            $ids = array_values(array_unique(array_filter((array) (self::json($changes['sector_ids']) ?? []), 'is_string')));
            $valid = $ids ? DB::table('sst_sectors')->whereIn('id', $ids)->where('tenant_id', $merged['tenant_id'] ?? '')->where('company_id', $merged['company_id'] ?? '')->count() : 0;
            if ($valid !== count($ids)) {
                throw new DataException('Vínculo inválido: o setor escolhido não pertence a esta empresa.', 422, 'invalid_reference');
            }
            $changes['sector_ids'] = $ids ? self::enc($ids) : null;
        }
        if (array_key_exists('min_group', $changes)) {
            $changes['min_group'] = max(3, min(50, (int) $changes['min_group']));
        }
        if (! empty($changes['previous_id'])) {
            $prev = DB::table('sst_psy_surveys')->where('id', $changes['previous_id'])->first(['tenant_id', 'company_id']);
            if (! $prev || $prev->tenant_id !== ($merged['tenant_id'] ?? null) || $prev->company_id !== ($merged['company_id'] ?? null) || $changes['previous_id'] === ($merged['id'] ?? null)) {
                throw new DataException('A avaliação anterior precisa ser da mesma empresa.', 422, 'invalid_reference');
            }
        }
        if (array_key_exists('status', $changes)) {
            $status = $changes['status'];
            if (! in_array($status, ['draft', 'open', 'closed'], true)) {
                throw new DataException('Situação inválida.', 422, 'invalid_value');
            }
            if ($status === 'draft' && $answered) {
                throw new DataException('A avaliação já tem respostas: não volta a rascunho.', 422, 'locked');
            }
            if ($status === 'open') {
                if (! self::json($merged['questions'] ?? null)) {
                    throw new DataException('Inclua as perguntas antes de abrir a avaliação.', 422, 'missing_fields');
                }
                if (empty($old['token'])) {
                    $changes['token'] = Str::random(32);
                }
            }
        }

        return $changes;
    }

    public static function checkDelete(array $old): void
    {
        if ((int) ($old['response_count'] ?? 0) > 0) {
            throw new DataException('A avaliação já tem respostas e fica no histórico. Encerre em vez de excluir.', 422, 'in_use');
        }
        DB::table('sst_psy_invites')->where('survey_id', $old['id'])->delete();
    }

    // ------------------------------------------------------------------ questionário público

    /** Questionário pelo link (sem login): sem fator, sem peso, sem quem respondeu. */
    public static function form(string $token): array
    {
        $s = self::openSurvey($token);
        $c = DB::table('sst_companies')->where('id', $s->company_id)->first(['name', 'trade_name']);
        $t = DB::table('tenants')->where('id', $s->tenant_id)->first(['name', 'logo_url']);

        return [
            'title' => $s->title, 'intro' => $s->intro, 'company' => $c->trade_name ?: $c->name, 'by' => $t->name ?? '', 'logo_url' => $t->logo_url ?? null,
            'sectors' => self::sectors($s), 'scale' => self::SCALE, 'closes_on' => $s->closes_on,
            'questions' => array_map(fn ($q) => ['id' => $q['id'], 'text' => $q['text']], self::json($s->questions) ?? []),
        ];
    }

    /** Grava uma resposta anônima e atualiza o resultado. */
    public static function answer(string $token, array $in, ?string $channel = null): void
    {
        $s = self::openSurvey($token);
        self::store($s, $in, $channel ?? (in_array($in['channel'] ?? null, ['link', 'qr', 'whatsapp', 'email', 'sms'], true) ? $in['channel'] : 'link'));
        self::refresh($s->id);
    }

    // ------------------------------------------------------------------ ações da equipe (functions/sst-psy)

    /** Respostas em papel ou de planilha, digitadas pela equipe: várias de uma vez. */
    public static function addMany(object $s, array $rows, string $channel): int
    {
        if ($s->status === 'draft') {
            throw new DataException('Abra a avaliação antes de lançar respostas.', 422, 'invalid_state');
        }
        if (count($rows) > 2000) {
            throw new DataException('Envie até 2.000 respostas por vez.', 422, 'invalid_value');
        }
        DB::transaction(function () use ($s, $rows, $channel) {
            foreach ($rows as $i => $row) {
                try {
                    self::store($s, (array) $row, $channel);
                } catch (DataException $e) {
                    throw new DataException('Resposta '.($i + 1).': '.$e->getMessage(), 422, 'invalid_value');
                }
            }
        });
        self::refresh($s->id);

        return count($rows);
    }

    /** Convite por WhatsApp, e-mail ou SMS para os funcionários da empresa (dos setores da avaliação). */
    public static function invite(object $s, string $channel, ?array $employeeIds = null): array
    {
        if ($s->status !== 'open') {
            throw new DataException('Abra a avaliação antes de convidar.', 422, 'invalid_state');
        }
        $types = ['whatsapp' => null, 'email' => ['email'], 'sms' => ['twilio_sms']];
        if (! array_key_exists($channel, $types)) {
            throw new DataException('Canal inválido.', 422, 'invalid_value');
        }
        $ch = $channel === 'whatsapp' ? SstSchedule::whatsappChannel($s->tenant_id)
            : DB::table('channels')->where('tenant_id', $s->tenant_id)->whereIn('type', $types[$channel])->where('status', 'active')->orderByDesc('is_default')->first(['id']);
        if (! $ch) {
            $label = ['whatsapp' => 'de WhatsApp', 'email' => 'de e-mail', 'sms' => 'de SMS'][$channel];
            throw new DataException("Conecte um canal {$label} em Canais para enviar convites.", 422, 'no_channel');
        }
        $sectors = self::json($s->sector_ids) ?? [];
        $q = DB::table('sst_employees')->where('tenant_id', $s->tenant_id)->where('company_id', $s->company_id)->where('status', '!=', 'dismissed');
        if ($sectors) {
            $q->whereIn('sector_id', $sectors);
        }
        if ($employeeIds !== null) {
            $q->whereIn('id', $employeeIds ?: ['-']);
        }
        $done = DB::table('sst_psy_invites')->where('survey_id', $s->id)->where('channel', $channel)->pluck('employee_id')->flip();
        $company = DB::table('sst_companies')->where('id', $s->company_id)->first(['name', 'trade_name']);
        $base = rtrim((string) config('app.url'), '/').'/psicossocial/'.$s->token;
        $sent = 0;
        $skipped = 0;
        foreach ($q->orderBy('name')->get() as $e) {
            if (isset($done[$e->id])) {
                continue;
            }
            $contact = $channel === 'email' ? self::emailContact($e) : SstSchedule::contactFor($e);
            if (! $contact) {
                $skipped++;

                continue;
            }
            $link = $base.'?c='.$channel.($e->sector_id ? '&s='.$e->sector_id : '');
            $first = explode(' ', trim($e->name))[0];
            $body = "Olá, {$first}! A ".($company->trade_name ?: $company->name)." convida você a responder a pesquisa \"{$s->title}\" sobre o ambiente de trabalho. "
                .'É anônima: ninguém fica sabendo quem respondeu nem o que respondeu. Leva cerca de 10 minutos: '.$link;
            $msg = Schema::newId();
            DB::table('scheduled_messages')->insert(['id' => $msg, 'tenant_id' => $s->tenant_id, 'contact_id' => $contact, 'channel_id' => $ch->id, 'body' => $body,
                'send_at' => now(), 'status' => 'pending', 'created_by' => Viewer::current()->id ?? null, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('sst_psy_invites')->insert(['id' => Schema::newId(), 'tenant_id' => $s->tenant_id, 'survey_id' => $s->id, 'employee_id' => $e->id,
                'channel' => $channel, 'message_id' => $msg, 'created_at' => now()]);
            $sent++;
        }
        DB::table('sst_psy_surveys')->where('id', $s->id)->update(['invited_count' => DB::table('sst_psy_invites')->where('survey_id', $s->id)->distinct()->count('employee_id')]);

        return ['sent' => $sent, 'skipped' => $skipped];
    }

    /** Recalcula e grava o resultado por setor e fator. */
    public static function refresh(string $id): array
    {
        $s = DB::table('sst_psy_surveys')->where('id', $id)->first();
        $r = self::results($s);
        DB::table('sst_psy_surveys')->where('id', $id)->update(['results' => self::enc($r), 'response_count' => $r['total'], 'updated_at' => now()]);

        return $r;
    }

    /**
     * Nota de risco de 0 a 100 por fator (média ponderada das perguntas; pergunta "invertida" é a
     * que tem "Sempre" como bom). Setor com menos respostas que o mínimo fica oculto.
     */
    public static function results(object $s): array
    {
        $questions = self::json($s->questions) ?? [];
        $dims = array_values(array_unique(array_column($questions, 'dimension')));
        $min = max(3, (int) $s->min_group);
        $names = DB::table('sst_sectors')->where('company_id', $s->company_id)->pluck('name', 'id');
        $acc = ['all' => []];
        $count = ['all' => 0];
        foreach (DB::table('sst_psy_responses')->where('survey_id', $s->id)->get(['sector_id', 'answers']) as $resp) {
            $answers = self::json($resp->answers) ?? [];
            $key = $resp->sector_id ?: '-';
            $count['all']++;
            $count[$key] = ($count[$key] ?? 0) + 1;
            foreach ($questions as $q) {
                $v = (int) ($answers[$q['id']] ?? 0);
                if ($v < 1 || $v > 5) {
                    continue;
                }
                $risk = ($q['reverse'] ? 5 - $v : $v - 1) / 4 * 100;
                foreach (['all', $key] as $k) {
                    $acc[$k][$q['dimension']][0] = ($acc[$k][$q['dimension']][0] ?? 0) + $risk * $q['weight'];
                    $acc[$k][$q['dimension']][1] = ($acc[$k][$q['dimension']][1] ?? 0) + $q['weight'];
                }
            }
        }
        $score = function (string $k) use ($acc, $dims) {
            $out = [];
            foreach ($dims as $d) {
                [$sum, $w] = $acc[$k][$d] ?? [0, 0];
                $out[$d] = $w > 0 ? round($sum / $w, 1) : null;
            }

            return $out;
        };
        $sectors = [];
        foreach ($count as $k => $n) {
            if ($k === 'all') {
                continue;
            }
            $hidden = $n < $min;
            $sectors[] = ['sector_id' => $k === '-' ? null : $k, 'name' => $k === '-' ? 'Sem setor' : ($names[$k] ?? 'Setor'), 'n' => $n, 'hidden' => $hidden, 'scores' => $hidden ? null : $score($k)];
        }
        usort($sectors, fn ($a, $b) => strcmp($a['name'], $b['name']));
        $previous = null;
        if ($s->previous_id && ($p = DB::table('sst_psy_surveys')->where('id', $s->previous_id)->value('results'))) {
            $p = self::json($p);
            $previous = ($p['total'] ?? 0) >= $min ? ($p['overall'] ?? null) : null;
        }

        return [
            'total' => $count['all'], 'min_group' => $min, 'dimensions' => $dims,
            'overall' => $count['all'] >= $min ? $score('all') : null, 'sectors' => $sectors, 'previous' => $previous,
            'computed_at' => now()->toIso8601String(),
        ];
    }

    public static function level(?float $score): ?string
    {
        return $score === null ? null : ($score >= self::RED ? 'red' : ($score >= self::YELLOW ? 'yellow' : 'green'));
    }

    /** Leitura do resultado pela IA (só números agregados vão para o provedor). */
    public static function analyze(object $s, AiProviders $ai): string
    {
        $r = self::refresh($s->id);
        if (! $r['overall']) {
            throw new DataException("A avaliação precisa de pelo menos {$r['min_group']} respostas para a análise.", 422, 'not_enough');
        }
        $lines = ['Avaliação: '.$s->title, 'Respostas: '.$r['total'], 'Nota de risco de 0 (bom) a 100 (ruim) por fator. Geral:'];
        foreach ($r['overall'] as $d => $v) {
            $lines[] = "- {$d}: ".($v ?? 'sem dados').($r['previous'][$d] ?? null ? ' (anterior: '.$r['previous'][$d].')' : '');
        }
        foreach ($r['sectors'] as $sec) {
            if ($sec['hidden']) {
                continue;
            }
            $bad = array_filter($sec['scores'], fn ($v) => $v !== null && $v >= self::YELLOW);
            arsort($bad);
            $lines[] = "Setor {$sec['name']} ({$sec['n']} respostas): ".($bad ? implode('; ', array_map(fn ($d, $v) => "{$d} {$v}", array_keys($bad), $bad)) : 'nenhum fator em atenção');
        }
        $system = 'Você é especialista em saúde e segurança do trabalho no Brasil (NR-1, GRO/PGR, riscos psicossociais). '
            .'Escreva em português do Brasil, em texto simples (sem markdown, sem tabelas), até 350 palavras: 1) leitura geral; '
            .'2) setores e fatores que pedem prioridade; 3) de 3 a 6 ações práticas para o plano de ação, com prazo sugerido; '
            .'4) se houver avaliação anterior, o que melhorou ou piorou. Não invente números e não tente identificar pessoas.';
        try {
            $out = $ai->withFallback($ai->chain($s->tenant_id), $system, implode("\n", $lines), 1200, 0.4);
        } catch (RuntimeException $e) {
            throw new DataException($e->getMessage(), 422, 'ai_unavailable');
        }
        $text = trim($out['text']);
        DB::table('sst_psy_surveys')->where('id', $s->id)->update(['ai_summary' => $text, 'ai_at' => now(), 'updated_at' => now()]);

        return $text;
    }

    /**
     * Leva ao PGR os fatores em amarelo ou vermelho de cada setor visível (ou da empresa toda, sem
     * setores): risco psicossocial no inventário, ação no plano e tarefa. Repetir não duplica.
     */
    public static function toPgr(object $s): array
    {
        $r = self::refresh($s->id);
        if (! $r['overall']) {
            throw new DataException("A avaliação precisa de pelo menos {$r['min_group']} respostas.", 422, 'not_enough');
        }
        $groups = array_values(array_filter($r['sectors'], fn ($x) => ! $x['hidden'] && $x['sector_id']));
        if (! $groups) {
            $groups = [['sector_id' => null, 'name' => 'Empresa toda', 'scores' => $r['overall']]];
        }
        $owner = Viewer::current()->id ?? DB::table('user_roles')->where('tenant_id', $s->tenant_id)->where('role', 'admin')->orderBy('id')->value('user_id');
        $company = DB::table('sst_companies')->where('id', $s->company_id)->first(['name', 'trade_name']);
        $risks = 0;
        $actions = 0;
        foreach ($groups as $g) {
            foreach ($g['scores'] as $dim => $v) {
                $level = self::level($v);
                if (! in_array($level, ['yellow', 'red'], true)) {
                    continue;
                }
                $hazard = mb_substr('Fator psicossocial: '.$dim, 0, 200);
                $exists = DB::table('sst_risks')->where('psy_survey_id', $s->id)->where('hazard', $hazard)
                    ->where(fn ($w) => $g['sector_id'] ? $w->where('sector_id', $g['sector_id']) : $w->whereNull('sector_id'))->exists();
                if ($exists) {
                    continue;
                }
                $red = $level === 'red';
                $riskId = Schema::newId();
                DB::table('sst_risks')->insert([
                    'id' => $riskId, 'tenant_id' => $s->tenant_id, 'company_id' => $s->company_id, 'sector_id' => $g['sector_id'], 'psy_survey_id' => $s->id,
                    'hazard_type' => 'psicossocial', 'hazard' => $hazard, 'source' => mb_substr('Avaliação psicossocial: '.$s->title, 0, 200),
                    'damage' => 'Estresse, ansiedade, esgotamento (burnout), adoecimento mental e afastamentos',
                    'exposure' => 'habitual', 'assessment' => 'qualitativa',
                    'technique' => mb_substr('Questionário psicossocial anônimo ('.(['copsoq' => 'COPSOQ II', 'hseit' => 'HSE-IT'][$s->instrument] ?? 'próprio').')', 0, 160),
                    'measured_value' => $v, 'limit_value' => self::YELLOW, 'unit' => 'pontos (0-100)',
                    'level' => $red ? 'Alto' : 'Moderado', 'level_color' => $red ? '#dc2626' : '#eab308',
                    'assessed_at' => now()->toDateString(), 'is_active' => true, 'created_at' => now(), 'updated_at' => now(),
                ]);
                $risks++;
                $due = now()->addDays($red ? 30 : 90)->toDateString();
                $title = mb_substr(($red ? 'Agir em ' : 'Acompanhar ').mb_strtolower($dim).' ('.$g['name'].')', 0, 200);
                $desc = "Avaliação psicossocial \"{$s->title}\": nota {$v} de 100. Ouvir a equipe do setor, definir medidas (organização do trabalho, metas, comunicação, apoio da liderança). Aferição: nova avaliação do setor após as medidas, com nota abaixo de ".self::YELLOW.'.';
                $task = Schema::newId();
                DB::table('tasks')->insert([
                    'id' => $task, 'tenant_id' => $s->tenant_id, 'title' => mb_substr(($company->trade_name ?: $company->name).': '.$title, 0, 255),
                    'description' => $desc, 'due_at' => $due.' 12:00:00', 'status' => 'pending', 'priority' => $red ? 'high' : 'medium', 'assigned_to' => $owner,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
                DB::table('sst_actions')->insert([
                    'id' => Schema::newId(), 'tenant_id' => $s->tenant_id, 'company_id' => $s->company_id, 'risk_id' => $riskId, 'psy_survey_id' => $s->id,
                    'title' => $title, 'description' => $desc, 'due_date' => $due, 'status' => 'pending', 'task_id' => $task,
                    // NR-1: medida com responsável, prazo e forma de aferir o resultado
                    'control' => 'administrativa',
                    'responsible' => $owner ? DB::table('profiles')->where('id', $owner)->value('full_name') : null,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
                $actions++;
            }
        }
        DB::table('sst_psy_surveys')->where('id', $s->id)->update(['pgr_at' => now(), 'updated_at' => now()]);

        return ['risks' => $risks, 'actions' => $actions];
    }

    // ------------------------------------------------------------------ apoio

    private static function openSurvey(string $token): object
    {
        $s = DB::table('sst_psy_surveys')->where('token', $token)->first();
        if (! $s || $s->status === 'draft') {
            throw new DataException('Pesquisa não encontrada.', 404, 'not_found');
        }
        if ($s->status === 'closed' || ($s->closes_on && $s->closes_on < now()->toDateString())) {
            throw new DataException('Esta pesquisa já foi encerrada. Obrigado!', 410, 'closed');
        }

        return $s;
    }

    private static function sectors(object $s): array
    {
        $ids = self::json($s->sector_ids) ?? [];
        $q = DB::table('sst_sectors')->where('company_id', $s->company_id)->where(fn ($w) => $w->whereNull('is_active')->orWhere('is_active', true));

        return ($ids ? $q->whereIn('id', $ids) : $q)->orderBy('name')->get(['id', 'name'])->map(fn ($x) => ['id' => $x->id, 'name' => $x->name])->all();
    }

    private static function store(object $s, array $in, string $channel): void
    {
        if (! in_array($channel, self::CHANNELS, true)) {
            $channel = 'link';
        }
        $sectors = array_column(self::sectors($s), 'id');
        $sector = $in['sector_id'] ?? null ?: null;
        if ($sector !== null && ! in_array($sector, $sectors, true)) {
            throw new DataException('Setor inválido.', 422, 'invalid_value');
        }
        if ($sector === null && $sectors && $channel !== 'sheet' && $channel !== 'paper') {
            throw new DataException('Escolha o seu setor.', 422, 'missing_fields');
        }
        $answers = (array) (self::json($in['answers'] ?? null) ?? []);
        $clean = [];
        foreach (self::json($s->questions) ?? [] as $q) {
            $v = $answers[$q['id']] ?? null;
            if (! is_numeric($v) || (int) $v < 1 || (int) $v > 5) {
                throw new DataException('Responda todas as perguntas.', 422, 'missing_fields');
            }
            $clean[$q['id']] = (int) $v;
        }
        DB::table('sst_psy_responses')->insert(['id' => Schema::newId(), 'tenant_id' => $s->tenant_id, 'survey_id' => $s->id, 'sector_id' => $sector,
            'channel' => $channel, 'answers' => self::enc($clean), 'answered_on' => now()->toDateString()]);
    }

    private static function questions(mixed $v): array
    {
        $items = self::json($v) ?? [];
        if (! is_array($items) || count($items) > 150) {
            throw new DataException('A avaliação aceita até 150 perguntas.', 422, 'invalid_value');
        }
        $out = [];
        $ids = [];
        foreach ($items as $i) {
            $text = mb_substr(trim((string) ($i['text'] ?? '')), 0, 300);
            $dim = mb_substr(trim((string) ($i['dimension'] ?? '')), 0, 80);
            if ($text === '') {
                continue;
            }
            if ($dim === '') {
                throw new DataException('Cada pergunta precisa de um fator (por exemplo, "Demandas").', 422, 'missing_fields');
            }
            $id = preg_match('/^[A-Za-z0-9_-]{1,20}$/', (string) ($i['id'] ?? '')) && ! isset($ids[$i['id']]) ? $i['id'] : Str::random(8);
            $ids[$id] = true;
            $out[] = ['id' => $id, 'dimension' => $dim, 'text' => $text, 'reverse' => ! empty($i['reverse']),
                'weight' => round(max(0.5, min(3, is_numeric($i['weight'] ?? null) ? (float) $i['weight'] : 1)), 1)];
        }
        if (! $out) {
            throw new DataException('Inclua ao menos uma pergunta.', 422, 'missing_fields');
        }

        return $out;
    }

    private static function emailContact(object $e): ?string
    {
        $email = strtolower(trim((string) $e->email));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return null;
        }
        $id = $e->contact_id && DB::table('contacts')->where('id', $e->contact_id)->where('email', $email)->exists() ? $e->contact_id
            : DB::table('contacts')->where('tenant_id', $e->tenant_id)->where('email', $email)->value('id');
        if (! $id) {
            $id = Schema::newId();
            DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $e->tenant_id, 'name' => $e->name, 'email' => $email, 'created_at' => now(), 'updated_at' => now()]);
        }

        return $id;
    }

    private static function json(mixed $v): mixed
    {
        return is_string($v) ? json_decode($v, true) : $v;
    }

    private static function enc(array $v): string
    {
        return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
