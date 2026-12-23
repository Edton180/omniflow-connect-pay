<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * CIPA (fase 6b): mandato, candidaturas, eleição online com voto secreto (link por funcionário no
 * WhatsApp), apuração, membros e reuniões com ata. Também brigada de incêndio e ordens de serviço
 * da NR-1 com a ciência assinada de cada funcionário.
 */
class SstCipa
{
    public const TABLES = ['sst_cipa_terms', 'sst_cipa_candidates', 'sst_cipa_voters', 'sst_cipa_ballots', 'sst_cipa_members', 'sst_cipa_meetings', 'sst_brigade_members', 'sst_work_orders', 'sst_work_order_signs'];

    private const URL = '#^(https://|/)\S{1,499}$#';

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);

        // Votos e eleitores só pelo servidor (link público de votação)
        if ($table === 'sst_cipa_ballots' || $table === 'sst_cipa_voters') {
            throw new DataException('Os votos são registrados só pelo link de votação.', 403, 'forbidden');
        }

        if ($table === 'sst_cipa_terms') {
            unset($changes['tallied_at']);
            if (trim((string) ($merged['title'] ?? '')) === '') {
                throw new DataException('Informe o nome do mandato (ex.: CIPA 2027/2028).', 422, 'missing_fields');
            }
            if (! empty($merged['starts_on']) && ! empty($merged['ends_on']) && $merged['ends_on'] < $merged['starts_on']) {
                throw new DataException('O fim do mandato não pode ser antes do início.', 422, 'invalid_value');
            }
            if (array_key_exists('seats', $changes) && (int) $changes['seats'] < 1) {
                throw new DataException('Informe ao menos 1 titular.', 422, 'invalid_value');
            }
            $was = $old['status'] ?? 'planning';
            $to = $changes['status'] ?? $was;
            if ($to !== $was) {
                $allowed = ['planning' => ['election'], 'election' => ['active', 'planning'], 'active' => ['closed'], 'closed' => ['active']];
                if (! in_array($to, $allowed[$was] ?? [], true)) {
                    throw new DataException('Passo inválido para o mandato.', 422, 'invalid_status');
                }
                if ($to === 'election') {
                    if (empty($merged['election_ends_at']) || Carbon::parse($merged['election_ends_at'], 'UTC')->lte(now())) {
                        throw new DataException('Informe quando a votação termina (no futuro).', 422, 'missing_fields');
                    }
                    if (empty($merged['id']) || ! DB::table('sst_cipa_candidates')->where('term_id', $merged['id'])->exists()) {
                        throw new DataException('Inscreva ao menos um candidato antes de abrir a votação.', 422, 'missing_fields');
                    }
                    $changes['election_starts_at'] = ($merged['election_starts_at'] ?? null) ?: now()->toDateTimeString();
                }
                // Voltar ao planejamento só antes do primeiro voto
                if ($was === 'election' && $to === 'planning' && DB::table('sst_cipa_voters')->where('term_id', $merged['id'])->whereNotNull('voted_at')->exists()) {
                    throw new DataException('A votação já recebeu votos: encerre e apure.', 422, 'invalid_status');
                }
            } elseif ($was !== 'planning' && array_intersect(array_keys($changes), ['company_id', 'seats', 'alternates'])) {
                throw new DataException('Depois de aberta a votação, a empresa e o número de vagas não mudam.', 422, 'locked');
            }
        }

        if ($table === 'sst_cipa_candidates') {
            unset($changes['votes'], $changes['result']);
            $term = DB::table('sst_cipa_terms')->where('id', $merged['term_id'] ?? null)->first();
            if (! $term) {
                throw new DataException('Mandato não encontrado.', 422, 'invalid_reference');
            }
            if ($term->status !== 'planning') {
                throw new DataException('As candidaturas fecham quando a votação é aberta.', 422, 'locked');
            }
            if ((string) $term->company_id !== (string) ($merged['company_id'] ?? '')) {
                throw new DataException('O candidato precisa ser funcionário da empresa do mandato.', 422, 'invalid_reference');
            }
            if ($old === null && empty($changes['number'])) {
                $changes['number'] = (int) DB::table('sst_cipa_candidates')->where('term_id', $term->id)->max('number') + 1;
            }
        }

        if ($table === 'sst_cipa_members') {
            $term = DB::table('sst_cipa_terms')->where('id', $merged['term_id'] ?? null)->first();
            if (! $term || (string) $term->company_id !== (string) ($merged['company_id'] ?? '')) {
                throw new DataException('O membro precisa ser funcionário da empresa do mandato.', 422, 'invalid_reference');
            }
            // Presidente indicado pelo empregador; vice escolhido entre os eleitos (NR-5)
            if (($merged['role'] ?? null) === 'presidente' && ($merged['side'] ?? null) !== 'employer') {
                throw new DataException('O presidente da CIPA é indicado pela empresa.', 422, 'invalid_value');
            }
            if (($merged['role'] ?? null) === 'vice' && ($merged['side'] ?? null) !== 'employees') {
                throw new DataException('O vice-presidente é escolhido entre os eleitos.', 422, 'invalid_value');
            }
            foreach (['presidente', 'vice', 'secretario'] as $unique) {
                if (($changes['role'] ?? null) === $unique && DB::table('sst_cipa_members')->where('term_id', $term->id)->where('role', $unique)
                    ->when(! empty($merged['id']), fn ($q) => $q->where('id', '!=', $merged['id']))->exists()) {
                    throw new DataException('Este cargo já está ocupado no mandato.', 422, 'duplicate');
                }
            }
        }

        if ($table === 'sst_cipa_meetings') {
            unset($changes['appointment_id']);
            $term = DB::table('sst_cipa_terms')->where('id', $merged['term_id'] ?? null)->first();
            if (! $term) {
                throw new DataException('Mandato não encontrado.', 422, 'invalid_reference');
            }
            $changes['company_id'] = $term->company_id;
            if (empty($merged['scheduled_at'])) {
                throw new DataException('Informe a data e a hora da reunião.', 422, 'missing_fields');
            }
        }

        if ($table === 'sst_work_orders') {
            unset($changes['issued_at']);
            if (trim((string) ($merged['title'] ?? '')) === '') {
                throw new DataException('Informe o título da ordem de serviço.', 422, 'missing_fields');
            }
            if (($old['status'] ?? 'draft') !== 'draft' && array_intersect(array_keys($changes), ['content', 'title', 'role_id', 'company_id'])) {
                throw new DataException('Ordem de serviço emitida não muda: faça uma nova versão.', 422, 'locked');
            }
            if (($changes['status'] ?? null) === 'issued' && ($old['status'] ?? 'draft') === 'draft') {
                if (trim((string) ($merged['content'] ?? '')) === '') {
                    throw new DataException('Escreva o conteúdo antes de emitir.', 422, 'missing_fields');
                }
                $changes['issued_at'] = now()->toDateTimeString();
            }
        }

        if ($table === 'sst_work_order_signs') {
            $order = DB::table('sst_work_orders')->where('id', $merged['order_id'] ?? null)->first();
            if (! $order || $order->status !== 'issued') {
                throw new DataException('Só a ordem de serviço emitida recebe a ciência.', 422, 'invalid_status');
            }
            if ((string) $order->company_id !== (string) ($merged['company_id'] ?? '')) {
                throw new DataException('O funcionário precisa ser da empresa da ordem de serviço.', 422, 'invalid_reference');
            }
            if ($old !== null && ! empty($old['signed_at'])) {
                throw new DataException('Ciência já assinada.', 422, 'signed');
            }
            if (! empty($changes['signature_url'])) {
                if (! preg_match(self::URL, (string) $changes['signature_url'])) {
                    throw new DataException('Arquivo da assinatura inválido.', 422, 'invalid_value');
                }
                $changes['signed_at'] = now()->toDateTimeString();
            } else {
                unset($changes['signed_at']);
            }
        }

        return $changes;
    }

    public static function checkDelete(string $table, array $old): void
    {
        if ($table === 'sst_cipa_terms' && ($old['status'] ?? 'planning') !== 'planning') {
            throw new DataException('Mandato com votação aberta ou apurada não é excluído.', 409, 'in_use');
        }
        if ($table === 'sst_cipa_candidates' && DB::table('sst_cipa_terms')->where('id', $old['term_id'])->value('status') !== 'planning') {
            throw new DataException('As candidaturas fecham quando a votação é aberta.', 409, 'locked');
        }
        if ($table === 'sst_work_orders' && ($old['status'] ?? 'draft') !== 'draft') {
            throw new DataException('Ordem de serviço emitida não é excluída: cancele-a.', 409, 'in_use');
        }
        if ($table === 'sst_work_order_signs' && ! empty($old['signed_at'])) {
            throw new DataException('Ciência assinada não é excluída.', 409, 'signed');
        }
    }

    /** Mandato gravado: abre a votação (eleitores e convites) ou apura. */
    public static function afterTermSave(array $row, ?array $old): void
    {
        $was = $old['status'] ?? 'planning';
        if ($row['status'] === 'election' && $was !== 'election') {
            self::openElection($row);
        }
        if ($row['status'] === 'planning' && $was === 'election') {
            self::dropInvites($row['id']);
            DB::table('sst_cipa_voters')->where('term_id', $row['id'])->delete();
        }
        if ($row['status'] === 'active' && $was === 'election') {
            self::tally($row);
        }
    }

    public static function termRemoved(array $old): void
    {
        foreach (['sst_cipa_candidates', 'sst_cipa_members', 'sst_cipa_voters', 'sst_cipa_ballots'] as $t) {
            DB::table($t)->where('term_id', $old['id'])->delete();
        }
        foreach (DB::table('sst_cipa_meetings')->where('term_id', $old['id'])->get(['id', 'appointment_id']) as $m) {
            if ($m->appointment_id) {
                DB::table('appointments')->where('id', $m->appointment_id)->delete();
            }
        }
        DB::table('sst_cipa_meetings')->where('term_id', $old['id'])->delete();
    }

    /** Um eleitor (link) por funcionário ativo da empresa; convite no WhatsApp para quem tem telefone. */
    private static function openElection(array $term): void
    {
        $channel = SstSchedule::whatsappChannel($term['tenant_id']);
        $base = rtrim((string) config('app.url'), '/');
        $ends = Carbon::parse($term['election_ends_at'], 'UTC')->setTimezone(self::tz());
        $company = DB::table('sst_companies')->where('id', $term['company_id'])->first(['name', 'trade_name']);
        $emps = DB::table('sst_employees')->where('company_id', $term['company_id'])->where('status', '!=', 'dismissed')->get();
        foreach ($emps as $e) {
            if (DB::table('sst_cipa_voters')->where('term_id', $term['id'])->where('employee_id', $e->id)->exists()) {
                continue;
            }
            $token = Str::random(40);
            $id = Schema::newId();
            $message = null;
            $contact = $channel ? SstSchedule::contactFor($e) : null;
            if ($contact) {
                $message = Schema::newId();
                $first = explode(' ', trim($e->name))[0];
                DB::table('scheduled_messages')->insert([
                    'id' => $message, 'tenant_id' => $term['tenant_id'], 'contact_id' => $contact, 'channel_id' => $channel->id,
                    'body' => "Olá, {$first}! A eleição da CIPA da ".($company->trade_name ?: $company->name)." está aberta até {$ends->format('d/m/Y')} às {$ends->format('H:i')}. "
                        ."Seu voto é secreto. Vote pelo link: {$base}/cipa/votar/{$token}",
                    'send_at' => now()->format('Y-m-d H:i:s'), 'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            DB::table('sst_cipa_voters')->insert(['id' => $id, 'tenant_id' => $term['tenant_id'], 'term_id' => $term['id'], 'employee_id' => $e->id, 'token' => self::hash($token), 'message_id' => $message, 'created_at' => now()]);
        }
    }

    private static function dropInvites(string $termId): void
    {
        $ids = DB::table('sst_cipa_voters')->where('term_id', $termId)->whereNotNull('message_id')->pluck('message_id');
        DB::table('scheduled_messages')->whereIn('id', $ids)->where('status', 'pending')->delete();
    }

    /** Apuração: votos por candidato; os mais votados são titulares e os seguintes suplentes (empate: quem entrou antes na empresa). */
    private static function tally(array $term): void
    {
        self::dropInvites($term['id']);
        $votes = DB::table('sst_cipa_ballots')->where('term_id', $term['id'])->whereNotNull('candidate_id')
            ->selectRaw('candidate_id, count(*) as n')->groupBy('candidate_id')->pluck('n', 'candidate_id');
        $cands = DB::table('sst_cipa_candidates as c')->join('sst_employees as e', 'e.id', '=', 'c.employee_id')
            ->where('c.term_id', $term['id'])->get(['c.id', 'c.employee_id', 'c.company_id', 'e.admission_date'])
            ->sort(fn ($a, $b) => [(int) ($votes[$b->id] ?? 0), (string) ($a->admission_date ?? '9999')] <=> [(int) ($votes[$a->id] ?? 0), (string) ($b->admission_date ?? '9999')])
            ->values();
        foreach ($cands as $i => $c) {
            $n = (int) ($votes[$c->id] ?? 0);
            $result = $n > 0 && $i < (int) $term['seats'] ? 'elected' : ($n > 0 && $i < (int) $term['seats'] + (int) $term['alternates'] ? 'alternate' : null);
            DB::table('sst_cipa_candidates')->where('id', $c->id)->update(['votes' => $n, 'result' => $result, 'updated_at' => now()]);
            if ($result && ! DB::table('sst_cipa_members')->where('term_id', $term['id'])->where('employee_id', $c->employee_id)->exists()) {
                DB::table('sst_cipa_members')->insert(['id' => Schema::newId(), 'tenant_id' => $term['tenant_id'], 'term_id' => $term['id'], 'company_id' => $c->company_id,
                    'employee_id' => $c->employee_id, 'side' => 'employees', 'role' => $result === 'elected' ? 'titular' : 'suplente', 'created_at' => now(), 'updated_at' => now()]);
            }
        }
        DB::table('sst_cipa_terms')->where('id', $term['id'])->update(['tallied_at' => now()]);
    }

    /** Reunião → compromisso na Agenda. */
    public static function syncMeeting(array $m): void
    {
        $term = DB::table('sst_cipa_terms')->where('id', $m['term_id'])->first(['title']);
        $values = [
            'tenant_id' => $m['tenant_id'], 'title' => mb_substr('Reunião '.($m['kind'] === 'extraordinaria' ? 'extraordinária' : 'ordinária').' da CIPA · '.($term->title ?? ''), 0, 255),
            'description' => $m['agenda'] ?? null, 'start_time' => Carbon::parse($m['scheduled_at'], 'UTC')->format('Y-m-d H:i:s'),
            'end_time' => Carbon::parse($m['scheduled_at'], 'UTC')->addHour()->format('Y-m-d H:i:s'), 'location' => $m['place'] ?? null,
            'status' => match ($m['status']) { 'done' => 'completed', 'planned' => 'scheduled', default => 'cancelled' },
            'metadata' => json_encode(['sst_cipa_meeting_id' => $m['id']]), 'updated_at' => now(),
        ];
        if (! empty($m['appointment_id']) && DB::table('appointments')->where('id', $m['appointment_id'])->exists()) {
            DB::table('appointments')->where('id', $m['appointment_id'])->update($values);

            return;
        }
        $id = Schema::newId();
        DB::table('appointments')->insert($values + ['id' => $id, 'created_at' => now()]);
        DB::table('sst_cipa_meetings')->where('id', $m['id'])->update(['appointment_id' => $id]);
    }

    public static function meetingRemoved(array $old): void
    {
        if (! empty($old['appointment_id'])) {
            DB::table('appointments')->where('id', $old['appointment_id'])->where('tenant_id', $old['tenant_id'])->delete();
        }
    }

    /** O banco guarda só o hash do link: quem lê a tabela não consegue votar por ninguém. */
    private static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    /** Novo link para um eleitor que ainda não votou (o anterior deixa de valer). Só gestores. */
    public static function newLink(string $voterId): string
    {
        $v = DB::table('sst_cipa_voters')->where('id', $voterId)->first();
        if (! $v) {
            throw new DataException('Eleitor não encontrado.', 404, 'not_found');
        }
        if ($v->voted_at) {
            throw new DataException('Este funcionário já votou.', 409, 'already_voted');
        }
        if (DB::table('sst_cipa_terms')->where('id', $v->term_id)->value('status') !== 'election') {
            throw new DataException('A votação não está aberta.', 422, 'closed');
        }
        $token = Str::random(40);
        DB::table('sst_cipa_voters')->where('id', $v->id)->update(['token' => self::hash($token)]);

        return rtrim((string) config('app.url'), '/').'/cipa/votar/'.$token;
    }

    /** Link público de votação: dados da eleição para quem abriu o link. */
    public static function ballotFor(string $token): array
    {
        $v = DB::table('sst_cipa_voters')->where('token', self::hash($token))->first();
        abort_unless($v, 404, 'Link de votação inválido.');
        $term = DB::table('sst_cipa_terms')->where('id', $v->term_id)->first();
        $company = DB::table('sst_companies')->where('id', $term->company_id)->first(['name', 'trade_name']);
        $open = $term->status === 'election' && $term->election_ends_at && Carbon::parse($term->election_ends_at, 'UTC')->gt(now())
            && (! $term->election_starts_at || Carbon::parse($term->election_starts_at, 'UTC')->lte(now()));

        return [
            'title' => $term->title, 'company' => $company->trade_name ?: $company->name, 'voter' => DB::table('sst_employees')->where('id', $v->employee_id)->value('name'),
            'ends_at' => $term->election_ends_at, 'open' => $open, 'voted' => $v->voted_at !== null,
            'candidates' => DB::table('sst_cipa_candidates as c')->join('sst_employees as e', 'e.id', '=', 'c.employee_id')->leftJoin('sst_roles as r', 'r.id', '=', 'e.role_id')
                ->where('c.term_id', $term->id)->orderBy('c.number')->get(['c.id', 'c.number', 'e.name', 'r.name as role'])->all(),
        ];
    }

    /** Registra o voto: marca o eleitor e grava a cédula sem ligação com ele. */
    public static function vote(string $token, ?string $candidateId): void
    {
        DB::transaction(function () use ($token, $candidateId) {
            $v = DB::table('sst_cipa_voters')->where('token', self::hash($token))->lockForUpdate()->first();
            abort_unless($v, 404, 'Link de votação inválido.');
            if ($v->voted_at) {
                throw new DataException('Você já votou nesta eleição.', 409, 'already_voted');
            }
            $info = self::ballotFor($token);
            if (! $info['open']) {
                throw new DataException('A votação não está aberta.', 422, 'closed');
            }
            if ($candidateId !== null && ! DB::table('sst_cipa_candidates')->where('id', $candidateId)->where('term_id', $v->term_id)->exists()) {
                throw new DataException('Candidato inválido.', 422, 'invalid_reference');
            }
            DB::table('sst_cipa_voters')->where('id', $v->id)->update(['voted_at' => now()]);
            DB::table('sst_cipa_ballots')->insert(['id' => (string) Str::uuid(), 'tenant_id' => $v->tenant_id, 'term_id' => $v->term_id, 'candidate_id' => $candidateId]);
        });
    }

    private static function tz(): string
    {
        return (string) config('app.business_timezone', 'America/Sao_Paulo');
    }
}
