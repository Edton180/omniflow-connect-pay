<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Schema;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Configurações do sistema guardadas em system_settings (Configurações do sistema, Super Admin).
 * Lidas com cache curto: valem para todas as empresas.
 */
class Settings
{
    /** Chave => [tipo, padrão]. Só estas podem ser gravadas pela tela. */
    public const KEYS = [
        'allow_signups' => ['bool', true],
        'require_email_verification' => ['bool', false],
        'require_admin_two_factor' => ['bool', false], // administradores só usam o sistema com a verificação em duas etapas ligada
        'session_timeout' => ['int', 0],          // minutos sem uso até sair; 0 = padrão (lembrar login)
        'maintenance_mode' => ['bool', false],
        'maintenance_message' => ['string', 'Estamos em manutenção. Voltamos em instantes.'],
        'show_system_reset' => ['bool', true],
        'trial_days' => ['int', 7],               // dias de teste para empresas novas sem vencimento
        'grace_days' => ['int', 0],               // dias de tolerância após o vencimento antes de bloquear o acesso
        'renewal_notice_days' => ['int', 5],      // a fatura de renovação é gerada estes dias antes do vencimento
        'default_language' => ['string', 'pt-BR'],
        'auto_detect_language' => ['bool', false],
        'available_languages' => ['array', []],
        // Governança de dados (Super Admin › Saúde do sistema). 0 = guardar para sempre.
        'retention_media_days' => ['int', 0],          // mídias das conversas (o texto da mensagem fica)
        'retention_messages_days' => ['int', 0],       // mensagens de atendimentos fechados
        'retention_webhook_logs_days' => ['int', 30],
        'retention_failed_jobs_days' => ['int', 15],
        'retention_overrides' => ['array_assoc', []],  // {"plans": {id: {...}}, "tenants": {id: {...}}}
        // Guardião: alerta e modo de emergência pelo uso do disco (porcentagem)
        'guardian_alert_percent' => ['int', 80],
        'guardian_emergency_percent' => ['int', 90],
        'hardware_auto_tune' => ['bool', true],
        // Boas-vindas da empresa nova (Super admin › Empresas): credenciais por WhatsApp e e-mail
        'welcome_enabled' => ['bool', true],
        'welcome_channel_id' => ['string', ''],   // canal do super admin que envia; vazio = o primeiro conectado
        'welcome_whatsapp_text' => ['text', ''],  // vazio = texto padrão (WelcomeMessage::WHATSAPP_TEXT)
        'welcome_email_subject' => ['string', ''],
        'welcome_email_text' => ['text', ''],
        // IA da Segurança do Trabalho oferecida no sistema (desligada: some de todas as empresas)
        'sst_ai_enabled' => ['bool', true],
    ];

    private const CACHE = 'omniflow.system_settings';

    public static function all(): array
    {
        try {
            $rows = Cache::remember(self::CACHE, 60, fn () => DB::table('system_settings')->whereIn('key', array_keys(self::KEYS))->pluck('value', 'key')->all());
        } catch (Throwable) {
            $rows = [];
        }
        $out = [];
        foreach (self::KEYS as $key => [$type, $default]) {
            $out[$key] = array_key_exists($key, $rows) ? self::cast($type, json_decode((string) $rows[$key], true), $default) : $default;
        }

        return $out;
    }

    public static function get(string $key): mixed
    {
        return self::all()[$key] ?? (self::KEYS[$key][1] ?? null);
    }

    /** Grava só as chaves conhecidas, convertendo para o tipo certo. */
    public static function save(array $values): array
    {
        foreach ($values as $key => $value) {
            if (! isset(self::KEYS[$key])) {
                continue;
            }
            [$type, $default] = self::KEYS[$key];
            $json = json_encode(self::cast($type, $value, $default), JSON_UNESCAPED_UNICODE);
            $now = now();
            $updated = DB::table('system_settings')->where('key', $key)->update(['value' => $json, 'updated_at' => $now]);
            if (! $updated && ! DB::table('system_settings')->where('key', $key)->exists()) {
                DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => $key, 'value' => $json, 'created_at' => $now, 'updated_at' => $now]);
            }
        }
        Cache::forget(self::CACHE);

        return self::all();
    }

    private static function cast(string $type, mixed $v, mixed $default): mixed
    {
        return match ($type) {
            'bool' => is_bool($v) ? $v : (is_null($v) ? $default : filter_var($v, FILTER_VALIDATE_BOOLEAN)),
            'int' => is_numeric($v) ? max(0, min(43200, (int) $v)) : $default,
            'array' => is_array($v) ? array_values($v) : $default,
            'array_assoc' => is_array($v) ? $v : $default,
            'text' => is_scalar($v) ? mb_substr(trim((string) $v), 0, 4000) : $default,
            default => is_scalar($v) ? mb_substr(trim((string) $v), 0, 500) : $default,
        };
    }
}
