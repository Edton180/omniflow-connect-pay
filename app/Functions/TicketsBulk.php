<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Throwable;
use ZipArchive;

/**
 * Ações em massa sobre os atendimentos filtrados (Análises e relatórios › Exportar), só
 * para administradores da empresa:
 *  {action: count, tenantId, filters}          → quantos atendimentos o filtro pega
 *  {action: request_code, tenantId}            → manda um código de 6 dígitos para o e-mail de quem pede
 *  {action: close, tenantId, filters, code}    → encerra os não encerrados (sem despedida nem pesquisa)
 *  {action: export, tenantId, filters}         → .zip com um .txt de mensagens por atendimento (base64)
 *
 * filters: status (open|pending|in_progress|closed|not_closed), queueId, channelId, from, to (AAAA-MM-DD).
 */
class TicketsBulk extends ServerFunction
{
    public const MAX_CLOSE = 5000;

    public const MAX_EXPORT = 500;

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenantId = (string) $request->input('tenantId', $viewer->primaryTenantId());
        if (! $viewer->isAdminOf($tenantId)) {
            $this->fail('Só administradores da empresa fazem ações em massa.', 403);
        }
        $filters = (array) $request->input('filters', []);

        return match ((string) $request->input('action')) {
            'count' => ['success' => true, 'count' => $this->query($tenantId, $filters)->count()],
            'request_code' => $this->requestCode($tenantId, $viewer),
            'close' => $this->close($tenantId, $filters, (string) $request->input('code'), $viewer),
            'export' => $this->export($tenantId, $filters),
            default => $this->fail('Ação inválida.'),
        };
    }

    private function query(string $tenantId, array $f): Builder
    {
        $q = DB::table('tickets')->where('tenant_id', $tenantId);
        $status = (string) ($f['status'] ?? 'not_closed');
        $status === 'not_closed' ? $q->where('status', '!=', 'closed') : $q->where('status', $status);
        foreach (['queueId' => 'queue_id', 'channelId' => 'channel_id'] as $key => $col) {
            if (! empty($f[$key])) {
                $q->where($col, (string) $f[$key]);
            }
        }
        foreach (['from' => '>=', 'to' => '<='] as $key => $op) {
            if (! empty($f[$key]) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $f[$key])) {
                $q->where('created_at', $op, $f[$key].($op === '>=' ? ' 00:00:00' : ' 23:59:59'));
            }
        }

        return $q;
    }

    private function cacheKey(string $tenantId, Viewer $viewer): string
    {
        return "tickets-bulk-code:{$tenantId}:{$viewer->id}";
    }

    private function requestCode(string $tenantId, Viewer $viewer): array
    {
        $email = (string) DB::table('users')->where('id', $viewer->id)->value('email');
        if (! $email) {
            $this->fail('Seu usuário não tem e-mail para receber o código.');
        }
        // pedir código de novo zera as tentativas: limita os envios para não virar chute sem fim
        $sends = "tickets-bulk-send:{$tenantId}:{$viewer->id}";
        if (RateLimiter::tooManyAttempts($sends, 5)) {
            $this->fail('Muitos códigos pedidos. Tente de novo em '.ceil(RateLimiter::availableIn($sends) / 60).' min.');
        }
        RateLimiter::hit($sends, 3600);
        $code = (string) random_int(100000, 999999);
        $expires = now()->addMinutes(10);
        Cache::put($this->cacheKey($tenantId, $viewer), ['hash' => Hash::make($code), 'tries' => 0, 'expires' => $expires->getTimestamp()], $expires);
        try {
            Mail::raw(
                "Seu código para encerrar atendimentos em massa é: {$code}\n\nEle vale por 10 minutos. Se não foi você, troque sua senha.",
                fn ($m) => $m->to($email)->subject('Código de confirmação - '.config('app.name'))
            );
        } catch (Throwable $e) {
            report($e);
            $this->fail('Não foi possível enviar o e-mail. Confira o servidor de e-mail em Configurações.');
        }
        [$user, $domain] = explode('@', $email, 2) + [1 => ''];

        return ['success' => true, 'sent_to' => mb_substr($user, 0, 2).'***@'.$domain];
    }

    private function close(string $tenantId, array $filters, string $code, Viewer $viewer): array
    {
        $key = $this->cacheKey($tenantId, $viewer);
        $saved = Cache::get($key);
        if (! $saved || $saved['tries'] >= 5) {
            Cache::forget($key);
            $this->fail('Peça um novo código.');
        }
        if (! Hash::check(trim($code), $saved['hash'])) {
            // mantém o vencimento original: tentativa errada não estica os 10 minutos
            Cache::put($key, ['tries' => $saved['tries'] + 1] + $saved, Carbon::createFromTimestamp($saved['expires']));
            $this->fail('Código incorreto.');
        }
        Cache::forget($key);

        $now = now()->utc();
        $closed = 0;
        $db = Store::system();
        $ids = $this->query($tenantId, $filters)->where('status', '!=', 'closed')->orderBy('created_at')->limit(self::MAX_CLOSE)->pluck('id');
        foreach ($ids as $id) {
            $ticket = $db->find('tickets', (string) $id);
            $state = is_array($ticket['bot_state'] ?? null) ? $ticket['bot_state'] : [];
            // hidden_at: encerra sem despedida nem pesquisa (mesmo caminho do "Enviar e encerrar")
            $db->update('tickets', (string) $id, [
                'status' => 'closed', 'closed_at' => $now->format('Y-m-d H:i:s'), 'close_reason' => 'Encerrado em massa',
                'bot_state' => ['hidden_at' => $now->format('Y-m-d\TH:i:s\Z')] + $state,
            ]);
            $closed++;
        }

        return ['success' => true, 'closed' => $closed, 'more' => $closed >= self::MAX_CLOSE];
    }

    private function export(string $tenantId, array $filters): array
    {
        if (! class_exists(ZipArchive::class)) {
            $this->fail('O servidor não tem a extensão zip do PHP.');
        }
        $tickets = $this->query($tenantId, $filters)->orderByDesc('created_at')->limit(self::MAX_EXPORT)->get(['id', 'contact_id', 'created_at', 'status']);
        if ($tickets->isEmpty()) {
            $this->fail('Nenhum atendimento com esses filtros.');
        }
        $contacts = DB::table('contacts')->whereIn('id', $tickets->pluck('contact_id')->filter())->pluck('name', 'id');
        $agents = DB::table('profiles')->where('tenant_id', $tenantId)->pluck('full_name', 'id');
        $file = tempnam(sys_get_temp_dir(), 'msgs');
        $zip = new ZipArchive;
        $zip->open($file, ZipArchive::OVERWRITE);
        foreach ($tickets as $t) {
            $contact = (string) ($contacts[$t->contact_id] ?? 'Contato');
            $lines = ["Atendimento {$t->id}", "Contato: {$contact}", "Aberto em: {$t->created_at}", "Situação: {$t->status}", ''];
            $messages = DB::table('messages')->where('ticket_id', $t->id)->whereNull('deleted_at')->orderBy('created_at')
                ->get(['created_at', 'content', 'media_url', 'is_from_contact', 'is_private', 'sender_id']);
            foreach ($messages as $m) {
                $who = $m->is_from_contact ? $contact : (string) ($agents[$m->sender_id] ?? 'Sistema');
                $text = trim((string) $m->content).($m->media_url ? " [arquivo: {$m->media_url}]" : '');
                $lines[] = "[{$m->created_at}] {$who}".($m->is_private ? ' (nota interna)' : '').": {$text}";
            }
            $name = preg_replace('/[^\pL\pN ._-]+/u', '', $contact) ?: 'contato';
            $zip->addFromString(mb_substr($name, 0, 40).' - '.substr($t->id, 0, 8).'.txt', implode("\n", $lines)."\n");
        }
        $zip->close();
        $data = base64_encode((string) file_get_contents($file));
        @unlink($file);

        return ['success' => true, 'count' => $tickets->count(), 'more' => $tickets->count() >= self::MAX_EXPORT,
            'filename' => 'mensagens-'.now()->format('Y-m-d').'.zip', 'zip' => $data];
    }
}
