<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\AI\AiProviders;
use App\Support\MediaStorage;
use App\Support\Settings;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Assistente de IA da Segurança do Trabalho, com a chave de IA da própria empresa (Chatbot › Provedores
 * de IA). Tudo o que a IA devolve é sugestão: a equipe confere e só então aplica (regras do PCMSO,
 * riscos no inventário, afastamento). Nomes e CPF não são enviados; nas fotos vai só a imagem.
 */
class SstAi
{
    public const KINDS = ['exams', 'pcmso', 'photo', 'atestado', 'summary'];

    private const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    private const MAX_IMAGE = 6 * 1024 * 1024;

    private const BASE = 'Você é médico do trabalho e engenheiro de segurança no Brasil e segue as Normas Regulamentadoras vigentes '
        .'(NR-1, NR-7, NR-9, NR-15, NR-16, NR-17 e as demais aplicáveis). Responda em português do Brasil. Seja técnico e objetivo. '
        .'Quando não tiver certeza, diga isso no campo de observações em vez de inventar.';

    /** Exames sugeridos para um cargo a partir dos riscos do inventário (NR-7, PCMSO). */
    public static function suggestExams(Viewer $viewer, string $tenantId, string $companyId, string $roleId): array
    {
        $company = self::company($tenantId, $companyId);
        $role = DB::table('sst_roles')->where('company_id', $company->id)->where('id', $roleId)->first();
        if (! $role) {
            throw new DataException('Cargo não encontrado.', 404, 'not_found');
        }
        $sectors = DB::table('sst_employees')->where('company_id', $company->id)->where('role_id', $role->id)->whereNotNull('sector_id')->distinct()->pluck('sector_id')->all();
        $risks = DB::table('sst_risks')->where('company_id', $company->id)->where('is_active', true)
            ->where(fn ($w) => $w->where('role_id', $role->id)->orWhere(fn ($x) => $x->whereNull('role_id')->where(fn ($y) => $y->whereNull('sector_id')->orWhereIn('sector_id', $sectors ?: ['-']))))
            ->limit(60)->get(['hazard_type', 'hazard', 'source', 'exposure', 'measured_value', 'limit_value', 'unit', 'insalubrity_annex', 'esocial_code']);
        $catalog = DB::table('sst_exams')->where('tenant_id', $tenantId)->where('is_active', true)->orderBy('name')->get(['id', 'name', 'kind']);
        $current = DB::table('sst_exam_rules as r')->join('sst_exams as e', 'e.id', '=', 'r.exam_id')->where('r.company_id', $company->id)
            ->where(fn ($w) => $w->where('r.role_id', $role->id)->orWhereNull('r.role_id'))->pluck('e.name')->unique()->values()->all();

        $user = "Empresa: CNAE {$company->cnae}, grau de risco {$company->risk_grade}.\nCargo: {$role->name}".($role->cbo ? " (CBO {$role->cbo})" : '').($role->description ? "\nDescrição: {$role->description}" : '')
            ."\n\nRiscos do inventário para este cargo:\n".($risks->isEmpty() ? '(nenhum cadastrado)' : $risks->map(fn ($r) => "- {$r->hazard_type}: {$r->hazard}".($r->source ? " (fonte: {$r->source})" : '').($r->measured_value !== null ? " medido {$r->measured_value} {$r->unit} (limite {$r->limit_value})" : '').($r->exposure ? ", exposição {$r->exposure}" : ''))->implode("\n"))
            ."\n\nExames já previstos para o cargo: ".($current ? implode(', ', $current) : 'nenhum')
            ."\n\nCatálogo de exames da clínica (use o id exato):\n".$catalog->map(fn ($e) => "{$e->id} | {$e->name} | {$e->kind}")->implode("\n")
            ."\n\nSugira os exames do PCMSO para este cargo pela NR-7 e seus anexos. Responda só com JSON: "
            .'{"exams":[{"exam_id":"id do catálogo ou vazio se não houver","name":"nome do exame","periodic_months":12,"on_admission":true,"on_return":false,"on_change":true,"on_dismissal":false,"reason":"risco ou norma que justifica"}],"notes":"observações"}';
        [$data, $run] = self::ask($tenantId, 'exams', "Exames para {$role->name}", $company->id, ['role_id' => $role->id], $user, $viewer);
        $ids = $catalog->pluck('name', 'id')->all();
        $exams = [];
        foreach ((array) ($data['exams'] ?? []) as $e) {
            if (! is_array($e) || trim((string) ($e['name'] ?? '')) === '') {
                continue;
            }
            $id = isset($ids[$e['exam_id'] ?? '']) ? $e['exam_id'] : null;
            $exams[] = [
                'exam_id' => $id, 'name' => $id ? $ids[$id] : mb_substr(trim($e['name']), 0, 160),
                'periodic_months' => max(0, min(60, (int) ($e['periodic_months'] ?? 12))),
                'on_admission' => (bool) ($e['on_admission'] ?? true), 'on_return' => (bool) ($e['on_return'] ?? false),
                'on_change' => (bool) ($e['on_change'] ?? false), 'on_dismissal' => (bool) ($e['on_dismissal'] ?? false),
                'reason' => mb_substr((string) ($e['reason'] ?? ''), 0, 300),
                'exists' => $id ? in_array($ids[$id], $current, true) : false,
            ];
        }

        return self::save($run, ['exams' => $exams, 'notes' => mb_substr((string) ($data['notes'] ?? ''), 0, 1000)]);
    }

    /** Grava as regras do PCMSO escolhidas na tela (só exames do catálogo; repetidas ficam de fora). */
    public static function applyExams(Viewer $viewer, string $tenantId, string $companyId, string $roleId, array $items): array
    {
        $company = self::company($tenantId, $companyId);
        if (! DB::table('sst_roles')->where('company_id', $company->id)->where('id', $roleId)->exists()) {
            throw new DataException('Cargo não encontrado.', 404, 'not_found');
        }
        $store = Store::as($viewer);
        $added = 0;
        foreach (array_slice($items, 0, 40) as $e) {
            $examId = (string) ($e['exam_id'] ?? '');
            if (! DB::table('sst_exams')->where('tenant_id', $tenantId)->where('id', $examId)->exists()
                || DB::table('sst_exam_rules')->where('company_id', $company->id)->where('role_id', $roleId)->where('exam_id', $examId)->exists()) {
                continue;
            }
            $store->insert('sst_exam_rules', ['tenant_id' => $tenantId, 'company_id' => $company->id, 'role_id' => $roleId, 'exam_id' => $examId,
                'periodic_months' => max(0, min(60, (int) ($e['periodic_months'] ?? 12))) ?: null,
                'on_admission' => (bool) ($e['on_admission'] ?? true), 'on_return' => (bool) ($e['on_return'] ?? false),
                'on_change' => (bool) ($e['on_change'] ?? false), 'on_dismissal' => (bool) ($e['on_dismissal'] ?? false)]);
            $added++;
        }

        return ['added' => $added];
    }

    /** Rascunho do texto do PCMSO da empresa a partir do inventário e das regras de exame. */
    public static function pcmsoDraft(Viewer $viewer, string $tenantId, string $companyId): array
    {
        $company = self::company($tenantId, $companyId);
        $risks = DB::table('sst_risks as r')->leftJoin('sst_sectors as s', 's.id', '=', 'r.sector_id')->leftJoin('sst_roles as o', 'o.id', '=', 'r.role_id')
            ->where('r.company_id', $company->id)->where('r.is_active', true)->limit(80)->get(['r.hazard_type', 'r.hazard', 's.name as sector', 'o.name as role', 'r.level']);
        $rules = DB::table('sst_exam_rules as r')->join('sst_exams as e', 'e.id', '=', 'r.exam_id')->leftJoin('sst_roles as o', 'o.id', '=', 'r.role_id')
            ->where('r.company_id', $company->id)->limit(120)->get(['e.name as exam', 'o.name as role', 'r.periodic_months']);
        $lives = DB::table('sst_employees')->where('company_id', $company->id)->where('status', '!=', 'dismissed')->count();
        $user = "Empresa: {$company->name}, CNAE {$company->cnae}, grau de risco {$company->risk_grade}, {$lives} trabalhadores.\n\nRiscos:\n"
            .($risks->isEmpty() ? '(nenhum)' : $risks->map(fn ($r) => "- {$r->hazard_type}: {$r->hazard} | setor {$r->sector} | cargo {$r->role} | nível {$r->level}")->implode("\n"))
            ."\n\nExames por cargo:\n".($rules->isEmpty() ? '(nenhum)' : $rules->map(fn ($r) => "- {$r->exam} | ".($r->role ?: 'todos os cargos').' | a cada '.($r->periodic_months ?: '-').' meses')->implode("\n"))
            ."\n\nEscreva o rascunho do PCMSO conforme a NR-7 vigente (objetivo, responsabilidades, riscos e exames por cargo, periodicidade, "
            .'relatório analítico, primeiros socorros e encaminhamentos). Responda só com JSON: {"sections":[{"title":"...","body":"texto"}],"notes":"o que falta conferir"}';
        [$data, $run] = self::ask($tenantId, 'pcmso', "Rascunho do PCMSO de {$company->name}", $company->id, [], $user, $viewer, 4000);
        $sections = [];
        foreach ((array) ($data['sections'] ?? []) as $s) {
            if (is_array($s) && trim((string) ($s['title'] ?? '')) !== '') {
                $sections[] = ['title' => mb_substr(trim($s['title']), 0, 200), 'body' => mb_substr((string) ($s['body'] ?? ''), 0, 8000)];
            }
        }

        return self::save($run, ['sections' => $sections, 'notes' => mb_substr((string) ($data['notes'] ?? ''), 0, 1000)]);
    }

    /** Riscos vistos numa foto do ambiente de trabalho, já na escala da matriz de risco da empresa. */
    public static function photoRisks(Viewer $viewer, string $tenantId, string $companyId, ?string $sectorId, string $image): array
    {
        $company = self::company($tenantId, $companyId);
        $sector = $sectorId ? DB::table('sst_sectors')->where('company_id', $company->id)->where('id', $sectorId)->first() : null;
        if ($sectorId && ! $sector) {
            throw new DataException('Setor não encontrado.', 404, 'not_found');
        }
        $m = RiskMatrix::resolve($tenantId, null, $company->id);
        $p = $m['probability_labels'];
        $s = $m['severity_labels'];
        $user = 'Analise a foto do ambiente de trabalho'.($sector ? " (setor {$sector->name})" : '').". Empresa CNAE {$company->cnae}.\n"
            .'Probabilidade (1 a '.count($p).'): '.implode(', ', array_map(fn ($l, $i) => ($i + 1).'='.$l, $p, array_keys($p)))."\n"
            .'Severidade (1 a '.count($s).'): '.implode(', ', array_map(fn ($l, $i) => ($i + 1).'='.$l, $s, array_keys($s)))."\n"
            .'Liste os perigos visíveis (NR-1 e NR-9), sem supor o que não aparece. Responda só com JSON: '
            .'{"risks":[{"hazard_type":"fisico|quimico|biologico|ergonomico|acidente","hazard":"perigo","source":"fonte na imagem","damage":"possíveis danos","probability":2,"severity":3,"controls":"medidas de controle sugeridas","epi":"EPI indicado"}],"observations":"o que não dá para avaliar pela foto"}';
        [$data, $run] = self::ask($tenantId, 'photo', 'Foto'.($sector ? " do setor {$sector->name}" : '')." · {$company->name}", $company->id, ['sector_id' => $sector?->id], $user, $viewer, 2000, [self::image($image)]);
        $risks = [];
        foreach ((array) ($data['risks'] ?? []) as $r) {
            if (! is_array($r) || trim((string) ($r['hazard'] ?? '')) === '' || ! in_array($r['hazard_type'] ?? '', ['fisico', 'quimico', 'biologico', 'ergonomico', 'acidente'], true)) {
                continue;
            }
            $risks[] = [
                'hazard_type' => $r['hazard_type'], 'hazard' => mb_substr(trim($r['hazard']), 0, 200),
                'source' => mb_substr((string) ($r['source'] ?? ''), 0, 200), 'damage' => mb_substr((string) ($r['damage'] ?? ''), 0, 300),
                'probability' => self::scale($r['probability'] ?? null, count($p)), 'severity' => self::scale($r['severity'] ?? null, count($s)),
                'controls' => mb_substr((string) ($r['controls'] ?? ''), 0, 500), 'epi' => mb_substr((string) ($r['epi'] ?? ''), 0, 300),
            ];
        }

        return self::save($run, ['risks' => $risks, 'observations' => mb_substr((string) ($data['observations'] ?? ''), 0, 1000),
            'probability_labels' => $p, 'severity_labels' => $s]);
    }

    /** Põe no inventário os riscos escolhidos da análise da foto (a nota sai pela matriz da empresa). */
    public static function addRisks(Viewer $viewer, string $tenantId, string $companyId, ?string $sectorId, array $items): array
    {
        $company = self::company($tenantId, $companyId);
        if ($sectorId && ! DB::table('sst_sectors')->where('company_id', $company->id)->where('id', $sectorId)->exists()) {
            throw new DataException('Setor não encontrado.', 404, 'not_found');
        }
        $store = Store::as($viewer);
        $ids = [];
        foreach (array_slice($items, 0, 30) as $r) {
            if (! in_array($r['hazard_type'] ?? '', ['fisico', 'quimico', 'biologico', 'ergonomico', 'acidente'], true) || trim((string) ($r['hazard'] ?? '')) === '') {
                continue;
            }
            $ids[] = $store->insert('sst_risks', ['tenant_id' => $tenantId, 'company_id' => $company->id, 'sector_id' => $sectorId ?: null,
                'hazard_type' => $r['hazard_type'], 'hazard' => mb_substr(trim($r['hazard']), 0, 200),
                'source' => mb_substr((string) ($r['source'] ?? ''), 0, 200) ?: null, 'damage' => mb_substr((string) ($r['damage'] ?? ''), 0, 300) ?: null,
                'assessment' => 'qualitativa', 'probability' => ($r['probability'] ?? null) ?: null, 'severity' => ($r['severity'] ?? null) ?: null,
                'controls' => mb_substr((string) ($r['controls'] ?? ''), 0, 500) ?: null, 'epi' => mb_substr((string) ($r['epi'] ?? ''), 0, 300) ?: null,
                'assessed_at' => now()->toDateString(), 'is_active' => true])['id'];
        }

        return ['added' => count($ids), 'ids' => $ids];
    }

    /** Lê a foto do atestado (da tela ou do pedido do portal) e devolve os campos para o afastamento. */
    public static function readAtestado(Viewer $viewer, string $tenantId, ?string $image, ?string $requestId): array
    {
        $companyId = null;
        if ($requestId) {
            $r = DB::table('sst_portal_requests')->where('tenant_id', $tenantId)->where('id', $requestId)->where('kind', 'atestado')->first();
            $path = $r ? MediaStorage::localPath($r->file_url) : null;
            if (! $path || ! str_starts_with($path, 'sst-docs/'.$tenantId.'/')) {
                throw new DataException('Arquivo do atestado não encontrado.', 404, 'not_found');
            }
            $mime = MediaStorage::disk()->mimeType($path) ?: '';
            $img = ['mime' => $mime, 'data' => base64_encode((string) MediaStorage::disk()->get($path))];
            if (! in_array($mime, [...self::IMAGE_TYPES, 'application/pdf'], true)) {
                throw new DataException('O arquivo do pedido não é uma imagem nem PDF.', 422, 'invalid_value');
            }
            $companyId = $r->company_id;
        } else {
            $img = self::image((string) $image);
        }
        $user = 'Leia este atestado médico brasileiro. Responda só com JSON: {"cid":"código CID-10 se houver, ex. M54.5","days":3,"starts_on":"AAAA-MM-DD",'
            .'"issued_on":"AAAA-MM-DD","doctor":"nome do médico","crm":"CRM e UF","legible":true,"notes":"o que não deu para ler"}. Não invente: deixe vazio o que não estiver escrito.';
        [$data, $run] = self::ask($tenantId, 'atestado', 'Leitura de atestado', $companyId, ['request_id' => $requestId], $user, $viewer, 600, [$img]);
        $cid = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) ($data['cid'] ?? '')));
        $date = fn ($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) ? $v : null;

        return self::save($run, [
            'cid' => preg_match('/^[A-Z]\d{2,3}$/', $cid) ? $cid : null,
            'days' => ($d = (int) ($data['days'] ?? 0)) > 0 && $d <= 365 ? $d : null,
            'starts_on' => $date($data['starts_on'] ?? null), 'issued_on' => $date($data['issued_on'] ?? null),
            'doctor' => mb_substr((string) ($data['doctor'] ?? ''), 0, 160) ?: null, 'crm' => mb_substr((string) ($data['crm'] ?? ''), 0, 30) ?: null,
            'legible' => (bool) ($data['legible'] ?? true), 'notes' => mb_substr((string) ($data['notes'] ?? ''), 0, 500),
        ]);
    }

    /**
     * Lê a foto ou o PDF do laudo de um exame (laboratório, audiometria, acuidade, espirometria) e devolve
     * resultado, medidas no formato da consulta e observações. O médico confere antes de salvar.
     */
    public static function readExam(Viewer $viewer, string $tenantId, string $image, string $examName, ?string $type): array
    {
        $img = self::image($image);
        $shape = match ($type) {
            'audiometria' => '"measurements":{"type":"audiometria","right":{"250":20,"500":15,"1000":15,"2000":20,"3000":25,"4000":30,"6000":25,"8000":20},"left":{...}} (limiares em dB NA por via aérea, só as frequências que aparecem)',
            'acuidade' => '"measurements":{"type":"acuidade","od":"20/20","oe":"20/25","corrected":false,"color":"normal"}',
            'espirometria' => '"measurements":{"type":"espirometria","cvf":4.1,"vef1":3.3,"ratio":80,"cvf_pct":95,"vef1_pct":92}',
            default => '"measurements":null',
        };
        $user = 'Leia este laudo do exame "'.mb_substr($examName, 0, 120).'" de um exame ocupacional brasileiro. Responda só com JSON: '
            .'{"result":"normal ou alterado conforme o próprio laudo e as referências impressas nele","findings":"valores fora da referência e conclusão do laudo, em uma ou duas frases",'
            .$shape.',"performed_on":"AAAA-MM-DD","legible":true}. Não invente: deixe vazio o que não estiver escrito.';
        [$data, $run] = self::ask($tenantId, 'exam', 'Leitura de laudo · '.$examName, null, ['exam' => $examName], $user, $viewer, 800, [$img]);
        $m = null;
        if ($type && is_array($data['measurements'] ?? null)) {
            try {
                $m = SstClinic::measurements(['type' => $type] + $data['measurements']);
            } catch (DataException) {
                $m = null;
            }
        }
        $result = in_array($data['result'] ?? null, ['normal', 'alterado'], true) ? $data['result'] : null;
        if ($m && $m['type'] === 'audiometria') {
            $result = SstClinic::audiometryResult($m) ?? $result;
        }
        $day = $data['performed_on'] ?? null;

        return self::save($run, [
            'result' => $result, 'measurements' => $m, 'notes' => mb_substr((string) ($data['findings'] ?? ''), 0, 500),
            'performed_on' => is_string($day) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $day) && strtotime($day) ? $day : null,
            'legible' => (bool) ($data['legible'] ?? true),
        ]);
    }

    /** Resumo executivo para a empresa cliente a partir dos indicadores (só números, sem nomes). */
    public static function summary(Viewer $viewer, string $tenantId, ?string $companyId, int $months): array
    {
        $company = $companyId ? self::company($tenantId, $companyId) : null;
        $ind = SstIndicators::indicators($tenantId, $company?->id, $months);
        $pop = SstIndicators::population($tenantId, $company?->id, $months);
        unset($ind['monthly']);
        $user = 'Indicadores de SST '.($company ? "da empresa {$company->name}" : 'de todas as empresas atendidas')." de {$ind['from']} a {$ind['to']}:\n"
            .json_encode(['indicadores' => $ind, 'populacao' => ['cid_capitulos' => $pop['cid_chapters'], 'exames_alterados' => $pop['altered'], 'aso' => $pop['asos']]], JSON_UNESCAPED_UNICODE)
            ."\n\nEscreva um resumo para a diretoria: situação geral, pontos de atenção (exames vencidos, treinamentos, absenteísmo, acidentes, "
            .'grupos de doença que mais afastam) e as 3 a 5 ações prioritárias. Responda só com JSON: {"headline":"uma frase","text":"resumo em parágrafos","actions":["ação 1"]}';
        [$data, $run] = self::ask($tenantId, 'summary', 'Resumo '.($company ? $company->name : 'geral'), $company?->id, ['months' => $months], $user, $viewer, 1800);

        return self::save($run, ['headline' => mb_substr((string) ($data['headline'] ?? ''), 0, 300), 'text' => mb_substr((string) ($data['text'] ?? ''), 0, 6000),
            'actions' => array_values(array_map(fn ($a) => mb_substr((string) $a, 0, 300), array_filter((array) ($data['actions'] ?? []), 'is_string')))]);
    }

    /**
     * A IA do SST está liberada para a empresa? Desliga no sistema todo (Super admin › Configurações),
     * por empresa (Super admin › Empresas › Funcionalidades) ou no plano. Sem nada marcado, fica ligada.
     * @return string|null motivo do bloqueio ('system', 'company', 'plan') ou null quando liberada
     */
    public static function blockedBy(string $tenantId): ?string
    {
        if (! Settings::get('sst_ai_enabled')) {
            return 'system';
        }
        $override = DB::table('tenant_feature_overrides')->where('tenant_id', $tenantId)->where('feature_key', 'sst_ai')->value('enabled');
        if ($override !== null) {
            return $override ? null : 'company';
        }

        return (SstPlan::features($tenantId)['modules']['sst_ai'] ?? true) ? null : 'plan';
    }

    /**
     * De onde vem a IA do SST: a mesma chave que a empresa cadastrou em Chatbot › Provedores de IA.
     * Devolve só nomes de provedor e modelo (nunca a chave), na ordem em que serão tentados.
     */
    public static function status(string $tenantId): array
    {
        $names = ['openai' => 'OpenAI', 'google' => 'Google Gemini', 'anthropic' => 'Anthropic Claude', 'xai' => 'xAI Grok',
            'deepseek' => 'DeepSeek', 'mistral' => 'Mistral', 'cohere' => 'Cohere', 'groq' => 'Groq'];
        $chain = array_map(fn ($c) => ['provider' => $c['provider'], 'name' => $names[$c['provider']] ?? $c['provider'],
            'model' => $c['model'] ?: AiProviders::DEFAULT_MODELS[$c['provider']]], app(AiProviders::class)->chain($tenantId));
        $vision = array_values(array_filter($chain, fn ($c) => in_array($c['provider'], AiProviders::VISION_PROVIDERS, true)));

        $blocked = self::blockedBy($tenantId);

        return ['enabled' => $blocked === null, 'blocked_by' => $blocked, 'configured' => $chain !== [], 'text' => $chain[0] ?? null, 'vision' => $vision[0] ?? null, 'providers' => $chain];
    }

    public static function history(string $tenantId, ?string $kind): array
    {
        return DB::table('sst_ai_runs as r')->leftJoin('sst_companies as c', 'c.id', '=', 'r.company_id')->leftJoin('profiles as p', 'p.id', '=', 'r.created_by')
            ->where('r.tenant_id', $tenantId)->when($kind, fn ($q) => $q->where('r.kind', $kind))
            ->orderByDesc('r.created_at')->limit(50)
            ->get(['r.id', 'r.kind', 'r.title', 'r.company_id', 'c.name as company', 'r.output', 'r.provider', 'r.model', 'p.full_name as author', 'r.created_at'])
            ->map(function ($r) {
                $r->output = json_decode($r->output, true);

                return $r;
            })->all();
    }

    // ------------------------------------------------------------------ apoio

    /** Chama a IA e devolve [JSON decodificado, registro pendente]. */
    private static function ask(string $tenantId, string $kind, string $title, ?string $companyId, array $input, string $user, Viewer $viewer, int $maxTokens = 1500, array $images = []): array
    {
        if (self::blockedBy($tenantId) !== null) {
            throw new DataException('A IA da Segurança do Trabalho está desligada para esta empresa.', 403, 'ai_disabled');
        }
        $ai = app(AiProviders::class);
        $chain = $ai->chain($tenantId);
        try {
            $res = $images ? $ai->vision($chain, self::BASE, $user, $images, $maxTokens) : $ai->withFallback($chain, self::BASE, $user, $maxTokens, 0.2);
        } catch (RuntimeException $e) {
            throw new DataException(str_starts_with($e->getMessage(), 'Nenhum provedor') || str_starts_with($e->getMessage(), 'Para ler imagens')
                ? $e->getMessage() : 'A IA não respondeu agora. Tente de novo em instantes.', 422, 'ai_unavailable');
        }
        $data = self::json($res['text']);
        if ($data === null) {
            throw new DataException('A IA respondeu fora do formato esperado. Tente de novo.', 422, 'ai_invalid');
        }

        return [$data, ['tenant_id' => $tenantId, 'company_id' => $companyId, 'kind' => $kind, 'title' => mb_substr($title, 0, 200),
            'input' => json_encode(array_filter($input, fn ($v) => $v !== null), JSON_UNESCAPED_UNICODE), 'provider' => $res['provider'], 'model' => $res['model'], 'created_by' => $viewer->id]];
    }

    private static function save(array $run, array $output): array
    {
        $id = Schema::newId();
        DB::table('sst_ai_runs')->insert($run + ['id' => $id, 'output' => json_encode($output, JSON_UNESCAPED_UNICODE), 'created_at' => now()]);

        return ['id' => $id, 'result' => $output, 'provider' => $run['provider'], 'model' => $run['model']];
    }

    /** Primeiro objeto JSON do texto (a IA às vezes cerca com ```json). */
    public static function json(string $text): ?array
    {
        $a = strpos($text, '{');
        $b = strrpos($text, '}');
        if ($a === false || $b === false || $b < $a) {
            return null;
        }
        $v = json_decode(substr($text, $a, $b - $a + 1), true);

        return is_array($v) ? $v : null;
    }

    /** "data:image/jpeg;base64,..." → ['mime', 'data'] validado. */
    private static function image(string $dataUrl): array
    {
        if (! preg_match('#^data:([a-z/+-]+);base64,([A-Za-z0-9+/=\s]+)$#', $dataUrl, $m) || ! in_array($m[1], [...self::IMAGE_TYPES, 'application/pdf'], true)) {
            throw new DataException('Envie uma foto em JPG, PNG ou WEBP (ou o PDF do atestado).', 422, 'invalid_value');
        }
        $bin = base64_decode(preg_replace('/\s+/', '', $m[2]), true);
        if ($bin === false || strlen($bin) === 0 || strlen($bin) > self::MAX_IMAGE) {
            throw new DataException('Arquivo vazio ou maior que 6 MB.', 422, 'invalid_value');
        }
        if ($m[1] !== 'application/pdf' && @getimagesizefromstring($bin) === false) {
            throw new DataException('A imagem não pôde ser lida.', 422, 'invalid_value');
        }

        return ['mime' => $m[1], 'data' => base64_encode($bin)];
    }

    private static function scale(mixed $v, int $max): ?int
    {
        $v = (int) $v;

        return $max > 0 && $v >= 1 && $v <= $max ? $v : null;
    }

    private static function company(string $tenantId, string $companyId): object
    {
        $c = DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $companyId)->first();
        if (! $c) {
            throw new DataException('Empresa não encontrada.', 404, 'not_found');
        }

        return $c;
    }
}
