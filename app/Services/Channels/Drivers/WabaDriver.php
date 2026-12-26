<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;
use App\Services\Channels\AdReferral;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use App\Services\Channels\WabaFlows;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * WhatsApp Business API oficial (Cloud API da Meta).
 *
 * Configuração do canal: phone_number_id, access_token (token permanente do
 * usuário do sistema), business_account_id (para modelos), verify_token e
 * app_secret (assinatura dos webhooks).
 */
class WabaDriver extends Driver implements \App\Services\Channels\MessageActions, \App\Services\Channels\ChannelAdmin
{
    use WabaAdmin;

    public const GRAPH_VERSION = 'v27.0';

    /** Endereço da Graph API da Meta (versão trocável por META_GRAPH_VERSION, ex.: v26.0). */
    public static function graph(): string
    {
        $v = (string) config('services.meta.graph_version', '');

        return 'https://graph.facebook.com/'.(preg_match('/^v\d+\.\d+$/', $v) ? $v : self::GRAPH_VERSION);
    }

    protected string $label = 'WhatsApp oficial';

    private function creds(array $channel): array
    {
        return $this->required($channel, ['phone_number_id' => 'o ID do número', 'access_token' => 'o token de acesso']);
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        return $this->send($channel, $this->to($contact), [
            'type' => 'text',
            'text' => ['body' => $text, 'preview_url' => true],
        ] + self::context($options));
    }

    /** Resposta citando uma mensagem do cliente. */
    private static function context(array $options): array
    {
        return ! empty($options['reply_to']) ? ['context' => ['message_id' => (string) $options['reply_to']]] : [];
    }

    public function canPerform(string $action, array $channel): bool
    {
        return in_array($action, ['react', 'read'], true); // a Cloud API não apaga nem edita
    }

    /** Reação com emoji a uma mensagem (emoji vazio remove a reação). */
    public function sendReaction(array $channel, array $contact, string $externalId, string $emoji, bool $fromMe = false): void
    {
        $this->send($channel, $this->to($contact), ['type' => 'reaction', 'reaction' => ['message_id' => $externalId, 'emoji' => $emoji]]);
    }

    public function deleteMessage(array $channel, array $contact, string $externalId): void
    {
        throw new ChannelException('A API oficial do WhatsApp não permite apagar mensagens enviadas.');
    }

    public function editMessage(array $channel, array $contact, string $externalId, string $text): void
    {
        throw new ChannelException('A API oficial do WhatsApp não permite editar mensagens enviadas.');
    }

    /** Marca como lida a mensagem recebida (os dois tiques azuis no celular do cliente). */
    public function markRead(array $channel, array $contact, string $messageId): void
    {
        $c = $this->creds($channel);
        $this->http(10)->withToken($c['access_token'])->post(self::graph().'/'.$c['phone_number_id'].'/messages', [
            'messaging_product' => 'whatsapp', 'status' => 'read', 'message_id' => $messageId,
        ]);
    }

    /** Mensagem legível para os erros mais comuns da Cloud API. */
    public static function errorText(array $e): string
    {
        $known = [
            131047 => 'Fora da janela de 24 h: o cliente não escreve há mais de 24 horas. Envie um modelo aprovado.',
            131026 => 'Não entregue: o número não tem WhatsApp ou não aceitou os termos atuais.',
            131051 => 'Tipo de mensagem não suportado.',
            131053 => 'Falha ao enviar a mídia (arquivo inválido ou inacessível).',
            132000 => 'O número de variáveis não confere com o modelo.',
            132001 => 'Modelo não existe ou não está aprovado neste idioma.',
            131049 => 'A Meta não entregou para manter a qualidade (limite de mensagens de marketing para este cliente).',
            130472 => 'O número do cliente faz parte de um experimento da Meta e não recebeu a mensagem de marketing.',
            131056 => 'Muitas mensagens para o mesmo número em pouco tempo.',
            131062 => 'Este tipo de mensagem (modelo de autenticação ou de marketing com preço máximo) exige o telefone do cliente; ele só tem nome de usuário.',
            131070 => 'A conversa está com outro atendimento (controle da conversa com outro app).',
        ];
        $code = (int) ($e['code'] ?? 0);

        return $known[$code] ?? trim(($e['title'] ?? 'Erro').' '.($e['error_data']['details'] ?? $e['message'] ?? '')).($code ? " ({$code})" : '');
    }

    private function templateStatus(array $channel, array $v): void
    {
        $status = strtolower((string) ($v['event'] ?? ''));
        if ($status === '') {
            return;
        }
        \Illuminate\Support\Facades\DB::table('waba_templates')->where('channel_id', $channel['id'])
            ->where(fn ($q) => $q->where('template_id', (string) ($v['message_template_id'] ?? '-'))->orWhere('template_name', (string) ($v['message_template_name'] ?? '-')))
            ->update(['status' => $status, 'rejected_reason' => $v['reason'] ?? null, 'updated_at' => now()->utc()]);
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        $type = in_array($mediaType, ['image', 'video', 'audio', 'document', 'sticker'], true) ? $mediaType : 'document';
        $media = ['link' => $mediaUrl];
        if ($caption && ! in_array($type, ['audio', 'sticker'], true)) {
            $media['caption'] = $caption;
        }
        if ($type === 'document' && $filename) {
            $media['filename'] = $filename;
        }

        return $this->send($channel, $this->to($contact), ['type' => $type, $type => $media]);
    }

    /** Envia um modelo aprovado (obrigatório fora da janela de 24 h). */
    public function sendTemplate(array $channel, string $to, string $name, string $language = 'pt_BR', array $components = []): ?string
    {
        $components = WabaFlows::withFlowButton($channel, $name, $language, $components);
        $template = ['name' => $name, 'language' => ['code' => $language]];
        if ($components) {
            $template['components'] = $components;
        }

        return $this->send($channel, self::isBsuid($to) ? $to : self::digits($to), ['type' => 'template', 'template' => $template]);
    }

    public function sendRich(array $channel, array $contact, array $body): ?string
    {
        $to = $this->to($contact);
        $type = $body['type'] ?? 'text';
        $message = (string) ($body['message'] ?? '');
        if ($type === 'action') {
            // "Digitando…" da Cloud API: vai junto da confirmação de leitura da última mensagem do cliente
            $last = ! empty($contact['id']) ? \Illuminate\Support\Facades\DB::table('messages')
                ->where('contact_id', $contact['id'])->where('is_from_contact', true)->whereNotNull('external_message_id')
                ->where('created_at', '>=', now()->subHours(24))->orderByDesc('created_at')->value('external_message_id') : null;
            if ($last && str_starts_with((string) $last, 'wamid.')) {
                $c = $this->creds($channel);
                $this->http(10)->withToken($c['access_token'])->post(self::graph().'/'.$c['phone_number_id'].'/messages', [
                    'messaging_product' => 'whatsapp', 'status' => 'read', 'message_id' => $last, 'typing_indicator' => ['type' => 'text'],
                ]);
            }

            return null;
        }
        if ($type === 'location' && isset($body['location']['latitude'])) {
            $l = $body['location'];

            return $this->send($channel, $to, ['type' => 'location', 'location' => array_filter([
                'latitude' => (float) $l['latitude'], 'longitude' => (float) $l['longitude'], 'name' => $l['name'] ?? null, 'address' => $l['address'] ?? null,
            ])]);
        }
        if ($type === 'contact' && ! empty($body['contact']['phone'])) {
            $c = $body['contact'];
            $digits = preg_replace('/\D/', '', (string) $c['phone']);

            return $this->send($channel, $to, ['type' => 'contacts', 'contacts' => [[
                'name' => ['formatted_name' => (string) ($c['name'] ?? $c['phone']), 'first_name' => (string) ($c['name'] ?? $c['phone'])],
                'phones' => [['phone' => '+'.$digits, 'wa_id' => $digits, 'type' => 'CELL']],
            ]]]);
        }
        // WhatsApp Flows: formulário dentro do WhatsApp (agendamento, cadastro, pedido).
        // O Flow é criado e publicado no Gerenciador do WhatsApp; aqui vai o ID dele.
        if ($type === 'flow' && ! empty($body['flow']['id'])) {
            $f = $body['flow'];
            $params = [
                'flow_message_version' => '3',
                'flow_id' => (string) $f['id'],
                'flow_cta' => mb_substr((string) ($f['cta'] ?? 'Abrir'), 0, 30),
                'flow_token' => (string) ($f['token'] ?? 'omniflow-'.($contact['id'] ?? 'contato')),
            ];
            if (! empty($f['screen'])) {
                $params['flow_action'] = 'navigate';
                $params['flow_action_payload'] = array_filter(['screen' => (string) $f['screen'], 'data' => $f['data'] ?? null]);
            }
            if (($f['mode'] ?? '') === 'draft') {
                $params['mode'] = 'draft'; // testar um Flow ainda não publicado
            }

            return $this->send($channel, $to, ['type' => 'interactive', 'interactive' => array_filter([
                'type' => 'flow',
                'header' => ! empty($f['header']) ? ['type' => 'text', 'text' => mb_substr((string) $f['header'], 0, 60)] : null,
                'body' => ['text' => $message ?: ' '],
                'footer' => ! empty($f['footer']) ? ['text' => mb_substr((string) $f['footer'], 0, 60)] : null,
                'action' => ['name' => 'flow', 'parameters' => $params],
            ])]);
        }
        // Botão de link (CTA URL): um botão que abre um endereço
        $urlButton = collect((array) ($body['buttons'] ?? []))->first(fn ($b) => ! empty($b['url']));
        if ($urlButton) {
            return $this->send($channel, $to, ['type' => 'interactive', 'interactive' => [
                'type' => 'cta_url',
                'body' => ['text' => $message ?: ' '],
                'action' => ['name' => 'cta_url', 'parameters' => ['display_text' => mb_substr((string) ($urlButton['title'] ?? 'Abrir'), 0, 20), 'url' => (string) $urlButton['url']]],
            ]]);
        }
        if (! empty($body['buttons'])) {
            return $this->send($channel, $to, ['type' => 'interactive', 'interactive' => [
                'type' => 'button',
                'body' => ['text' => $message ?: ' '],
                'action' => ['buttons' => array_map(fn ($b, $i) => ['type' => 'reply', 'reply' => ['id' => (string) ($b['id'] ?? 'btn_'.$i), 'title' => mb_substr((string) ($b['title'] ?? $b['text'] ?? ''), 0, 20)]], array_slice((array) $body['buttons'], 0, 3), array_keys(array_slice((array) $body['buttons'], 0, 3)))],
            ]]);
        }
        if (! empty($body['listSections'])) {
            return $this->send($channel, $to, ['type' => 'interactive', 'interactive' => [
                'type' => 'list',
                'body' => ['text' => $message ?: ' '],
                'action' => [
                    'button' => mb_substr((string) ($body['listButtonText'] ?? 'Ver opções'), 0, 20),
                    'sections' => array_map(fn ($s) => [
                        'title' => mb_substr((string) ($s['title'] ?? 'Opções'), 0, 24),
                        'rows' => array_map(fn ($r) => array_filter(['id' => mb_substr((string) $r['id'], 0, 200), 'title' => mb_substr((string) $r['title'], 0, 24), 'description' => isset($r['description']) ? mb_substr((string) $r['description'], 0, 72) : null]), (array) ($s['rows'] ?? [])),
                    ], (array) $body['listSections']),
                ],
            ]]);
        }
        if ($type === 'template' && ! empty($body['templateName'])) {
            return $this->sendTemplate($channel, $to, $body['templateName'], $body['languageCode'] ?? $body['language'] ?? 'pt_BR', (array) ($body['components'] ?? []));
        }

        return parent::sendRich($channel, $contact, $body);
    }

    private function send(array $channel, string $to, array $payload): ?string
    {
        $c = $this->creds($channel);
        // Telefone vai em "to"; cliente que só tem nome de usuário vai pelo BSUID em "recipient"
        $target = self::isBsuid($to) ? ['recipient' => $to] : ['to' => $to];
        $res = $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->post(self::graph().'/'.$c['phone_number_id'].'/messages', ['messaging_product' => 'whatsapp', 'recipient_type' => 'individual'] + $target + $payload));

        return $res['messages'][0]['id'] ?? null;
    }

    /**
     * Destino do contato: o telefone quando a Meta informou (wa_id ou telefone do cadastro);
     * senão o BSUID, para clientes que adotaram nome de usuário e não mostram o número.
     */
    private function to(array $contact): string
    {
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        if (empty($meta['wa_id']) && empty($contact['phone']) && self::isBsuid((string) ($meta['bsuid'] ?? ''))) {
            return (string) $meta['bsuid'];
        }

        return self::digits($this->recipientFrom($contact, ['wa_id']));
    }

    /** BSUID da Meta: país + ponto + até 128 letras/números (ex.: BR.13491208655302741918, US.ENT.118...). */
    public static function isBsuid(string $id): bool
    {
        return (bool) preg_match('/^[A-Z]{2}\.[A-Za-z0-9.]{1,140}$/', $id);
    }

    public function test(array $channel): array
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->get(self::graph().'/'.$c['phone_number_id'], ['fields' => 'display_phone_number,verified_name,quality_rating']));

        return ['connected' => true, 'phone' => $res['display_phone_number'] ?? null, 'name' => $res['verified_name'] ?? null, 'quality' => $res['quality_rating'] ?? null];
    }

    // ------------------------------------------------------------- modelos (templates)

    private function waba(array $channel): array
    {
        $c = $this->required($channel, ['access_token' => 'o token de acesso']);
        $id = $c['business_account_id'] ?? $c['waba_id'] ?? null;
        if (! $id) {
            throw new ChannelException('WhatsApp oficial: preencha o ID da conta do WhatsApp Business (business_account_id) no canal.');
        }

        return [$id, $c['access_token']];
    }

    public function listTemplates(array $channel): array
    {
        [$id, $token] = $this->waba($channel);
        $res = $this->call(fn () => $this->http()->withToken($token)->get(self::graph()."/{$id}/message_templates", ['limit' => 200]));

        return $res['data'] ?? [];
    }

    public function createTemplate(array $channel, array $template): array
    {
        [$id, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->post(self::graph()."/{$id}/message_templates", $template));
    }

    // ---------- WhatsApp Flows (API de Flows da Meta) ----------

    /** Flows da conta do WhatsApp Business. */
    public function listFlows(array $channel): array
    {
        [$id, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->get(self::graph()."/{$id}/flows", ['limit' => 100]))['data'] ?? [];
    }

    /** Cria o Flow (rascunho) já com o JSON. Devolve id e validation_errors. */
    public function createFlow(array $channel, string $name, array $categories, array $flowJson): array
    {
        [$id, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http(60)->withToken($token)->asForm()->post(self::graph()."/{$id}/flows", [
            'name' => $name,
            'categories' => json_encode(array_values($categories)),
            'flow_json' => json_encode($flowJson, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ]));
    }

    /** Troca nome e categorias de um Flow em rascunho. */
    public function updateFlowMetadata(array $channel, string $flowId, string $name, array $categories): array
    {
        [, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->asForm()->post(self::graph().'/'.$flowId, [
            'name' => $name, 'categories' => json_encode(array_values($categories)),
        ]));
    }

    /** Envia o JSON novo do Flow (só em rascunho). Devolve validation_errors. */
    public function updateFlowJson(array $channel, string $flowId, array $flowJson): array
    {
        [, $token] = $this->waba($channel);
        $json = json_encode($flowJson, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        return $this->call(fn () => $this->http(60)->withToken($token)
            ->attach('file', $json, 'flow.json', ['Content-Type' => 'application/json'])
            ->post(self::graph().'/'.$flowId.'/assets', ['name' => 'flow.json', 'asset_type' => 'FLOW_JSON']));
    }

    /** Situação, erros de validação e link de prévia. */
    public function getFlow(array $channel, string $flowId): array
    {
        [, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->get(self::graph().'/'.$flowId, [
            'fields' => 'id,name,status,categories,validation_errors,json_version,preview.invalidate(false)',
        ]));
    }

    /** publish | deprecate | delete */
    public function flowAction(array $channel, string $flowId, string $action): array
    {
        [, $token] = $this->waba($channel);

        return $this->call(fn () => match ($action) {
            'publish' => $this->http()->withToken($token)->post(self::graph().'/'.$flowId.'/publish'),
            'deprecate' => $this->http()->withToken($token)->post(self::graph().'/'.$flowId.'/deprecate'),
            'delete' => $this->http()->withToken($token)->delete(self::graph().'/'.$flowId),
        });
    }

    public function deleteTemplate(array $channel, string $name): array
    {
        [$id, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->delete(self::graph()."/{$id}/message_templates?name=".rawurlencode($name)));
    }

    /**
     * Custo real informado pela Meta (pricing_analytics, substitui conversation_analytics desde
     * 01/11/2026): volume e valor por categoria, por dia, no período [início, fim) em Unix.
     *
     * @return list<array{category: string, phone: ?string, volume: int, cost: float, start: int}>
     */
    public function pricingAnalytics(array $channel, int $start, int $end): array
    {
        [$id, $token] = $this->waba($channel);
        $field = 'pricing_analytics.start('.$start.').end('.$end.').granularity(DAILY).dimensions(["PRICING_CATEGORY","PHONE"])';
        $res = $this->call(fn () => $this->http()->withToken($token)->get(self::graph()."/{$id}", ['fields' => $field]));

        $rows = [];
        foreach ((array) ($res['pricing_analytics']['data'] ?? []) as $block) {
            foreach ((array) ($block['data_points'] ?? []) as $p) {
                $rows[] = [
                    'category' => strtolower((string) ($p['pricing_category'] ?? 'unknown')),
                    'phone' => isset($p['phone_number']) ? (string) $p['phone_number'] : (isset($p['phone']) ? (string) $p['phone'] : null),
                    'volume' => (int) ($p['volume'] ?? 0),
                    'cost' => (float) ($p['cost'] ?? 0),
                    'start' => (int) ($p['start'] ?? 0),
                ];
            }
        }

        return $rows;
    }

    // ------------------------------------------------------------- webhook

    public function verifyWebhook(Request $request, array $channel): ?Response
    {
        return self::metaChallenge($request, $this->settings($channel));
    }

    public function authenticate(Request $request, array $channel): bool
    {
        return self::metaSignature($request, $this->settings($channel)['app_secret'] ?? null);
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $s = $this->settings($channel);
        foreach ((array) $request->input('entry', []) as $entry) {
            foreach ((array) ($entry['changes'] ?? []) as $change) {
                $value = $change['value'] ?? [];
                if (! empty($s['phone_number_id']) && ($value['metadata']['phone_number_id'] ?? $s['phone_number_id']) !== $s['phone_number_id']) {
                    continue; // outro número do mesmo app
                }
                $names = [];
                $usernames = [];
                foreach ((array) ($value['contacts'] ?? []) as $c) {
                    $name = $c['profile']['name'] ?? $c['profile']['username'] ?? null;
                    $names[$c['wa_id'] ?? ''] = $name;
                    if (! empty($c['user_id'])) {
                        $names[$c['user_id']] = $name; // BSUID: cliente com nome de usuário
                        $usernames[$c['user_id']] = $c['profile']['username'] ?? null;
                    }
                }
                foreach ((array) ($value['messages'] ?? []) as $m) {
                    if (($m['type'] ?? '') === 'system') {
                        $this->userChanged($channel, (array) ($m['system'] ?? []));

                        continue;
                    }
                    if (($m['type'] ?? '') === 'reaction') {
                        $result->reaction((string) ($m['reaction']['message_id'] ?? ''), (string) ($m['reaction']['emoji'] ?? ''));

                        continue;
                    }
                    if (empty($m['from']) && empty($m['from_user_id'])) {
                        continue;
                    }
                    $result->add($this->inbound($channel, $s, $m, $names[$m['from'] ?? ''] ?? $names[$m['from_user_id'] ?? ''] ?? null, $usernames[$m['from_user_id'] ?? ''] ?? null));
                }
                if (($change['field'] ?? '') === 'calls') {
                    // Ligações pela API oficial: conexão, fim, gravação, transcrição e status
                    app(\App\Services\Calls\CallService::class)->onMetaEvent($channel, $value);
                    $result->event = 'call';

                    continue;
                }
                foreach ((array) ($value['statuses'] ?? []) as $st) {
                    $err = $st['errors'][0] ?? null;
                    $result->status((string) ($st['id'] ?? ''), (string) ($st['status'] ?? ''), $err ? self::errorText($err) : null);
                    $result->pricing((string) ($st['id'] ?? ''), (array) ($st['pricing'] ?? []));
                    $result->event = 'status';
                }
                if (($change['field'] ?? '') === 'message_template_status_update') {
                    $this->templateStatus($channel, $value);
                    $result->event = 'template_status';
                }
            }
        }

        return $result;
    }

    private function inbound(array $channel, array $s, array $m, ?string $name, ?string $username = null): InboundMessage
    {
        $type = $m['type'] ?? 'text';
        $text = '';
        $mediaUrl = null;
        $mediaType = null;
        $payload = [];
        switch ($type) {
            case 'text':
                $text = (string) ($m['text']['body'] ?? '');
                break;
            case 'image': case 'video': case 'audio': case 'document': case 'sticker':
                $node = $m[$type] ?? [];
                $text = (string) ($node['caption'] ?? '');
                $mediaType = $type;
                if (! empty($node['id']) && ! empty($s['access_token'])) {
                    $mediaUrl = $this->downloadMedia($channel, $s['access_token'], $node['id'], $node['filename'] ?? null);
                }
                break;
            case 'location':
                $loc = $m['location'] ?? [];
                $mediaType = 'location';
                $text = trim(($loc['name'] ?? '').' '.($loc['address'] ?? '')."\nhttps://maps.google.com/?q={$loc['latitude']},{$loc['longitude']}");
                break;
            case 'contacts':
                $mediaType = 'contact';
                $c = $m['contacts'][0] ?? [];
                $text = trim(($c['name']['formatted_name'] ?? '').' '.($c['phones'][0]['phone'] ?? ''));
                break;
            case 'button':
                $text = (string) ($m['button']['text'] ?? '');
                break;
            case 'interactive':
                $i = $m['interactive'] ?? [];
                $text = (string) ($i['button_reply']['title'] ?? $i['list_reply']['title'] ?? '');
                if (($i['type'] ?? '') === 'call_permission_reply') {
                    // Resposta ao pedido "Podemos te ligar?"
                    $r = (array) ($i['call_permission_reply'] ?? []);
                    $ok = ($r['response'] ?? '') === 'accept';
                    $until = ! empty($r['expiration_timestamp']) ? \Illuminate\Support\Carbon::createFromTimestamp((int) $r['expiration_timestamp'], 'America/Sao_Paulo')->format('d/m/Y H:i') : null;
                    $text = $ok
                        ? '📞 Permitiu receber ligações'.(! empty($r['is_permanent']) ? ' (sempre)' : ($until ? " até {$until}" : ''))
                        : '📵 Não quer receber ligações agora';
                    $payload = ['call_permission' => ['response' => $ok ? 'accept' : 'reject', 'permanent' => (bool) ($r['is_permanent'] ?? false), 'expires_at' => $r['expiration_timestamp'] ?? null]];
                }
                if (($i['type'] ?? '') === 'nfm_reply') {
                    // Resposta de um WhatsApp Flow (formulário): campos preenchidos pelo cliente
                    $answers = json_decode((string) ($i['nfm_reply']['response_json'] ?? ''), true) ?: [];
                    $flowToken = (string) ($answers['flow_token'] ?? '');
                    unset($answers['flow_token']);
                    $payload = ['flow_response' => ['token' => $flowToken, 'answers' => $answers]];
                    $lines = [];
                    foreach ($answers as $k => $v) {
                        $lines[] = str_replace('_', ' ', (string) $k).': '.(is_array($v) ? implode(', ', array_map('strval', $v)) : (string) $v);
                    }
                    $text = trim(($i['nfm_reply']['body'] ?? 'Formulário enviado')."\n".implode("\n", $lines));
                }
                break;
            case 'reaction':
                $text = (string) ($m['reaction']['emoji'] ?? '');
                break;
        }
        if ($ad = AdReferral::fromWaba($m)) {
            $payload['referral'] = $ad;
        }

        $phone = self::digits($m['from'] ?? '');
        $bsuid = (string) ($m['from_user_id'] ?? '');
        $metadata = array_filter([
            'wa_id' => $m['from'] ?? null,
            'bsuid' => $bsuid ?: null,
            'bsuid_parent' => $m['from_parent_user_id'] ?? null,
            'whatsapp_username' => $username,
        ]);

        // Sem telefone (cliente com nome de usuário): o contato é achado pelo BSUID
        return new InboundMessage(
            channel: $channel,
            externalId: (string) $m['id'],
            from: $phone !== '' ? $phone : $bsuid,
            text: $text,
            contactName: $name ?? ($username ? '@'.$username : null),
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            contactMetadata: $metadata,
            identityKey: $phone !== '' ? null : 'bsuid',
            payload: $payload,
        );
    }

    /**
     * Aviso de sistema da Meta: o cliente trocou de número (user_changed_number) ou o BSUID
     * mudou (user_changed_user_id). Atualiza o contato para as próximas mensagens irem certo.
     */
    private function userChanged(array $channel, array $sys): void
    {
        $previous = (string) ($sys['previous_user_id'] ?? '');
        $current = (string) ($sys['user_id'] ?? '');
        if ($previous === '' || $current === '' || ! in_array($sys['type'] ?? '', ['user_changed_number', 'user_changed_user_id'], true)) {
            return;
        }
        $rows = \Illuminate\Support\Facades\DB::table('contacts')->where('tenant_id', $channel['tenant_id'])
            ->where('metadata->bsuid', $previous)->get(['id', 'metadata']);
        foreach ($rows as $row) {
            $meta = json_decode((string) $row->metadata, true) ?: [];
            $meta['bsuid'] = $current;
            $patch = [];
            if (! empty($sys['wa_id'])) {
                $meta['wa_id'] = (string) $sys['wa_id'];
                $patch['phone'] = self::digits((string) $sys['wa_id']);
            }
            \Illuminate\Support\Facades\DB::table('contacts')->where('id', $row->id)
                ->update($patch + ['metadata' => json_encode($meta), 'updated_at' => now()->utc()]);
        }
    }

    private function downloadMedia(array $channel, string $token, string $mediaId, ?string $filename): ?string
    {
        try {
            $info = $this->http(20)->withToken($token)->get(self::graph().'/'.$mediaId)->json();
        } catch (\Throwable) {
            return null;
        }
        if (empty($info['url'])) {
            return null;
        }

        return $this->storeRemoteMedia($channel, $info['url'], ['Authorization' => 'Bearer '.$token], $filename);
    }

    // ------------------------------------------------------------- ligações (Calling API)

    /** POST /{número}/calls: connect, accept, reject, terminate. */
    public function callAction(array $channel, array $payload): array
    {
        $c = $this->creds($channel);

        return $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->post(self::graph().'/'.$c['phone_number_id'].'/calls', ['messaging_product' => 'whatsapp'] + $payload));
    }

    /** Liga ou desliga as ligações no número e ajusta ícone e horário (POST /{número}/settings). */
    public function saveCallSettings(array $channel, array $calling): array
    {
        $c = $this->creds($channel);

        return $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->post(self::graph().'/'.$c['phone_number_id'].'/settings', ['calling' => $calling]));
    }

    public function callSettings(array $channel): array
    {
        $c = $this->creds($channel);

        return (array) ($this->call(fn () => $this->http()->withToken($c['access_token'])
            ->get(self::graph().'/'.$c['phone_number_id'].'/settings'))['calling'] ?? []);
    }

    /** Permissão do contato para receber ligação e quantos pedidos/ligações ainda cabem. */
    public function callPermission(array $channel, array $contact): array
    {
        $c = $this->creds($channel);
        $to = $this->to($contact);

        return $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->get(self::graph().'/'.$c['phone_number_id'].'/call_permissions', self::isBsuid($to) ? ['recipient' => $to] : ['user_wa_id' => $to]));
    }

    /** Pede ao contato permissão para ligar ("Podemos te ligar?"). */
    public function sendCallPermissionRequest(array $channel, array $contact, string $text): ?string
    {
        return $this->send($channel, $this->to($contact), ['type' => 'interactive', 'interactive' => [
            'type' => 'call_permission_request',
            'action' => ['name' => 'call_permission_request'],
            'body' => ['text' => mb_substr($text, 0, 1024)],
        ]]);
    }

    /** Destino da ligação (telefone ou BSUID) no formato da Meta. */
    public function callTarget(array $contact): array
    {
        $to = $this->to($contact);

        return self::isBsuid($to) ? ['recipient' => $to] : ['to' => $to];
    }

    /** Baixa uma mídia da Meta (gravação) e guarda no armazenamento. */
    public function fetchMedia(array $channel, string $mediaId, ?string $filename = null): ?string
    {
        return $this->downloadMedia($channel, $this->creds($channel)['access_token'], $mediaId, $filename);
    }

    /** Conteúdo de uma mídia da Meta (transcrição em JSON). */
    public function mediaContent(array $channel, string $mediaId): ?string
    {
        $token = $this->creds($channel)['access_token'];
        try {
            $url = (string) ($this->http(20)->withToken($token)->get(self::graph().'/'.$mediaId)->json('url') ?? '');
            if ($url === '' || ! \App\Services\Events\EventBus::allowedUrl($url)) {
                return null;
            }
            $res = $this->http(30)->withToken($token)->get($url);

            return $res->successful() ? $res->body() : null;
        } catch (\Throwable) {
            return null;
        }
    }

    // ------------------------------------------------------------- apoio Meta (WhatsApp, Facebook, Instagram)

    /** GET ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=... */
    public static function metaChallenge(Request $request, array $settings): Response
    {
        $expected = (string) ($settings['verify_token'] ?? '');
        if ($request->query('hub_mode', $request->query('hub.mode')) === 'subscribe'
            && $expected !== ''
            && hash_equals($expected, (string) $request->query('hub_verify_token', $request->query('hub.verify_token')))) {
            return response((string) $request->query('hub_challenge', $request->query('hub.challenge')), 200, ['Content-Type' => 'text/plain']);
        }

        return response('forbidden', 403);
    }

    /** Assinatura X-Hub-Signature-256 (só confere quando o App Secret foi informado). */
    public static function metaSignature(Request $request, ?string $appSecret): bool
    {
        if (! $appSecret) {
            return true;
        }
        $header = (string) $request->header('X-Hub-Signature-256', '');

        return $header !== '' && hash_equals('sha256='.hash_hmac('sha256', $request->getContent(), $appSecret), $header);
    }
}
