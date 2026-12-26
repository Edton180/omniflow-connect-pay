<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Flows;

use App\Data\Schema;
use App\Data\Store;
use App\Services\AI\AiProviders;
use App\Services\Channels\AttendanceMessages;
use App\Services\Channels\BusinessHours;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\EvaluationService;
use App\Services\Channels\MenuRouter;
use App\Services\Channels\MetaCosts;
use App\Services\Channels\WabaFlows;
use App\Services\Events\EventBus;
use App\Services\Sequences\SequenceService;
use App\Services\Tickets\TicketDistributor;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Executa os fluxos desenhados em Fluxos do robô. O fluxo é um grafo (blocos e ligações) salvo em
 * flows.nodes/edges; a posição de cada conversa fica em flow_sessions (bloco atual e variáveis).
 *
 * Blocos que esperam o cliente (pergunta e menu) param o fluxo até a próxima mensagem.
 */
class FlowRunner
{
    /** Blocos seguidos de uma vez, para um fluxo com laço não travar a conversa. */
    private const MAX_STEPS = 40;

    /** Opções inválidas no menu antes de seguir pela saída "Não entendeu" (ou chamar um atendente). */
    private const MAX_INVALID = 3;

    private Store $db;

    /**
     * Modo de teste (botão Testar do editor): nada sai para o cliente nem para outros sistemas.
     * Mensagens especiais viram texto e ações (fila, CRM, etiqueta...) só são descritas com "⚙️".
     */
    private bool $dry = false;

    /** @var (callable(string): void)|null resposta do teste, para as mensagens especiais */
    private $dryReply = null;

    public function __construct()
    {
        $this->db = Store::system();
    }

    /**
     * @param  callable(string): void  $reply  envia um texto ao contato
     * @param  array{off_hours?: bool}  $context  off_hours: mensagem chegou fora do horário de atendimento
     * @return bool|null null quando nenhum fluxo cuida desta conversa (segue o menu antigo/IA)
     */
    public function handle(array $channel, array $ticket, array $contact, string $text, bool $isNew, callable $reply, array $context = []): ?bool
    {
        $offHours = ! empty($context['off_hours']);
        $session = DB::table('flow_sessions')->where('ticket_id', $ticket['id'])->where('status', 'waiting')->orderByDesc('created_at')->first();
        // Fora do horário só continua o fluxo que começou fora do horário; os outros esperam o aviso padrão
        if ($session && $offHours && empty($this->vars((array) $session)['_off_hours'])) {
            return null;
        }
        if ($session) {
            // Um atendente assumiu: o robô sai da conversa
            if (! empty($ticket['assigned_to'])) {
                DB::table('flow_sessions')->where('id', $session->id)->update(['status' => 'stopped', 'updated_at' => now()]);

                return null;
            }
            $flow = $this->flow($session->flow_id, ! empty($this->vars((array) $session)['_sub']));
            if (! $flow) {
                DB::table('flow_sessions')->where('id', $session->id)->update(['status' => 'stopped', 'updated_at' => now()]);

                return null;
            }

            return $this->resume($flow, (array) $session, $channel, $ticket, $contact, $text, $reply);
        }
        if (! empty($ticket['assigned_to'])) {
            return null;
        }
        $flow = $this->pick($channel, $ticket, $contact, $text, $isNew, $offHours);
        if (! $flow) {
            return null;
        }
        $start = collect($flow['nodes'])->firstWhere('type', 'start');
        if (! $start) {
            return null;
        }
        $id = Schema::newId();
        DB::table('flow_sessions')->insert([
            'id' => $id, 'tenant_id' => $ticket['tenant_id'], 'flow_id' => $flow['id'], 'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'],
            'current_node' => $start['id'], 'status' => 'running', 'variables' => json_encode($offHours ? ['_off_hours' => true] : []), 'steps' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('flows')->where('id', $flow['id'])->increment('execution_count');
        $session = (array) DB::table('flow_sessions')->where('id', $id)->first();

        return $this->walk($flow, $session, $this->next($flow, $start['id']), $channel, $ticket, $contact, $reply);
    }

    /**
     * Começa um fluxo escolhido (mensagem agendada, sequência) na conversa do contato, mesmo inativo
     * ou com outro gatilho. Uma sessão parada esperando resposta nesta conversa é encerrada antes.
     */
    public function start(string $flowId, array $channel, array $ticket, array $contact): bool
    {
        $flow = $this->flow($flowId, true);
        if (! $flow || ($flow['tenant_id'] ?? null) !== ($ticket['tenant_id'] ?? null)) {
            throw new \InvalidArgumentException('Fluxo não encontrado.');
        }
        $start = collect($flow['nodes'])->firstWhere('type', 'start');
        if (! $start) {
            throw new \InvalidArgumentException('O fluxo não tem bloco de início.');
        }
        DB::table('flow_sessions')->where('ticket_id', $ticket['id'])->whereIn('status', ['waiting', 'delayed', 'running'])
            ->update(['status' => 'stopped', 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('flow_sessions')->insert([
            'id' => $id, 'tenant_id' => $ticket['tenant_id'], 'flow_id' => $flow['id'], 'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'],
            'current_node' => $start['id'], 'status' => 'running', 'variables' => json_encode([]), 'steps' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('flows')->where('id', $flow['id'])->increment('execution_count');
        $session = (array) DB::table('flow_sessions')->where('id', $id)->first();
        $channels = app(ChannelManager::class);

        return $this->walk($flow, $session, $this->next($flow, $start['id']), $channel, $ticket, $contact, fn (string $t) => $channels->reply($ticket, $t));
    }

    /** Gatilhos do fluxo (Fluxos do robô › Quando o fluxo começa). */
    public const TRIGGERS = ['new_ticket', 'keyword', 'ad', 'off_hours'];

    /**
     * Fluxo ativo que vale para esta conversa. Na ordem: palavra-chave, anúncio (atendimento novo
     * que veio de clique para WhatsApp) e "todo atendimento novo". Fora do horário só valem os
     * fluxos "fora do horário", e só no atendimento novo.
     */
    private function pick(array $channel, array $ticket, array $contact, string $text, bool $isNew, bool $offHours = false): ?array
    {
        $rows = DB::table('flows')->where('tenant_id', $channel['tenant_id'])->where('is_active', true)
            ->orderByDesc('priority')->orderBy('created_at')->get();
        $word = MenuRouter::normalize($text);
        $phone = preg_replace('/\D/', '', (string) ($contact['phone'] ?? ''));
        $ad = is_array($ticket['ad_referral'] ?? null) ? $ticket['ad_referral'] : (json_decode((string) ($ticket['ad_referral'] ?? ''), true) ?: []);
        $candidates = [];
        $fromAd = [];
        $fromAdExact = [];
        foreach ($rows as $row) {
            $flow = $this->decode((array) $row);
            $channels = $flow['channel_ids'];
            if ($channels && ! in_array($channel['id'], $channels, true)) {
                continue;
            }
            $start = collect($flow['nodes'])->firstWhere('type', 'start');
            // Número de teste: enquanto preenchido, o fluxo só roda para esse número
            $test = preg_replace('/\D/', '', (string) ($start['data']['test_phone'] ?? ''));
            if ($test !== '' && ! str_ends_with($phone, $test) && ! str_ends_with($test, $phone ?: '#')) {
                continue;
            }
            $trigger = ($flow['trigger_type'] ?? null) ?: 'new_ticket';
            if ($offHours !== ($trigger === 'off_hours')) {
                continue;
            }
            if ($trigger === 'keyword') {
                if (self::keywordMatches($word, (string) ($flow['trigger_value'] ?? ''), ($flow['trigger_options']['match'] ?? 'exact') === 'contains')) {
                    return $flow;
                }
            } elseif ($trigger === 'ad') {
                $ids = array_filter(array_map('trim', explode(',', (string) ($flow['trigger_value'] ?? ''))));
                // fluxo do anúncio escolhido vale antes do fluxo de "qualquer anúncio"
                if ($isNew && $ad && $ids && in_array((string) ($ad['source_id'] ?? ''), $ids, true)) {
                    $fromAdExact[] = $flow;
                } elseif ($isNew && $ad && ! $ids) {
                    $fromAd[] = $flow;
                }
            } elseif ($isNew) {
                $candidates[] = $flow;
            }
        }

        return $fromAdExact[0] ?? $fromAd[0] ?? $candidates[0] ?? null;
    }

    /** Palavra-chave: a mensagem inteira igual a uma das palavras, ou (contains) a palavra em qualquer parte. */
    public static function keywordMatches(string $normalizedText, string $keywords, bool $contains = false): bool
    {
        if ($normalizedText === '') {
            return false;
        }
        foreach (explode(',', $keywords) as $k) {
            $k = MenuRouter::normalize($k);
            if ($k === '') {
                continue;
            }
            if ($k === $normalizedText || ($contains && preg_match('/(^|[^\p{L}\p{N}])'.preg_quote($k, '/').'($|[^\p{L}\p{N}])/u', $normalizedText))) {
                return true;
            }
        }

        return false;
    }

    private function resume(array $flow, array $session, array $channel, array $ticket, array $contact, string $text, callable $reply): bool
    {
        $node = $this->node($flow, (string) $session['current_node']);
        $vars = $this->vars($session);
        if (! $node) {
            $this->finish($session, 'done');

            return false;
        }
        $data = $node['data'] ?? [];
        DB::table('flow_sessions')->where('id', $session['id'])->update(['status' => 'running', 'updated_at' => now()]);

        if ($node['type'] === 'question') {
            $answer = trim($text);
            if (! self::valid($answer, (string) ($data['validate'] ?? ''))) {
                $tries = (int) ($vars['_invalid'] ?? 0) + 1;
                $this->saveVars($session, ['_invalid' => $tries] + $vars);
                if ($tries >= self::MAX_INVALID) {
                    $reply('👨‍💼 Vou chamar um atendente para te ajudar.');
                    $this->finish($session, 'done');

                    return true;
                }
                $reply('⚠️ Não parece um valor válido. Tente de novo:');
                $this->wait($session, $node['id']);

                return true;
            }
            unset($vars['_invalid']);
            $var = self::slug((string) ($data['variable'] ?? '')) ?: 'resposta';
            $vars[$var] = $answer;
            $this->saveVars($session, $vars);
            $field = (string) ($data['save_to'] ?? '');
            if ($this->dry) {
                // teste: não grava no contato
            } elseif ($answer !== '' && in_array($field, ['name', 'email', 'phone'], true)) {
                $this->db->update('contacts', $contact['id'], [$field => mb_substr($answer, 0, 190)]);
                $contact[$field] = $answer;
            } elseif ($answer !== '' && str_starts_with($field, 'custom:') && ($key = self::slug(substr($field, 7))) !== '') {
                // Campo personalizado do contato (ex.: CPF)
                $this->db->mergeJson('contacts', $contact['id'], 'custom_fields', [$key => mb_substr($answer, 0, 190)]);
            }

            return $this->walk($flow, $this->session($session['id']), $this->next($flow, $node['id']), $channel, $ticket, $contact, $reply);
        }

        if ($node['type'] === 'menu') {
            $dynamic = self::isDynamic($data);
            $options = $dynamic ? (array) ($vars['_options'][$node['id']] ?? []) : (is_array($data['options'] ?? null) ? $data['options'] : []);
            if ($dynamic) {
                $node['data']['options'] = $options;
            }
            $choice = self::choose($options, $text);
            // "menu", "voltar", "0"... voltam ao começo do fluxo
            if ($choice === null && in_array(MenuRouter::normalize($text), ['menu', 'inicio', 'voltar', '0', '#'], true)) {
                $start = collect($flow['nodes'])->firstWhere('type', 'start');
                $this->saveVars($session, array_diff_key($vars, ['_invalid' => 1]));

                return $this->walk($flow, $this->session($session['id']), $start ? $this->next($flow, $start['id']) : null, $channel, $ticket, $contact, $reply);
            }
            if ($choice === null) {
                $tries = (int) ($vars['_invalid'] ?? 0) + 1;
                $vars['_invalid'] = $tries;
                $this->saveVars($session, $vars);
                if ($tries >= self::MAX_INVALID) {
                    unset($vars['_invalid']);
                    $this->saveVars($session, $vars);
                    $target = $this->next($flow, $node['id'], 'invalid');
                    if ($target) {
                        return $this->walk($flow, $this->session($session['id']), $target, $channel, $ticket, $contact, $reply);
                    }
                    $reply('👨‍💼 Vou chamar um atendente para te ajudar.');
                    $this->finish($session, 'done');

                    return true;
                }
                $reply("❓ Não entendi. Responda com o número de uma opção.\n\n".$this->menuText($node, $contact, $vars, $ticket));
                $this->wait($session, $node['id']);

                return true;
            }
            unset($vars['_invalid']);
            $var = self::slug((string) ($data['variable'] ?? ''));
            if ($var !== '') {
                $vars[$var] = (string) ($choice['label'] ?? '');
                if ($dynamic) {
                    // valor do sistema externo (ex.: código do produto) além do texto mostrado
                    $vars[$var.'_valor'] = (string) ($choice['value'] ?? $choice['label'] ?? '');
                }
            }
            unset($vars['_options'][$node['id']]);
            $this->saveVars($session, $vars);

            return $this->walk($flow, $this->session($session['id']), $this->next($flow, $node['id'], $dynamic ? 'chosen' : (string) $choice['id']), $channel, $ticket, $contact, $reply);
        }

        return $this->walk($flow, $session, $this->next($flow, $node['id']), $channel, $ticket, $contact, $reply);
    }

    /** Segue os blocos a partir de $nodeId até um que espera o cliente ou até o fim. */
    private function walk(array $flow, array $session, ?string $nodeId, array $channel, array $ticket, array $contact, callable $reply): bool
    {
        $steps = 0;
        while ($nodeId !== null && $steps++ < self::MAX_STEPS) {
            $node = $this->node($flow, $nodeId);
            if (! $node) {
                break;
            }
            $data = $node['data'] ?? [];
            $vars = $this->vars($this->session($session['id']));
            $say = fn (string $t) => $this->fill($t, $contact, $vars, $ticket);
            DB::table('flow_sessions')->where('id', $session['id'])->update(['current_node' => $node['id'], 'steps' => DB::raw('steps + 1'), 'updated_at' => now()]);

            try {
                if ($this->dry && ($done = $this->dryStep($node, $data, $say, $reply, $session)) !== null) {
                    if ($done) {
                        return true;
                    }
                    $nodeId = $this->next($flow, $node['id'], $node['type'] === 'webhook' ? 'ok' : null);

                    continue;
                }
                switch ($node['type']) {
                    case 'message':
                        if (($t = self::variation($data)) !== '') {
                            $reply($say($t));
                        }
                        break;

                    case 'media':
                        $url = trim((string) ($data['url'] ?? ''));
                        if ($url !== '') {
                            $this->db->insert('messages', [
                                'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'is_from_contact' => false, 'status' => 'sending',
                                'content' => $say(trim((string) ($data['caption'] ?? ''))) ?: '📎',
                                'media_url' => $url,
                                'media_type' => in_array($data['media_type'] ?? '', ['image', 'video', 'audio', 'document'], true) ? $data['media_type'] : 'document',
                            ]);
                        }
                        break;

                    case 'template':
                        // Modelo aprovado do WhatsApp oficial (sai mesmo fora da janela de 24 h); outra conexão recebe o texto alternativo
                        $name = trim((string) ($data['template_name'] ?? ''));
                        if ($name !== '' && MetaCosts::isWaba($channel) && ($data['channel_id'] ?? null) === ($channel['id'] ?? null)) {
                            $params = [];
                            foreach ((array) ($data['params'] ?? []) as $key => $value) {
                                $params[] = ['type' => 'text', 'text' => $say((string) $value) ?: '-'] + (ctype_digit((string) $key) ? [] : ['parameter_name' => (string) $key]);
                            }
                            $this->rich($ticket, $contact, '[Modelo '.$name.']', ['type' => 'template', 'templateName' => $name, 'languageCode' => (string) ($data['template_language'] ?? '') ?: 'pt_BR',
                                'components' => $params ? [['type' => 'body', 'parameters' => $params]] : []]);
                        } elseif (($t = trim((string) ($data['text'] ?? ''))) !== '') {
                            $reply($say($t));
                        }
                        break;

                    case 'question':
                        $reply($say(trim((string) ($data['text'] ?? '')) ?: 'Pode me responder, por favor?'));
                        $this->wait($session, $node['id']);

                        return true;

                    case 'menu':
                        if (self::isDynamic($data)) {
                            // Opções vindas de outro sistema (GET que devolve uma lista em JSON)
                            $options = $this->fetchOptions($data, $contact, $vars, $ticket);
                            if (! $options) {
                                $target = $this->next($flow, $node['id'], 'fail');
                                if ($target) {
                                    $nodeId = $target;

                                    continue 2;
                                }
                                $reply('⚠️ Opções indisponíveis no momento. Vou chamar um atendente.');
                                $this->finish($session, 'done');

                                return true;
                            }
                            $vars['_options'] = [$node['id'] => $options] + (array) ($vars['_options'] ?? []);
                            $this->saveVars($session, $vars);
                            $node['data']['options'] = $options;
                        }
                        $this->sendMenu($node, $ticket, $contact, $vars, $reply);
                        $this->wait($session, $node['id']);

                        return true;

                    case 'location':
                        if (is_numeric($data['latitude'] ?? null) && is_numeric($data['longitude'] ?? null)) {
                            $this->rich($ticket, $contact, '📍 '.($data['name'] ?? 'Localização'), ['type' => 'location', 'location' => [
                                'latitude' => (float) $data['latitude'], 'longitude' => (float) $data['longitude'], 'name' => (string) ($data['name'] ?? ''), 'address' => (string) ($data['address'] ?? ''),
                            ]]);
                        }
                        break;

                    case 'contact':
                        if (trim((string) ($data['phone'] ?? '')) !== '') {
                            $this->rich($ticket, $contact, '👤 '.($data['name'] ?? $data['phone']), ['type' => 'contact', 'contact' => ['name' => (string) ($data['name'] ?? ''), 'phone' => (string) $data['phone']]]);
                        }
                        break;

                    case 'pix':
                        if (trim((string) ($data['key'] ?? '')) !== '') {
                            $this->rich($ticket, $contact, $say(trim((string) ($data['text'] ?? '')) ?: '💠 Pagamento por Pix'), ['type' => 'pix', 'pix' => [
                                'key' => (string) $data['key'], 'key_type' => (string) ($data['key_type'] ?? 'EVP'), 'name' => (string) ($data['name'] ?? ''),
                            ]]);
                        }
                        break;

                    case 'wait':
                        // Continua sozinho depois do tempo (comando flows:resume, de minuto em minuto)
                        DB::table('flow_sessions')->where('id', $session['id'])->update([
                            'status' => 'delayed', 'current_node' => $node['id'], 'updated_at' => now(),
                            'resume_at' => now()->utc()->addMinutes(max(1, min(10080, (int) ($data['minutes'] ?? 1))))->format('Y-m-d H:i:s'),
                        ]);

                        return true;

                    case 'condition':
                        $nodeId = $this->next($flow, $node['id'], self::test($data, $vars, $contact) ? 'yes' : 'no');

                        continue 2;

                    case 'hours':
                        $nodeId = $this->next($flow, $node['id'], self::withinHours($data, (string) $ticket['tenant_id']) ? 'open' : 'closed');

                        continue 2;

                    case 'subflow':
                        // Outro fluxo da empresa continua a conversa a partir do Início dele
                        $target = ! empty($data['flow_id']) && $data['flow_id'] !== $flow['id'] ? $this->flow((string) $data['flow_id'], true) : null;
                        $targetStart = $target && $target['tenant_id'] === $ticket['tenant_id'] ? collect($target['nodes'])->firstWhere('type', 'start') : null;
                        if (! $targetStart) {
                            break;
                        }
                        // Fluxo chamado por outro pode estar desligado (só roda quando chamado): a marca _sub deixa a conversa seguir nele
                        DB::table('flow_sessions')->where('id', $session['id'])->update(['flow_id' => $target['id'], 'variables' => json_encode($vars + ['_sub' => 1]), 'updated_at' => now()]);
                        DB::table('flows')->where('id', $target['id'])->increment('execution_count');
                        $flow = $target;
                        $nodeId = $this->next($flow, $targetStart['id']);

                        continue 2;

                    case 'ai':
                        // Passa a conversa para um agente de IA (Chatbot › Agentes de IA); o robô do fluxo sai
                        $agent = ! empty($data['ai_agent_id']) ? DB::table('ai_agents')->where('id', $data['ai_agent_id'])->where('tenant_id', $ticket['tenant_id'])->first() : null;
                        if (($t = trim((string) ($data['text'] ?? ''))) !== '') {
                            $reply($say($t));
                        }
                        if ($agent) {
                            $now = now()->utc()->format('Y-m-d H:i:s.u');
                            $values = ['agent_id' => $agent->id, 'is_ai_active' => true, 'reason' => 'flow', 'updated_at' => $now];
                            DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->exists()
                                ? DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->update($values)
                                : DB::table('ticket_ai_sessions')->insert($values + ['id' => Schema::newId(), 'ticket_id' => $ticket['id'], 'tenant_id' => $ticket['tenant_id'], 'created_at' => $now]);
                        }
                        $this->finish($session, 'done');

                        return true;

                    case 'stop_bot':
                        // A partir daqui nenhum robô (fluxo, menu ou IA) responde este contato; a conversa vai para a equipe
                        $this->db->update('contacts', $contact['id'], ['bot_disabled' => true]);
                        if (($t = trim((string) ($data['text'] ?? ''))) !== '') {
                            $reply($say($t));
                        }
                        $this->finish($session, 'done');
                        $fresh = $this->db->find('tickets', $ticket['id']) ?? $ticket;
                        if (empty($fresh['assigned_to']) && app(TicketDistributor::class)->assign($fresh) === null) {
                            app(AttendanceMessages::class)->onTicketOpened($fresh);
                        }

                        return true;

                    case 'queue':
                        $queue = ! empty($data['queue_id']) ? DB::table('queues')->where('id', $data['queue_id'])->where('tenant_id', $ticket['tenant_id'])
                            ->where(fn ($q) => $q->whereNull('is_active')->orWhere('is_active', true))->first() : null;
                        if (! $queue) {
                            // Fila apagada ou desativada depois de salvar o fluxo: avisa em vez de deixar o ticket parado nela
                            $reply('⚠️ Fila indisponível no momento.');
                        } else {
                            // Sem texto no bloco vale a mensagem da fila (Filas › mensagem de direcionamento)
                            $t = trim((string) ($data['text'] ?? '')) ?: trim((string) ($queue->routing_message ?? ''));
                            if ($t !== '') {
                                $reply($say(str_replace('{queue_name}', (string) $queue->name, $t)));
                            }
                            // Horário da fila (Filas › Horário): fora dele o cliente fica sabendo que a resposta vem depois
                            $hours = json_decode((string) ($queue->business_hours ?? ''), true);
                            if (is_array($hours) && ! BusinessHours::isOpen(['business_hours' => $hours])) {
                                $reply(trim((string) ($hours['offline_message'] ?? '')) ?: "🌙 {$queue->name} está fora do horário agora. Sua mensagem fica na fila e respondemos assim que o setor abrir.");
                            }
                            // Pelo Store: a distribuição automática da fila entra em ação (Hooks)
                            $this->db->update('tickets', $ticket['id'], ['queue_id' => $queue->id]);
                        }
                        $this->finish($session, 'done');

                        return true;

                    case 'agent':
                        $agent = ! empty($data['agent_id']) ? DB::table('profiles')->where('id', $data['agent_id'])->where('tenant_id', $ticket['tenant_id'])->first() : null;
                        if (($t = trim((string) ($data['text'] ?? ''))) !== '') {
                            $reply($say($t));
                        }
                        if ($agent) {
                            $this->db->update('tickets', $ticket['id'], ['assigned_to' => $agent->id, 'status' => 'in_progress']);
                        }
                        $this->finish($session, 'done');

                        return true;

                    case 'webhook':
                        // Chamada HTTP (n8n, Make, sistema próprio): manda contato e variáveis; a resposta pode virar variável
                        $ok = $this->callWebhook($flow, $data, $ticket, $contact, $vars, $session);
                        $nodeId = $this->next($flow, $node['id'], $ok ? 'ok' : 'fail');

                        continue 2;

                    case 'ai_reply':
                        $prompt = $say(trim((string) ($data['text'] ?? '')));
                        if ($prompt !== '') {
                            $ai = app(AiProviders::class);
                            $answer = trim($ai->withFallback($ai->chain((string) $ticket['tenant_id']), 'Responda em português do Brasil, curto e direto.', $prompt, 600, 0.5)['text']);
                            $var = self::slug((string) ($data['variable'] ?? ''));
                            if ($var !== '') {
                                $this->saveVars($session, [$var => $answer] + $vars);
                            }
                            if (! empty($data['send']) && $answer !== '') {
                                $reply($answer);
                            }
                        }
                        break;

                    case 'crm':
                        // Oportunidade no CRM: cria o lead do contato na coluna escolhida ou move o que já existe
                        // Etapa de painel na lixeira não vale: o card sumiria do CRM e seria apagado com o painel
                        $column = ! empty($data['column_id']) ? DB::table('crm_columns')->leftJoin('crm_pipelines', 'crm_pipelines.id', '=', 'crm_columns.pipeline_id')
                            ->where('crm_columns.id', $data['column_id'])->where('crm_columns.tenant_id', $ticket['tenant_id'])
                            ->whereNull('crm_pipelines.deleted_at')->value('crm_columns.id') : null;
                        if ($column) {
                            // Lead do ticket atual (criado junto com o ticket); sem ele, o mais recente do contato
                            // Ignora cards na lixeira e negócios já ganhos/perdidos: aí abre um novo
                            $leads = DB::table('crm_leads')->where('tenant_id', $ticket['tenant_id'])->where('contact_id', $contact['id'])->whereNull('deleted_at')->where('status', 'open');
                            $lead = (clone $leads)->where('ticket_id', $ticket['id'])->value('id') ?? $leads->orderByDesc('created_at')->value('id');
                            $value = is_numeric($data['value'] ?? null) ? (float) $data['value'] : null;
                            $lead
                                ? $this->db->update('crm_leads', $lead, array_filter(['column_id' => $column, 'value' => $value, 'ticket_id' => $ticket['id']], fn ($v) => $v !== null))
                                : $this->db->insert('crm_leads', ['tenant_id' => $ticket['tenant_id'], 'column_id' => $column, 'contact_id' => $contact['id'], 'ticket_id' => $ticket['id'],
                                    'name' => (string) ($contact['name'] ?? $contact['phone'] ?? 'Contato'), 'phone' => $contact['phone'] ?? null, 'email' => $contact['email'] ?? null, 'value' => $value ?? 0, 'position' => 0]);
                        }
                        break;

                    case 'evaluation':
                        // Pesquisa de satisfação (Configurações › Avaliações)
                        if (! app(EvaluationService::class)->send($ticket)) {
                            $reply('⭐ A pesquisa de satisfação está desativada no momento.');
                        }
                        $this->finish($session, 'done');

                        return true;

                    case 'task':
                        $this->db->insert('tasks', [
                            'tenant_id' => $ticket['tenant_id'], 'title' => mb_substr($say(trim((string) ($data['text'] ?? '')) ?: 'Retornar contato de {name}'), 0, 190),
                            'description' => 'Criada pelo fluxo do robô.', 'status' => 'pending', 'priority' => in_array($data['priority'] ?? '', ['low', 'medium', 'high'], true) ? $data['priority'] : 'medium',
                            'due_at' => now()->addHours(max(1, min(8760, (int) ($data['hours'] ?? 24)))), 'assigned_to' => ($data['agent_id'] ?? null) ?: null,
                            'contact_id' => $contact['id'], 'ticket_id' => $ticket['id'],
                        ]);
                        break;

                    case 'waba_form':
                        // Formulário do WhatsApp oficial (Ferramentas › WhatsApp Flows)
                        $form = ! empty($data['flow_id']) ? WabaFlows::find((string) $data['flow_id']) : null;
                        if ($form && ($form['channel_id'] ?? null) === ($channel['id'] ?? null)) {
                            $rich = WabaFlows::richPayload($form, $say(trim((string) ($data['text'] ?? ''))) ?: null);
                            $this->db->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'is_from_contact' => false, 'status' => 'sending',
                                'content' => $rich['message'], 'payload' => ['rich' => $rich, 'flow_name' => $form['name']]]);
                        } else {
                            $reply('⚠️ Formulário indisponível no momento.');
                        }
                        break;

                    case 'note':
                        // A anotação precisa de autor: fica no nome de quem administra a empresa
                        $author = DB::table('user_roles')->where('user_roles.tenant_id', $ticket['tenant_id'])->where('user_roles.role', 'tenant_admin')->join('profiles', 'profiles.id', '=', 'user_roles.user_id')->value('profiles.id')
                            ?? DB::table('profiles')->where('tenant_id', $ticket['tenant_id'])->value('id');
                        if (($t = trim((string) ($data['text'] ?? ''))) !== '' && $author) {
                            $this->db->insert('contact_notes', ['tenant_id' => $ticket['tenant_id'], 'contact_id' => $contact['id'], 'created_by' => $author, 'content' => '🤖 '.$say($t)]);
                        }
                        break;

                    case 'schedule':
                        // Mensagem agendada para depois (retorno, lembrete); sai pelo mesmo canal
                        if (($t = trim((string) ($data['text'] ?? ''))) !== '' && ! empty($channel['id'])) {
                            $this->db->insert('scheduled_messages', ['tenant_id' => $ticket['tenant_id'], 'contact_id' => $contact['id'], 'channel_id' => $channel['id'], 'ticket_id' => $ticket['id'],
                                'body' => $say($t), 'status' => 'pending', 'send_at' => now()->utc()->addMinutes(max(1, min(525600, (int) ($data['minutes'] ?? 1440))))->format('Y-m-d H:i:s')]);
                        }
                        break;

                    case 'sequence':
                        // Inscreve o contato na sequência (Disparos › Sequências), só da mesma empresa
                        if (! empty($data['sequence_id']) && DB::table('sequences')->where('id', $data['sequence_id'])->where('tenant_id', $ticket['tenant_id'])->exists()) {
                            try {
                                app(SequenceService::class)->enroll((string) $data['sequence_id'], [$contact['id']], 'flow');
                            } catch (\InvalidArgumentException) {
                                // sequência sem etapas: segue o fluxo
                            }
                        }
                        break;

                    case 'tag':
                        $tags = array_values(array_filter(array_map('trim', is_array($data['tags'] ?? null) ? $data['tags'] : explode(',', (string) ($data['tags'] ?? '')))));
                        if ($tags) {
                            $fresh = $this->db->find('contacts', $contact['id']) ?? $contact;
                            $current = is_array($fresh['tags'] ?? null) ? $fresh['tags'] : [];
                            $contact['tags'] = array_values(array_unique(array_merge($current, $tags)));
                            $this->db->update('contacts', $contact['id'], ['tags' => $contact['tags']]);
                        }
                        break;

                    case 'end':
                        if (($t = trim((string) ($data['text'] ?? ''))) !== '') {
                            $reply($say($t));
                        }
                        $this->db->update('tickets', $ticket['id'], ['status' => 'closed', 'closed_at' => now(), 'close_reason' => trim((string) ($data['reason'] ?? '')) ?: null]);
                        $this->finish($session, 'done');

                        return true;
                }
            } catch (Throwable $e) {
                Log::warning('Bloco do fluxo falhou', ['flow_id' => $flow['id'], 'node' => $node['id'], 'error' => $e->getMessage()]);
            }
            $nodeId = $this->next($flow, $node['id']);
        }
        $this->finish($session, 'done');

        return true;
    }

    /**
     * Retoma as conversas paradas num bloco "Esperar" cujo tempo passou. Atendente que assumiu ou
     * atendimento encerrado no meio do caminho cancelam a continuação.
     */
    public function resumeDue(int $limit = 200): int
    {
        $cutoff = now()->utc()->format('Y-m-d H:i:s');
        $done = 0;
        foreach (DB::table('flow_sessions')->where('status', 'delayed')->where('resume_at', '<=', $cutoff)->orderBy('resume_at')->limit($limit)->get() as $row) {
            // Marca antes de seguir: duas rodadas ao mesmo tempo não repetem as mensagens
            if (! DB::table('flow_sessions')->where('id', $row->id)->where('status', 'delayed')->update(['status' => 'running', 'updated_at' => now()])) {
                continue;
            }
            $session = (array) $row;
            $ticket = $this->db->find('tickets', (string) $row->ticket_id);
            $flow = $this->flow((string) $row->flow_id, ! empty($this->vars((array) $row)['_sub']));
            $contact = $ticket ? $this->db->find('contacts', (string) $ticket['contact_id']) : null;
            $channels = app(ChannelManager::class);
            $channel = $ticket ? $channels->channelFor($ticket) : null;
            if (! $ticket || ! $flow || ! $contact || ! $channel || ! empty($ticket['assigned_to']) || ($ticket['status'] ?? '') === 'closed') {
                $this->finish($session, 'stopped');

                continue;
            }
            try {
                $this->walk($flow, $session, $this->next($flow, (string) $row->current_node), $channel, $ticket, $contact, fn (string $t) => $channels->reply($ticket, $t));
                $done++;
            } catch (Throwable $e) {
                Log::warning('Fluxo não retomou', ['session' => $row->id, 'error' => $e->getMessage()]);
                $this->finish($session, 'failed');
            }
        }

        return $done;
    }

    /** Menu em texto numerado, botões (até 3) ou lista, conforme o bloco. Canal sem suporte recebe o texto. */
    private function sendMenu(array $node, array $ticket, array $contact, array $vars, callable $reply): void
    {
        $data = $node['data'] ?? [];
        $options = array_values(is_array($data['options'] ?? null) ? $data['options'] : []);
        $style = (string) ($data['style'] ?? 'text');
        $head = $this->fill(trim((string) ($data['text'] ?? '')), $contact, $vars, $ticket) ?: 'Escolha uma opção:';
        if ($style === 'buttons' && $options && count($options) <= 3) {
            $this->rich($ticket, $contact, $head, ['type' => 'buttons', 'message' => $head,
                'buttons' => array_map(fn ($o) => ['id' => (string) $o['id'], 'title' => mb_substr((string) ($o['label'] ?? ''), 0, 20)], $options)]);

            return;
        }
        if ($style === 'list' && $options && count($options) <= 10) {
            $this->rich($ticket, $contact, $head, ['type' => 'list', 'message' => $head, 'listButtonText' => mb_substr((string) ($data['button'] ?? '') ?: 'Ver opções', 0, 20),
                'listSections' => [['title' => 'Opções', 'rows' => array_map(fn ($o) => ['id' => (string) $o['id'], 'title' => mb_substr((string) ($o['label'] ?? ''), 0, 24)], array_slice($options, 0, 10))]]]);

            return;
        }
        $reply($this->menuText($node, $contact, $vars, $ticket));
    }

    /** Menu com as opções vindas de outro sistema (Menu de opções › "Opções de outro sistema"). */
    public static function isDynamic(array $data): bool
    {
        return trim((string) ($data['source_url'] ?? '')) !== '';
    }

    /**
     * Busca as opções do menu: GET no endereço (com as variáveis preenchidas), lista em JSON no
     * caminho informado; cada item vira uma opção com o texto do campo escolhido. Até 30 opções.
     *
     * @return list<array{id: string, label: string, value: string}>
     */
    private function fetchOptions(array $data, array $contact, array $vars, array $ticket): array
    {
        $enc = fn (array $a) => array_map(fn ($v) => is_scalar($v) ? rawurlencode((string) $v) : $v, $a);
        $url = $this->fill(trim((string) ($data['source_url'] ?? '')), $enc($contact), $enc($vars), $ticket);
        if (! EventBus::allowedUrl($url)) {
            return [];
        }
        try {
            $res = Http::timeout(8)->acceptJson()->withoutRedirecting()->get($url);
        } catch (Throwable $e) {
            Log::info('Opções do menu não carregaram', ['url' => $url, 'error' => $e->getMessage()]);

            return [];
        }
        $path = trim((string) ($data['source_path'] ?? ''));
        $list = $res->successful() ? ($path !== '' ? data_get($res->json(), $path) : $res->json()) : null;
        if (! is_array($list) || ! array_is_list($list)) {
            return [];
        }
        $labelKey = trim((string) ($data['source_label'] ?? ''));
        $valueKey = trim((string) ($data['source_value'] ?? ''));
        $out = [];
        foreach (array_slice($list, 0, 30) as $i => $item) {
            $label = is_array($item) ? data_get($item, $labelKey !== '' ? $labelKey : 'name') : $item;
            if (! is_scalar($label) || trim((string) $label) === '') {
                continue;
            }
            $value = is_array($item) && $valueKey !== '' ? data_get($item, $valueKey) : $label;
            $out[] = ['id' => 'd'.($i + 1), 'label' => mb_substr(trim((string) $label), 0, 100), 'value' => mb_substr(is_scalar($value) ? (string) $value : '', 0, 190)];
        }

        return $out;
    }

    /**
     * Bloco no modo de teste: null = roda normalmente (mensagens, perguntas, condições...);
     * false = descreve a ação e segue; true = descreve e termina o fluxo (fila, atendente, encerrar...).
     */
    private function dryStep(array $node, array $data, callable $say, callable $reply, array $session): ?bool
    {
        $text = fn () => ($t = trim((string) ($data['text'] ?? ''))) !== '' ? $reply($say($t)) : null;
        $name = fn (string $table, ?string $id, string $col = 'name') => $id ? (string) DB::table($table)->where('id', $id)->value($col) : '';
        $act = fn (string $t) => $reply('⚙️ '.$t);
        $end = function () use ($session) {
            $this->finish($session, 'done');

            return true;
        };
        switch ($node['type']) {
            case 'media':
                $reply('📎 '.(trim($say((string) ($data['caption'] ?? ''))) ?: (string) ($data['url'] ?? 'Arquivo')));

                return false;
            case 'template':
                ($n = trim((string) ($data['template_name'] ?? ''))) !== '' ? $reply('📄 Modelo do WhatsApp: '.$n) : $text();

                return false;
            case 'wait':
                $act('Espera '.max(1, (int) ($data['minutes'] ?? 1)).' min (no teste segue direto)');

                return false;
            case 'webhook':
                $act('Chamaria '.($data['method'] ?? 'POST').' '.($data['url'] ?? '').' (não é chamado no teste; segue por "Deu certo")');

                return false;
            case 'ai':
                $text();
                $act('Passa a conversa para o agente de IA '.$name('ai_agents', $data['ai_agent_id'] ?? null));

                return $end();
            case 'stop_bot':
                $text();
                $act('Desliga o robô para este contato e manda para a equipe');

                return $end();
            case 'queue':
                $queue = $name('queues', $data['queue_id'] ?? null);
                if (($t = trim((string) ($data['text'] ?? ''))) !== '') {
                    $reply($say(str_replace('{queue_name}', $queue, $t)));
                }
                $act('Transfere para a fila '.$queue);

                return $end();
            case 'agent':
                $text();
                $act('Transfere para '.$name('profiles', $data['agent_id'] ?? null, 'full_name'));

                return $end();
            case 'crm':
                $act('Cria ou move a oportunidade no CRM para '.$name('crm_columns', $data['column_id'] ?? null));

                return false;
            case 'evaluation':
                $act('Envia a pesquisa de satisfação');

                return $end();
            case 'task':
                $act('Cria a tarefa "'.$say(trim((string) ($data['text'] ?? '')) ?: 'Retornar contato de {name}').'"');

                return false;
            case 'waba_form':
                $act('Envia o formulário do WhatsApp '.(string) (WabaFlows::find((string) ($data['flow_id'] ?? ''))['name'] ?? ''));

                return false;
            case 'note':
                $act('Anotação no contato: '.$say(trim((string) ($data['text'] ?? ''))));

                return false;
            case 'schedule':
                $act('Agenda "'.$say(trim((string) ($data['text'] ?? ''))).'" para daqui a '.max(1, (int) ($data['minutes'] ?? 1440)).' min');

                return false;
            case 'sequence':
                $act('Inscreve na sequência '.$name('sequences', $data['sequence_id'] ?? null));

                return false;
            case 'tag':
                $act('Etiqueta o contato: '.(is_array($data['tags'] ?? null) ? implode(', ', $data['tags']) : (string) ($data['tags'] ?? '')));

                return false;
            case 'end':
                $text();
                $act('Encerra o atendimento'.(($r = trim((string) ($data['reason'] ?? ''))) !== '' ? " ({$r})" : ''));

                return $end();
        }

        return null;
    }

    /**
     * Botão Testar do editor: roda o desenho (mesmo sem salvar) com as mensagens do cliente de teste,
     * dentro de uma transação desfeita no fim. Nada é enviado nem gravado.
     *
     * @param  list<string>  $texts  mensagens do cliente, na ordem; a primeira começa o fluxo
     * @return array{replies: list<array{after: int, text: string}>, status: string, variables: array<string, mixed>}
     */
    public function simulate(string $tenantId, array $draft, array $texts, ?string $contactName = null): array
    {
        $out = [];
        $status = 'done';
        $variables = [];
        $this->dry = true;
        mt_srand(crc32(json_encode($draft['nodes'] ?? [])));
        DB::beginTransaction();
        try {
            $flowId = Schema::newId();
            DB::table('flows')->insert(['id' => $flowId, 'tenant_id' => $tenantId, 'name' => 'Teste', 'is_active' => false, 'trigger_type' => 'new_ticket',
                'channel_ids' => '[]', 'nodes' => json_encode(array_values((array) ($draft['nodes'] ?? []))), 'edges' => json_encode(array_values((array) ($draft['edges'] ?? []))),
                'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now()]);
            $contact = ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'name' => $contactName ?: 'Cliente de teste', 'phone' => '5500000000000'];
            DB::table('contacts')->insert($contact + ['created_at' => now(), 'updated_at' => now()]);
            $ticket = ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'contact_id' => $contact['id'], 'channel' => 'teste', 'status' => 'open'];
            DB::table('tickets')->insert($ticket + ['priority' => 'medium', 'created_at' => now(), 'updated_at' => now()]);
            $flow = $this->flow($flowId, true);
            $start = collect($flow['nodes'])->firstWhere('type', 'start');
            if (! $start) {
                throw new \InvalidArgumentException('O fluxo não tem bloco de início.');
            }
            $channel = ['id' => null, 'tenant_id' => $tenantId, 'type' => 'teste'];
            foreach (array_values($texts) as $i => $text) {
                $reply = function (string $t) use (&$out, $i) {
                    $out[] = ['after' => $i, 'text' => $t];
                };
                $this->dryReply = $reply;
                $session = DB::table('flow_sessions')->where('ticket_id', $ticket['id'])->orderByDesc('created_at')->first();
                if (! $session) {
                    $id = Schema::newId();
                    DB::table('flow_sessions')->insert(['id' => $id, 'tenant_id' => $tenantId, 'flow_id' => $flowId, 'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'],
                        'current_node' => $start['id'], 'status' => 'running', 'variables' => '[]', 'steps' => 0, 'created_at' => now(), 'updated_at' => now()]);
                    $this->walk($flow, $this->session($id), $this->next($flow, $start['id']), $channel, $ticket, $contact, $reply);
                } elseif ($session->status === 'waiting') {
                    $current = $this->flow((string) $session->flow_id, true) ?? $flow;
                    $this->resume($current, (array) $session, $channel, $ticket, $contact, (string) $text, $reply);
                } else {
                    break; // fluxo já terminou: o resto das mensagens iria para a equipe
                }
            }
            $last = DB::table('flow_sessions')->where('ticket_id', $ticket['id'])->orderByDesc('created_at')->first();
            $status = (string) ($last->status ?? 'done');
            $variables = array_filter($last ? $this->vars((array) $last) : [], fn ($k) => ! str_starts_with((string) $k, '_'), ARRAY_FILTER_USE_KEY);
        } finally {
            DB::rollBack();
            $this->dry = false;
            $this->dryReply = null;
            mt_srand();
        }

        return ['replies' => $out, 'status' => $status, 'variables' => $variables];
    }

    /** Mensagem especial (botões, lista, localização, contato, Pix) pela fila de envio do canal. */
    private function rich(array $ticket, array $contact, string $content, array $rich): void
    {
        if ($this->dry) {
            $this->dryReply?->__invoke(trim($content."\n".implode("\n", array_map(fn ($b, $i) => ($i + 1).'. '.($b['title'] ?? ''), $items = array_values($rich['buttons'] ?? $rich['listSections'][0]['rows'] ?? []), array_keys($items)))));

            return;
        }
        $this->db->insert('messages', [
            'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'is_from_contact' => false, 'status' => 'sending',
            'content' => $content, 'payload' => ['rich' => $rich],
        ]);
    }

    private function menuText(array $node, array $contact, array $vars, array $ticket): string
    {
        $data = $node['data'] ?? [];
        $lines = [];
        foreach (array_values(is_array($data['options'] ?? null) ? $data['options'] : []) as $i => $opt) {
            $lines[] = ($i + 1).'. '.trim((string) ($opt['label'] ?? ''));
        }
        $head = $this->fill(trim((string) ($data['text'] ?? '')), $contact, $vars, $ticket);

        return trim($head."\n\n".implode("\n", $lines));
    }

    /** Opção escolhida pelo número ("2", "2️⃣") ou pelo texto ("Financeiro"). */
    public static function choose(array $options, string $text): ?array
    {
        $options = array_values($options);
        $t = MenuRouter::normalize($text);
        if ($t === '') {
            return null;
        }
        // Clique em botão ou lista chega com o id da opção
        foreach ($options as $opt) {
            if (trim($text) === (string) ($opt['id'] ?? '')) {
                return $opt;
            }
        }
        if (ctype_digit($t) && isset($options[(int) $t - 1])) {
            return $options[(int) $t - 1];
        }
        foreach ($options as $opt) {
            if (MenuRouter::normalize((string) ($opt['label'] ?? '')) === $t) {
                return $opt;
            }
        }
        // Botão (20) e lista (24) mostram o título cortado; o canal devolve esse título
        foreach ([20, 24] as $len) {
            foreach ($options as $opt) {
                $label = (string) ($opt['label'] ?? '');
                if (mb_strlen($label) > $len && MenuRouter::normalize(mb_substr($label, 0, $len)) === $t) {
                    return $opt;
                }
            }
        }

        return null;
    }

    /** Condição do bloco "Se": variável (ou campo do contato) comparada a um valor. */
    public static function test(array $data, array $vars, array $contact): bool
    {
        $key = (string) ($data['variable'] ?? '');
        $value = match ($key) {
            'name', 'email', 'phone' => (string) ($contact[$key] ?? ''),
            'tags' => implode(',', is_array($contact['tags'] ?? null) ? $contact['tags'] : []),
            default => (string) ($vars[self::slug($key)] ?? ''),
        };
        // Só maiúsculas/minúsculas e espaços: "@" e números precisam valer na comparação
        $v = mb_strtolower(trim($value));
        $want = mb_strtolower(trim((string) ($data['value'] ?? '')));

        $tags = array_map(fn ($t) => mb_strtolower(trim((string) $t)), is_array($contact['tags'] ?? null) ? $contact['tags'] : []);

        return match ($data['op'] ?? 'equals') {
            'has_tag' => $want !== '' && in_array($want, $tags, true),
            'not_has_tag' => ! in_array($want, $tags, true),
            'contains' => $want !== '' && str_contains($v, $want),
            'filled' => $v !== '',
            'empty' => $v === '',
            'not_equals' => $v !== $want,
            default => $v === $want,
        };
    }

    /** Bloco "Webhook": POST (ou GET) para um endereço público; resposta JSON pode ir para uma variável. */
    private function callWebhook(array $flow, array $data, array $ticket, array $contact, array $vars, array $session): bool
    {
        $url = trim((string) ($data['url'] ?? ''));
        if ($url === '' || ! EventBus::allowedUrl($url)) {
            return false;
        }
        $body = ['event' => 'flow.webhook', 'flow_id' => $flow['id'], 'ticket_id' => $ticket['id'], 'variables' => $vars,
            'contact' => ['id' => $contact['id'], 'name' => $contact['name'] ?? null, 'phone' => $contact['phone'] ?? null, 'email' => $contact['email'] ?? null]];
        try {
            // Sem seguir redirecionamento: um endereço público que redireciona para a rede interna não passa
            $http = Http::timeout(10)->withOptions(['allow_redirects' => false])->withHeaders(['User-Agent' => 'OmniFlow-Flows/1.0']);
            $res = strtoupper((string) ($data['method'] ?? 'POST')) === 'GET' ? $http->get($url, ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id']]) : $http->post($url, $body);
        } catch (Throwable $e) {
            Log::warning('Webhook do fluxo falhou', ['flow_id' => $flow['id'], 'error' => $e->getMessage()]);

            return false;
        }
        $var = self::slug((string) ($data['variable'] ?? ''));
        if ($res->successful() && $var !== '') {
            $path = trim((string) ($data['path'] ?? ''));
            $value = $path !== '' ? data_get($res->json(), $path) : $res->body();
            $this->saveVars($session, [$var => mb_substr(is_scalar($value) ? (string) $value : (string) json_encode($value, JSON_UNESCAPED_UNICODE), 0, 1000)] + $vars);
        }

        return $res->successful();
    }

    /** Validação da resposta do bloco "Pergunta". */
    public static function valid(string $value, string $rule): bool
    {
        $digits = strlen((string) preg_replace('/\D/', '', $value));

        return match ($rule) {
            'email' => (bool) filter_var($value, FILTER_VALIDATE_EMAIL),
            'cpf' => $digits === 11,
            'cnpj' => $digits === 14,
            'number' => is_numeric(str_replace(',', '.', $value)),
            'phone' => $digits >= 10,
            default => true,
        };
    }

    /** Bloco "Horário": dias marcados (0 = domingo) entre início e fim, no fuso da empresa; feriado conta como fechado. */
    public static function withinHours(array $data, string $tenantId, ?CarbonImmutable $now = null): bool
    {
        $days = array_map('intval', is_array($data['days'] ?? null) ? $data['days'] : [1, 2, 3, 4, 5]);
        $bh = ['enabled' => true];
        foreach (['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as $i => $day) {
            $bh[$day] = ['enabled' => in_array($i, $days, true), 'start' => (string) ($data['start'] ?? '08:00'), 'end' => (string) ($data['end'] ?? '18:00')];
        }

        return BusinessHours::isOpen(['business_hours' => $bh], $now) && ! BusinessHours::isHoliday($tenantId, $now);
    }

    /** Variáveis: {name}, {first_name}, {email}, {phone}, {greeting}, {protocol}, campos personalizados e as do fluxo. */
    public function fill(string $text, array $contact, array $vars, array $ticket): string
    {
        $name = trim((string) ($contact['name'] ?? ''));
        $hour = CarbonImmutable::now()->setTimezone(config('app.business_timezone', 'America/Sao_Paulo'))->hour;
        $map = [
            '{name}' => $name, '{first_name}' => explode(' ', $name)[0] ?? '', '{email}' => (string) ($contact['email'] ?? ''),
            '{phone}' => (string) ($contact['phone'] ?? ''), '{greeting}' => $hour < 12 ? 'Bom dia' : ($hour < 18 ? 'Boa tarde' : 'Boa noite'),
            '{protocol}' => strtoupper(substr((string) ($ticket['id'] ?? ''), 0, 8)),
        ];
        foreach ((is_array($contact['custom_fields'] ?? null) ? $contact['custom_fields'] : []) as $k => $v) {
            $map['{'.$k.'}'] = is_scalar($v) ? (string) $v : '';
        }
        foreach ($vars as $k => $v) {
            if (! str_starts_with((string) $k, '_')) {
                $map['{'.$k.'}'] = is_scalar($v) ? (string) $v : '';
            }
        }

        return strtr($text, $map);
    }

    private function next(array $flow, string $from, ?string $handle = null): ?string
    {
        foreach ($flow['edges'] as $e) {
            if (($e['source'] ?? null) === $from && ($handle === null || ($e['sourceHandle'] ?? null) === $handle)) {
                return (string) $e['target'];
            }
        }

        return null;
    }

    private function node(array $flow, string $id): ?array
    {
        foreach ($flow['nodes'] as $n) {
            if (($n['id'] ?? null) === $id) {
                return $n;
            }
        }

        return null;
    }

    private function flow(string $id, bool $evenInactive = false): ?array
    {
        $row = DB::table('flows')->where('id', $id)->when(! $evenInactive, fn ($q) => $q->where('is_active', true))->first();

        return $row ? $this->decode((array) $row) : null;
    }

    private function decode(array $row): array
    {
        foreach (['nodes', 'edges', 'channel_ids', 'trigger_options'] as $k) {
            $row[$k] = is_string($row[$k] ?? null) ? (json_decode($row[$k], true) ?: []) : ($row[$k] ?? []);
        }

        return $row;
    }

    private function session(string $id): array
    {
        return (array) DB::table('flow_sessions')->where('id', $id)->first();
    }

    private function vars(array $session): array
    {
        $v = $session['variables'] ?? null;

        return is_string($v) ? (json_decode($v, true) ?: []) : (is_array($v) ? $v : []);
    }

    private function saveVars(array $session, array $vars): void
    {
        DB::table('flow_sessions')->where('id', $session['id'])->update(['variables' => json_encode($vars, JSON_UNESCAPED_UNICODE), 'updated_at' => now()]);
    }

    private function wait(array $session, string $nodeId): void
    {
        DB::table('flow_sessions')->where('id', $session['id'])->update(['status' => 'waiting', 'current_node' => $nodeId, 'updated_at' => now()]);
    }

    private function finish(array $session, string $status): void
    {
        DB::table('flow_sessions')->where('id', $session['id'])->update(['status' => $status, 'updated_at' => now()]);
    }

    /** Texto do bloco Mensagem: um sorteado entre o principal e as variações (menos cara de robô). */
    public static function variation(array $data): string
    {
        $texts = array_values(array_filter(array_map(fn ($t) => trim((string) $t), [$data['text'] ?? '', ...(array) ($data['variations'] ?? [])]), fn ($t) => $t !== ''));

        return $texts ? $texts[array_rand($texts)] : '';
    }

    public static function slug(string $v): string
    {
        return trim((string) preg_replace('/[^a-z0-9_]+/', '_', MenuRouter::normalize($v)), '_');
    }
}
