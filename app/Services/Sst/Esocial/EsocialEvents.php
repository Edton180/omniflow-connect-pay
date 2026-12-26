<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst\Esocial;

use App\Data\DataException;
use App\Services\Sst\SstRules;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Monta os eventos de SST a partir do que já está no sistema (ASO, CAT, inventário de riscos,
 * EPI entregue) e do que a tela completa em $data. Falta de dado vira erro em português,
 * antes da conferência com o esquema oficial.
 */
class EsocialEvents
{
    /** Tipo de ASO => tpExameOcup. */
    public const EXAM_KINDS = ['admissional' => 0, 'periodico' => 1, 'retorno' => 2, 'mudanca' => 3, 'monitoracao' => 4, 'demissional' => 9];

    /** Procedimentos (tabela 27) que pedem a descrição em obsProc. */
    private const OBS_REQUIRED = ['0583', '0998', '0999', '1128', '1230', '1992', '1993', '1994', '1995', '1996', '1997', '1998', '1999', '9999'];

    /** Agentes nocivos que pedem a descrição em dscAgNoc. */
    private const DSC_REQUIRED = ['01.01.001', '01.02.001', '01.03.001', '01.04.001', '01.05.001', '01.06.001', '01.07.001', '01.08.001', '01.09.001', '01.10.001', '01.12.001', '01.13.001', '01.14.001', '01.15.001', '01.16.001', '01.17.001', '01.18.001', '05.01.001'];

    /** Ausência de agente nocivo (tabela 24). */
    public const NO_AGENT = '09.01.001';

    /** Unidade de medida do inventário => unMed do eSocial. */
    private const UNITS = [
        'dose' => 1, 'dose diária' => 1, 'db(linear)' => 2, 'db linear' => 2, 'db(c)' => 3, 'dbc' => 3, 'db(a)' => 4, 'dba' => 4, 'db' => 4,
        'm/s²' => 5, 'm/s2' => 5, 'm/s^2' => 5, 'm/s1,75' => 6, 'm/s^1,75' => 6, 'ppm' => 7, 'mg/m³' => 8, 'mg/m3' => 8, 'f/cm³' => 9, 'f/cm3' => 9,
        '°c' => 10, 'ºc' => 10, 'c' => 10, 'ibutg' => 10, 'ibutg (°c)' => 10, 'm/s' => 11, '%' => 12, 'lux' => 13, 'lx' => 13, 'ufc/m³' => 14, 'ufc/m3' => 14,
        'w/m²' => 19, 'w/m2' => 19, 'a/m' => 20, 'mt' => 21, 'μt' => 22, 'ut' => 22, 'ma' => 23, 'kv/m' => 24, 'v/m' => 25, 'j/m²' => 26, 'j/m2' => 26,
        'mj/cm²' => 27, 'mj/cm2' => 27, 'msv' => 28, 'mppdc' => 29, 'ur (%)' => 30, 'ur' => 30,
    ];

    /** @var string[] */
    private array $errors = [];

    private EsocialXml $x;

    public function __construct(private readonly int $environment, private readonly string $version) {}

    /**
     * @return array{xml: string, errors: string[], employee_id: ?string, data: array, event_id: string}
     */
    public function build(string $event, object $company, ?object $source, array $data, int $indRetif = 1, ?string $receipt = null): array
    {
        $this->errors = [];
        $this->x = new EsocialXml;
        [$tp, $nr] = $this->employer($company);
        $id = EsocialXml::eventId($tp, $nr);
        $evt = $this->x->start($event, $id);
        $ide = ['indRetif' => $indRetif, 'nrRecibo' => $indRetif === 2 ? $receipt : null, 'tpAmb' => $this->environment, 'procEmi' => 1, 'verProc' => $this->version];
        if ($event === 'S-3000') {
            $ide = ['tpAmb' => $this->environment, 'procEmi' => 1, 'verProc' => $this->version];
        }
        $this->x->add($evt, 'ideEvento', $ide);
        $this->x->add($evt, 'ideEmpregador', ['tpInsc' => $tp, 'nrInsc' => $nr]);

        $employeeId = match ($event) {
            'S-2220' => $this->monit($evt, $company, $source),
            'S-2240' => $this->expRisco($evt, $company, $source, $data),
            'S-2210' => $this->cat($evt, $company, $source, $data),
            'S-2221' => $this->toxic($evt, $data),
            'S-3000' => $this->exclusion($evt, $data),
        };
        $xml = $this->x->xml();
        if (! $this->errors) {
            $this->errors = EsocialXml::validate($event, $xml, false);
        }

        return ['xml' => $xml, 'errors' => $this->errors, 'employee_id' => $employeeId, 'data' => $data, 'event_id' => $id];
    }

    /** @return array{0:int,1:string} tpInsc e nrInsc do empregador (CNPJ: raiz de 8 dígitos). */
    public static function employer(object $company): array
    {
        $doc = preg_replace('/\D/', '', (string) $company->document) ?? '';
        $type = (string) ($company->doc_type ?: 'cnpj');
        if ($type === 'cnpj' && strlen($doc) === 14) {
            return [1, substr($doc, 0, 8)];
        }
        if ($type === 'cpf' && strlen($doc) === 11) {
            return [2, $doc];
        }
        throw new DataException('O eSocial pede o CNPJ ou o CPF do empregador: confira o documento da empresa '.$company->name.'.', 422, 'employer');
    }

    // ------------------------------------------------------------------ S-2220 (ASO)

    private function monit(\DOMElement $evt, object $company, ?object $aso): ?string
    {
        if (! $aso) {
            throw new DataException('ASO não encontrado.', 404);
        }
        $emp = $this->employee($aso->employee_id);
        $this->vinculo($evt, $emp);
        $exams = DB::table('sst_employee_exams as ee')->join('sst_exams as e', 'e.id', '=', 'ee.exam_id')
            ->where('ee.aso_id', $aso->id)->orderBy('ee.performed_at')
            ->get(['ee.performed_at', 'ee.result', 'ee.notes', 'e.name', 'e.esocial_code']);
        if ($exams->isEmpty()) {
            $this->err('O ASO de '.$emp->name.' não tem exames lançados.');
        }
        $list = [];
        foreach ($exams as $ex) {
            $code = preg_replace('/\D/', '', (string) $ex->esocial_code) ?? '';
            if (strlen($code) !== 4) {
                $this->err('O exame "'.$ex->name.'" está sem o código do eSocial (tabela 27) no cadastro de exames.');
            }
            $item = ['dtExm' => substr((string) $ex->performed_at, 0, 10), 'procRealizado' => $code,
                'obsProc' => in_array($code, self::OBS_REQUIRED, true) ? mb_substr(trim($ex->name.($ex->notes ? ' - '.$ex->notes : '')), 0, 999) : null];
            if ($code === '0281') { // audiometria: referencial (inicial) ou sequencial
                $item['ordExame'] = $aso->kind === 'admissional' || ! $this->hadAudiometry($emp->id, $aso->id) ? 1 : 2;
            }
            $item['indResult'] = match ($ex->result) {
                'normal' => 1, 'alterado' => 2, default => null
            };
            $list[] = $item;
        }
        $doctor = $aso->doctor_id ? DB::table('sst_professionals')->where('id', $aso->doctor_id)->first() : null;
        if (! $doctor) {
            $this->err('Informe o médico que emitiu o ASO.');
        }
        $exMed = $this->x->add($evt, 'exMedOcup', ['tpExameOcup' => self::EXAM_KINDS[$aso->kind] ?? 1]);
        $a = $this->x->add($exMed, 'aso', ['dtAso' => substr((string) $aso->exam_date, 0, 10), 'resAso' => $aso->result === 'inapto' ? 2 : ($aso->result ? 1 : null)]);
        foreach ($list as $item) {
            $this->x->add($a, 'exame', $item);
        }
        $this->x->add($a, 'medico', ['nmMed' => $this->name($doctor?->name), 'nrCRM' => $this->oc($doctor?->council_number), 'ufCRM' => $this->uf($doctor?->council_state)]);
        $pcmso = $company->pcmso_doctor_id ? DB::table('sst_professionals')->where('id', $company->pcmso_doctor_id)->first() : null;
        if ($pcmso && $pcmso->council_number && $pcmso->council_state) {
            $cpf = preg_replace('/\D/', '', (string) $pcmso->cpf) ?? '';
            $this->x->add($exMed, 'respMonit', ['cpfResp' => SstRules::validCpf($cpf) ? $cpf : null, 'nmResp' => $this->name($pcmso->name), 'nrCRM' => $this->oc($pcmso->council_number), 'ufCRM' => $this->uf($pcmso->council_state)]);
        }

        return $emp->id;
    }

    private function hadAudiometry(string $employeeId, string $asoId): bool
    {
        return DB::table('sst_employee_exams as ee')->join('sst_exams as e', 'e.id', '=', 'ee.exam_id')
            ->where('ee.employee_id', $employeeId)->where('ee.aso_id', '!=', $asoId)->where('e.esocial_code', 'like', '%0281%')->exists();
    }

    // ------------------------------------------------------------------ S-2240 (condições ambientais)

    /** Riscos atuais do funcionário (setor, GHE e cargo do período em aberto). */
    public static function currentExposure(object $emp): array
    {
        $period = DB::table('sst_employee_history')->where('employee_id', $emp->id)->whereNull('ended_at')->orderByDesc('started_at')->first();
        $p = [
            'sector_id' => $period->sector_id ?? $emp->sector_id, 'role_id' => $period->role_id ?? $emp->role_id,
            'ghe_id' => $period->ghe_id ?? $emp->ghe_id, 'unit_id' => $period->unit_id ?? $emp->unit_id,
            'started_at' => max((string) ($period->started_at ?? ''), (string) ($emp->admission_date ?? '')) ?: null,
        ];
        $risks = DB::table('sst_risks')->where('company_id', $emp->company_id)->where(fn ($q) => $q->whereNull('is_active')->orWhere('is_active', true))
            ->where(fn ($q) => $q->whereNull('sector_id')->orWhere('sector_id', $p['sector_id']))
            ->where(fn ($q) => $q->whereNull('ghe_id')->orWhere('ghe_id', $p['ghe_id']))
            ->where(fn ($q) => $q->whereNull('role_id')->orWhere('role_id', $p['role_id']))
            ->orderBy('esocial_code')->orderBy('hazard')->get()
            ->filter(fn ($r) => preg_match('/^\d{2}\.\d{2}\.\d{3}$/', (string) $r->esocial_code) && $r->esocial_code !== self::NO_AGENT)->values();

        return [$p, $risks];
    }

    /** Impressão digital da exposição: muda quando muda o que vai no S-2240. */
    public static function exposureHash(object $emp): string
    {
        [$p, $risks] = self::currentExposure($emp);
        $company = DB::table('sst_companies')->where('id', $emp->company_id)->first(['environment_responsible_id']);

        return sha1(json_encode([$p['sector_id'], $p['role_id'], $p['unit_id'], $company?->environment_responsible_id,
            $risks->map(fn ($r) => [$r->esocial_code, $r->hazard, $r->assessment, $r->measured_value, $r->limit_value, $r->unit, $r->technique, (bool) trim((string) $r->epc), (bool) trim((string) $r->epi)])->all()]) ?: '');
    }

    private function expRisco(\DOMElement $evt, object $company, ?object $emp, array &$data): ?string
    {
        if (! $emp) {
            throw new DataException('Funcionário não encontrado.', 404);
        }
        $this->vinculo($evt, $emp);
        [$p, $risks] = self::currentExposure($emp);
        $start = (string) ($data['dt_ini'] ?? '') ?: (string) $p['started_at'];
        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $start)) {
            $this->err('Informe a data de início da condição (admissão de '.$emp->name.' ou mudança de setor ou cargo).');
        } elseif ($start > now('America/Sao_Paulo')->addDays(30)->toDateString()) {
            $this->err('A data de início da condição não pode passar de 30 dias à frente de hoje.');
        }
        $data['dt_ini'] = $start;
        $data['hash'] = self::exposureHash($emp);
        $sector = $p['sector_id'] ? DB::table('sst_sectors')->where('id', $p['sector_id'])->first() : null;
        $role = $p['role_id'] ? DB::table('sst_roles')->where('id', $p['role_id'])->first() : null;
        $unit = $p['unit_id'] ? DB::table('sst_units')->where('id', $p['unit_id'])->first() : null;
        if (! $sector) {
            $this->err('Informe o setor de '.$emp->name.'.');
        }
        if (! $role) {
            $this->err('Informe o cargo de '.$emp->name.'.');
        }
        $place = preg_replace('/\D/', '', (string) ($unit?->document ?: ($company->doc_type === 'cnpj' ? $company->document : ''))) ?? '';
        if (strlen($place) !== 14) {
            $this->err('O eSocial pede o CNPJ do estabelecimento onde '.$emp->name.' trabalha (cadastre na unidade).');
        }
        $info = $this->x->add($evt, 'infoExpRisco', ['dtIniCondicao' => $start]);
        $this->x->add($info, 'infoAmb', ['localAmb' => 1, 'dscSetor' => $this->text($sector?->name, 100), 'tpInsc' => 1, 'nrInsc' => $place]);
        $this->x->add($info, 'infoAtiv', ['dscAtivDes' => $this->text($role ? ($role->description ?: $role->name) : null, 999)]);

        $cas = DB::table('sst_ppe_deliveries')->where('employee_id', $emp->id)->whereNull('returned_at')->whereNotNull('ca_number')
            ->pluck('ca_number')->map(fn ($c) => trim((string) $c))->filter()->unique()->values()->all();
        if ($risks->isEmpty()) {
            $this->x->add($info, 'agNoc', ['codAgNoc' => self::NO_AGENT]);
        }
        foreach ($risks as $r) {
            $ag = ['codAgNoc' => $r->esocial_code, 'dscAgNoc' => $this->text($r->hazard, 100)];
            if ($r->assessment === 'quantitativa') {
                $unitCode = self::UNITS[mb_strtolower(trim((string) $r->unit))] ?? null;
                if ($r->measured_value === null || ! $unitCode || ! trim((string) $r->technique)) {
                    $this->err('Risco "'.$r->hazard.'": avaliação quantitativa pede valor medido, unidade e técnica de medição.');
                }
                $ag += ['tpAval' => 1, 'intConc' => $this->num($r->measured_value), 'limTol' => $r->limit_value !== null ? $this->num($r->limit_value) : null, 'unMed' => $unitCode, 'tecMedicao' => $this->text($r->technique, 40)];
            } else {
                $ag['tpAval'] = 2;
            }
            if (in_array($r->esocial_code, self::DSC_REQUIRED, true) && ! trim((string) $r->hazard)) {
                $this->err('Informe a descrição do agente '.$r->esocial_code.'.');
            }
            $agEl = $this->x->add($info, 'agNoc', $ag);
            $epc = trim((string) $r->epc) !== '';
            $epi = trim((string) $r->epi) !== '' || $cas;
            $ee = $this->x->add($agEl, 'epcEpi', ['utilizEPC' => $epc ? 2 : 0, 'eficEpc' => $epc ? 'S' : null, 'utilizEPI' => $epi ? 2 : 0, 'eficEpi' => $epi ? 'S' : null]);
            if ($epi) {
                foreach ($cas ?: [$this->text($r->epi, 255)] as $doc) {
                    $this->x->add($ee, 'epi', ['docAval' => $this->text($doc, 255)]);
                }
                // Requisitos da NR-6 declarados pelo empregador ao usar EPI
                $this->x->add($ee, 'epiCompl', ['medProtecao' => 'S', 'condFuncto' => 'S', 'usoInint' => 'S', 'przValid' => 'S', 'periodicTroca' => 'S', 'higienizacao' => 'S']);
            }
        }
        $resp = $company->environment_responsible_id ? DB::table('sst_professionals')->where('id', $company->environment_responsible_id)->first() : null;
        $cpf = preg_replace('/\D/', '', (string) ($resp->cpf ?? '')) ?? '';
        if (! $resp || ! SstRules::validCpf($cpf)) {
            $this->err('Informe na empresa o responsável pelos registros ambientais, com CPF válido.');
        }
        $council = mb_strtoupper(trim((string) ($resp->council ?? '')));
        $ideOC = str_starts_with($council, 'CRM') ? 1 : (str_starts_with($council, 'CREA') ? 4 : 9);
        $this->x->add($info, 'respReg', ['cpfResp' => $cpf, 'ideOC' => $resp?->council_number ? $ideOC : null,
            'dscOC' => $resp?->council_number && $ideOC === 9 ? $this->text($council ?: 'Conselho', 20) : null,
            'nrOC' => $this->oc($resp?->council_number), 'ufOC' => $resp?->council_number ? $this->uf($resp->council_state) : null]);
        if ($risks->isNotEmpty() && (! $resp?->council_number || ! $resp->council_state)) {
            $this->err('O responsável pelos registros ambientais precisa do número e da UF do conselho.');
        }

        return $emp->id;
    }

    // ------------------------------------------------------------------ S-2210 (CAT)

    /** Campos da CAT que a tela pede (códigos das tabelas 13 a 17 do eSocial e dados do atendimento). */
    public const CAT_FIELDS = ['situation_code', 'body_part_code', 'laterality', 'agent_code', 'injury_code', 'hours_worked', 'place_type', 'ibge', 'care_date', 'care_time', 'hospitalized', 'treatment_days', 'doctor_name', 'doctor_oc', 'doctor_number', 'doctor_uf', 'police', 'death_date', 'last_day', 'origin_receipt', 'street', 'number', 'district', 'zip', 'uf', 'third_cnpj', 'diagnosis'];

    private function cat(\DOMElement $evt, object $company, ?object $acc, array &$data): ?string
    {
        if (! $acc) {
            throw new DataException('Acidente não encontrado.', 404);
        }
        $emp = $this->employee($acc->employee_id);
        $this->vinculo($evt, $emp);
        $d = fn (string $k) => isset($data[$k]) && trim((string) $data[$k]) !== '' ? trim((string) $data[$k]) : null;
        $digits = fn (?string $v) => $v === null ? null : (preg_replace('/\D/', '', $v) ?? '');
        $hhmm = fn (?string $v) => $v === null ? null : str_pad($digits($v) ?? '', 4, '0', STR_PAD_LEFT);
        $when = Carbon::parse((string) $acc->occurred_at, 'UTC')->setTimezone('America/Sao_Paulo'); // gravado em UTC
        $date = $when->toDateString();
        $tpAcid = ['tipico' => 1, 'doenca' => 2, 'trajeto' => 3][$acc->kind] ?? 1;
        $tpCat = ['inicial' => 1, 'reabertura' => 2, 'obito' => 3][$acc->cat_type] ?? 1;
        $death = $tpCat === 3 || ($tpCat === 1 && (bool) $acc->death);
        foreach (['situation_code' => 'situação geradora (tabela 15/16)', 'body_part_code' => 'parte do corpo atingida (tabela 13)', 'agent_code' => 'agente causador (tabela 14 ou 15)', 'injury_code' => 'natureza da lesão (tabela 17)'] as $k => $label) {
            if (strlen((string) $digits($d($k))) !== 9) {
                $this->err('Informe o código da '.$label.' com 9 dígitos.');
            }
        }
        if ($tpAcid !== 2 && ! $d('hours_worked')) {
            $this->err('Informe as horas trabalhadas antes do acidente (HH:MM).');
        }
        if (! $d('doctor_name') || ! $d('doctor_number')) {
            $this->err('Informe o médico ou dentista do atendimento e o número do conselho.');
        }
        if ($death && ! $d('death_date')) {
            $this->err('Informe a data do óbito.');
        }
        $cid = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $acc->cid) ?? '');
        if (strlen($cid) < 3) {
            $this->err('Informe o CID do acidente.');
        }
        $origin = null;
        if ($tpCat !== 1) {
            $origin = $d('origin_receipt') ?: DB::table('sst_esocial_events')->where('employee_id', $emp->id)->where('event', 'S-2210')->where('status', 'accepted')->whereNotNull('receipt')->orderByDesc('processed_at')->value('receipt');
            if (! $origin) {
                $this->err('Reabertura ou óbito: informe o recibo da CAT de origem.');
            }
        }
        $placeType = (int) ($d('place_type') ?? 1);
        $cat = $this->x->add($evt, 'cat', [
            'dtAcid' => $date, 'tpAcid' => $tpAcid,
            'hrAcid' => $tpAcid === 2 ? null : $when->format('Hi'),
            'hrsTrabAntesAcid' => $tpAcid === 2 ? null : $hhmm($d('hours_worked')),
            'tpCat' => $tpCat, 'indCatObito' => $death ? 'S' : 'N', 'dtObito' => $death ? $d('death_date') : null,
            'indComunPolicia' => $d('police') === 'S' || $death ? 'S' : 'N', 'codSitGeradora' => $digits($d('situation_code')), 'iniciatCAT' => 1,
            'obsCAT' => $this->text($acc->description, 999), 'ultDiaTrab' => $d('last_day') ?? $date, 'houveAfast' => $acc->removal ? 'S' : 'N',
        ]);
        $own = in_array($placeType, [1, 3], true);
        $zip = $digits($d('zip') ?? ($placeType === 1 ? $company->zip : null));
        $ibge = $digits($d('ibge'));
        if (in_array($placeType, [1, 3, 4, 5], true) && strlen((string) $ibge) !== 7) {
            $this->err('Informe o código IBGE do município do acidente (7 dígitos).');
        }
        $street = $d('street') ?? ($placeType === 1 ? $company->address : null);
        if (! $street) {
            $this->err('Informe o endereço do local do acidente.');
        }
        $local = $this->x->add($cat, 'localAcidente', [
            'tpLocal' => $placeType, 'dscLocal' => $this->text($acc->place, 255), 'dscLograd' => $this->text($street, 100),
            'nrLograd' => $this->text($d('number') ?? ($placeType === 1 ? ($company->number ?: 'S/N') : 'S/N'), 10),
            'complemento' => $placeType === 1 ? $this->text($company->complement, 30) : null,
            'bairro' => $this->text($d('district') ?? ($placeType === 1 ? $company->district : null), 90),
            'cep' => in_array($placeType, [1, 3, 5], true) ? $zip : null,
            'codMunic' => $placeType === 2 ? null : $ibge, 'uf' => $placeType === 2 ? null : $this->uf($d('uf') ?? $company->state),
        ]);
        if ($own) {
            $cnpj = $digits($placeType === 3 ? $d('third_cnpj') : ($company->doc_type === 'cnpj' ? $company->document : null));
            if (strlen((string) $cnpj) !== 14) {
                $this->err('Informe o CNPJ do estabelecimento onde ocorreu o acidente.');
            }
            $this->x->add($local, 'ideLocalAcid', ['tpInsc' => 1, 'nrInsc' => $cnpj]);
        }
        $this->x->add($cat, 'parteAtingida', ['codParteAting' => $digits($d('body_part_code')), 'lateralidade' => (int) ($d('laterality') ?? 0)]);
        $this->x->add($cat, 'agenteCausador', ['codAgntCausador' => $digits($d('agent_code'))]);
        $oc = (int) ($d('doctor_oc') ?? 1);
        $at = $this->x->add($cat, 'atestado', [
            'dtAtendimento' => $d('care_date') ?? $date, 'hrAtendimento' => $hhmm($d('care_time')) ?? '0000',
            'indInternacao' => $d('hospitalized') === 'S' ? 'S' : 'N', 'durTrat' => (int) ($d('treatment_days') ?? 0),
            'indAfast' => $death ? 'N' : ($acc->removal ? 'S' : 'N'), 'dscLesao' => $digits($d('injury_code')),
            'dscCompLesao' => $this->text($acc->injury, 200), 'diagProvavel' => $this->text($d('diagnosis'), 100), 'codCID' => substr($cid, 0, 4),
        ]);
        $this->x->add($at, 'emitente', ['nmEmit' => $this->name($d('doctor_name')), 'ideOC' => $oc, 'nrOC' => $this->oc($d('doctor_number')), 'ufOC' => in_array($oc, [1, 2], true) ? $this->uf($d('doctor_uf')) : null]);
        if ($origin) {
            $this->x->add($cat, 'catOrigem', ['nrRecCatOrig' => $origin]);
        }

        return $emp->id;
    }

    // ------------------------------------------------------------------ S-2221 (toxicológico)

    private function toxic(\DOMElement $evt, array $data): ?string
    {
        $emp = $this->employee((string) ($data['employee_id'] ?? ''));
        if (! trim((string) $emp->registration)) {
            $this->err('O exame toxicológico só vale para empregados com matrícula: informe a matrícula de '.$emp->name.'.');
        }
        $this->x->add($evt, 'ideVinculo', ['cpfTrab' => $this->cpf($emp), 'matricula' => $this->text($emp->registration, 30)]);
        $lab = preg_replace('/\D/', '', (string) ($data['lab_cnpj'] ?? '')) ?? '';
        if (! SstRules::validCnpj($lab)) {
            $this->err('Informe o CNPJ do laboratório.');
        }
        $code = strtoupper(trim((string) ($data['exam_code'] ?? '')));
        if (! preg_match('/^[A-Z]{2}\d{9}$/', $code)) {
            $this->err('Informe o código do exame toxicológico (2 letras e 9 números, como no laudo).');
        }
        $this->x->add($evt, 'toxicologico', ['dtExame' => (string) ($data['exam_date'] ?? ''), 'cnpjLab' => $lab, 'codSeqExame' => $code,
            'nmMed' => $this->name($data['doctor_name'] ?? null), 'nrCRM' => $this->oc($data['doctor_crm'] ?? null), 'ufCRM' => $this->uf($data['doctor_uf'] ?? null)]);

        return $emp->id;
    }

    // ------------------------------------------------------------------ S-3000 (exclusão)

    private function exclusion(\DOMElement $evt, array $data): ?string
    {
        $this->x->add($evt, 'infoExclusao', ['tpEvento' => $data['tp_evento'], 'nrRecEvt' => $data['receipt'], 'ideTrabalhador' => ['cpfTrab' => $data['cpf']]]);

        return $data['employee_id'] ?? null;
    }

    // ------------------------------------------------------------------ apoio

    private function employee(string $id): object
    {
        $emp = DB::table('sst_employees')->where('id', $id)->first();
        if (! $emp) {
            throw new DataException('Funcionário não encontrado.', 404);
        }

        return $emp;
    }

    private function vinculo(\DOMElement $evt, object $emp): void
    {
        $reg = trim((string) $emp->registration);
        $cat = preg_replace('/\D/', '', (string) $emp->esocial_category) ?? '';
        if ($reg === '' && strlen($cat) !== 3) {
            $this->err('Informe a matrícula do eSocial de '.$emp->name.' (ou a categoria, para quem não tem vínculo de emprego).');
        }
        $this->x->add($evt, 'ideVinculo', ['cpfTrab' => $this->cpf($emp), 'matricula' => $reg !== '' ? mb_substr($reg, 0, 30) : null, 'codCateg' => $reg === '' && strlen($cat) === 3 ? $cat : null]);
    }

    private function cpf(object $emp): string
    {
        $cpf = preg_replace('/\D/', '', (string) $emp->cpf) ?? '';
        if (! SstRules::validCpf($cpf)) {
            $this->err('CPF inválido no cadastro de '.$emp->name.'.');
        }

        return $cpf;
    }

    private function err(string $m): void
    {
        if (! in_array($m, $this->errors, true)) {
            $this->errors[] = $m;
        }
    }

    private function text(mixed $v, int $max): ?string
    {
        $v = trim(preg_replace('/\s+/u', ' ', (string) $v) ?? '');

        return $v === '' ? null : mb_substr($v, 0, $max);
    }

    private function name(mixed $v): ?string
    {
        return $this->text($v, 70);
    }

    private function oc(mixed $v): ?string
    {
        $v = preg_replace('/[^0-9A-Za-z]/', '', (string) $v) ?? '';

        return $v === '' ? null : mb_substr($v, 0, 10);
    }

    private function uf(mixed $v): ?string
    {
        $v = strtoupper(trim((string) $v));

        return strlen($v) === 2 ? $v : null;
    }

    private function num(mixed $v): string
    {
        return rtrim(rtrim(number_format((float) $v, 4, '.', ''), '0'), '.');
    }
}
