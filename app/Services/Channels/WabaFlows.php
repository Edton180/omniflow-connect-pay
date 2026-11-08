<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Schema;
use App\Services\Channels\Drivers\WabaDriver;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * WhatsApp Flows: formulários de várias telas que o cliente preenche dentro do WhatsApp oficial.
 *
 * O construtor guarda uma definição simples (telas e campos) e gera o Flow JSON da Meta. O Flow é
 * criado, validado, publicado e despublicado pela API de Flows. As respostas chegam no webhook
 * (nfm_reply) com o flow_token "of_{id do Flow aqui}_{aleatório}" e ficam em waba_flow_responses.
 */
class WabaFlows
{
    public const JSON_VERSION = '6.3';

    public const CATEGORIES = ['SIGN_UP', 'SIGN_IN', 'APPOINTMENT_BOOKING', 'LEAD_GENERATION', 'CONTACT_US', 'CUSTOMER_SUPPORT', 'SURVEY', 'OTHER'];

    /** Campos que guardam resposta (os outros só mostram texto). */
    public const INPUTS = ['input', 'textarea', 'dropdown', 'radio', 'checkbox', 'date', 'optin'];

    public const INPUT_TYPES = ['text', 'number', 'email', 'phone', 'password', 'passcode'];

    public function __construct(private readonly WabaDriver $waba) {}

    // ---------- Definição → Flow JSON ----------

    /** Limpa a definição vinda da tela: ids e nomes válidos, limites da Meta. */
    public static function normalize(array $definition): array
    {
        $screens = [];
        $names = [];
        $input = array_slice(array_values((array) ($definition['screens'] ?? [])), 0, 10);
        foreach ($input as $i => $s) {
            $fields = [];
            foreach (array_slice((array) ($s['fields'] ?? []), 0, 50) as $f) {
                $type = (string) ($f['type'] ?? '');
                if (! in_array($type, array_merge(['heading', 'subheading', 'text'], self::INPUTS), true)) {
                    continue;
                }
                $field = ['type' => $type];
                if (in_array($type, self::INPUTS, true)) {
                    $name = self::fieldName((string) ($f['name'] ?? $f['label'] ?? 'campo'));
                    while (isset($names[$name])) {
                        $name .= '_2';
                    }
                    $names[$name] = true;
                    $field += [
                        'name' => $name,
                        'label' => mb_substr(trim((string) ($f['label'] ?? $name)), 0, $type === 'optin' ? 120 : 30) ?: $name,
                        'required' => (bool) ($f['required'] ?? false),
                    ];
                    if (! empty($f['helper']) && in_array($type, ['input', 'textarea', 'date'], true)) {
                        $field['helper'] = mb_substr((string) $f['helper'], 0, 80);
                    }
                    if ($type === 'input') {
                        $field['input_type'] = in_array($f['input_type'] ?? '', self::INPUT_TYPES, true) ? $f['input_type'] : 'text';
                    }
                    if (in_array($type, ['dropdown', 'radio', 'checkbox'], true)) {
                        $opts = [];
                        foreach (array_slice((array) ($f['options'] ?? []), 0, 20) as $j => $o) {
                            $title = mb_substr(trim((string) (is_array($o) ? ($o['title'] ?? '') : $o)), 0, 30);
                            if ($title !== '') {
                                $opts[] = ['id' => (string) ($j + 1).'_'.self::fieldName($title), 'title' => $title];
                            }
                        }
                        $field['options'] = $opts ?: [['id' => '1_opcao', 'title' => 'Opção 1']];
                    }
                } else {
                    $field['text'] = mb_substr(trim((string) ($f['text'] ?? '')), 0, $type === 'text' ? 4096 : 80) ?: ' ';
                }
                $fields[] = $field;
            }
            $screens[] = [
                'id' => 'TELA_'.chr(65 + $i),
                'title' => mb_substr(trim((string) ($s['title'] ?? 'Tela '.($i + 1))), 0, 30) ?: 'Tela '.($i + 1),
                'button' => mb_substr(trim((string) ($s['button'] ?? '')), 0, 30) ?: ($i === count($input) - 1 ? 'Enviar' : 'Continuar'),
                'fields' => $fields,
            ];
        }

        return ['screens' => $screens ?: [['id' => 'TELA_A', 'title' => 'Formulário', 'button' => 'Enviar', 'fields' => []]]];
    }

    public static function fieldName(string $label): string
    {
        $n = strtolower(trim(preg_replace('/[^a-zA-Z0-9]+/', '_', Str::ascii($label)), '_'));
        if ($n === '' || ctype_digit($n[0])) {
            $n = 'campo_'.$n;
        }

        return mb_substr(rtrim($n, '_'), 0, 40);
    }

    /** Flow JSON da Meta (telas estáticas; a última envia tudo com "complete"). */
    public static function toFlowJson(array $definition): array
    {
        $def = self::normalize($definition);
        $screens = $def['screens'];
        $out = [];
        $carried = []; // campos das telas anteriores: nome => tipo do dado

        foreach ($screens as $i => $s) {
            $last = $i === count($screens) - 1;
            $children = [];
            $inputs = [];
            foreach ($s['fields'] as $f) {
                $children[] = self::component($f);
                if (in_array($f['type'], self::INPUTS, true)) {
                    $inputs[$f['name']] = self::dataType($f['type']);
                }
            }
            $payload = [];
            foreach ($carried as $name => $type) {
                $payload[$name] = '${data.'.$name.'}';
            }
            foreach ($inputs as $name => $type) {
                $payload[$name] = '${form.'.$name.'}';
            }
            $action = $last
                ? ['name' => 'complete', 'payload' => (object) $payload]
                : ['name' => 'navigate', 'next' => ['type' => 'screen', 'name' => $screens[$i + 1]['id']], 'payload' => (object) $payload];
            $children[] = ['type' => 'Footer', 'label' => $s['button'], 'on-click-action' => $action];

            $screen = [
                'id' => $s['id'],
                'title' => $s['title'],
                'layout' => ['type' => 'SingleColumnLayout', 'children' => [['type' => 'Form', 'name' => 'form', 'children' => $children]]],
            ];
            if ($carried) {
                $screen['data'] = array_map(fn ($type) => match ($type) {
                    'array' => ['type' => 'array', 'items' => ['type' => 'string'], '__example__' => []],
                    'boolean' => ['type' => 'boolean', '__example__' => false],
                    default => ['type' => 'string', '__example__' => ''],
                }, $carried);
            }
            if ($last) {
                $screen['terminal'] = true;
                $screen['success'] = true;
            }
            $out[] = $screen;
            $carried += $inputs;
        }

        return ['version' => self::JSON_VERSION, 'screens' => $out];
    }

    private static function dataType(string $type): string
    {
        return match ($type) {
            'checkbox' => 'array',
            'optin' => 'boolean',
            default => 'string',
        };
    }

    private static function component(array $f): array
    {
        $base = fn (string $type) => array_filter([
            'type' => $type, 'name' => $f['name'], 'label' => $f['label'], 'required' => $f['required'],
        ], fn ($v) => $v !== null);

        return match ($f['type']) {
            'heading' => ['type' => 'TextHeading', 'text' => $f['text']],
            'subheading' => ['type' => 'TextSubheading', 'text' => $f['text']],
            'text' => ['type' => 'TextBody', 'text' => $f['text']],
            'input' => $base('TextInput') + ['input-type' => $f['input_type']] + (isset($f['helper']) ? ['helper-text' => $f['helper']] : []),
            'textarea' => $base('TextArea') + (isset($f['helper']) ? ['helper-text' => $f['helper']] : []),
            'date' => $base('DatePicker') + (isset($f['helper']) ? ['helper-text' => $f['helper']] : []),
            'dropdown' => $base('Dropdown') + ['data-source' => $f['options']],
            'radio' => $base('RadioButtonsGroup') + ['data-source' => $f['options']],
            'checkbox' => $base('CheckboxGroup') + ['data-source' => $f['options']],
            'optin' => $base('OptIn'),
        };
    }

    // ---------- Flows guardados ----------

    public static function find(string $id): ?array
    {
        $row = DB::table('waba_flows')->where('id', $id)->first();

        return $row ? self::row($row) : null;
    }

    public static function list(string $tenantId, ?string $channelId = null): array
    {
        return DB::table('waba_flows')->where('tenant_id', $tenantId)
            ->when($channelId, fn ($q) => $q->where('channel_id', $channelId))
            ->orderByDesc('updated_at')->get()
            ->map(fn ($r) => self::row($r) + ['responses' => DB::table('waba_flow_responses')->where('flow_id', $r->id)->count()])
            ->all();
    }

    private static function row(object $r): array
    {
        $a = (array) $r;
        foreach (['categories', 'definition', 'flow_json', 'validation_errors'] as $k) {
            $a[$k] = $a[$k] !== null ? json_decode((string) $a[$k], true) : null;
        }

        return $a;
    }

    /**
     * Salva a definição e manda para a Meta: cria o Flow na primeira vez e, nas outras, troca o
     * JSON (só enquanto for rascunho; publicado não muda, como manda a Meta).
     */
    public function save(array $channel, ?string $id, array $data): array
    {
        $name = mb_substr(trim((string) ($data['name'] ?? '')), 0, 200);
        if ($name === '') {
            throw new ChannelException('Dê um nome ao Flow.');
        }
        $current = $id ? self::find($id) : null;
        $categories = array_values(array_intersect((array) ($data['categories'] ?? $current['categories'] ?? ['OTHER']), self::CATEGORIES)) ?: ['OTHER'];
        $definition = self::normalize((array) ($data['definition'] ?? $current['definition'] ?? []));
        $flowJson = self::toFlowJson($definition);
        if ($id && (! $current || $current['channel_id'] !== $channel['id'])) {
            throw new ChannelException('Flow não encontrado.');
        }
        if ($current && $current['status'] !== 'DRAFT') {
            throw new ChannelException('Flow publicado não pode ser alterado (regra da Meta). Duplique para criar uma versão nova.');
        }

        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $id ??= Schema::newId();
        $row = [
            'name' => $name,
            'categories' => json_encode($categories),
            'definition' => json_encode($definition, JSON_UNESCAPED_UNICODE),
            'flow_json' => json_encode($flowJson, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'cta' => mb_substr(trim((string) ($data['cta'] ?? $current['cta'] ?? '')), 0, 30) ?: 'Abrir',
            'body' => mb_substr(trim((string) ($data['body'] ?? $current['body'] ?? '')), 0, 1024) ?: null,
            'updated_at' => $now,
        ];
        if (! $current) {
            DB::table('waba_flows')->insert($row + ['id' => $id, 'tenant_id' => $channel['tenant_id'], 'channel_id' => $channel['id'], 'status' => 'DRAFT', 'created_at' => $now]);
        } else {
            DB::table('waba_flows')->where('id', $id)->update($row);
        }

        if (! $current || ! $current['meta_flow_id']) {
            $res = $this->waba->createFlow($channel, $name, $categories, $flowJson);
            DB::table('waba_flows')->where('id', $id)->update(['meta_flow_id' => (string) ($res['id'] ?? '')]);
        } else {
            $this->waba->updateFlowMetadata($channel, $current['meta_flow_id'], $name, $categories);
            $this->waba->updateFlowJson($channel, $current['meta_flow_id'], $flowJson);
        }

        return $this->sync($channel, $id);
    }

    /** Lê situação, erros de validação e prévia na Meta. */
    public function sync(array $channel, string $id): array
    {
        $flow = self::find($id);
        if (! $flow || ! $flow['meta_flow_id']) {
            throw new ChannelException('Flow não encontrado.');
        }
        $meta = $this->waba->getFlow($channel, $flow['meta_flow_id']);
        DB::table('waba_flows')->where('id', $id)->update([
            'status' => (string) ($meta['status'] ?? $flow['status']),
            'validation_errors' => json_encode(array_values((array) ($meta['validation_errors'] ?? [])), JSON_UNESCAPED_UNICODE),
            'preview_url' => $meta['preview']['preview_url'] ?? $flow['preview_url'],
            'synced_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        return self::find($id);
    }

    /** publish | deprecate | delete */
    public function action(array $channel, string $id, string $action): ?array
    {
        $flow = self::find($id);
        if (! $flow || $flow['channel_id'] !== $channel['id']) {
            throw new ChannelException('Flow não encontrado.');
        }
        if ($action === 'publish' && ! empty($flow['validation_errors'])) {
            throw new ChannelException('Corrija os erros apontados pela Meta antes de publicar.');
        }
        if ($action === 'delete' && $flow['status'] !== 'DRAFT' && $flow['meta_flow_id']) {
            throw new ChannelException('A Meta só apaga Flow em rascunho. Despublique (descontinue) este Flow.');
        }
        if ($flow['meta_flow_id']) {
            $this->waba->flowAction($channel, $flow['meta_flow_id'], $action);
        }
        if ($action === 'delete') {
            DB::table('waba_flow_responses')->where('flow_id', $id)->delete();
            DB::table('waba_flows')->where('id', $id)->delete();

            return null;
        }

        return $this->sync($channel, $id);
    }

    /** Copia um Flow (ex.: para mudar um já publicado). */
    public function duplicate(array $channel, string $id): array
    {
        $flow = self::find($id);
        if (! $flow || $flow['channel_id'] !== $channel['id']) {
            throw new ChannelException('Flow não encontrado.');
        }

        return $this->save($channel, null, [
            'name' => mb_substr($flow['name'].' (cópia)', 0, 200), 'categories' => $flow['categories'],
            'definition' => $flow['definition'], 'cta' => $flow['cta'], 'body' => $flow['body'],
        ]);
    }

    /** Traz para o OmniFlow os Flows criados direto no Gerenciador do WhatsApp (só para envio). */
    public function import(array $channel): int
    {
        $known = DB::table('waba_flows')->where('channel_id', $channel['id'])->pluck('meta_flow_id')->filter()->all();
        $n = 0;
        foreach ($this->waba->listFlows($channel) as $f) {
            if (empty($f['id']) || in_array((string) $f['id'], $known, true)) {
                continue;
            }
            $now = now()->utc()->format('Y-m-d H:i:s.u');
            DB::table('waba_flows')->insert([
                'id' => Schema::newId(), 'tenant_id' => $channel['tenant_id'], 'channel_id' => $channel['id'],
                'meta_flow_id' => (string) $f['id'], 'name' => (string) ($f['name'] ?? $f['id']),
                'categories' => json_encode((array) ($f['categories'] ?? [])), 'status' => (string) ($f['status'] ?? 'DRAFT'),
                'validation_errors' => json_encode((array) ($f['validation_errors'] ?? [])), 'cta' => 'Abrir',
                'created_at' => $now, 'updated_at' => $now, 'synced_at' => $now,
            ]);
            $n++;
        }

        return $n;
    }

    // ---------- Envio e respostas ----------

    public static function token(string $flowId): string
    {
        return 'of_'.$flowId.'_'.Str::lower(Str::random(10));
    }

    /** Corpo do envio (sendRich) de um Flow guardado. */
    public static function richPayload(array $flow, ?string $message = null): array
    {
        if (! $flow['meta_flow_id']) {
            throw new ChannelException('Este Flow ainda não foi criado na Meta.');
        }
        if (! in_array($flow['status'], ['PUBLISHED', 'DRAFT'], true)) {
            throw new ChannelException('Este Flow foi descontinuado e não pode mais ser enviado.');
        }

        return [
            'type' => 'flow',
            'message' => $message ?: ($flow['body'] ?: 'Toque no botão para preencher.'),
            'flow' => array_filter([
                'id' => $flow['meta_flow_id'],
                'cta' => $flow['cta'] ?: 'Abrir',
                'token' => self::token($flow['id']),
                'mode' => $flow['status'] === 'DRAFT' ? 'draft' : null,
            ]),
        ];
    }

    /** Guarda a resposta do cliente (chamado pelo recebimento da mensagem). */
    /**
     * Modelo com botão de Flow (o caminho para alcançar quem está fora da janela de 24 h): a Meta
     * exige o parâmetro do botão no envio. Completa o componente com um flow_token que liga a
     * resposta ao Flow guardado aqui. Quem chama pode mandar o próprio parâmetro; aí nada muda.
     */
    public static function withFlowButton(array $channel, string $name, string $language, array $components): array
    {
        $row = DB::table('waba_templates')->where('channel_id', $channel['id'] ?? '')->where('template_name', $name)
            ->orderByRaw('language = ? desc', [$language])->first(['components']);
        if (! $row) {
            return $components;
        }
        foreach ((array) json_decode((string) $row->components, true) as $c) {
            if (strtoupper((string) ($c['type'] ?? '')) !== 'BUTTONS') {
                continue;
            }
            foreach (array_values((array) ($c['buttons'] ?? [])) as $i => $b) {
                if (strtoupper((string) ($b['type'] ?? '')) !== 'FLOW') {
                    continue;
                }
                $given = collect($components)->contains(fn ($x) => strtolower((string) ($x['type'] ?? '')) === 'button'
                    && strtolower((string) ($x['sub_type'] ?? '')) === 'flow' && (string) ($x['index'] ?? '') === (string) $i);
                if ($given) {
                    continue;
                }
                $local = ! empty($b['flow_id']) ? DB::table('waba_flows')->where('channel_id', $channel['id'])
                    ->where('meta_flow_id', (string) $b['flow_id'])->value('id') : null;
                $components[] = ['type' => 'button', 'sub_type' => 'flow', 'index' => (string) $i, 'parameters' => [[
                    'type' => 'action',
                    'action' => ['flow_token' => $local ? self::token($local) : 'of_ext_'.Str::lower(Str::random(10))],
                ]]];
            }
        }

        return $components;
    }

    /**
     * Cria na Meta um modelo de mensagem com o botão que abre este Flow (para disparos e para
     * retomar conversas fora da janela de 24 h). O modelo fica PENDING até a Meta aprovar.
     */
    public function createTemplate(array $channel, string $id, array $data): array
    {
        $flow = self::find($id);
        if (! $flow || $flow['channel_id'] !== $channel['id']) {
            throw new ChannelException('Flow não encontrado.');
        }
        if ($flow['status'] !== 'PUBLISHED' || ! $flow['meta_flow_id']) {
            throw new ChannelException('Publique o Flow antes de criar o modelo: a Meta só aprova modelo com Flow publicado.');
        }
        $name = trim((string) ($data['template_name'] ?? '')) ?: self::fieldName($flow['name']);
        $name = mb_substr(trim(preg_replace('/_+/', '_', preg_replace('/[^a-z0-9_]/', '_', Str::lower(Str::ascii($name)))), '_'), 0, 512) ?: 'flow_'.Str::lower(Str::random(6));
        $body = trim((string) ($data['body'] ?? '')) ?: ($flow['body'] ?: 'Toque no botão abaixo para preencher.');
        $category = strtoupper((string) ($data['category'] ?? 'MARKETING')) === 'UTILITY' ? 'UTILITY' : 'MARKETING';
        $language = (string) ($data['language'] ?? 'pt_BR') ?: 'pt_BR';
        $screen = $flow['definition']['screens'][0]['id'] ?? null;
        $button = array_filter([
            'type' => 'FLOW',
            'text' => mb_substr(trim((string) ($data['button'] ?? '')) ?: ($flow['cta'] ?: 'Abrir'), 0, 25),
            'flow_id' => $flow['meta_flow_id'],
            'flow_action' => 'navigate',
            'navigate_screen' => $screen,
        ]);
        $components = [['type' => 'BODY', 'text' => $body], ['type' => 'BUTTONS', 'buttons' => [$button]]];
        $res = $this->waba->createTemplate($channel, ['name' => $name, 'category' => $category, 'language' => $language, 'components' => $components]);

        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $key = ['channel_id' => $channel['id'], 'template_name' => $name, 'language' => $language];
        $values = [
            'tenant_id' => $channel['tenant_id'], 'template_id' => (string) ($res['id'] ?? $name), 'category' => $res['category'] ?? $category,
            'status' => $res['status'] ?? 'PENDING', 'components' => json_encode($components, JSON_UNESCAPED_UNICODE),
            'last_synced_at' => $now, 'updated_at' => $now,
        ];
        DB::table('waba_templates')->where($key)->exists()
            ? DB::table('waba_templates')->where($key)->update($values)
            : DB::table('waba_templates')->insert($key + $values + ['id' => Schema::newId(), 'created_at' => $now]);

        return ['name' => $name, 'language' => $language, 'category' => $values['category'], 'status' => $values['status']];
    }

    public static function recordResponse(array $channel, array $contact, array $ticket, array $message, string $token, array $answers): void
    {
        $flowId = preg_match('/^of_([0-9a-f-]{36})_/', $token, $m) ? $m[1] : null;
        if ($flowId && ! DB::table('waba_flows')->where('id', $flowId)->where('tenant_id', $channel['tenant_id'])->exists()) {
            $flowId = null;
        }
        DB::table('waba_flow_responses')->insert([
            'id' => Schema::newId(), 'tenant_id' => $channel['tenant_id'], 'flow_id' => $flowId, 'channel_id' => $channel['id'],
            'contact_id' => $contact['id'] ?? null, 'ticket_id' => $ticket['id'] ?? null, 'message_id' => $message['id'] ?? null,
            'flow_token' => mb_substr($token, 0, 255), 'response' => json_encode($answers, JSON_UNESCAPED_UNICODE),
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);
    }

    public static function responses(string $flowId, int $limit = 500): array
    {
        return DB::table('waba_flow_responses as r')
            ->leftJoin('contacts as c', 'c.id', '=', 'r.contact_id')
            ->where('r.flow_id', $flowId)->orderByDesc('r.created_at')->limit($limit)
            ->get(['r.id', 'r.ticket_id', 'r.created_at', 'r.response', 'c.name as contact_name', 'c.phone as contact_phone'])
            ->map(fn ($r) => ['response' => json_decode((string) $r->response, true) ?: []] + (array) $r)
            ->all();
    }

    public static function csv(array $flow): string
    {
        $rows = self::responses($flow['id'], 50000);
        $cols = [];
        foreach ((array) ($flow['definition']['screens'] ?? []) as $s) {
            foreach ($s['fields'] as $f) {
                if (isset($f['name'])) {
                    $cols[$f['name']] = $f['label'];
                }
            }
        }
        foreach ($rows as $r) {
            foreach (array_keys($r['response']) as $k) {
                $cols[$k] ??= $k;
            }
        }
        $esc = fn ($v) => '"'.str_replace('"', '""', is_array($v) ? implode(', ', array_map('strval', $v)) : (is_bool($v) ? ($v ? 'sim' : 'não') : (string) $v)).'"';
        $lines = [implode(';', array_map($esc, array_merge(['Data', 'Contato', 'Telefone'], array_values($cols))))];
        foreach ($rows as $r) {
            $vals = [$r['created_at'], $r['contact_name'], $r['contact_phone']];
            foreach (array_keys($cols) as $k) {
                $vals[] = $r['response'][$k] ?? '';
            }
            $lines[] = implode(';', array_map($esc, $vals));
        }

        return "\u{FEFF}".implode("\n", $lines)."\n";
    }
}
