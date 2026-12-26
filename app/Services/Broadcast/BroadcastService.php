<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Broadcast;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelAdmin;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\ContactMatcher;
use App\Services\Channels\Drivers\EmailDriver;
use App\Services\Channels\Drivers\WabaDriver;
use App\Services\Channels\MetaCosts;
use App\Services\GoEngineBridge;
use App\Services\Sequences\SequenceService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Throwable;

/**
 * Disparos em massa feitos pelo servidor: a campanha é gravada com os destinatários e a tarefa
 * agendada (broadcasts:run, a cada minuto) envia respeitando o intervalo, mesmo com o navegador
 * fechado. Campanhas agendadas começam sozinhas no horário marcado.
 */
class BroadcastService
{
    public const MAX_RECIPIENTS = 50000;

    public const INTERVALS = [3, 5, 10, 20, 30, 60];

    /** Adição a grupos: o WhatsApp aceita pouco mais de mil participantes e pune quem adiciona rápido. */
    public const GROUP_ADD_MAX = 1000;

    public const GROUP_ADD_MIN_INTERVAL = 10;

    /** Link de convite já buscado, por campanha. */
    private array $inviteLinks = [];

    public function __construct(private readonly ChannelManager $channels, private readonly MetaCosts $costs) {}

    /**
     * Cria a campanha e a fila de destinatários.
     *
     * @param  array{tenant_id: string, channel_id: string, name?: ?string, message?: ?string, media_url?: ?string,
     *               media_type?: ?string, scheduled_at?: ?string, interval_seconds?: int, contact_ids: list<string>}  $data
     */
    public function create(Viewer $viewer, array $data): array
    {
        $tenant = (string) ($data['tenant_id'] ?? '');
        if (! $viewer->canAccessTenant($tenant)) {
            throw new InvalidArgumentException('Empresa não encontrada.');
        }
        $channel = Store::system()->find('channels', (string) ($data['channel_id'] ?? ''));
        if (! $channel || $channel['tenant_id'] !== $tenant) {
            throw new InvalidArgumentException('Canal não encontrado.');
        }
        if (! ChannelManager::supports($channel['type'])) {
            throw new InvalidArgumentException("O canal do tipo {$channel['type']} não envia disparos.");
        }
        $message = trim((string) ($data['message'] ?? ''));
        $media = $data['media_url'] ?? null;
        $template = MetaCosts::isWaba($channel) ? $this->template($channel, $data) : null;
        if ($message === '' && ! $media && ! $template) {
            throw new InvalidArgumentException(MetaCosts::isWaba($channel)
                ? 'Escreva a mensagem (vai para quem falou com você nas últimas 24 h) ou escolha um modelo aprovado.'
                : 'Escreva a mensagem ou anexe um arquivo.');
        }

        $level = CampaignAccess::level($viewer, $tenant);
        if ($level === 'none') {
            throw new InvalidArgumentException('Você não tem acesso aos disparos em massa. Peça a um administrador.');
        }

        // Público: contatos escolhidos na tela ou linhas de uma planilha (com variáveis por pessoa)
        $variables = [];
        if (! empty($data['rows'])) {
            [$valid, $variables] = $this->sheetAudience($tenant, (array) $data['rows']);
        } else {
            $valid = $this->tenantContacts($tenant, (array) ($data['contact_ids'] ?? []), self::MAX_RECIPIENTS);
        }

        $when = ! empty($data['scheduled_at']) ? Carbon::parse((string) $data['scheduled_at']) : null;
        $scheduled = $when !== null && $when->isFuture();
        $interval = (int) ($data['interval_seconds'] ?? 5);
        $interval = max(1, min(300, $interval));
        $window = self::windowFields($data, $when);
        $now = now();

        // Rascunho fica guardado; quem só cria campanhas espera um gestor aprovar (se a empresa exigir)
        $status = match (true) {
            ($data['save_as'] ?? 'send') === 'draft' => 'draft',
            $level === 'creator' && CampaignAccess::approvalRequired($tenant) => 'pending_approval',
            $scheduled => 'scheduled',
            default => 'running',
        };

        $id = (string) Str::uuid();
        DB::transaction(function () use ($id, $tenant, $channel, $data, $message, $media, $template, $valid, $variables, $status, $when, $interval, $window, $viewer, $now) {
            DB::table('broadcast_campaigns')->insert([
                'id' => $id,
                'tenant_id' => $tenant,
                'channel_id' => $channel['id'],
                'name' => trim((string) ($data['name'] ?? '')) ?: 'Campanha '.$now->format('d/m H:i'),
                'message' => $message,
                'media_url' => $media,
                'media_type' => $media ? ($data['media_type'] ?? 'document') : null,
                'template_name' => $template['name'] ?? null,
                'template_params' => $template ? json_encode($template) : null,
                'status' => $status,
                'interval_seconds' => $interval,
                'scheduled_at' => $when !== null && $when->isFuture() ? $when : null,
                'started_at' => $status === 'running' ? $now : null,
                'total_contacts' => count($valid),
                'sent_count' => 0,
                'failed_count' => 0,
                'source' => $variables !== [] ? 'sheet' : 'contacts',
                'created_by' => $viewer->id,
                'created_at' => $now,
                'updated_at' => $now,
            ] + $window);
            foreach (array_chunk($valid, 500) as $chunk) {
                DB::table('broadcast_recipients')->insert(array_map(fn ($contact) => [
                    'id' => (string) Str::uuid(),
                    'campaign_id' => $id,
                    'contact_id' => $contact,
                    'status' => 'pending',
                    'variables' => isset($variables[$contact]) ? json_encode($variables[$contact], JSON_UNESCAPED_UNICODE) : null,
                    'created_at' => $now,
                ], $chunk));
            }
        });
        if ($status === 'running') {
            GoEngineBridge::campaignControl($id, $tenant, 'start');
        }

        return $this->campaign($id);
    }

    /**
     * Contatos da própria empresa entre os IDs enviados pela tela.
     *
     * @return list<string>
     */
    private function tenantContacts(string $tenant, array $ids, int $max): array
    {
        $ids = array_values(array_unique(array_filter(array_map('strval', $ids))));
        if ($ids === []) {
            throw new InvalidArgumentException('Selecione pelo menos um contato.');
        }
        if (count($ids) > $max) {
            throw new InvalidArgumentException("Limite de {$max} contatos por campanha.");
        }
        $valid = [];
        foreach (array_chunk($ids, 1000) as $chunk) {
            // Quem pediu para sair da divulgação não entra na campanha (LGPD art. 18, IX; GDPR art. 21)
            $valid = array_merge($valid, DB::table('contacts')->where('tenant_id', $tenant)->whereIn('id', $chunk)
                ->where(fn ($q) => $q->where('marketing_opt_out', false)->orWhereNull('marketing_opt_out'))
                ->pluck('id')->all());
        }
        if ($valid === []) {
            throw new InvalidArgumentException('Nenhum contato disponível: eles não são desta empresa ou pediram para não receber divulgação.');
        }

        return $valid;
    }

    /**
     * Público vindo de planilha: acha cada telefone entre os contatos da empresa (mesmo salvo de
     * outro jeito), cadastra quem ainda não existe e guarda as demais colunas como variáveis.
     *
     * @param  list<array{phone?: string, name?: string, vars?: array<string, mixed>}>  $rows
     * @return array{0: list<string>, 1: array<string, array<string, string>>}
     */
    private function sheetAudience(string $tenant, array $rows): array
    {
        if (count($rows) > self::MAX_RECIPIENTS) {
            throw new InvalidArgumentException('Limite de '.self::MAX_RECIPIENTS.' linhas por planilha.');
        }
        $index = [];
        foreach (DB::table('contacts')->where('tenant_id', $tenant)->whereNotNull('phone')->orderBy('created_at')->select(['id', 'phone'])->cursor() as $c) {
            foreach (ContactMatcher::variants($c->phone) as $v) {
                $index[$v] ??= (string) $c->id;
            }
        }
        $ids = [];
        $vars = [];
        $new = [];
        $now = now();
        foreach ($rows as $row) {
            $digits = ltrim(ContactMatcher::digits((string) ($row['phone'] ?? '')), '0');
            if (strlen($digits) < 8 || strlen($digits) > 15) {
                continue;
            }
            $id = null;
            foreach (ContactMatcher::variants($digits) as $v) {
                if (isset($index[$v])) {
                    $id = $index[$v];
                    break;
                }
            }
            if ($id === null) {
                $phone = in_array(strlen($digits), [10, 11], true) ? '55'.$digits : $digits;
                $id = (string) Str::uuid();
                $name = mb_substr(trim((string) ($row['name'] ?? '')), 0, 255);
                $new[] = ['id' => $id, 'tenant_id' => $tenant, 'name' => $name !== '' ? $name : $phone, 'phone' => $phone, 'tags' => '[]', 'created_at' => $now, 'updated_at' => $now];
                foreach (ContactMatcher::variants($phone) as $v) {
                    $index[$v] ??= $id;
                }
            }
            $ids[] = $id;
            $clean = [];
            foreach (array_slice((array) ($row['vars'] ?? []), 0, 30, true) as $key => $value) {
                $key = self::varName((string) $key);
                if ($key !== '' && is_scalar($value)) {
                    $clean[$key] = mb_substr(trim((string) $value), 0, 500);
                }
            }
            $vars[$id] = $clean + ($vars[$id] ?? []);
        }
        foreach (array_chunk($new, 500) as $chunk) {
            DB::table('contacts')->insert($chunk);
        }
        $valid = $this->tenantContacts($tenant, $ids, self::MAX_RECIPIENTS);

        return [$valid, array_intersect_key(array_filter($vars), array_flip($valid))];
    }

    /** Nome de coluna da planilha como variável: "Número do pedido" vira numero_do_pedido. */
    public static function varName(string $name): string
    {
        $name = mb_strtolower(trim($name));
        $name = strtr($name, ['á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ú' => 'u', 'ü' => 'u', 'ç' => 'c']);

        return mb_substr(trim((string) preg_replace('/[^a-z0-9]+/', '_', $name), '_'), 0, 40);
    }

    /**
     * Dias da semana, faixa de horário e prazo final do envio.
     *
     * @return array{send_days: ?string, send_from: ?string, send_until: ?string, ends_at: ?Carbon}
     */
    private static function windowFields(array $data, ?Carbon $start): array
    {
        $days = array_values(array_unique(array_filter(array_map('intval', (array) ($data['send_days'] ?? [])), fn ($d) => $d >= 0 && $d <= 6)));
        sort($days);
        $time = fn ($v) => is_string($v) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $v) ? $v : null;
        $from = $time($data['send_from'] ?? null);
        $until = $time($data['send_until'] ?? null);
        if ($from !== null || $until !== null) {
            $from ??= '00:00';
            $until ??= '23:59';
            if ($from >= $until) {
                throw new InvalidArgumentException('O horário final do envio precisa ser depois do inicial.');
            }
        }
        $ends = ! empty($data['ends_at']) ? Carbon::parse((string) $data['ends_at']) : null;
        if ($ends !== null && ($ends->isPast() || ($start !== null && $ends->lessThanOrEqualTo($start)))) {
            throw new InvalidArgumentException('O prazo final precisa ser depois do início do envio.');
        }

        return [
            'send_days' => $days !== [] && count($days) < 7 ? json_encode($days) : null,
            'send_from' => $from,
            'send_until' => $until,
            'ends_at' => $ends,
        ];
    }

    /**
     * Cria a fila que adiciona contatos a um grupo ou comunidade do WhatsApp, um por vez, com
     * intervalo (mínimo de 10 s). Usa a mesma fila dos disparos: pausar, continuar e cancelar
     * funcionam igual.
     *
     * @param  array{tenant_id: string, channel_id: string, group_id: string, group_name?: ?string, name?: ?string,
     *               contact_ids: list<string>, interval_seconds?: int, invite_fallback?: bool, message?: ?string}  $data
     */
    public function createGroupAdd(Viewer $viewer, array $data): array
    {
        $tenant = (string) ($data['tenant_id'] ?? '');
        if (! $viewer->canAccessTenant($tenant)) {
            throw new InvalidArgumentException('Empresa não encontrada.');
        }
        $channel = Store::system()->find('channels', (string) ($data['channel_id'] ?? ''));
        if (! $channel || $channel['tenant_id'] !== $tenant) {
            throw new InvalidArgumentException('Canal não encontrado.');
        }
        $driver = ChannelManager::supports($channel['type']) ? $this->channels->driver($channel['type']) : null;
        if (! $driver instanceof ChannelAdmin || ! in_array('group_participants', $driver->adminActions($channel), true)) {
            throw new InvalidArgumentException('Este canal não gerencia grupos pela API.');
        }
        $group = trim((string) ($data['group_id'] ?? ''));
        if ($group === '') {
            throw new InvalidArgumentException('Escolha o grupo ou a comunidade de destino.');
        }
        $valid = $this->tenantContacts($tenant, (array) ($data['contact_ids'] ?? []), self::GROUP_ADD_MAX);
        $interval = max(self::GROUP_ADD_MIN_INTERVAL, min(300, (int) ($data['interval_seconds'] ?? 30)));
        $groupName = trim((string) ($data['group_name'] ?? '')) ?: $group;
        $now = now();

        $id = (string) Str::uuid();
        DB::transaction(function () use ($id, $tenant, $channel, $data, $group, $groupName, $valid, $interval, $viewer, $now) {
            DB::table('broadcast_campaigns')->insert([
                'id' => $id,
                'tenant_id' => $tenant,
                'channel_id' => $channel['id'],
                'kind' => 'group_add',
                'target_group_id' => $group,
                'target_group_name' => mb_substr($groupName, 0, 255),
                'invite_fallback' => ! empty($data['invite_fallback']),
                'name' => trim((string) ($data['name'] ?? '')) ?: 'Adicionar ao grupo '.$groupName,
                'message' => trim((string) ($data['message'] ?? '')),
                'status' => 'running',
                'interval_seconds' => $interval,
                'started_at' => $now,
                'total_contacts' => count($valid),
                'sent_count' => 0,
                'failed_count' => 0,
                'created_by' => $viewer->id,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            foreach (array_chunk($valid, 500) as $chunk) {
                DB::table('broadcast_recipients')->insert(array_map(fn ($contact) => [
                    'id' => (string) Str::uuid(),
                    'campaign_id' => $id,
                    'contact_id' => $contact,
                    'status' => 'pending',
                    'created_at' => $now,
                ], $chunk));
            }
        });

        return $this->campaign($id);
    }

    /**
     * Modelo aprovado escolhido para o disparo no WhatsApp oficial (usado para quem está fora da
     * janela de 24 h, ou para todos quando não há mensagem livre).
     *
     * @return array{name: string, language: string, category: string, body: list<string>, header_format: ?string}|null
     */
    private function template(array $channel, array $data): ?array
    {
        $name = trim((string) ($data['template_name'] ?? ''));
        if ($name === '') {
            return null;
        }
        $q = DB::table('waba_templates')->where('channel_id', $channel['id'])->where('template_name', $name);
        if (! empty($data['template_language'])) {
            $q->where('language', (string) $data['template_language']);
        }
        $row = $q->first();
        if (! $row) {
            throw new InvalidArgumentException('Modelo não encontrado neste número. Sincronize os modelos em Templates WhatsApp.');
        }
        if (strtoupper((string) $row->status) !== 'APPROVED') {
            throw new InvalidArgumentException("O modelo {$name} ainda não foi aprovado pela Meta.");
        }
        $header = null;
        foreach ((array) json_decode((string) ($row->components ?? '[]'), true) as $c) {
            if (strtoupper((string) ($c['type'] ?? '')) === 'HEADER' && in_array(strtoupper((string) ($c['format'] ?? '')), ['IMAGE', 'VIDEO', 'DOCUMENT'], true)) {
                $header = strtolower((string) $c['format']);
            }
        }
        if ($header && empty($data['media_url'])) {
            throw new InvalidArgumentException('Este modelo tem imagem, vídeo ou documento no cabeçalho: anexe o arquivo.');
        }
        // {{1}}, {{2}}... na ordem; aceita lista ou mapa {"{{1}}": "{{nome}}"}
        $params = (array) ($data['template_params'] ?? []);
        if (! array_is_list($params)) {
            uksort($params, fn ($a, $b) => (int) preg_replace('/\D/', '', (string) $a) <=> (int) preg_replace('/\D/', '', (string) $b));
        }

        return [
            'name' => $row->template_name,
            'language' => $row->language ?: 'pt_BR',
            'category' => strtolower((string) ($row->category ?: 'marketing')),
            'body' => array_values(array_map(fn ($v) => (string) $v, $params)),
            'header_format' => $header,
        ];
    }

    public function campaign(string $id): array
    {
        $row = (array) DB::table('broadcast_campaigns')->where('id', $id)->first();
        if (! $row) {
            throw new InvalidArgumentException('Campanha não encontrada.');
        }
        $row['pending_count'] = DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->count();

        return $row;
    }

    /** Estados em que a campanha não envia mais nada. */
    public const FINISHED = ['completed', 'cancelled', 'failed', 'rejected'];

    /**
     * Pausar, continuar, cancelar, disparar o rascunho, aprovar, recusar e arquivar.
     * Sem $viewer (uso interno), não confere permissão.
     */
    public function setStatus(string $id, string $action, ?Viewer $viewer = null, ?string $note = null): array
    {
        $c = $this->campaign($id);
        if ($viewer !== null) {
            $full = CampaignAccess::level($viewer, $c['tenant_id']) === 'full';
            $allowed = in_array($action, ['approve', 'reject'], true) ? $full : CampaignAccess::canManage($viewer, $c);
            if (! $allowed) {
                throw new InvalidArgumentException(in_array($action, ['approve', 'reject'], true)
                    ? 'Só quem tem gestão completa de campanhas aprova ou recusa.'
                    : 'Você só pode mexer nas campanhas que criou.');
            }
        }
        $now = now();
        switch ($action) {
            case 'pause':
                if (! in_array($c['status'], ['running', 'scheduled', 'waiting_window'], true)) {
                    throw new InvalidArgumentException('Só dá para pausar uma campanha em envio ou agendada.');
                }
                DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'paused', 'updated_at' => $now]);
                break;
            case 'resume':
                if ($c['status'] !== 'paused') {
                    throw new InvalidArgumentException('A campanha não está pausada.');
                }
                $this->activate($c);
                break;
            case 'launch':
                if ($c['status'] !== 'draft') {
                    throw new InvalidArgumentException('Só um rascunho pode ser disparado.');
                }
                if ($viewer !== null && CampaignAccess::level($viewer, $c['tenant_id']) === 'creator' && CampaignAccess::approvalRequired($c['tenant_id'])) {
                    DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'pending_approval', 'updated_at' => $now]);
                } else {
                    $this->activate($c);
                }
                break;
            case 'approve':
                if ($c['status'] !== 'pending_approval') {
                    throw new InvalidArgumentException('A campanha não está esperando aprovação.');
                }
                DB::table('broadcast_campaigns')->where('id', $id)->update(['approved_by' => $viewer?->id, 'approved_at' => $now, 'review_note' => $note ? mb_substr($note, 0, 500) : null]);
                $this->activate($c);
                break;
            case 'reject':
                if ($c['status'] !== 'pending_approval') {
                    throw new InvalidArgumentException('A campanha não está esperando aprovação.');
                }
                DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->update(['status' => 'cancelled']);
                DB::table('broadcast_campaigns')->where('id', $id)->update([
                    'status' => 'rejected', 'approved_by' => $viewer?->id, 'approved_at' => $now,
                    'review_note' => $note ? mb_substr($note, 0, 500) : null, 'completed_at' => $now, 'updated_at' => $now,
                ]);
                break;
            case 'cancel':
                if (in_array($c['status'], self::FINISHED, true)) {
                    throw new InvalidArgumentException('A campanha já terminou.');
                }
                DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->update(['status' => 'cancelled']);
                DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'cancelled', 'completed_at' => $now, 'updated_at' => $now]);
                break;
            case 'archive':
            case 'unarchive':
                if (! in_array($c['status'], [...self::FINISHED, 'draft'], true)) {
                    throw new InvalidArgumentException('Só dá para arquivar campanhas concluídas, canceladas, recusadas ou rascunhos.');
                }
                DB::table('broadcast_campaigns')->where('id', $id)->update(['archived_at' => $action === 'archive' ? $now : null, 'updated_at' => $now]);

                return $this->campaign($id);
            default:
                throw new InvalidArgumentException('Ação inválida.');
        }
        // Com o motor em Go ligado, a pausa e o cancelamento valem na hora (sem esperar o próximo minuto)
        if (in_array($action, ['pause', 'cancel'], true)) {
            GoEngineBridge::campaignControl($id, $c['tenant_id'] ?? null, $action);
        }
        $this->progress($c['tenant_id'] ?? null, $id);

        return $this->campaign($id);
    }

    /** Coloca a campanha para enviar agora ou no horário marcado. */
    private function activate(array $c): void
    {
        $now = now();
        $future = $c['scheduled_at'] && Carbon::parse($c['scheduled_at'])->isFuture() && ! $c['started_at'];
        DB::table('broadcast_campaigns')->where('id', $c['id'])->update([
            'status' => $future ? 'scheduled' : 'running',
            'started_at' => $c['started_at'] ?? ($future ? null : $now),
            'updated_at' => $now,
        ]);
        if (! $future) {
            GoEngineBridge::campaignControl($c['id'], $c['tenant_id'] ?? null, 'start');
        }
    }

    /**
     * Acorda o que pode enviar: agendadas cujo horário chegou e campanhas esperando o dia ou o
     * horário de envio. As que passaram do prazo final terminam.
     */
    private function wake(): void
    {
        $now = now();
        DB::table('broadcast_campaigns')->where('status', 'scheduled')->where('scheduled_at', '<=', $now)
            ->update(['status' => 'running', 'started_at' => $now, 'updated_at' => $now]);
        foreach (DB::table('broadcast_campaigns')->where('status', 'waiting_window')->get() as $c) {
            $c = (array) $c;
            if (! empty($c['ends_at']) && Carbon::parse($c['ends_at'])->isPast()) {
                $this->expire($c['id']);
            } elseif ($this->insideWindow($c)) {
                DB::table('broadcast_campaigns')->where('id', $c['id'])->update(['status' => 'running', 'updated_at' => $now]);
            }
        }
    }

    /** Está num dia e horário em que a campanha pode enviar? */
    public function insideWindow(array $c): bool
    {
        if (empty($c['send_days']) && empty($c['send_from']) && empty($c['send_until'])) {
            return true;
        }
        $now = CarbonImmutable::now();
        $next = app(SequenceService::class)->window(['days' => $c['send_days'] ?? null, 'window_start' => $c['send_from'] ?: '00:00', 'window_end' => $c['send_until'] ?: '23:59'], $now);

        return $next->lessThanOrEqualTo($now->addSeconds(1));
    }

    /** Prazo final: quem não recebeu até agora não recebe mais. */
    private function expire(string $id): void
    {
        $left = DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->update(['status' => 'expired', 'error_message' => 'Prazo final da campanha atingido.']);
        $this->finish($id, 'completed', $left > 0 ? "Prazo final atingido: {$left} contato(s) ficaram sem receber." : null);
    }

    /**
     * Envia o que estiver na fila por até $seconds segundos. Retorna quantas mensagens saíram.
     */
    public function run(int $seconds = 50, ?callable $log = null): int
    {
        $deadline = microtime(true) + $seconds;
        $this->wake();

        $sent = 0;
        $campaigns = DB::table('broadcast_campaigns')->where('status', 'running')->orderBy('started_at')->pluck('id');
        foreach ($campaigns as $id) {
            $sent += $this->runCampaign((string) $id, $deadline, $log);
            if (microtime(true) >= $deadline) {
                break;
            }
        }

        return $sent;
    }

    private function runCampaign(string $id, float $deadline, ?callable $log): int
    {
        $sent = 0;
        while (microtime(true) < $deadline) {
            $r = $this->step($id, $log);
            if ($r['state'] === 'sent') {
                $sent++;
            }
            if (in_array($r['state'], ['done', 'stopped'], true)) {
                return $sent;
            }
            if ($r['wait'] <= 0) {
                continue;
            }
            if (microtime(true) + $r['wait'] >= $deadline) {
                return $sent;
            }
            usleep((int) ($r['wait'] * 1_000_000));
        }

        return $sent;
    }

    /**
     * Um envio da campanha: reserva o próximo destinatário, envia e diz quanto esperar.
     * Usado pelo agendador (runCampaign) e pelo motor em Go, que cuida do tempo entre envios.
     *
     * @return array{state: string, wait: float, error?: string} state: sent, failed, skipped, done ou stopped
     */
    public function step(string $id, ?callable $log = null): array
    {
        $campaign = (array) DB::table('broadcast_campaigns')->where('id', $id)->first();
        // O usuário pode ter pausado ou cancelado no meio
        if (! $campaign || ($campaign['status'] ?? null) !== 'running') {
            return ['state' => 'stopped', 'wait' => 0];
        }
        $channel = Store::system()->find('channels', $campaign['channel_id']);
        if (! $channel || ! ChannelManager::supports($channel['type'] ?? null)) {
            $this->finish($id, 'failed', 'O canal da campanha foi excluído ou não envia mensagens.');

            return ['state' => 'done', 'wait' => 0, 'error' => 'canal indisponível'];
        }
        $interval = max(1, (int) ($campaign['interval_seconds'] ?? 5));
        if (! empty($campaign['ends_at']) && Carbon::parse($campaign['ends_at'])->isPast()) {
            $this->expire($id);
            $this->progress($campaign['tenant_id'] ?? null, $id);

            return ['state' => 'done', 'wait' => 0];
        }
        // Fora dos dias ou do horário de envio: espera (o agendador acorda a campanha na hora certa)
        if (! $this->insideWindow($campaign)) {
            DB::table('broadcast_campaigns')->where('id', $id)->where('status', 'running')->update(['status' => 'waiting_window', 'updated_at' => now()]);
            $this->progress($campaign['tenant_id'] ?? null, $id);

            return ['state' => 'stopped', 'wait' => 0];
        }

        $recipient = DB::table('broadcast_recipients')->where('campaign_id', $id)->where('status', 'pending')->orderBy('created_at')->orderBy('id')->first();
        if (! $recipient) {
            $this->finish($id, 'completed');

            return ['state' => 'done', 'wait' => 0];
        }
        // Reserva o destinatário antes de enviar: nunca manda duas vezes
        if (DB::table('broadcast_recipients')->where('id', $recipient->id)->where('status', 'pending')->update(['status' => 'sending']) === 0) {
            return ['state' => 'skipped', 'wait' => 0];
        }

        $driver = $this->channels->driver($channel['type']);
        $contact = Store::system()->find('contacts', $recipient->contact_id);
        try {
            if (! $contact) {
                throw new InvalidArgumentException('Contato excluído.');
            }
            // Pode ter pedido para sair depois que a campanha começou
            if (! empty($contact['marketing_opt_out'])) {
                throw new InvalidArgumentException('Contato pediu para não receber divulgação.');
            }
            [$external, $mode] = ($campaign['kind'] ?? 'message') === 'group_add'
                ? $this->addToGroup($driver, $channel, $contact, $campaign)
                : $this->send($driver, $channel, $contact, $campaign, $recipient->variables ? (array) json_decode((string) $recipient->variables, true) : []);
            DB::table('broadcast_recipients')->where('id', $recipient->id)->update([
                'status' => 'sent', 'send_mode' => $mode, 'sent_at' => now(), 'waba_message_id' => $external, 'error_message' => null,
            ]);
            DB::table('broadcast_campaigns')->where('id', $id)->increment('sent_count', 1, ['updated_at' => now()]);
            $result = ['state' => 'sent'];
        } catch (BudgetReached $e) {
            // Limite de gastos do mês: devolve o contato para a fila e pausa a campanha
            DB::table('broadcast_recipients')->where('id', $recipient->id)->update(['status' => 'pending']);
            DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'paused', 'last_error' => $e->getMessage(), 'updated_at' => now()]);
            if ($log) {
                $log($e->getMessage());
            }
            $this->progress($campaign['tenant_id'] ?? null, $id);

            return ['state' => 'stopped', 'wait' => 0, 'error' => $e->getMessage()];
        } catch (RateLimited $e) {
            // O WhatsApp pediu para ir mais devagar: devolve o contato para a fila e pausa
            DB::table('broadcast_recipients')->where('id', $recipient->id)->update(['status' => 'pending']);
            DB::table('broadcast_campaigns')->where('id', $id)->update(['status' => 'paused', 'last_error' => $e->getMessage(), 'updated_at' => now()]);
            if ($log) {
                $log($e->getMessage());
            }
            $this->progress($campaign['tenant_id'] ?? null, $id);

            return ['state' => 'stopped', 'wait' => 0, 'error' => $e->getMessage()];
        } catch (OutsideWindow $e) {
            DB::table('broadcast_recipients')->where('id', $recipient->id)->update(['status' => 'skipped', 'error_message' => $e->getMessage()]);
            DB::table('broadcast_campaigns')->where('id', $id)->increment('failed_count', 1, ['last_error' => $e->getMessage(), 'updated_at' => now()]);
            $this->progress($campaign['tenant_id'] ?? null, $id);

            return ['state' => 'skipped', 'wait' => 0, 'error' => $e->getMessage()]; // nada saiu: não espera o intervalo
        } catch (Throwable $e) {
            $error = mb_substr($e->getMessage(), 0, 500);
            DB::table('broadcast_recipients')->where('id', $recipient->id)->update(['status' => 'failed', 'error_message' => $error]);
            DB::table('broadcast_campaigns')->where('id', $id)->increment('failed_count', 1, ['last_error' => $error, 'updated_at' => now()]);
            if ($log) {
                $log("Falha para {$recipient->contact_id}: {$error}");
            }
            $result = ['state' => 'failed', 'error' => $error];
        }
        $this->progress($campaign['tenant_id'] ?? null, $id);

        // Intervalo com variação de até 30% (envio mais natural, menos risco de bloqueio)
        return $result + ['wait' => round($interval * (1 + mt_rand(-30, 30) / 100), 3)];
    }

    /** Campanhas que o motor em Go deve tocar agora (as agendadas que venceram passam a enviar). */
    public function active(): array
    {
        $this->wake();

        return DB::table('broadcast_campaigns')->where('status', 'running')->orderBy('started_at')->get(['id', 'tenant_id'])
            ->map(fn ($c) => ['id' => (string) $c->id, 'tenant_id' => (string) $c->tenant_id])->all();
    }

    /** Avisa a tela da campanha (pelo motor em Go, quando ligado) que os números mudaram. */
    private function progress(?string $tenantId, string $id): void
    {
        if (! GoEngineBridge::enabled()) {
            return;
        }
        $c = DB::table('broadcast_campaigns')->where('id', $id)->first(['status', 'sent_count', 'failed_count', 'total_contacts']);
        if ($c) {
            GoEngineBridge::publish($tenantId, 'campaign', ['id' => $id] + (array) $c);
        }
    }

    /** @return array{0: ?string, 1: string} id da mensagem no canal e como foi (text, media, template) */
    private function send(object $driver, array $channel, array $contact, array $campaign, array $vars = []): array
    {
        $text = self::personalize((string) ($campaign['message'] ?? ''), $contact, $vars);
        $media = $campaign['media_url'] ?? null;

        if ($driver instanceof EmailDriver) {
            return [$driver->sendEmail($channel, $contact, $text, (string) $campaign['name'], $media ? [[$media, null]] : []), 'text'];
        }
        if ($driver instanceof WabaDriver) {
            return $this->sendWaba($driver, $channel, $contact, $campaign, $text, $media, $vars);
        }
        if ($media) {
            return [$driver->sendMedia($channel, $contact, $media, ChannelManager::mediaKind($campaign['media_type'] ?? null), $text !== '' ? $text : null, null), 'media'];
        }

        return [$driver->sendText($channel, $contact, $text), 'text'];
    }

    /**
     * Adiciona um contato ao grupo da campanha. Quem não aceita ser adicionado por desconhecidos
     * recebe o link de convite, quando a campanha permite; quem já está no grupo conta como feito.
     *
     * @return array{0: ?string, 1: string} id da mensagem de convite (se houve) e como foi (added, member, invite)
     */
    private function addToGroup(object $driver, array $channel, array $contact, array $campaign): array
    {
        if (! $driver instanceof ChannelAdmin) {
            throw new InvalidArgumentException('Este canal não gerencia grupos pela API.');
        }
        $phone = preg_replace('/\D+/', '', (string) ($contact['phone'] ?? ''));
        if ($phone === '') {
            throw new InvalidArgumentException('Contato sem telefone.');
        }
        $group = (string) $campaign['target_group_id'];
        if (in_array('group_add', $driver->adminActions($channel), true)) {
            return $this->addToGroupNative($driver, $channel, $contact, $campaign, $phone, $group);
        }
        try {
            $res = $driver->admin($channel, 'group_participants', ['group_id' => $group, 'op' => 'add', 'phones' => [$phone]]);
        } catch (Throwable $e) {
            if (preg_match('/rate-overlimit|too many|\b429\b/i', $e->getMessage())) {
                throw new RateLimited('O WhatsApp limitou as adições deste número: campanha pausada. Espere algumas horas antes de continuar.');
            }
            throw $e;
        }
        $error = (int) ($res['results'][0]['error'] ?? 0);
        if ($error === 0) {
            return [null, 'added'];
        }
        if ($error === 409) {
            return [null, 'member'];
        }
        if ($error === 403 && ! empty($campaign['invite_fallback'])) {
            $link = $this->inviteLinks[$campaign['id']] ??= (string) ($driver->admin($channel, 'group_invite', ['group_id' => $group])['link'] ?? '');
            if ($link === '') {
                throw new InvalidArgumentException('A pessoa não aceita ser adicionada e não foi possível gerar o link de convite.');
            }
            $text = trim((string) ($campaign['message'] ?? '')) ?: 'Olá! Este é o convite para entrar no grupo '.$campaign['target_group_name'].':';

            return [$driver->sendText($channel, $contact, self::personalize($text, $contact)."\n".$link), 'invite'];
        }

        throw new InvalidArgumentException(match ($error) {
            403 => 'A pessoa não aceita ser adicionada a grupos por quem não está na agenda dela.',
            401 => 'A pessoa bloqueou este número.',
            404 => 'O número não tem WhatsApp.',
            408 => 'A pessoa saiu do grupo há pouco tempo e ainda não pode ser adicionada de novo.',
            default => "O WhatsApp recusou a adição (código {$error}).",
        });
    }

    /**
     * Adição feita pela própria API BOB (rota /tools/group/add): ela adiciona, manda o link de
     * convite para quem recusa e devolve o que aconteceu com a pessoa.
     *
     * @return array{0: null, 1: string}
     */
    private function addToGroupNative(ChannelAdmin $driver, array $channel, array $contact, array $campaign, string $phone, string $group): array
    {
        $text = trim((string) ($campaign['message'] ?? '')) ?: 'Olá! Este é o convite para entrar no grupo '.$campaign['target_group_name'].':';
        try {
            $res = $driver->admin($channel, 'group_add', [
                'group_id' => $group,
                'phone' => $phone,
                'invite_fallback' => ! empty($campaign['invite_fallback']),
                'invite_text' => self::personalize($text, $contact),
            ]);
        } catch (Throwable $e) {
            if (preg_match('/rate-overlimit|too many|\b429\b/i', $e->getMessage())) {
                throw new RateLimited('O WhatsApp limitou as adições deste número: campanha pausada. Espere algumas horas antes de continuar.');
            }
            throw $e;
        }
        $status = (string) ($res['status'] ?? 'failed');
        if (in_array($status, ['added', 'member'], true)) {
            return [null, $status];
        }
        if ($status === 'invited') {
            return [null, 'invite'];
        }
        $detail = trim((string) ($res['detail'] ?? ''));

        throw new InvalidArgumentException($detail !== '' ? mb_strtoupper(mb_substr($detail, 0, 1)).mb_substr($detail, 1).'.' : 'O WhatsApp recusou a adição.');
    }

    /**
     * WhatsApp oficial: quem escreveu nas últimas 24 h recebe a mensagem livre (atendimento,
     * grátis até a franquia do mês); os demais recebem o modelo aprovado. Sem modelo, quem está
     * fora da janela é pulado (a Meta recusaria a mensagem).
     */
    private function sendWaba(WabaDriver $driver, array $channel, array $contact, array $campaign, string $text, ?string $media, array $vars = []): array
    {
        $template = $campaign['template_params'] ? (array) json_decode((string) $campaign['template_params'], true) : null;
        $hasFree = $text !== '' || ($media && ! ($template['header_format'] ?? null));

        if ($hasFree && MetaCosts::inWindow((string) $contact['id'])) {
            if ($media && ! ($template['header_format'] ?? null)) {
                return [$driver->sendMedia($channel, $contact, $media, ChannelManager::mediaKind($campaign['media_type'] ?? null), $text !== '' ? $text : null, null), 'media'];
            }

            return [$driver->sendText($channel, $contact, $text), 'text'];
        }
        if (! $template || empty($template['name'])) {
            throw new OutsideWindow('Fora da janela de 24 h (o contato não escreveu nas últimas 24 horas). Escolha um modelo aprovado para alcançar esses contatos.');
        }
        if ($this->costs->blocked($channel)) {
            throw new BudgetReached('Limite de gastos do mês com a Meta atingido: campanha pausada. Aumente o limite em Custos do WhatsApp ou retome no próximo mês.');
        }

        $components = [];
        if (! empty($template['header_format']) && $media) {
            $format = (string) $template['header_format'];
            $components[] = ['type' => 'header', 'parameters' => [['type' => $format, $format => ['link' => $media]]]];
        }
        if (! empty($template['body'])) {
            $components[] = ['type' => 'body', 'parameters' => array_map(
                fn ($v) => ['type' => 'text', 'text' => self::personalize((string) $v, $contact, $vars) ?: '-'],
                (array) $template['body']
            )];
        }
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        $to = (string) ($meta['wa_id'] ?? $contact['phone'] ?? '');
        if ($to === '') {
            throw new InvalidArgumentException('Contato sem telefone.');
        }

        return [$driver->sendTemplate($channel, $to, (string) $template['name'], (string) ($template['language'] ?? 'pt_BR'), $components), 'template'];
    }

    /**
     * {{nome}}, {{primeiro_nome}}, {{telefone}} e {{email}}, mais as colunas da planilha da
     * campanha ({{numero_do_pedido}}), que têm prioridade.
     */
    public static function personalize(string $text, array $contact, array $vars = []): string
    {
        $name = trim((string) ($contact['name'] ?? ''));
        $pairs = [];
        foreach ($vars as $key => $value) {
            $pairs['{{'.$key.'}}'] = (string) $value;
        }

        return strtr($text, $pairs + [
            '{{nome}}' => $name,
            '{{primeiro_nome}}' => $name === '' ? '' : explode(' ', $name)[0],
            '{{telefone}}' => (string) ($contact['phone'] ?? ''),
            '{{email}}' => (string) ($contact['email'] ?? ''),
        ]);
    }

    /**
     * Recibos do canal (entregue, lida) das mensagens de campanha: alimentam o funil.
     *
     * @param  array<string, string>  $statuses  id da mensagem no canal => sent, delivered, read ou failed
     */
    public static function receipts(array $statuses): void
    {
        $ids = array_keys(array_filter($statuses, fn ($s) => in_array($s, ['delivered', 'read'], true)));
        if ($ids === []) {
            return;
        }
        $now = now();
        foreach (DB::table('broadcast_recipients')->whereIn('waba_message_id', array_map('strval', $ids))->get(['id', 'campaign_id', 'waba_message_id', 'delivered_at', 'read_at']) as $r) {
            $read = $statuses[$r->waba_message_id] === 'read';
            $patch = [];
            $inc = [];
            if (! $r->delivered_at) {
                $patch['delivered_at'] = $now;
                $inc[] = 'delivered_count';
            }
            if ($read && ! $r->read_at) {
                $patch['read_at'] = $now;
                $inc[] = 'read_count';
            }
            if ($patch === [] || DB::table('broadcast_recipients')->where('id', $r->id)->whereNull(array_key_exists('read_at', $patch) ? 'read_at' : 'delivered_at')->update($patch) === 0) {
                continue;
            }
            foreach ($inc as $column) {
                DB::table('broadcast_campaigns')->where('id', $r->campaign_id)->increment($column);
            }
        }
    }

    /** O contato respondeu: conta como resposta das campanhas que ele recebeu nos últimos 3 dias. */
    public static function replied(string $contactId): void
    {
        DB::table('broadcast_recipients')->where('contact_id', $contactId)->where('status', 'sent')
            ->whereNull('replied_at')->where('sent_at', '>=', now()->subDays(3))
            ->update(['replied_at' => now()]);
    }

    /**
     * Funil e lista de envios da campanha.
     *
     * @param  array{status?: string, search?: string, page?: int}  $filters
     */
    public function report(string $id, array $filters = []): array
    {
        $base = DB::table('broadcast_recipients')->where('campaign_id', $id);
        $by = (clone $base)->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n)->all();
        $funnel = [
            'total' => array_sum($by),
            'sent' => (int) ($by['sent'] ?? 0),
            'delivered' => (clone $base)->whereNotNull('delivered_at')->count(),
            'read' => (clone $base)->whereNotNull('read_at')->count(),
            'replied' => (clone $base)->whereNotNull('replied_at')->count(),
            'failed' => (int) ($by['failed'] ?? 0),
            'skipped' => (int) ($by['skipped'] ?? 0),
            'pending' => (int) ($by['pending'] ?? 0) + (int) ($by['sending'] ?? 0),
            'cancelled' => (int) ($by['cancelled'] ?? 0) + (int) ($by['expired'] ?? 0),
        ];
        $page = max(1, (int) ($filters['page'] ?? 1));
        $rows = $this->recipientsQuery($id, $filters)->forPage($page, 50)->get()->map(fn ($r) => (array) $r)->all();

        return ['campaign' => $this->campaign($id), 'funnel' => $funnel, 'recipients' => $rows, 'page' => $page,
            'total_rows' => $this->recipientsQuery($id, $filters)->count()];
    }

    /** Todos os envios da campanha para a planilha exportada. */
    public function exportRows(string $id): array
    {
        return $this->recipientsQuery($id, [])->limit(self::MAX_RECIPIENTS)->get()->map(fn ($r) => (array) $r)->all();
    }

    private function recipientsQuery(string $id, array $filters)
    {
        $q = DB::table('broadcast_recipients as r')->leftJoin('contacts as c', 'c.id', '=', 'r.contact_id')
            ->where('r.campaign_id', $id)
            ->select(['r.id', 'r.contact_id', 'c.name', 'c.phone', 'c.email', 'r.status', 'r.send_mode', 'r.sent_at', 'r.delivered_at', 'r.read_at', 'r.replied_at', 'r.error_message'])
            ->orderBy('r.created_at')->orderBy('r.id');
        $status = (string) ($filters['status'] ?? '');
        match ($status) {
            'delivered', 'read', 'replied' => $q->whereNotNull('r.'.$status.'_at'),
            'pending' => $q->whereIn('r.status', ['pending', 'sending']),
            'sent', 'failed', 'skipped', 'cancelled', 'expired' => $q->where('r.status', $status),
            default => null,
        };
        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $digits = (string) preg_replace('/\D+/', '', $search);
            $q->where(function ($w) use ($search, $digits) {
                $w->where('c.name', 'like', '%'.$search.'%');
                if ($digits !== '') {
                    $w->orWhere('c.phone', 'like', '%'.$digits.'%');
                }
            });
        }

        return $q;
    }

    private function finish(string $id, string $status, ?string $error = null): void
    {
        $values = ['status' => $status, 'completed_at' => now(), 'updated_at' => now()];
        if ($error !== null) {
            $values['last_error'] = $error;
        }
        DB::table('broadcast_campaigns')->where('id', $id)->update($values);
    }

    /**
     * Destinatários presos em "sending" (o processo caiu no meio do envio) viram falha: a mensagem
     * pode ter saído, então não é reenviada para não duplicar.
     */
    public function recover(): int
    {
        $stuck = DB::table('broadcast_recipients')->where('status', 'sending')->get(['id', 'campaign_id']);
        foreach ($stuck as $r) {
            DB::table('broadcast_recipients')->where('id', $r->id)->update(['status' => 'failed', 'error_message' => 'Envio interrompido; confira se a mensagem chegou.']);
            DB::table('broadcast_campaigns')->where('id', $r->campaign_id)->increment('failed_count');
        }

        return $stuck->count();
    }
}
