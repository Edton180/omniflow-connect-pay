<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Schema;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * E-mail de saída do sistema (recuperação de senha, avisos de cobrança, convites), configurado pelo
 * Super Admin em Configurações › E-mail (SMTP). Fica em system_settings ("mail_smtp") com a senha
 * criptografada pela APP_KEY. Quando não há nada salvo, valem as variáveis MAIL_* do .env.
 */
class MailSettings
{
    public const KEY = 'mail_smtp';

    private const CACHE = 'omniflow.mail_smtp';

    /** @return array{host: string, port: int, encryption: string, username: string, password: string, from_address: string, from_name: string, enabled: bool} */
    public static function stored(): array
    {
        try {
            $raw = Cache::remember(self::CACHE, 300, fn () => DB::table('system_settings')->where('key', self::KEY)->value('value'));
        } catch (Throwable) {
            $raw = null;
        }
        $v = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
        $password = '';
        if (! empty($v['password'])) {
            try {
                $password = Crypt::decryptString((string) $v['password']);
            } catch (Throwable) {
                $password = ''; // APP_KEY trocada: pede a senha de novo
            }
        }

        return [
            'enabled' => (bool) ($v['enabled'] ?? false),
            'host' => (string) ($v['host'] ?? ''),
            'port' => (int) ($v['port'] ?? 587),
            'encryption' => (string) ($v['encryption'] ?? 'tls'),
            'username' => (string) ($v['username'] ?? ''),
            'password' => $password,
            'from_address' => (string) ($v['from_address'] ?? ''),
            'from_name' => (string) ($v['from_name'] ?? ''),
        ];
    }

    /** O que a tela mostra: sem a senha, só se ela existe. */
    public static function forScreen(): array
    {
        $s = self::stored();
        $env = self::envConfigured();

        return array_merge($s, [
            'password' => '',
            'has_password' => $s['password'] !== '',
            'source' => $s['enabled'] && $s['host'] !== '' ? 'painel' : ($env ? 'env' : 'nenhum'),
            'env_host' => $env ? (string) config('mail.mailers.smtp.host') : null,
        ]);
    }

    public static function save(array $in): array
    {
        $current = self::stored();
        $encryption = strtolower((string) ($in['encryption'] ?? $current['encryption']));
        $values = [
            'enabled' => filter_var($in['enabled'] ?? true, FILTER_VALIDATE_BOOLEAN),
            'host' => mb_substr(trim((string) ($in['host'] ?? '')), 0, 190),
            'port' => max(1, min(65535, (int) ($in['port'] ?? 587))),
            'encryption' => in_array($encryption, ['tls', 'ssl', 'none'], true) ? $encryption : 'tls',
            'username' => mb_substr(trim((string) ($in['username'] ?? '')), 0, 190),
            'from_address' => mb_substr(trim((string) ($in['from_address'] ?? '')), 0, 190),
            'from_name' => mb_substr(trim((string) ($in['from_name'] ?? '')), 0, 120),
        ];
        // Senha em branco na tela = manter a atual
        $password = (string) ($in['password'] ?? '');
        $values['password'] = $password !== '' ? Crypt::encryptString($password) : ($current['password'] !== '' ? Crypt::encryptString($current['password']) : '');

        $json = json_encode($values, JSON_UNESCAPED_UNICODE);
        $now = now();
        if (! DB::table('system_settings')->where('key', self::KEY)->update(['value' => $json, 'updated_at' => $now])
            && ! DB::table('system_settings')->where('key', self::KEY)->exists()) {
            DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => self::KEY, 'value' => $json, 'created_at' => $now, 'updated_at' => $now]);
        }
        Cache::forget(self::CACHE);
        self::apply();

        return self::forScreen();
    }

    /** Usa o SMTP do painel no lugar do .env (chamado na inicialização e depois de salvar). */
    public static function apply(): void
    {
        $s = self::stored();
        if (! $s['enabled'] || $s['host'] === '') {
            return;
        }
        config([
            'mail.default' => 'smtp',
            'mail.mailers.smtp.host' => $s['host'],
            'mail.mailers.smtp.port' => $s['port'],
            // Laravel 11+: "smtps" para SSL direto (465); "smtp" com STARTTLS automático nas outras
            'mail.mailers.smtp.scheme' => $s['encryption'] === 'ssl' ? 'smtps' : 'smtp',
            'mail.mailers.smtp.encryption' => $s['encryption'] === 'none' ? null : $s['encryption'],
            'mail.mailers.smtp.username' => $s['username'] !== '' ? $s['username'] : null,
            'mail.mailers.smtp.password' => $s['password'] !== '' ? $s['password'] : null,
            'mail.mailers.smtp.timeout' => 20,
            'mail.from.address' => $s['from_address'] !== '' ? $s['from_address'] : ($s['username'] !== '' ? $s['username'] : config('mail.from.address')),
            'mail.from.name' => $s['from_name'] !== '' ? $s['from_name'] : config('app.name'),
        ]);
        // O mailer já criado guarda a configuração antiga
        try {
            app('mail.manager')->purge('smtp');
        } catch (Throwable) {
        }
    }

    /** Há e-mail de saída configurado (painel ou .env)? */
    public static function configured(): bool
    {
        $s = self::stored();

        return ($s['enabled'] && $s['host'] !== '') || self::envConfigured();
    }

    private static function envConfigured(): bool
    {
        $mailer = (string) config('mail.default');
        if ($mailer === 'log') {
            return false;
        }

        return $mailer !== 'smtp' || (string) config('mail.mailers.smtp.host') !== '';
    }
}
