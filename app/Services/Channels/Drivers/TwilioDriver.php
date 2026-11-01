<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\ChannelWebhooks;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use Illuminate\Http\Request;

/**
 * Twilio: WhatsApp (tipo "twilio") e SMS (tipo "twilio_sms").
 * Configuração: account_sid, auth_token e whatsapp_number / sms_number, ou
 * messaging_service_sid.
 */
class TwilioDriver extends Driver implements \App\Services\Channels\ChannelAdmin
{
    use TwilioAdmin;

    protected string $label = 'Twilio';

    private function creds(array $channel): array
    {
        return $this->required($channel, ['account_sid' => 'o Account SID', 'auth_token' => 'o Auth Token']);
    }

    private function isSms(array $channel): bool
    {
        return ($channel['type'] ?? '') === 'twilio_sms';
    }

    private function address(array $channel, string $number): string
    {
        $number = trim(str_replace('whatsapp:', '', $number));
        $number = str_starts_with($number, '+') ? '+'.self::digits($number) : '+'.self::digits($number);

        return $this->isSms($channel) ? $number : 'whatsapp:'.$number;
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        return $this->send($channel, $contact, ['Body' => $text] + $options);
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        return $this->send($channel, $contact, array_filter(['MediaUrl' => $mediaUrl, 'Body' => $caption]));
    }

    /** Modelo do Content API (WhatsApp fora da janela de 24 h). */
    public function sendTemplate(array $channel, array $contact, string $contentSid, array $variables = []): ?string
    {
        return $this->send($channel, $contact, array_filter(['ContentSid' => $contentSid, 'ContentVariables' => $variables ? json_encode($variables) : null]));
    }

    private function send(array $channel, array $contact, array $params): ?string
    {
        $c = $this->creds($channel);
        $params['To'] = $this->address($channel, $this->recipientFrom($contact, ['twilio_from']));
        if (! empty($c['messaging_service_sid'])) {
            $params['MessagingServiceSid'] = $c['messaging_service_sid'];
        } else {
            $from = $this->isSms($channel) ? ($c['sms_number'] ?? $c['whatsapp_number'] ?? null) : ($c['whatsapp_number'] ?? null);
            if (! $from) {
                throw new ChannelException('Twilio: informe o número remetente ou o Messaging Service SID.');
            }
            $params['From'] = $this->address($channel, $from);
        }
        $params['StatusCallback'] = ChannelWebhooks::url($channel);

        $res = $this->call(fn () => $this->http()->asForm()->withBasicAuth($c['account_sid'], $c['auth_token'])
            ->post("https://api.twilio.com/2010-04-01/Accounts/{$c['account_sid']}/Messages.json", $params));

        return $res['sid'] ?? null;
    }

    public function test(array $channel): array
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->http(15)->withBasicAuth($c['account_sid'], $c['auth_token'])
            ->get("https://api.twilio.com/2010-04-01/Accounts/{$c['account_sid']}.json"));

        return ['connected' => ($res['status'] ?? '') === 'active', 'name' => $res['friendly_name'] ?? null, 'state' => $res['status'] ?? null];
    }

    // ------------------------------------------------------------- templates (Content API)

    public function listTemplates(array $channel): array
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->http()->withBasicAuth($c['account_sid'], $c['auth_token'])->get('https://content.twilio.com/v1/Content', ['PageSize' => 100]));

        return $res['contents'] ?? [];
    }

    public function createTemplate(array $channel, array $content): array
    {
        $c = $this->creds($channel);

        return $this->call(fn () => $this->http()->withBasicAuth($c['account_sid'], $c['auth_token'])->post('https://content.twilio.com/v1/Content', $content));
    }

    public function deleteTemplate(array $channel, string $sid): array
    {
        $c = $this->creds($channel);
        $this->call(fn () => $this->http()->withBasicAuth($c['account_sid'], $c['auth_token'])->delete('https://content.twilio.com/v1/Content/'.rawurlencode($sid)));

        return ['deleted' => true];
    }

    // ------------------------------------------------------------- webhook

    /** X-Twilio-Signature: HMAC-SHA1 da URL + parâmetros ordenados, com o Auth Token. */
    public function authenticate(Request $request, array $channel): bool
    {
        $token = $this->settings($channel)['auth_token'] ?? null;
        $signature = (string) $request->header('X-Twilio-Signature', '');
        // A URL já carrega o segredo do canal; a assinatura é conferida quando vem
        if (! $token || $signature === '') {
            return true;
        }
        $params = $request->request->all();
        ksort($params);
        $data = ChannelWebhooks::url($channel);
        foreach ($params as $k => $v) {
            $data .= $k.(is_array($v) ? implode('', $v) : $v);
        }

        return hash_equals(base64_encode(hash_hmac('sha1', $data, $token, true)), $signature);
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $result->response = response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', 200, ['Content-Type' => 'text/xml']);

        if ($request->filled('MessageStatus') && ! $request->filled('Body') && (int) $request->input('NumMedia', 0) === 0) {
            $result->event = 'status';
            $status = match ($request->input('MessageStatus')) {
                'sent', 'queued', 'accepted' => 'sent',
                'delivered' => 'delivered',
                'read' => 'read',
                'failed', 'undelivered' => 'failed',
                default => '',
            };
            $result->status((string) $request->input('MessageSid'), $status);

            return $result;
        }
        if (! $request->filled('MessageSid') && ! $request->filled('SmsMessageSid')) {
            return $result;
        }

        $c = $this->settings($channel);
        $mediaUrl = null;
        $mediaType = null;
        if ((int) $request->input('NumMedia', 0) > 0 && $request->filled('MediaUrl0')) {
            $mediaType = ChannelManager::mediaKind($request->input('MediaContentType0'));
            $mediaUrl = $this->storeRemoteMedia($channel, $request->input('MediaUrl0'), [], null, [$c['account_sid'] ?? '', $c['auth_token'] ?? '']);
        }
        $from = str_replace('whatsapp:', '', (string) $request->input('From'));

        $result->add(new InboundMessage(
            channel: $channel,
            externalId: (string) ($request->input('MessageSid') ?: $request->input('SmsMessageSid')),
            from: self::digits($from),
            text: (string) $request->input('Body', ''),
            contactName: $request->input('ProfileName'),
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            contactMetadata: ['twilio_from' => $from],
        ));

        return $result;
    }
}
