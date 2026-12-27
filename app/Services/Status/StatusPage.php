<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Status;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

/**
 * Página pública de status: situação de cada módulo, juntando as conferências automáticas
 * (banco, rotinas agendadas, fila de envios) com os avisos que o administrador do sistema publica.
 * Não mostra nada de nenhuma empresa.
 */
class StatusPage
{
    public const MODULES = [
        'painel' => 'Painel e atendimento',
        'whatsapp' => 'Canais de WhatsApp',
        'disparos' => 'Disparos, sequências e mensagens agendadas',
        'ia' => 'Agentes de IA',
        'pagamentos' => 'Pagamentos e cobranças',
        'api' => 'API e webhooks',
    ];

    public const SEVERITIES = ['minor', 'major', 'maintenance'];

    /** Fila com envios parados há mais de 10 minutos acima deste número = lentidão. */
    private const QUEUE_STUCK = 100;

    /** @return array{status:string,updated_at:string,modules:array<int,array<string,mixed>>,incidents:array<int,array<string,mixed>>,history:array<int,array<string,mixed>>} */
    public static function build(): array
    {
        return Cache::remember('omniflow:status-page', 60, fn () => self::compute());
    }

    public static function forget(): void
    {
        Cache::forget('omniflow:status-page');
    }

    private static function compute(): array
    {
        $auto = array_fill_keys(array_keys(self::MODULES), ['ok', null]);
        try {
            DB::select('select 1');
        } catch (Throwable) {
            foreach ($auto as $k => $_) {
                $auto[$k] = ['major', 'Instabilidade no banco de dados.'];
            }
        }
        $guardian = Cache::get('omniflow:guardian:last');
        if (is_array($guardian) && isset($guardian['at']) && strtotime((string) $guardian['at']) < time() - 20 * 60) {
            $auto['disparos'] = ['minor', 'Rotinas agendadas atrasadas.'];
        }
        try {
            if (Schema::hasTable('jobs') && DB::table('jobs')->where('available_at', '<', time() - 600)->count() > self::QUEUE_STUCK) {
                $auto['disparos'] = ['minor', 'Envios mais lentos que o normal.'];
            }
        } catch (Throwable) {
            // sem tabela de fila: ignora
        }

        $open = DB::table('status_incidents')->whereNull('resolved_at')->orderByDesc('started_at')->get();
        $rank = ['ok' => 0, 'maintenance' => 1, 'minor' => 2, 'major' => 3];
        $modules = [];
        foreach (self::MODULES as $key => $label) {
            [$status, $note] = $auto[$key];
            foreach ($open->where('module', $key) as $i) {
                if ($rank[$i->severity] > $rank[$status]) {
                    [$status, $note] = [$i->severity, $i->title];
                }
            }
            $modules[] = ['key' => $key, 'name' => $label, 'status' => $status, 'note' => $note];
        }
        $worst = array_reduce($modules, fn ($c, $m) => $rank[$m['status']] > $rank[$c] ? $m['status'] : $c, 'ok');
        $map = fn ($i) => [
            'id' => $i->id, 'module' => $i->module, 'module_name' => self::MODULES[$i->module] ?? $i->module,
            'severity' => $i->severity, 'title' => $i->title, 'message' => $i->message,
            'started_at' => \Illuminate\Support\Carbon::parse($i->started_at)->toIso8601String(),
            'resolved_at' => $i->resolved_at ? \Illuminate\Support\Carbon::parse($i->resolved_at)->toIso8601String() : null,
        ];
        $history = DB::table('status_incidents')->whereNotNull('resolved_at')->where('started_at', '>=', now()->subDays(30))
            ->orderByDesc('started_at')->limit(30)->get();

        return [
            'status' => $worst,
            'updated_at' => now()->toIso8601String(),
            'modules' => $modules,
            'incidents' => $open->map($map)->values()->all(),
            'history' => $history->map($map)->values()->all(),
        ];
    }
}
