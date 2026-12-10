<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Schema;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Base dos testes da Evolution Go: a API é simulada com Http::fake usando os
 * mesmos formatos de resposta do código oficial (pkg/instance, pkg/sendMessage).
 */
abstract class EvolutionGoTestCase extends TestCase
{
    use RefreshDatabase;

    protected const URL = 'http://evolution.test:4000';

    protected const KEY = 'global-key-123';

    /** PNG 1x1 (foto de perfil simulada). */
    protected const PNG = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\xcf\xc0\xf0\x1f\x00\x05\x00\x01\xff\x89\x99=\x1d\x00\x00\x00\x00IEND\xaeB`\x82";

    /** Requisições recebidas pela API simulada. */
    protected array $instances = [];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'app.url' => 'https://omniflow.test',
            'evolution-go.enabled' => true,
            'evolution-go.url' => self::URL,
            'evolution-go.api_key' => self::KEY,
            'evolution-go.webhook_base_url' => '',
            'queue.default' => 'sync',
        ]);
        Storage::fake('public');
    }

    protected function tenant(): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => 'Empresa Teste', 'slug' => 'empresa-'.substr($id, 0, 6), 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** Simula uma Evolution Go licenciada com estado em memória. */
    /** Rotas da instância chamadas (caminho e corpo). */
    protected array $calls = [];

    /** Simula a sessão presa no servidor: sem QR até chamar /instance/reconnect. */
    protected bool $qrStuck = false;

    /** Simula o celular pareando: socket aberto, ainda sem login e sem QR. */
    protected bool $pairing = false;

    protected function fakeApi(bool $licensed = true, bool $loggedIn = false): void
    {
        $this->instances = [];
        Http::fake(function ($request) use ($licensed, $loggedIn) {
            $path = parse_url($request->url(), PHP_URL_PATH);
            $key = $request->header('apikey')[0] ?? null;

            if (parse_url($request->url(), PHP_URL_HOST) === 'pps.whatsapp.net') {
                return Http::response(self::PNG, 200, ['Content-Type' => 'image/png']);
            }
            if ($path === '/server/ok') {
                return Http::response(['status' => 'ok']);
            }
            if ($path === '/license/status') {
                return Http::response(['status' => $licensed ? 'active' : 'inactive', 'instance_id' => 'lic-1']);
            }
            if (! $licensed) {
                return Http::response(['error' => 'service not activated', 'code' => 'LICENSE_REQUIRED', 'message' => 'License required.'], 503);
            }
            if (str_starts_with($path, '/instance/') && in_array(explode('/', $path)[2], ['create', 'all', 'info', 'delete'], true)) {
                if ($key !== self::KEY) {
                    return Http::response(['error' => 'not authorized'], 401);
                }
            }
            if ($path === '/instance/create') {
                $body = $request->data();
                $inst = ['id' => 'inst-'.(count($this->instances) + 1), 'name' => $body['name'], 'token' => $body['token'], 'connected' => false];
                $this->instances[$inst['id']] = $inst;

                return Http::response(['message' => 'success', 'data' => $inst]);
            }
            if ($path === '/instance/all') {
                return Http::response(['message' => 'success', 'data' => array_values($this->instances)]);
            }
            if (preg_match('#^/instance/info/(.+)$#', $path, $m)) {
                return isset($this->instances[$m[1]])
                    ? Http::response(['message' => 'success', 'data' => $this->instances[$m[1]]])
                    : Http::response(['error' => 'record not found'], 500);
            }
            if (preg_match('#^/instance/delete/(.+)$#', $path, $m)) {
                unset($this->instances[$m[1]]);

                return Http::response(['message' => 'success']);
            }
            // rotas com token da instância
            $inst = collect($this->instances)->firstWhere('token', $key);
            if (! $inst) {
                return Http::response(['error' => 'not authorized'], 401);
            }
            $this->calls[] = [$path, $request->data()];
            if ($path === '/instance/reconnect') {
                $this->qrStuck = false;
            }
            if ($path === '/instance/status' && $this->pairing) {
                return Http::response(['message' => 'success', 'data' => ['Connected' => true, 'LoggedIn' => false, 'Name' => '']]);
            }
            if ($path === '/instance/qr' && ($this->qrStuck || $this->pairing)) {
                return Http::response(['error' => 'no QR code available. Please wait a moment and try again'], 400);
            }

            if (preg_match('#^/bulk/([a-f0-9]+)(?:/(pause|resume|cancel))?$#', $path, $m) && $m[1] !== '') {
                return Http::response(['message' => 'success', 'data' => ['id' => $m[1], 'status' => match ($m[2] ?? '') {
                    'pause' => 'paused', 'cancel' => 'cancelled', default => 'running'
                }, 'total' => 2]]);
            }
            if ($path === '/tools/group/add') {
                $number = (string) ($request->data()['number'] ?? '');

                return Http::response(['message' => 'success', 'data' => str_ends_with($number, '0000')
                    ? ['number' => $number, 'status' => 'added', 'code' => 0]
                    : ['number' => $number, 'status' => 'refused', 'code' => 403, 'detail' => 'a pessoa não aceita ser adicionada a grupos por quem não está na agenda dela']]);
            }

            return match ($path) {
                '/tools/group/members' => Http::response(['message' => 'success', 'data' => [
                    'groups' => [['jid' => '120363000@g.us', 'name' => 'Equipe', 'total' => 3, 'hidden' => 1]],
                    'members' => [
                        ['phone' => '5511977776666', 'jid' => '5511977776666@s.whatsapp.net', 'name' => 'Carla', 'admin' => false, 'groups' => ['120363000@g.us']],
                        ['phone' => '5511999990000', 'jid' => '5511999990000@s.whatsapp.net', 'name' => 'Ana', 'admin' => true, 'groups' => ['120363000@g.us']],
                    ],
                    'total' => 2, 'hidden' => 1,
                ]]),
                '/bulk/list' => Http::response(['message' => 'success', 'data' => ['jobs' => []]]),
                '/bulk/group/add', '/bulk/send', '/bulk/group/create' => Http::response(['message' => 'success', 'data' => ['id' => 'abc123', 'status' => 'running', 'total' => count((array) ($request->data()['numbers'] ?? $request->data()['names'] ?? []))]]),
                '/user/contacts' => Http::response(['message' => 'success', 'data' => [['Jid' => '5511911112222@s.whatsapp.net', 'FullName' => 'Ana Agenda'], ['Jid' => '5511933334444@s.whatsapp.net', 'PushName' => 'Bruno'], ['Jid' => '120363@g.us', 'FullName' => 'Grupo']]]),
                '/user/check' => Http::response(['message' => 'success', 'data' => ['Users' => [['Query' => '5511999990000', 'IsInWhatsapp' => true, 'JID' => '5511999990000@s.whatsapp.net']]]]),
                '/label/list' => Http::response(['message' => 'success', 'data' => [['LabelID' => '3', 'Name' => 'VIP', 'Color' => 2]]]),
                '/group/create' => Http::response(['message' => 'success', 'data' => ['JID' => '120363999@g.us']]),
                '/group/myall' => Http::response(['message' => 'success', 'data' => [['JID' => '120363000@g.us', 'GroupName' => ['Name' => 'Equipe'], 'Participants' => [['JID' => 'a'], ['JID' => 'b']]]]]),
                '/user/avatar' => Http::response(['message' => 'success', 'data' => ['url' => 'https://pps.whatsapp.net/v/foto.jpg', 'id' => '1']]),
                '/user/block', '/user/unblock', '/chat/archive', '/chat/pin', '/label/chat', '/unlabel/chat', '/group/participant', '/user/profileName', '/user/profileStatus' => Http::response(['message' => 'success']),
                '/instance/connect' => Http::response(['message' => 'success', 'data' => ['jid' => '', 'webhookUrl' => $request->data()['webhookUrl'], 'eventString' => implode(',', $request->data()['subscribe'])]]),
                '/instance/status' => Http::response(['message' => 'success', 'data' => ['Connected' => $loggedIn, 'LoggedIn' => $loggedIn, 'Name' => $loggedIn ? 'Loja' : '']]),
                '/instance/qr' => Http::response(['message' => 'success', 'data' => ['qrcode' => 'data:image/png;base64,iVBORw0KGgo=', 'code' => '2@abc']]),
                '/instance/pair' => Http::response(['message' => 'success', 'data' => ['PairingCode' => 'ABCD-1234']]),
                '/instance/disconnect', '/instance/reconnect', '/instance/logout' => Http::response(['message' => 'success']),
                '/send/text', '/send/media', '/send/sticker', '/send/location', '/send/contact', '/send/poll', '/send/button', '/send/list', '/message/presence', '/message/react', '/message/delete', '/message/edit', '/message/markread' => Http::response(['message' => 'success', 'data' => ['Info' => ['ID' => '3EB0SENT'.random_int(100, 999)], 'Message' => []]]),
                default => Http::response(['error' => 'not found'], 404),
            };
        });
    }
}
