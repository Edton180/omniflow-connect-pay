<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;

/**
 * Gestão pela API oficial do Messenger e do Instagram: dados do cliente, perfil
 * da página/conta e perfil do Messenger (saudação, botão Começar, perguntas
 * frequentes e menu fixo).
 */
trait MetaMessengerAdmin
{
    public function adminActions(array $channel): array
    {
        return ['contact_info', 'contact_photo', 'profile', 'messenger_profile'];
    }

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array
    {
        $s = $this->creds($channel);
        $ig = $this->isInstagram($channel);
        $req = fn () => $this->http()->withToken($s['token']);

        switch ($action) {
            case 'contact_info':
            case 'contact_photo':
                if (! $contact) {
                    throw new ChannelException('Informe o contato.');
                }
                $p = $this->profile($channel, $this->recipient($channel, $contact));

                return $action === 'contact_photo' ? ['url' => $p['avatar'] ?? null] : ['name' => $p['name'] ?? null, 'username' => $p['username'] ?? null, 'status' => null, 'business' => null];
            case 'profile':
                $id = $ig ? ($s['instagram_account_id'] ?? 'me') : ($s['page_id'] ?? 'me');
                $fields = $ig ? 'username,name,profile_picture_url,followers_count,biography' : 'name,about,picture{url},fan_count,link';
                $p = $this->call(fn () => $req()->get(WabaDriver::graph().'/'.$id, ['fields' => $fields]));
                $mp = $this->call(fn () => $req()->get(WabaDriver::graph().'/me/messenger_profile', ['fields' => 'greeting,get_started,ice_breakers,persistent_menu']))['data'][0] ?? [];

                return [
                    'name' => $p['name'] ?? $p['username'] ?? null, 'status' => $p['about'] ?? $p['biography'] ?? null,
                    'photo' => $p['profile_picture_url'] ?? $p['picture']['data']['url'] ?? null, 'phone' => null, 'business' => true,
                    'followers' => $p['followers_count'] ?? $p['fan_count'] ?? null,
                    'greeting' => $mp['greeting'][0]['text'] ?? null,
                    'get_started' => isset($mp['get_started']),
                    'ice_breakers' => array_values(array_map(fn ($q) => ['question' => $q['question'] ?? '', 'payload' => $q['payload'] ?? ''], (array) ($mp['ice_breakers'][0]['call_to_actions'] ?? $mp['ice_breakers'] ?? []))),
                ];
            case 'messenger_profile':
                $body = [];
                if (array_key_exists('greeting', $args) && ! $ig) {
                    $body['greeting'] = [['locale' => 'default', 'text' => mb_substr((string) $args['greeting'], 0, 160)]];
                }
                if (! empty($args['get_started']) && ! $ig) {
                    $body['get_started'] = ['payload' => 'GET_STARTED'];
                }
                if (isset($args['ice_breakers'])) {
                    $items = array_values(array_slice(array_filter(array_map(fn ($q) => ['question' => (string) ($q['question'] ?? ''), 'payload' => (string) ($q['payload'] ?? $q['question'] ?? '')], (array) $args['ice_breakers']), fn ($q) => $q['question'] !== ''), 0, 4));
                    $body['ice_breakers'] = $ig ? [['call_to_actions' => $items, 'locale' => 'default']] : $items;
                }
                if (isset($args['persistent_menu'])) {
                    $actions = array_values(array_slice(array_map(fn ($b) => ! empty($b['url'])
                        ? ['type' => 'web_url', 'title' => (string) $b['title'], 'url' => (string) $b['url']]
                        : ['type' => 'postback', 'title' => (string) $b['title'], 'payload' => (string) ($b['payload'] ?? $b['title'])], array_filter((array) $args['persistent_menu'], fn ($b) => ! empty($b['title']))), 0, 20));
                    $body['persistent_menu'] = [['locale' => 'default', 'composer_input_disabled' => false, 'call_to_actions' => $actions]];
                }
                if ($body) {
                    $this->call(fn () => $req()->post(WabaDriver::graph().'/me/messenger_profile', $body + ($ig ? ['platform' => 'instagram'] : [])));
                }

                return ['ok' => true];
        }

        throw new ChannelException("{$this->label} não oferece esta função pela API.");
    }
}
