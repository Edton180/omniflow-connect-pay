<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Sefaz;

use App\Services\Fiscal\FiscalCodes;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use InvalidArgumentException;
use NFePHP\Common\Certificate;

/**
 * Certificado digital A1 da empresa, para a emissão direta na SEFAZ.
 *
 * O arquivo (.pfx) e a senha são guardados criptografados com a chave do sistema
 * e nunca voltam para a tela: ela só vê o titular e a validade.
 */
class SefazCertificate
{
    /** Tamanho máximo do .pfx (um A1 tem poucos KB). */
    public const MAX_BYTES = 100_000;

    /** Guarda o certificado da empresa. Devolve titular e validade. */
    public function store(string $tenantId, string $base64, string $password): array
    {
        $config = DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNull('store_id')->first();
        if (! $config) {
            throw new InvalidArgumentException('Salve primeiro os dados da empresa em Configurações › Fiscal.');
        }
        $pfx = base64_decode((string) preg_replace('#^data:[^,]*,#', '', $base64), true);
        if ($pfx === false || $pfx === '' || strlen($pfx) > self::MAX_BYTES) {
            throw new InvalidArgumentException('Envie o arquivo do certificado A1 (.pfx ou .p12).');
        }
        if ($password === '') {
            throw new InvalidArgumentException('Informe a senha do certificado.');
        }
        $pfx = $this->modern($pfx, $password);
        $cert = $this->read($pfx, $password);
        if ($cert->isExpired()) {
            throw new InvalidArgumentException('Este certificado venceu em '.$cert->getValidTo()->format('d/m/Y').'. Renove com a certificadora.');
        }
        // Filiais usam o certificado da matriz: confere a raiz do CNPJ (8 primeiros números)
        $cnpj = FiscalCodes::digits((string) $config->cnpj);
        $owner = FiscalCodes::digits((string) $cert->getCnpj());
        if ($owner !== '' && $cnpj !== '' && substr($owner, 0, 8) !== substr($cnpj, 0, 8)) {
            throw new InvalidArgumentException('O certificado é do CNPJ '.$owner.', que não é desta empresa ('.$cnpj.').');
        }
        $info = [
            'certificado_titular' => mb_substr((string) $cert->getCompanyName(), 0, 255),
            'certificado_validade' => $cert->getValidTo()->format('Y-m-d H:i:s'),
        ];
        DB::table('fiscal_config')->where('id', $config->id)->update($info + [
            'sefaz_certificado' => Crypt::encryptString(base64_encode($pfx)),
            'sefaz_certificado_senha' => Crypt::encryptString($password),
            'updated_at' => now()->utc(),
        ]);

        return $info;
    }

    public function remove(string $tenantId): void
    {
        DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNull('store_id')->update([
            'sefaz_certificado' => null, 'sefaz_certificado_senha' => null,
            'certificado_titular' => null, 'certificado_validade' => null, 'updated_at' => now()->utc(),
        ]);
    }

    /** Certificado pronto para assinar, ou erro dizendo o que falta. */
    public function load(object $config): Certificate
    {
        $row = DB::table('fiscal_config')->where('id', $config->id)->first(['sefaz_certificado', 'sefaz_certificado_senha']);
        if (! $row?->sefaz_certificado && ! empty($config->store_id)) {
            // Filial usa o certificado da matriz (mesma raiz de CNPJ).
            $row = DB::table('fiscal_config')->where('tenant_id', $config->tenant_id)->whereNull('store_id')->first(['sefaz_certificado', 'sefaz_certificado_senha']);
        }
        if (! $row?->sefaz_certificado || ! $row->sefaz_certificado_senha) {
            throw new InvalidArgumentException('SEFAZ direto: envie o certificado digital A1 da empresa em Configurações › Fiscal.');
        }
        try {
            $pfx = base64_decode(Crypt::decryptString($row->sefaz_certificado), true);
            $password = Crypt::decryptString($row->sefaz_certificado_senha);
        } catch (\Throwable) {
            throw new InvalidArgumentException('SEFAZ direto: o certificado guardado não pôde ser lido (a chave do sistema mudou?). Envie o certificado de novo em Configurações › Fiscal.');
        }
        $cert = $this->read((string) $pfx, $password);
        if ($cert->isExpired()) {
            throw new InvalidArgumentException('SEFAZ direto: o certificado digital venceu em '.$cert->getValidTo()->format('d/m/Y').'. Envie o novo em Configurações › Fiscal.');
        }

        return $cert;
    }

    private function read(string $pfx, string $password): Certificate
    {
        try {
            return Certificate::readPfx($pfx, $password);
        } catch (\Throwable) {
            throw new InvalidArgumentException('Não foi possível abrir o certificado: confira o arquivo (.pfx) e a senha.');
        }
    }

    /**
     * Muitos A1 ainda vêm com criptografia antiga (RC2), que o OpenSSL 3 só abre no
     * modo "legacy". Quando for o caso, converte uma vez para o formato atual, com a mesma senha.
     */
    private function modern(string $pfx, string $password): string
    {
        $certs = [];
        if (@openssl_pkcs12_read($pfx, $certs, $password)) {
            return $pfx;
        }
        $dir = sys_get_temp_dir().'/omniflow-a1-'.bin2hex(random_bytes(8));
        @mkdir($dir, 0700);
        try {
            file_put_contents($dir.'/in.pfx', $pfx);
            $env = ['A1_PASS' => $password];
            $pem = Process::env($env)->path($dir)->run(['openssl', 'pkcs12', '-legacy', '-in', 'in.pfx', '-passin', 'env:A1_PASS', '-nodes', '-out', 'a1.pem']);
            if (! $pem->successful()) {
                return $pfx;
            }
            $out = Process::env($env)->path($dir)->run(['openssl', 'pkcs12', '-export', '-in', 'a1.pem', '-passout', 'env:A1_PASS', '-out', 'out.pfx']);

            return $out->successful() && is_file($dir.'/out.pfx') ? (string) file_get_contents($dir.'/out.pfx') : $pfx;
        } catch (\Throwable) {
            return $pfx;
        } finally {
            foreach (glob($dir.'/*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir($dir);
        }
    }
}
