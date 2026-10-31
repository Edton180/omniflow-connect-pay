<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Data\Store;
use App\Services\Channels\ChannelException;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use App\Support\MediaStorage;
use Illuminate\Http\Request;
use Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Throwable;

/**
 * E-mail: envio por SMTP da própria conta e recebimento por IMAP (rotina a cada
 * minuto) ou por webhook de entrada (Mailgun, SendGrid, Postmark ou JSON simples).
 *
 * Configuração: email, password, smtp_host, smtp_port, imap_host, imap_port e,
 * opcionais, smtp_user / imap_user (quando diferem do e-mail) e from_name.
 */
class EmailDriver extends Driver
{
    protected string $label = 'E-mail';

    private function smtp(array $channel): array
    {
        return $this->required($channel, ['smtp_host' => 'o servidor SMTP', 'email' => 'o e-mail', 'password' => 'a senha']);
    }

    private function transport(array $s): EsmtpTransport
    {
        $port = (int) ($s['smtp_port'] ?? 587);
        $transport = new EsmtpTransport($s['smtp_host'], $port, $port === 465);
        $transport->setUsername($s['smtp_user'] ?? $s['email']);
        $transport->setPassword($s['password']);

        return $transport;
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        return $this->sendEmail($channel, $contact, $text, $options['subject'] ?? null, $options['attachments'] ?? []);
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        return $this->sendEmail($channel, $contact, $caption ?: 'Segue o arquivo em anexo.', null, [[$mediaUrl, $filename]]);
    }

    /** Envia e devolve o Message-ID. Responde na mesma conversa (In-Reply-To). */
    public function sendEmail(array $channel, array $contact, string $text, ?string $subject = null, array $attachments = []): ?string
    {
        $s = $this->smtp($channel);
        $to = $contact['email'] ?? null;
        if (! $to || ! filter_var($to, FILTER_VALIDATE_EMAIL)) {
            throw new ChannelException('E-mail: o contato não tem e-mail válido.');
        }
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        $subject = $subject ?: (isset($meta['email_subject']) ? 'Re: '.preg_replace('/^(re:\s*)+/i', '', $meta['email_subject']) : 'Atendimento');
        $domain = substr(strrchr($s['email'], '@') ?: '@omniflow.local', 1);
        $messageId = bin2hex(random_bytes(12)).'@'.$domain;

        $email = (new Email)
            ->from(new Address($s['email'], $s['from_name'] ?? ($channel['name'] ?? '')))
            ->to(new Address($to, (string) ($contact['name'] ?? '')))
            ->subject($subject)
            ->text($text)
            ->html(nl2br(e($text)));
        $email->getHeaders()->addIdHeader('Message-ID', $messageId);
        if (! empty($meta['email_last_message_id'])) {
            $email->getHeaders()->addIdHeader('In-Reply-To', trim($meta['email_last_message_id'], '<>'));
            $email->getHeaders()->addIdHeader('References', trim($meta['email_last_message_id'], '<>'));
        }
        foreach ($attachments as [$url, $name]) {
            if ($local = MediaStorage::localPath($url)) {
                $email->attach(MediaStorage::disk()->get($local), $name ?: basename($local));
            } else {
                $email->text($text."\n\n".$url);
            }
        }

        try {
            $this->transport($s)->send($email);
        } catch (Throwable $e) {
            throw new ChannelException('E-mail: falha no envio SMTP ('.$e->getMessage().').');
        }

        return '<'.$messageId.'>';
    }

    public function test(array $channel): array
    {
        $s = $this->smtp($channel);
        try {
            $t = $this->transport($s);
            $t->start();
            $t->stop();
        } catch (Throwable $e) {
            throw new ChannelException('E-mail: SMTP recusou a conexão ('.$e->getMessage().').');
        }
        $out = ['connected' => true, 'smtp' => 'ok', 'email' => $s['email']];
        if (! empty($s['imap_host'])) {
            try {
                $imap = ImapClient::fromSettings($s);
                $imap->close();
                $out['imap'] = 'ok';
            } catch (Throwable $e) {
                $out['imap'] = 'erro: '.$e->getMessage();
            }
        }

        return $out;
    }

    /** Lê os e-mails não lidos da caixa de entrada (IMAP) e devolve as mensagens. */
    public function poll(array $channel, int $limit = 25): array
    {
        $s = $this->settings($channel);
        if (empty($s['imap_host']) || empty($s['email']) || empty($s['password'])) {
            return [];
        }
        $imap = ImapClient::fromSettings($s);
        $out = [];
        try {
            foreach ($imap->unseen($limit) as $uid) {
                $mail = MimeMessage::parse($imap->fetch($uid));
                $out[] = $this->toInbound($channel, $mail);
                $imap->markSeen($uid);
            }
        } finally {
            $imap->close();
        }

        return array_filter($out);
    }

    private function toInbound(array $channel, MimeMessage $mail): ?InboundMessage
    {
        [$fromEmail, $fromName] = $mail->from();
        if (! $fromEmail) {
            return null;
        }
        $mediaUrl = null;
        $mediaType = null;
        foreach ($mail->attachments as $att) {
            $mediaUrl = $this->storeMediaContents($channel, $att['content'], $att['type'], $att['name']);
            $mediaType = ChannelManager::mediaKind($att['type']);
            break;
        }
        $subject = $mail->header('subject');
        $body = MimeMessage::stripQuoted($mail->text());

        return new InboundMessage(
            channel: $channel,
            externalId: $mail->header('message-id') ?: sha1($fromEmail.$subject.$mail->header('date')),
            from: strtolower($fromEmail),
            text: trim(($subject ? "📧 {$subject}\n\n" : '').$body),
            contactName: $fromName ?: null,
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            contactMetadata: array_filter(['email_subject' => $subject, 'email_last_message_id' => $mail->header('message-id')]),
            identityKey: 'email',
            email: strtolower($fromEmail),
        );
    }

    // ------------------------------------------------------------- webhook de entrada

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $raw = $request->input('email') ?? $request->input('body-mime') ?? $request->input('RawEmail');
        if (is_string($raw) && str_contains($raw, "\n")) {
            if ($in = $this->toInbound($channel, MimeMessage::parse($raw))) {
                $result->add($in);
            }

            return $result;
        }

        $from = (string) ($request->input('FromFull.Email') ?? $request->input('sender') ?? $request->input('from') ?? '');
        $name = $request->input('FromFull.Name') ?? $request->input('fromName');
        if (preg_match('/^\s*"?([^"<]*)"?\s*<([^>]+)>/', $from, $m)) {
            [$name, $from] = [$name ?: trim($m[1]), $m[2]];
        }
        if (! filter_var($from, FILTER_VALIDATE_EMAIL)) {
            $result->event = 'ignored';

            return $result;
        }
        $subject = (string) ($request->input('Subject') ?? $request->input('subject') ?? '');
        $text = (string) ($request->input('TextBody') ?? $request->input('stripped-text') ?? $request->input('body-plain') ?? $request->input('text') ?? strip_tags((string) ($request->input('HtmlBody') ?? $request->input('html') ?? '')));
        $messageId = (string) ($request->input('MessageID') ?? $request->input('Message-Id') ?? $request->input('messageId') ?? sha1($from.$subject.$text));

        $mediaUrl = null;
        $mediaType = null;
        foreach ($request->allFiles() as $file) {
            $file = is_array($file) ? reset($file) : $file;
            $mediaUrl = $this->storeMediaContents($channel, (string) file_get_contents($file->getRealPath()), $file->getMimeType(), $file->getClientOriginalName());
            $mediaType = ChannelManager::mediaKind($file->getMimeType());
            break;
        }

        $result->add(new InboundMessage(
            channel: $channel,
            externalId: $messageId,
            from: strtolower($from),
            text: trim(($subject ? "📧 {$subject}\n\n" : '').MimeMessage::stripQuoted($text)),
            contactName: $name ?: null,
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            contactMetadata: array_filter(['email_subject' => $subject, 'email_last_message_id' => $messageId]),
            identityKey: 'email',
            email: strtolower($from),
        ));

        return $result;
    }

    /** Usado pela rotina de leitura: grava a última leitura no canal. */
    public static function touch(array $channel, ?string $error = null): void
    {
        Store::system()->mergeJson('channels', $channel['id'], 'config', [
            'imap_last_check' => now()->toIso8601String(),
            'imap_last_error' => $error,
        ]);
    }
}
