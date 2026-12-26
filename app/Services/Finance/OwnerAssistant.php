<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use App\Services\Channels\ContactMatcher;
use App\Services\Channels\InboundMessage;
use App\Services\Outbound\OutboundService;
use App\Services\Pdv\PdvService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Assistente do dono pelo WhatsApp. Quando um administrador da empresa (pelo telefone do perfil)
 * manda uma mensagem que começa com # para o WhatsApp da empresa, a resposta sai na hora com os
 * números do painel. A mensagem não abre atendimento. Também manda o resumo do dia, se ligado.
 */
class OwnerAssistant
{
    public const COMMANDS = [
        'resumo' => 'vendas de hoje e do mês, saldo e contas do dia',
        'hoje' => 'vendas de hoje',
        'mes' => 'vendas do mês por forma de pagamento',
        'saldo' => 'saldo de cada conta',
        'contas' => 'a pagar e a receber hoje e vencido',
        'top' => 'os 5 mais vendidos do mês',
        'estoque' => 'produtos abaixo do estoque mínimo',
        'ajuda' => 'esta lista',
    ];

    private const ALIASES = ['mês' => 'mes', 'vendas' => 'hoje', 'caixa' => 'saldo', 'help' => 'ajuda', 'menu' => 'ajuda', 'pagar' => 'contas', 'receber' => 'contas'];

    public function __construct(private readonly BusinessPanelService $panel, private readonly PdvService $pdv) {}

    /** true quando a mensagem era um comando do dono e já foi respondida (não vira atendimento). */
    public function handle(InboundMessage $in): bool
    {
        if ($in->fromMe || ! preg_match('/^\s*#\s*([\p{L}]+)/u', $in->text, $m)) {
            return false;
        }
        $tenantId = (string) ($in->channel['tenant_id'] ?? '');
        $admin = $tenantId !== '' ? $this->admin($tenantId, $in->phone ?: $in->from) : null;
        if (! $admin || ! $this->enabled($tenantId)) {
            return false;
        }
        $cmd = mb_strtolower($m[1]);
        $cmd = self::ALIASES[$cmd] ?? $cmd;
        $text = isset(self::COMMANDS[$cmd]) && $cmd !== 'ajuda'
            ? $this->panel->text($this->panel->summary($tenantId), $cmd)
            : $this->help();
        // Responde no número que escreveu (com DDI), não no salvo no perfil, que pode estar sem o código do país.
        $this->send($tenantId, ContactMatcher::digits($in->phone ?: $in->from), $admin['name'], $text, (string) ($in->channel['id'] ?? '') ?: null);

        return true;
    }

    public function help(): string
    {
        $lines = ['Assistente da empresa. Mande:'];
        foreach (self::COMMANDS as $c => $what) {
            $lines[] = "#{$c}: {$what}";
        }

        return implode("\n", $lines);
    }

    /** Resumo do dia para os administradores, uma vez por dia, a partir da hora escolhida. */
    public function dailySummaries(?CarbonImmutable $now = null): int
    {
        $now ??= CarbonImmutable::now((string) config('app.business_timezone', 'America/Sao_Paulo'));
        $today = $now->toDateString();
        $sent = 0;
        foreach (DB::table('finance_settings')->where('daily_summary', true)->where('daily_summary_hour', '<=', $now->hour)
            ->where(fn ($q) => $q->whereNull('last_summary_date')->orWhere('last_summary_date', '<', $today))->get(['tenant_id', 'last_summary_date']) as $row) {
            $tenantId = $row->tenant_id;
            // Marca antes de enviar para não duplicar; se nada saiu, desfaz para tentar de novo na próxima hora.
            DB::table('finance_settings')->where('tenant_id', $tenantId)->update(['last_summary_date' => $today]);
            $text = "Resumo do dia\n".$this->panel->text($this->panel->summary($tenantId, $today))."\n\nMande #ajuda para ver o que mais posso responder.";
            $ok = 0;
            foreach ($this->admins($tenantId) as $a) {
                $ok += $this->send($tenantId, $a['phone'], $a['name'], $text) ? 1 : 0;
            }
            if ($ok === 0) {
                DB::table('finance_settings')->where('tenant_id', $tenantId)->update(['last_summary_date' => $row->last_summary_date]);
            }
            $sent += $ok;
        }

        return $sent;
    }

    /** @return list<array{phone:string, name:?string}> */
    private function admins(string $tenantId): array
    {
        $ids = DB::table('user_roles')->where('tenant_id', $tenantId)->where('role', 'tenant_admin')->pluck('user_id')->all();

        return DB::table('profiles')->whereIn('id', $ids)->get(['full_name', 'phone'])
            ->map(fn ($p) => ['phone' => self::international(ContactMatcher::digits((string) $p->phone)), 'name' => $p->full_name ?: null])
            ->filter(fn ($p) => strlen($p['phone']) >= 10)->values()->all();
    }

    /** Telefone do perfil salvo só com DDD (10 ou 11 dígitos) ganha o 55 do Brasil. */
    private static function international(string $digits): string
    {
        return in_array(strlen($digits), [10, 11], true) ? '55'.$digits : $digits;
    }

    private function admin(string $tenantId, string $phone): ?array
    {
        $variants = ContactMatcher::variants($phone);
        foreach ($this->admins($tenantId) as $a) {
            if (array_intersect($variants, ContactMatcher::variants($a['phone']))) {
                return $a;
            }
        }

        return null;
    }

    private function enabled(string $tenantId): bool
    {
        $v = DB::table('finance_settings')->where('tenant_id', $tenantId)->value('assistant_whatsapp');

        return $v === null || (bool) $v;
    }

    private function send(string $tenantId, string $phone, ?string $name, string $text, ?string $channelId = null): bool
    {
        try {
            $contact = app(OutboundService::class)->contact($tenantId, $phone, $name);
            $open = DB::table('tickets')->where('contact_id', $contact['id'])->whereIn('status', ['open', 'in_progress', 'pending'])->pluck('id')->all();
            $sent = $this->pdv->notifyContact($tenantId, (string) $contact['id'], $text, $channelId);
            // O envio precisa de um atendimento para guardar a mensagem; o que ele abriu agora já nasce concluído.
            DB::table('tickets')->where('contact_id', $contact['id'])->whereIn('status', ['open', 'in_progress', 'pending'])->whereNotIn('id', $open)
                ->update(['status' => 'closed', 'closed_at' => now()->utc(), 'updated_at' => now()->utc()]);

            return $sent;
        } catch (Throwable $e) {
            report($e);

            return false;
        }
    }
}
