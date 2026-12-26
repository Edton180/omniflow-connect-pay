<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use App\Data\Schema;
use App\Services\Events\EventBus;
use App\Services\Finance\FinanceReportService;
use App\Support\MediaStorage;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Throwable;
use ZipArchive;

/**
 * Espaço do contador. Pacote do mês (ZIP com os XMLs das notas autorizadas e canceladas, a lista das
 * notas em planilha, as inutilizações e o resumo do resultado) e links só de leitura para o contador
 * baixar sem entrar no sistema.
 */
class AccountantService
{
    public function __construct(private readonly FinanceReportService $reports) {}

    // ------------------------------------------------------------ links

    public function links(string $tenantId): array
    {
        return DB::table('accountant_links')->where('tenant_id', $tenantId)->orderByDesc('created_at')->get()
            ->map(fn ($l) => ['id' => $l->id, 'name' => $l->name, 'email' => $l->email, 'expires_at' => $l->expires_at, 'revoked_at' => $l->revoked_at,
                'last_used_at' => $l->last_used_at, 'downloads' => (int) $l->downloads, 'created_at' => $l->created_at,
                'active' => ! $l->revoked_at && (! $l->expires_at || $l->expires_at > now()->utc())])->all();
    }

    /** Cria o link. O endereço completo só volta aqui: depois fica guardado só o hash. */
    public function createLink(string $tenantId, ?string $userId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 120);
        if ($name === '') {
            throw new InvalidArgumentException('Informe o nome do contador ou do escritório.');
        }
        $email = trim((string) ($in['email'] ?? ''));
        if ($email !== '' && ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new InvalidArgumentException('E-mail inválido.');
        }
        $days = max(1, min(365, (int) ($in['days'] ?? 90)));
        $token = Str::random(48);
        $id = Schema::newId();
        DB::table('accountant_links')->insert(['id' => $id, 'tenant_id' => $tenantId, 'name' => $name, 'email' => $email ?: null,
            'token_hash' => hash('sha256', $token), 'expires_at' => now()->utc()->addDays($days), 'created_by' => $userId,
            'created_at' => now()->utc(), 'updated_at' => now()->utc()]);

        return collect($this->links($tenantId))->firstWhere('id', $id) + ['url' => rtrim((string) config('app.url'), '/').'/contador/'.$token];
    }

    public function revokeLink(string $tenantId, string $id): bool
    {
        return (bool) DB::table('accountant_links')->where('tenant_id', $tenantId)->where('id', $id)->whereNull('revoked_at')
            ->update(['revoked_at' => now()->utc(), 'updated_at' => now()->utc()]);
    }

    /** Empresa do link, se ele vale (não revogado nem vencido). */
    public function tenantOf(string $token): object
    {
        $l = DB::table('accountant_links')->where('token_hash', hash('sha256', $token))->first();
        if (! $l || $l->revoked_at || ($l->expires_at && $l->expires_at <= now()->utc())) {
            throw new InvalidArgumentException('Este link não vale mais. Peça um novo à empresa.');
        }

        return $l;
    }

    /** Página pública: nome da empresa e os últimos 12 meses com quantas notas cada um tem. */
    public function publicSummary(string $token): array
    {
        $l = $this->tenantOf($token);
        DB::table('accountant_links')->where('id', $l->id)->update(['last_used_at' => now()->utc()]);
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $months = [];
        for ($i = 0; $i < 12; $i++) {
            $m = CarbonImmutable::now($tz)->startOfMonth()->subMonths($i)->format('Y-m');
            $months[] = ['month' => $m, 'notes' => count($this->documents($l->tenant_id, $m))];
        }

        return ['company' => DB::table('tenants')->where('id', $l->tenant_id)->value('name'), 'accountant' => $l->name,
            'expires_at' => $l->expires_at, 'months' => $months];
    }

    public function publicPackage(string $token, string $month): string
    {
        $l = $this->tenantOf($token);
        $path = $this->package($l->tenant_id, $month);
        DB::table('accountant_links')->where('id', $l->id)->update(['last_used_at' => now()->utc(), 'downloads' => DB::raw('downloads + 1')]);

        return $path;
    }

    // ------------------------------------------------------------ pacote

    /** Monta o ZIP do mês (AAAA-MM) num arquivo temporário e devolve o caminho. */
    public function package(string $tenantId, string $month): string
    {
        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
            throw new InvalidArgumentException('Mês inválido.');
        }
        $docs = $this->documents($tenantId, $month);
        $file = tempnam(sys_get_temp_dir(), 'contador');
        $zip = new ZipArchive;
        if ($zip->open($file, ZipArchive::OVERWRITE) !== true) {
            throw new InvalidArgumentException('Não foi possível montar o pacote.');
        }
        $missing = [];
        $rows = [['Origem', 'Modelo', 'Número', 'Série', 'Chave', 'Data', 'Situação', 'Natureza', 'Destinatário', 'Valor']];
        foreach ($docs as $d) {
            $rows[] = [$d['origem'], mb_strtoupper($d['modelo']), $d['numero'], $d['serie'], $d['chave'], $d['data'], $d['situacao'], $d['natureza'], $d['destinatario'], number_format($d['valor'], 2, ',', '')];
            $base = $d['modelo'].'/'.($d['situacao'] === 'cancelado' ? 'canceladas/' : 'autorizadas/').($d['chave'] ?: $d['modelo'].'-'.$d['numero']);
            foreach (['xml_url' => '.xml', 'cancelamento_xml_url' => '-cancelamento.xml'] as $k => $suffix) {
                if (! empty($d[$k])) {
                    $xml = $this->fetch((string) $d[$k]);
                    $xml !== null ? $zip->addFromString($base.$suffix, $xml) : $missing[] = [$d['chave'] ?: $d['numero'], $d[$k]];
                }
            }
        }
        $zip->addFromString('notas.csv', $this->csv($rows));
        $off = DB::table('fiscal_disablements')->where('tenant_id', $tenantId)->where('created_at', '>=', $this->range($month)[0])->where('created_at', '<', $this->range($month)[1])->get();
        if ($off->count()) {
            $zip->addFromString('inutilizacoes.csv', $this->csv(array_merge([['Modelo', 'Série', 'Do número', 'Até o número', 'Situação', 'Justificativa']],
                $off->map(fn ($o) => [mb_strtoupper((string) $o->modelo), $o->serie, $o->numero_inicial, $o->numero_final, $o->status, $o->justificativa])->all())));
        }
        $dre = $this->reports->dre($tenantId, $month.'-01', CarbonImmutable::parse($month.'-01')->endOfMonth()->toDateString())['total'] ?? [];
        $zip->addFromString('resumo.csv', $this->csv(array_merge([['Item', 'Valor']], array_map(fn ($k, $label) => [$label, number_format((float) ($dre[$k] ?? 0), 2, ',', '')],
            array_keys(self::DRE), self::DRE), [['Notas no pacote', (string) count($docs)]])));
        if ($missing) {
            $zip->addFromString('xml-nao-baixados.csv', $this->csv(array_merge([['Nota', 'Endereço do XML no provedor']], $missing)));
        }
        $zip->close();

        return $file;
    }

    private const DRE = ['gross' => 'Vendas brutas', 'discounts' => 'Descontos', 'returns' => 'Devoluções', 'net' => 'Receita líquida',
        'cogs' => 'Custo das mercadorias', 'card_fees' => 'Taxas de cartão', 'other_income' => 'Outras receitas', 'result' => 'Resultado'];

    /** Notas autorizadas e canceladas do mês: vendas do PDV e notas avulsas. */
    private function documents(string $tenantId, string $month): array
    {
        [$from, $to] = $this->range($month);
        $out = [];
        $sales = DB::table('service_orders as o')->leftJoin('contacts as c', 'c.id', '=', 'o.contact_id')->where('o.tenant_id', $tenantId)
            ->whereNotNull('o.fiscal_data')->where('o.created_at', '>=', $from)->where('o.created_at', '<', $to)
            ->get(['o.order_number', 'o.created_at', 'o.total_value', 'o.fiscal_data', 'c.name as contact']);
        foreach ($sales as $s) {
            $f = json_decode((string) $s->fiscal_data, true) ?: [];
            if (in_array($f['status'] ?? '', ['autorizado', 'cancelado'], true)) {
                $out[] = $this->doc('Venda '.$s->order_number, $f, $s->created_at, 'Venda', $s->contact ?? ($f['destinatario']['nome'] ?? ''), (float) $s->total_value);
            }
        }
        $notes = DB::table('fiscal_notes as n')->join('fiscal_operations as op', 'op.id', '=', 'n.operation_id')->where('n.tenant_id', $tenantId)
            ->whereIn('n.status', ['issued', 'cancelled'])->where('n.created_at', '>=', $from)->where('n.created_at', '<', $to)
            ->get(['n.number', 'n.created_at', 'n.total', 'n.fiscal_data', 'n.recipient', 'op.name as operation']);
        foreach ($notes as $n) {
            $f = json_decode((string) $n->fiscal_data, true) ?: [];
            $out[] = $this->doc('Nota avulsa '.$n->number, $f, $n->created_at, $n->operation, (string) (json_decode((string) $n->recipient, true)['nome'] ?? ''), (float) $n->total);
        }

        return $out;
    }

    private function doc(string $origin, array $f, $date, string $nature, string $to, float $value): array
    {
        return ['origem' => $origin, 'modelo' => (string) ($f['modelo'] ?? 'nfce'), 'numero' => (string) ($f['numero'] ?? ''), 'serie' => (string) ($f['serie'] ?? ''),
            'chave' => (string) ($f['chave'] ?? ''), 'data' => CarbonImmutable::parse($date)->format('d/m/Y'), 'situacao' => (string) $f['status'],
            'natureza' => $nature, 'destinatario' => $to, 'valor' => $value, 'xml_url' => $f['xml_url'] ?? null, 'cancelamento_xml_url' => $f['cancelamento_xml_url'] ?? null];
    }

    /** Início e fim do mês no fuso da empresa, em UTC como está no banco. */
    private function range(string $month): array
    {
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $start = CarbonImmutable::parse($month.'-01', $tz)->startOfMonth();

        return [$start->utc(), $start->addMonth()->utc()];
    }

    /** XML guardado aqui ou no provedor. Falhou, volta null e o pacote lista o endereço. */
    private function fetch(string $url): ?string
    {
        try {
            if ($path = MediaStorage::localPath($url)) {
                return MediaStorage::disk()->get($path);
            }
            if (! preg_match('#^https://#i', $url) || ! EventBus::allowedUrl($url)) {
                return null;
            }
            $res = Http::timeout(15)->get($url);

            return $res->successful() && str_contains($res->body(), '<') ? $res->body() : null;
        } catch (Throwable) {
            return null;
        }
    }

    private function csv(array $rows): string
    {
        $h = fopen('php://temp', 'r+');
        fwrite($h, "\xEF\xBB\xBF");
        foreach ($rows as $r) {
            fputcsv($h, $r, ';', '"', '');
        }
        rewind($h);

        return (string) stream_get_contents($h);
    }
}
