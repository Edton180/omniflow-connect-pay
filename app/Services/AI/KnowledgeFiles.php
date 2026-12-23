<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use ZipArchive;

/**
 * Arquivos e tabelas da base de conhecimento (Chatbot › Base de conhecimento › Enviar arquivo):
 * lê TXT, MD, CSV, Word (.docx) e Excel (.xlsx) no servidor; o PDF chega já em texto (lido no navegador).
 * Na conversa, só os trechos e as linhas que combinam com o que o cliente escreveu vão para a IA.
 */
class KnowledgeFiles
{
    public const MAX_TEXT = 300000;

    public const MAX_ROWS = 5000;

    private const STOP = ['para', 'como', 'qual', 'quais', 'quero', 'voces', 'vocês', 'tem', 'uma', 'umas', 'uns', 'com', 'sem', 'que', 'por', 'dos', 'das',
        'nos', 'nas', 'meu', 'minha', 'seu', 'sua', 'ola', 'olá', 'bom', 'boa', 'dia', 'tarde', 'noite', 'obrigado', 'obrigada', 'favor', 'esta', 'está', 'isso', 'pode', 'gostaria'];

    /**
     * Lê o arquivo. Devolve um texto (arquivo) ou colunas e linhas (tabela).
     *
     * @return array{kind: 'file', text: string}|array{kind: 'table', columns: list<string>, rows: list<list<string>>}
     */
    public static function parse(string $name, string $bytes): array
    {
        $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));

        return match ($ext) {
            'txt', 'md' => ['kind' => 'file', 'text' => self::utf8($bytes)],
            'pdf' => ['kind' => 'file', 'text' => self::utf8($bytes)], // texto já extraído no navegador
            'csv' => self::table(self::csv(self::utf8($bytes))),
            'docx' => ['kind' => 'file', 'text' => self::docx($bytes)],
            'xlsx' => self::table(self::xlsx($bytes)),
            default => throw new InvalidArgumentException('Formato não aceito. Use PDF, Word (.docx), Excel (.xlsx), CSV ou TXT.'),
        };
    }

    /** Grava o arquivo lido como item da base (e as linhas, quando é tabela). */
    public static function store(string $tenantId, string $name, array $parsed, ?string $category): array
    {
        $id = Schema::newId();
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $title = mb_substr(pathinfo($name, PATHINFO_FILENAME), 0, 200);
        if ($parsed['kind'] === 'file') {
            $text = trim(mb_substr(preg_replace("/[ \t]+/", ' ', $parsed['text']), 0, self::MAX_TEXT));
            if (mb_strlen($text) < 20) {
                throw new InvalidArgumentException('Não achei texto no arquivo. Se for um PDF escaneado (imagem), copie o texto num documento.');
            }
            DB::table('ai_knowledge_base')->insert(['id' => $id, 'tenant_id' => $tenantId, 'type' => 'file', 'title' => $title, 'content' => $text,
                'category' => $category, 'tags' => '[]', 'metadata' => json_encode(['file_name' => $name, 'chars' => mb_strlen($text)]), 'is_active' => true,
                'priority' => 0, 'created_at' => $now, 'updated_at' => $now]);

            return ['id' => $id, 'type' => 'file', 'chars' => mb_strlen($text)];
        }
        DB::transaction(function () use ($id, $tenantId, $name, $parsed, $category, $now, $title) {
            DB::table('ai_knowledge_base')->insert(['id' => $id, 'tenant_id' => $tenantId, 'type' => 'table', 'title' => $title,
                'content' => implode(', ', $parsed['columns']), 'category' => $category, 'tags' => '[]',
                'metadata' => json_encode(['file_name' => $name, 'columns' => $parsed['columns'], 'rows' => count($parsed['rows'])], JSON_UNESCAPED_UNICODE),
                'is_active' => true, 'priority' => 0, 'created_at' => $now, 'updated_at' => $now]);
            foreach (array_chunk($parsed['rows'], 500, true) as $chunk) {
                DB::table('ai_knowledge_rows')->insert(array_map(fn ($row, $i) => ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'item_id' => $id,
                    'position' => $i, 'data' => json_encode(array_combine($parsed['columns'], $row), JSON_UNESCAPED_UNICODE), 'search' => ' '.self::norm(implode(' ', $row)).' '],
                    $chunk, array_keys($chunk)));
            }
        });

        return ['id' => $id, 'type' => 'table', 'rows' => count($parsed['rows']), 'columns' => $parsed['columns']];
    }

    /** Palavras da conversa que valem para a busca. */
    public static function terms(string $query): array
    {
        $words = preg_split('/[^\p{L}\p{N}]+/u', self::norm($query), -1, PREG_SPLIT_NO_EMPTY);

        return array_slice(array_values(array_unique(array_filter($words, fn ($w) => mb_strlen($w) >= 3 && ! in_array($w, self::STOP, true)))), 0, 12);
    }

    /** Trechos dos arquivos e linhas das tabelas que combinam com a conversa. */
    public static function context(string $tenantId, string $query, array $categories = []): string
    {
        $terms = self::terms($query);
        if (! $terms) {
            return '';
        }
        $items = DB::table('ai_knowledge_base')->where('tenant_id', $tenantId)->where('is_active', true)->whereIn('type', ['file', 'table'])
            ->when($categories, fn ($q) => $q->whereIn('category', $categories))->get(['id', 'type', 'title', 'content', 'metadata']);
        $chunks = [];
        foreach ($items->where('type', 'file') as $f) {
            foreach (preg_split('/\n\s*\n/', (string) $f->content) as $para) {
                foreach (mb_str_split($para, 1200) as $piece) {
                    $n = self::norm($piece);
                    $score = array_sum(array_map(fn ($t) => substr_count($n, $t), $terms));
                    if ($score > 0) {
                        $chunks[] = [$score, "[{$f->title}] ".trim($piece)];
                    }
                }
            }
        }
        usort($chunks, fn ($a, $b) => $b[0] <=> $a[0]);
        $out = '';
        if ($chunks) {
            $out .= "\n\n## TRECHOS DOS ARQUIVOS DA EMPRESA (os mais ligados à conversa):\n".implode("\n\n", array_column(array_slice($chunks, 0, 4), 1));
        }
        foreach ($items->where('type', 'table') as $t) {
            $rows = DB::table('ai_knowledge_rows')->where('item_id', $t->id)
                ->where(fn ($q) => collect($terms)->each(fn ($w) => $q->orWhere('search', 'like', '%'.$w.'%')))
                ->limit(200)->get(['data', 'search'])
                ->map(fn ($r) => [array_sum(array_map(fn ($w) => str_contains($r->search, $w) ? 1 : 0, $terms)), $r->data])
                ->sortByDesc(0)->take(15);
            if ($rows->isNotEmpty()) {
                $meta = (json_decode((string) $t->metadata, true) ?: []) + ['rows' => 0, 'columns' => []];
                // O MySQL guarda JSON com as chaves reordenadas: volta para a ordem das colunas da planilha
                $order = array_flip(array_map('strval', (array) $meta['columns']));
                $out .= "\n\n## TABELA \"{$t->title}\" ({$meta['rows']} linhas; estas combinam com a conversa):\n"
                    .$rows->map(fn ($r) => collect(json_decode($r[1], true))->sortBy(fn ($v, $k) => $order[$k] ?? PHP_INT_MAX)
                        ->map(fn ($v, $k) => "{$k}: {$v}")->implode('; '))->implode("\n");
            }
        }

        return $out;
    }

    public static function norm(string $s): string
    {
        $s = mb_strtolower($s);

        return strtr($s, ['á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ú' => 'u', 'ü' => 'u', 'ç' => 'c']);
    }

    private static function utf8(string $bytes): string
    {
        $bytes = preg_replace('/^\xEF\xBB\xBF/', '', $bytes);

        return mb_check_encoding($bytes, 'UTF-8') ? $bytes : mb_convert_encoding($bytes, 'UTF-8', 'Windows-1252');
    }

    /** @return list<list<string>> */
    private static function csv(string $text): array
    {
        $lines = preg_split('/\r\n|\n|\r/', trim($text));
        $sep = substr_count($lines[0] ?? '', ';') > substr_count($lines[0] ?? '', ',') ? ';' : ',';

        return array_map(fn ($l) => str_getcsv($l, $sep, '"', ''), array_filter($lines, fn ($l) => trim($l) !== ''));
    }

    /** Primeira linha = colunas; corta linhas vazias e limita o tamanho. */
    private static function table(array $rows): array
    {
        $rows = array_values(array_filter($rows, fn ($r) => implode('', array_map('trim', $r)) !== ''));
        if (count($rows) < 2) {
            throw new InvalidArgumentException('A planilha precisa de uma linha de títulos e pelo menos uma linha de dados.');
        }
        $cols = [];
        foreach ($rows[0] as $i => $c) {
            $c = mb_substr(trim((string) $c), 0, 60) ?: 'Coluna '.($i + 1);
            $cols[] = in_array($c, $cols, true) ? $c.' '.($i + 1) : $c;
        }
        $data = [];
        foreach (array_slice($rows, 1, self::MAX_ROWS) as $r) {
            $data[] = array_map(fn ($i) => mb_substr(trim((string) ($r[$i] ?? '')), 0, 500), array_keys($cols));
        }

        return ['kind' => 'table', 'columns' => $cols, 'rows' => $data];
    }

    private const MAX_UNZIPPED = 40 * 1024 * 1024;

    /** Lê arquivos de dentro do .docx/.xlsx (zip); o que não existir vem false. */
    private static function unzip(string $bytes, array $names): array
    {
        $tmp = tempnam(sys_get_temp_dir(), 'kb');
        file_put_contents($tmp, $bytes);
        try {
            $zip = new ZipArchive;
            if ($zip->open($tmp) !== true) {
                throw new InvalidArgumentException('Arquivo corrompido ou protegido por senha.');
            }
            $out = [];
            foreach ($names as $n) {
                // O tamanho descompactado é conferido e a leitura tem teto: um zip pequeno não estoura a memória
                $stat = $zip->statName($n);
                if ($stat !== false && $stat['size'] > self::MAX_UNZIPPED) {
                    throw new InvalidArgumentException('Arquivo grande demais depois de descompactado.');
                }
                $out[$n] = $stat === false ? false : $zip->getFromName($n, self::MAX_UNZIPPED + 1);
                if ($out[$n] !== false && strlen($out[$n]) > self::MAX_UNZIPPED) {
                    throw new InvalidArgumentException('Arquivo grande demais depois de descompactado.');
                }
            }
            $zip->close();

            return $out;
        } finally {
            @unlink($tmp);
        }
    }

    private static function docx(string $bytes): string
    {
        $xml = self::unzip($bytes, ['word/document.xml'])['word/document.xml'];
        if ($xml === false) {
            throw new InvalidArgumentException('Não é um arquivo do Word (.docx) válido.');
        }
        $xml = preg_replace(['#</w:p>#', '#<w:tab/>#', '#<w:br/>#'], ["\n\n", "\t", "\n"], $xml);

        return html_entity_decode(strip_tags($xml), ENT_QUOTES | ENT_XML1, 'UTF-8');
    }

    /** Primeira planilha do Excel (.xlsx). */
    private static function xlsx(string $bytes): array
    {
        $files = self::unzip($bytes, ['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml']);
        $shared = [];
        if (($s = $files['xl/sharedStrings.xml']) !== false) {
            $sx = simplexml_load_string($s, options: LIBXML_NONET);
            foreach ($sx->si ?? [] as $si) {
                $shared[] = isset($si->t) ? (string) $si->t : implode('', array_map('strval', iterator_to_array($si->xpath('.//*[local-name()="t"]') ?: [], false)));
            }
        }
        $sheet = $files['xl/worksheets/sheet1.xml'];
        if ($sheet === false) {
            throw new InvalidArgumentException('Não é uma planilha do Excel (.xlsx) válida.');
        }
        $sx = simplexml_load_string($sheet, options: LIBXML_NONET);
        $rows = [];
        foreach ($sx->sheetData->row ?? [] as $row) {
            $line = [];
            foreach ($row->c as $c) {
                $col = 0;
                foreach (str_split(preg_replace('/\d/', '', (string) $c['r'])) as $ch) {
                    $col = $col * 26 + ord($ch) - 64;
                }
                $v = (string) ($c->v ?? '');
                $line[$col - 1] = match ((string) $c['t']) {
                    's' => $shared[(int) $v] ?? '',
                    'inlineStr' => (string) ($c->is->t ?? ''),
                    default => $v,
                };
            }
            if ($line) {
                $max = max(array_keys($line));
                $rows[] = array_map(fn ($i) => $line[$i] ?? '', range(0, $max));
            }
            if (count($rows) > self::MAX_ROWS) {
                break;
            }
        }

        return $rows;
    }
}
