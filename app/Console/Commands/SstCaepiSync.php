<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Sst\SstPpe;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use ZipArchive;

/**
 * Atualiza a validade e a situação do CA dos EPIs cadastrados pela base pública de Certificados de
 * Aprovação do Ministério do Trabalho. Sem acesso ao arquivo, nada muda: a tela de EPI aceita o
 * mesmo arquivo enviado à mão.
 */
class SstCaepiSync extends Command
{
    protected $signature = 'sst:caepi {--arquivo= : Arquivo .zip ou .txt já baixado}';

    protected $description = 'Atualiza o CA dos EPIs pela base pública de Certificados de Aprovação';

    public function handle(): int
    {
        $wanted = DB::table('sst_ppe')->whereNotNull('ca_number')->distinct()->pluck('ca_number')->flip()->map(fn () => true)->all();
        if (! $wanted) {
            return self::SUCCESS;
        }
        $file = (string) $this->option('arquivo');
        $tmp = null;
        if ($file === '') {
            $url = (string) config('services.sst.caepi_url');
            $tmp = tempnam(sys_get_temp_dir(), 'caepi');
            $in = @fopen($url, 'rb', false, stream_context_create(['http' => ['timeout' => 120], 'ftp' => ['timeout' => 120]]));
            if (! $in || @file_put_contents($tmp, $in) === false) {
                @unlink($tmp);
                $this->warn('Base de CA indisponível agora ('.$url.').');

                return self::SUCCESS;
            }
            $file = $tmp;
        }
        try {
            $found = SstPpe::parseCaepi($this->lines($file), $wanted);
            $n = SstPpe::applyCaepi($found);
            $this->info("{$n} EPI(s) atualizado(s) pela base de CA.");
        } finally {
            if ($tmp) {
                @unlink($tmp);
            }
        }

        return self::SUCCESS;
    }

    /** Linhas do .txt, direto ou de dentro do .zip, sem carregar o arquivo inteiro na memória. */
    private function lines(string $file): \Generator
    {
        $zip = new ZipArchive;
        if ($zip->open($file) === true) {
            $name = null;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                if (str_ends_with(strtolower((string) $zip->getNameIndex($i)), '.txt')) {
                    $name = $zip->getNameIndex($i);
                    break;
                }
            }
            $h = $name ? $zip->getStream($name) : false;
        } else {
            $h = fopen($file, 'rb');
        }
        if (! $h) {
            return;
        }
        while (($line = fgets($h)) !== false) {
            yield $line;
        }
        fclose($h);
    }
}
