<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;

/**
 * Gestão pela API oficial (WhatsApp Cloud API): perfil comercial, bloqueio de
 * usuários e automações de conversa (boas-vindas, sugestões e comandos).
 */
trait WabaAdmin
{
    public function adminActions(array $channel): array
    {
        return ['block', 'unblock', 'blocklist', 'profile', 'profile_update', 'conversational_automation'];
    }

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array
    {
        $c = $this->creds($channel);
        $req = fn () => $this->http()->withToken($c['access_token']);
        $node = self::graph().'/'.$c['phone_number_id'];
        $user = function () use ($args, $contact): string {
            $p = ! empty($args['phone']) ? self::digits((string) $args['phone']) : ($contact ? $this->to($contact) : '');
            if ($p === '') {
                throw new ChannelException('Informe o contato.');
            }

            return $p;
        };

        switch ($action) {
            case 'block':
            case 'unblock':
                $body = ['messaging_product' => 'whatsapp', 'block_users' => [['user' => $user()]]];
                $this->call(fn () => $action === 'block'
                    ? $req()->post($node.'/block_users', $body)
                    : $req()->delete($node.'/block_users', $body));

                return ['ok' => true];
            case 'blocklist':
                $r = $this->call(fn () => $req()->get($node.'/block_users', ['limit' => 200]));

                return ['items' => array_values(array_map(fn ($u) => (string) ($u['wa_id'] ?? $u['input'] ?? ''), (array) ($r['data'] ?? [])))];
            case 'profile':
                $p = $this->call(fn () => $req()->get($node.'/whatsapp_business_profile', ['fields' => 'about,address,description,email,profile_picture_url,websites,vertical']))['data'][0] ?? [];
                $n = $this->call(fn () => $req()->get($node, ['fields' => 'display_phone_number,verified_name,quality_rating,messaging_limit_tier,name_status']));

                return [
                    'name' => $n['verified_name'] ?? null, 'status' => $p['about'] ?? null, 'phone' => $n['display_phone_number'] ?? null,
                    'photo' => $p['profile_picture_url'] ?? null, 'business' => true,
                    'description' => $p['description'] ?? null, 'email' => $p['email'] ?? null, 'address' => $p['address'] ?? null,
                    'websites' => $p['websites'] ?? [], 'vertical' => $p['vertical'] ?? null,
                    'quality' => $n['quality_rating'] ?? null, 'limit_tier' => $n['messaging_limit_tier'] ?? null, 'name_status' => $n['name_status'] ?? null,
                ];
            case 'profile_update':
                $body = array_filter([
                    'about' => $args['status'] ?? null,
                    'description' => $args['description'] ?? null,
                    'email' => $args['email'] ?? null,
                    'address' => $args['address'] ?? null,
                    'vertical' => $args['vertical'] ?? null,
                    'websites' => isset($args['websites']) ? array_values(array_slice(array_filter((array) $args['websites']), 0, 2)) : null,
                ], fn ($v) => $v !== null && $v !== '');
                if (! empty($args['photo'])) {
                    $body['profile_picture_handle'] = $this->uploadHandle($channel, (string) $args['photo']);
                }
                if ($body) {
                    $this->call(fn () => $req()->post($node.'/whatsapp_business_profile', ['messaging_product' => 'whatsapp'] + $body));
                }

                return ['ok' => true];
            case 'conversational_automation':
                $body = array_filter([
                    'enable_welcome_message' => isset($args['welcome']) ? (bool) $args['welcome'] : null,
                    'prompts' => isset($args['prompts']) ? array_values(array_slice(array_filter(array_map('strval', (array) $args['prompts'])), 0, 4)) : null,
                    'commands' => isset($args['commands']) ? array_values(array_slice(array_map(fn ($cm) => ['command_name' => ltrim((string) ($cm['command'] ?? ''), '/'), 'command_description' => (string) ($cm['description'] ?? '')], (array) $args['commands']), 0, 30)) : null,
                ], fn ($v) => $v !== null);
                $this->call(fn () => $req()->post($node.'/conversational_automation', $body));

                return ['ok' => true];
        }

        throw new ChannelException('O WhatsApp oficial não oferece esta função pela API.');
    }

    /** Envia a imagem pela API de upload retomável e devolve o "handle" para a foto do perfil. */
    private function uploadHandle(array $channel, string $url): string
    {
        $s = $this->settings($channel);
        $appId = $s['app_id'] ?? null;
        if (! $appId) {
            throw new ChannelException('WhatsApp oficial: para trocar a foto, preencha o ID do app da Meta (app_id) no canal.');
        }
        $img = $this->http(60)->get($url);
        if ($img->failed()) {
            throw new ChannelException('Não foi possível baixar a imagem informada.');
        }
        $bytes = $img->body();
        $type = $img->header('Content-Type') ?: 'image/jpeg';
        $token = $s['access_token'];
        $session = $this->call(fn () => $this->http()->withToken($token)->post(self::graph()."/{$appId}/uploads", ['file_length' => strlen($bytes), 'file_type' => $type]));
        $res = $this->call(fn () => $this->http(60)->withHeaders(['Authorization' => 'OAuth '.$token, 'file_offset' => '0'])
            ->withBody($bytes, $type)->post(self::graph().'/'.($session['id'] ?? '')));

        return (string) ($res['h'] ?? '');
    }
}
