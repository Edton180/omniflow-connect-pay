<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Canal que recebe mensagens por webhook em /api/webhooks/canais/{canal}/{segredo}. */
interface ReceivesWebhooks
{
    /** Verificação por GET (ex.: hub.challenge da Meta). null = método não usado. */
    public function verifyWebhook(Request $request, array $channel): ?Response;

    /** Confere a assinatura do provedor (quando ele assina). */
    public function authenticate(Request $request, array $channel): bool;

    /** Converte o corpo recebido em mensagens e status. */
    public function parseWebhook(Request $request, array $channel): WebhookResult;

    /**
     * Cadastra a URL no provedor quando a API permite (Telegram, Z-API, Evolution).
     * Devolve uma mensagem para a tela ou null quando o cadastro é manual.
     */
    public function registerWebhook(array $channel, string $url): ?string;
}
