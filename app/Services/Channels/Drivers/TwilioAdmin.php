<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;

/** Gestão pela Twilio: validar número (Lookup v2) e dados da conta. */
trait TwilioAdmin
{
    public function adminActions(array $channel): array
    {
        return ['check_number', 'contact_info', 'profile'];
    }

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array
    {
        $c = $this->creds($channel);
        $auth = fn () => $this->http(15)->withBasicAuth($c['account_sid'], $c['auth_token']);
        $phone = '+'.self::digits((string) ($args['phone'] ?? $contact['phone'] ?? ''));

        switch ($action) {
            case 'check_number':
            case 'contact_info':
                if ($phone === '+') {
                    throw new ChannelException('Informe o número.');
                }
                $r = $this->call(fn () => $auth()->get('https://lookups.twilio.com/v2/PhoneNumbers/'.rawurlencode($phone)));

                return $action === 'check_number'
                    ? ['exists' => (bool) ($r['valid'] ?? false), 'phone' => $r['phone_number'] ?? $phone, 'jid' => null]
                    : ['name' => null, 'status' => null, 'country' => $r['country_code'] ?? null, 'national_format' => $r['national_format'] ?? null, 'business' => null];
            case 'profile':
                $acc = $this->call(fn () => $auth()->get("https://api.twilio.com/2010-04-01/Accounts/{$c['account_sid']}.json"));

                return ['name' => $acc['friendly_name'] ?? null, 'status' => $acc['status'] ?? null, 'phone' => $c['whatsapp_number'] ?? $c['sms_number'] ?? null, 'photo' => null, 'business' => null];
        }

        throw new ChannelException('A Twilio não oferece esta função pela API.');
    }
}
