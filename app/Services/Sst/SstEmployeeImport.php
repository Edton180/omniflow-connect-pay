<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Support\MediaStorage;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;
use ZipArchive;

/**
 * Pasta de importação de funcionários: o arquivo vem da tela ou do ERP/folha pela API (CSV, XLSX, XML de admissão
 * do eSocial S-2200/S-2300 ou lista em JSON). Cada linha é conferida; CPF já cadastrado na empresa é atualizado,
 * o resto é criado; unidades, setores, cargos e GHE que faltam são criados pelo nome. Desligamento informado
 * (data ou situação) passa o funcionário para desligado. Cada arquivo fica no histórico com os erros por linha.
 */
class SstEmployeeImport
{
    public const MAX_ROWS = 5000;

    public const MAX_BYTES = 10 * 1024 * 1024;

    /** Cabeçalho (sem acento, minúsculo) → campo. */
    private const HEADERS = [
        'nome' => 'name', 'nome completo' => 'name', 'funcionario' => 'name', 'cpf' => 'cpf', 'matricula' => 'registration',
        'nascimento' => 'birth_date', 'data de nascimento' => 'birth_date', 'sexo' => 'gender', 'admissao' => 'admission_date',
        'data de admissao' => 'admission_date', 'desligamento' => 'dismissal_date', 'data de desligamento' => 'dismissal_date', 'demissao' => 'dismissal_date',
        'situacao' => 'status', 'unidade' => 'unit', 'setor' => 'sector', 'cargo' => 'role', 'funcao' => 'role', 'cbo' => 'cbo', 'ghe' => 'ghe',
        'telefone' => 'phone', 'whatsapp' => 'phone', 'celular' => 'phone', 'email' => 'email', 'e-mail' => 'email', 'categoria esocial' => 'esocial_category',
    ];

    private const FIELDS = ['name', 'cpf', 'registration', 'birth_date', 'gender', 'admission_date', 'dismissal_date', 'status', 'unit', 'sector', 'role', 'cbo', 'ghe', 'phone', 'email', 'esocial_category'];

    // ------------------------------------------------------------------ leitura

    /** Lê o arquivo e devolve [formato, linhas como campo => valor]. */
    public static function parse(string $contents, string $fileName): array
    {
        if (strlen($contents) > self::MAX_BYTES) {
            throw new DataException('Arquivo maior que 10 MB.', 413, 'too_large');
        }
        $ext = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
        $head = ltrim(substr($contents, 0, 200));
        if (str_starts_with($contents, "PK\x03\x04")) {
            return ['xlsx', self::fromTable(self::xlsx($contents))];
        }
        if ($ext === 'xml' || str_starts_with($head, '<')) {
            return ['xml', self::xml($contents)];
        }
        if ($ext === 'json' || str_starts_with($head, '[') || str_starts_with($head, '{')) {
            $data = json_decode($contents, true);
            $list = is_array($data) ? ($data['funcionarios'] ?? $data['employees'] ?? $data) : null;
            if (! is_array($list) || ! array_is_list($list)) {
                throw new DataException('JSON inválido: mande uma lista de funcionários.', 422, 'invalid_file');
            }

            return ['json', array_map(fn ($r) => self::normalizeKeys(is_array($r) ? $r : []), $list)];
        }

        return ['csv', self::fromTable(self::csv($contents))];
    }

    private static function norm(mixed $s): string
    {
        return mb_strtolower(trim(Str::ascii((string) $s)));
    }

    /** Aceita tanto os nomes da planilha (Nome, Admissão) quanto os do sistema (name, admission_date). */
    private static function normalizeKeys(array $r): array
    {
        $out = [];
        foreach ($r as $k => $v) {
            $field = in_array($k, self::FIELDS, true) ? $k : (self::HEADERS[self::norm($k)] ?? null);
            if ($field && ! is_array($v)) {
                $out[$field] = $v;
            }
        }

        return $out;
    }

    private static function fromTable(array $rows): array
    {
        $head = array_map(fn ($h) => self::HEADERS[self::norm($h)] ?? null, $rows[0] ?? []);
        if (! in_array('name', $head, true) || ! in_array('cpf', $head, true)) {
            throw new DataException('A planilha precisa das colunas Nome e CPF na primeira linha.', 422, 'invalid_file');
        }
        $out = [];
        foreach (array_slice($rows, 1) as $r) {
            if (! array_filter($r, fn ($v) => trim((string) $v) !== '')) {
                continue;
            }
            $row = [];
            foreach ($head as $i => $field) {
                if ($field) {
                    $row[$field] = $r[$i] ?? null;
                }
            }
            $out[] = $row;
        }

        return $out;
    }

    private static function csv(string $text): array
    {
        $text = preg_replace('/^\xEF\xBB\xBF/', '', $text);
        if (! mb_check_encoding($text, 'UTF-8')) {
            $text = mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        }
        $first = strtok($text, "\n") ?: '';
        $sep = substr_count($first, ';') >= substr_count($first, ',') ? ';' : ',';
        $fh = fopen('php://memory', 'r+');
        fwrite($fh, $text);
        rewind($fh);
        $rows = [];
        while (($r = fgetcsv($fh, 0, $sep, '"', '')) !== false) {
            $rows[] = $r;
            if (count($rows) > self::MAX_ROWS + 1) {
                break;
            }
        }
        fclose($fh);

        return $rows;
    }

    /** Primeira aba de um .xlsx (zip com XML), sem biblioteca externa. */
    private static function xlsx(string $bin): array
    {
        $tmp = tempnam(sys_get_temp_dir(), 'sstx');
        file_put_contents($tmp, $bin);
        $zip = new ZipArchive;
        try {
            if ($zip->open($tmp) !== true) {
                throw new DataException('Planilha .xlsx inválida.', 422, 'invalid_file');
            }
            $strings = [];
            if (($xml = $zip->getFromName('xl/sharedStrings.xml')) !== false) {
                $sx = self::loadXml($xml);
                foreach ($sx->si as $si) {
                    $strings[] = isset($si->t) ? (string) $si->t : implode('', array_map('strval', iterator_to_array($si->xpath('.//*[local-name()="t"]'), false)));
                }
            }
            $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
            if ($sheet === false) {
                throw new DataException('Planilha .xlsx sem a primeira aba.', 422, 'invalid_file');
            }
            $rows = [];
            foreach (self::loadXml($sheet)->sheetData->row as $row) {
                $r = [];
                foreach ($row->c as $c) {
                    preg_match('/^([A-Z]+)/', (string) $c['r'], $m);
                    $col = 0;
                    foreach (str_split($m[1] ?? 'A') as $ch) {
                        $col = $col * 26 + ord($ch) - 64;
                    }
                    $t = (string) $c['t'];
                    $v = $t === 's' ? ($strings[(int) $c->v] ?? '') : ($t === 'inlineStr' ? (string) $c->is->t : (string) $c->v);
                    $r[$col - 1] = $v;
                }
                $rows[] = $r ? array_replace(array_fill(0, max(array_keys($r)) + 1, null), $r) : [];
                if (count($rows) > self::MAX_ROWS + 1) {
                    break;
                }
            }

            return $rows;
        } finally {
            $zip->close();
            @unlink($tmp);
        }
    }

    private static function loadXml(string $xml): \SimpleXMLElement
    {
        $x = simplexml_load_string($xml, \SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
        if ($x === false) {
            throw new DataException('Arquivo XML inválido.', 422, 'invalid_file');
        }

        return $x;
    }

    /** Eventos S-2200 (admissão) e S-2300 (trabalhador sem vínculo), um ou vários no arquivo. */
    private static function xml(string $xml): array
    {
        $doc = new \DOMDocument;
        if (! @$doc->loadXML($xml, LIBXML_NONET)) {
            throw new DataException('Arquivo XML inválido.', 422, 'invalid_file');
        }
        $out = [];
        foreach (['evtAdmissao', 'evtTSVInicio'] as $evt) {
            foreach ($doc->getElementsByTagNameNS('*', $evt) as $ev) {
                $tag = function (string ...$names) use ($ev) {
                    foreach ($names as $n) {
                        $v = trim((string) ($ev->getElementsByTagNameNS('*', $n)->item(0)?->textContent ?? ''));
                        if ($v !== '') {
                            return $v;
                        }
                    }

                    return null;
                };
                $out[] = ['name' => $tag('nmTrab'), 'cpf' => $tag('cpfTrab'), 'gender' => $tag('sexo'), 'birth_date' => $tag('dtNascto'), 'registration' => $tag('matricula'),
                    'esocial_category' => $tag('codCateg'), 'admission_date' => $tag('dtAdm', 'dtInicio'), 'role' => $tag('nmCargo', 'nmFuncao'), 'cbo' => $tag('CBOCargo', 'CBOFuncao'),
                    'phone' => $tag('fonePrinc'), 'email' => $tag('emailPrinc')];
            }
        }
        if (! $out) {
            throw new DataException('Nenhuma admissão (S-2200) ou início de trabalhador sem vínculo (S-2300) no XML.', 422, 'invalid_file');
        }

        return $out;
    }

    // ------------------------------------------------------------------ gravação

    /**
     * Importa as linhas para a empresa atendida e registra o arquivo no histórico.
     *
     * @param  array{source:string, file_name:string, format:string, contents?:string|null, user_id?:string|null, token_id?:string|null}  $meta
     */
    public static function run(string $tenantId, string $companyId, array $rows, array $meta): array
    {
        $company = DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $companyId)->first(['id']) ?? throw new DataException('Empresa atendida não encontrada.', 404, 'not_found');
        if (count($rows) > self::MAX_ROWS) {
            throw new DataException('No máximo '.self::MAX_ROWS.' funcionários por arquivo.', 422, 'too_many');
        }
        if (! $rows) {
            throw new DataException('O arquivo não tem funcionários.', 422, 'empty');
        }
        $errors = [];
        $valid = [];
        $seen = [];
        foreach (array_values($rows) as $i => $r) {
            $line = $meta['format'] === 'csv' || $meta['format'] === 'xlsx' ? $i + 2 : $i + 1;
            $d = self::clean($r);
            $err = ! $d['name'] ? 'Sem nome' : (! SstRules::validCpf($d['cpf']) ? 'CPF inválido' : (isset($seen[$d['cpf']]) ? 'CPF repetido no arquivo' : null));
            foreach (['birth_date', 'admission_date', 'dismissal_date'] as $k) {
                if ($err === null && ($r[$k] ?? null) !== null && trim((string) $r[$k]) !== '' && $d[$k] === null) {
                    $err = 'Data inválida em '.['birth_date' => 'nascimento', 'admission_date' => 'admissão', 'dismissal_date' => 'desligamento'][$k];
                }
            }
            if ($err) {
                $errors[] = ['line' => $line, 'name' => mb_substr((string) ($r['name'] ?? ''), 0, 80), 'error' => $err];

                continue;
            }
            $seen[$d['cpf']] = true;
            $valid[] = ['line' => $line, 'data' => $d];
        }

        $store = Store::system();
        $ids = [];
        foreach (['unit' => 'sst_units', 'sector' => 'sst_sectors', 'role' => 'sst_roles', 'ghe' => 'sst_ghes'] as $field => $table) {
            $ids[$field] = DB::table($table)->where('company_id', $company->id)->pluck('id', 'name')->mapWithKeys(fn ($id, $n) => [self::norm($n) => $id])->all();
        }
        $ensure = function (string $field, ?string $name, array $extra = []) use (&$ids, $store, $tenantId, $company) {
            if (! $name) {
                return null;
            }
            $key = self::norm($name);
            $table = ['unit' => 'sst_units', 'sector' => 'sst_sectors', 'role' => 'sst_roles', 'ghe' => 'sst_ghes'][$field];

            return $ids[$field][$key] ??= $store->insert($table, ['tenant_id' => $tenantId, 'company_id' => $company->id, 'name' => mb_substr($name, 0, 150)] + $extra)['id'];
        };
        $existing = DB::table('sst_employees')->where('company_id', $company->id)->pluck('id', 'cpf')->all();
        $created = 0;
        $updated = 0;
        foreach ($valid as $v) {
            $d = $v['data'];
            try {
                $row = ['name' => $d['name'], 'cpf' => $d['cpf']];
                foreach (['registration', 'birth_date', 'gender', 'admission_date', 'dismissal_date', 'phone', 'email', 'esocial_category'] as $k) {
                    if ($d[$k] !== null) {
                        $row[$k] = $d[$k];
                    }
                }
                if ($d['dismissal_date'] || $d['status'] === 'dismissed') {
                    $row['status'] = 'dismissed';
                } elseif ($d['status']) {
                    $row['status'] = $d['status'];
                }
                foreach (['unit' => 'unit_id', 'sector' => 'sector_id', 'ghe' => 'ghe_id'] as $f => $col) {
                    if ($d[$f]) {
                        $row[$col] = $ensure($f, $d[$f]);
                    }
                }
                if ($d['role']) {
                    $row['role_id'] = $ensure('role', $d['role'], strlen((string) $d['cbo']) === 6 ? ['cbo' => $d['cbo']] : []);
                }
                if (isset($existing[$d['cpf']])) {
                    $store->update('sst_employees', $existing[$d['cpf']], $row);
                    $updated++;
                } else {
                    $existing[$d['cpf']] = $store->insert('sst_employees', $row + ['tenant_id' => $tenantId, 'company_id' => $company->id, 'status' => $row['status'] ?? 'active'])['id'];
                    $created++;
                }
            } catch (Throwable $e) {
                $errors[] = ['line' => $v['line'], 'name' => mb_substr($d['name'], 0, 80), 'error' => $e instanceof DataException ? $e->getMessage() : 'Não foi possível gravar'];
                report($e);
            }
        }

        $path = null;
        if (($meta['contents'] ?? null) !== null && $meta['contents'] !== '') {
            try {
                SstPlan::assertRoom($tenantId, strlen($meta['contents']));
                [$path] = MediaStorage::put('sst-docs', $tenantId.'/importacao', $meta['contents'], null, $meta['file_name']);
                SstPlan::added($tenantId, strlen($meta['contents']));
            } catch (DataException) {
                $path = null; // sem espaço no plano: importa, mas não guarda a cópia do arquivo
            }
        }
        usort($errors, fn ($a, $b) => $a['line'] <=> $b['line']);
        $id = Schema::newId();
        $status = ! $created && ! $updated ? 'error' : ($errors ? 'partial' : 'done');
        DB::table('sst_imports')->insert(['id' => $id, 'tenant_id' => $tenantId, 'company_id' => $company->id, 'source' => $meta['source'], 'file_name' => mb_substr($meta['file_name'], 0, 190),
            'format' => $meta['format'], 'status' => $status, 'total' => count($rows), 'created_count' => $created, 'updated_count' => $updated, 'error_count' => count($errors),
            'errors' => json_encode(array_slice($errors, 0, 500), JSON_UNESCAPED_UNICODE), 'file_path' => $path, 'created_by' => $meta['user_id'] ?? null,
            'api_token_id' => $meta['token_id'] ?? null, 'created_at' => now()]);

        return ['id' => $id, 'status' => $status, 'total' => count($rows), 'created' => $created, 'updated' => $updated, 'errors' => array_slice($errors, 0, 500)];
    }

    /** Valores da linha no formato do cadastro (datas ISO, CPF e CBO só dígitos, sexo F/M). */
    private static function clean(array $r): array
    {
        $s = fn ($k, $max = 150) => ($v = trim((string) ($r[$k] ?? ''))) === '' ? null : mb_substr($v, 0, $max);
        $digits = fn ($k) => preg_replace('/\D/', '', (string) ($r[$k] ?? ''));
        $g = self::norm($r['gender'] ?? '');
        $st = self::norm($r['status'] ?? '');

        return [
            'name' => $s('name', 160), 'cpf' => str_pad($digits('cpf'), 11, '0', STR_PAD_LEFT), 'registration' => $s('registration', 40),
            'birth_date' => self::date($r['birth_date'] ?? null), 'admission_date' => self::date($r['admission_date'] ?? null), 'dismissal_date' => self::date($r['dismissal_date'] ?? null),
            'gender' => str_starts_with($g, 'f') ? 'F' : (str_starts_with($g, 'm') ? 'M' : null),
            'status' => match (true) {
                $st === '' => null, str_starts_with($st, 'deslig') || str_starts_with($st, 'demit') || $st === 'dismissed' => 'dismissed',
                str_starts_with($st, 'afast') || $st === 'away' => 'away', default => 'active'
            },
            'unit' => $s('unit'), 'sector' => $s('sector'), 'role' => $s('role'), 'ghe' => $s('ghe'), 'cbo' => substr($digits('cbo'), 0, 6) ?: null,
            'phone' => preg_replace('/\D/', '', (string) ($r['phone'] ?? '')) ?: null, 'email' => filter_var(trim((string) ($r['email'] ?? '')), FILTER_VALIDATE_EMAIL) ?: null,
            'esocial_category' => substr($digits('esocial_category'), 0, 3) ?: null,
        ];
    }

    /** dd/mm/aaaa, aaaa-mm-dd ou número de série do Excel. */
    public static function date(mixed $v): ?string
    {
        $v = trim((string) ($v ?? ''));
        if ($v === '') {
            return null;
        }
        if (is_numeric($v) && (float) $v > 20000 && (float) $v < 80000) {
            return now()->setDate(1899, 12, 30)->addDays((int) $v)->toDateString();
        }
        if (preg_match('#^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$#', $v, $m) && checkdate((int) $m[2], (int) $m[1], (int) $m[3])) {
            return sprintf('%04d-%02d-%02d', $m[3], $m[2], $m[1]);
        }
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $v, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return "{$m[1]}-{$m[2]}-{$m[3]}";
        }

        return null;
    }

    public static function history(string $tenantId, int $limit = 100): array
    {
        return DB::table('sst_imports as i')->join('sst_companies as c', 'c.id', '=', 'i.company_id')->leftJoin('users as u', 'u.id', '=', 'i.created_by')
            ->leftJoin('api_tokens as t', 't.id', '=', 'i.api_token_id')->where('i.tenant_id', $tenantId)->orderByDesc('i.created_at')->limit($limit)
            ->get(['i.id', 'i.company_id', 'c.name as company', 'c.trade_name', 'i.source', 'i.file_name', 'i.format', 'i.status', 'i.total', 'i.created_count', 'i.updated_count',
                'i.error_count', 'i.errors', 'i.file_path', 'i.created_at', 'u.name as user_name', 't.name as token_name'])
            ->map(function ($r) {
                $r->errors = json_decode((string) $r->errors, true) ?: [];
                $r->file_url = $r->file_path ? '/files/sst-docs/'.$r->file_path : null;
                unset($r->file_path);

                return $r;
            })->all();
    }
}
