<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Store;
use App\Data\Viewer;
use App\Functions\ContactsSync;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\Outbound\OutboundService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Figurinha pela Evolution Go (/send/sticker), sincronização de contatos e vários números por empresa. */
class StickersContactsTest extends EvolutionGoTestCase
{
    private string $tenant;

    private array $channel;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fakeApi(loggedIn: true);
        $this->tenant = $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'evolution_go']);
    }

    private function admin(): Viewer
    {
        $v = new Viewer;
        $v->id = (string) \Illuminate\Support\Str::uuid();
        $v->tenantIds = [$this->tenant];
        $v->adminTenantIds = [$this->tenant];

        return $v;
    }

    public function test_figurinha_sai_pelo_endpoint_de_sticker(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente', 'phone' => '5511999990000']);
        $msg = app(OutboundService::class)->send($this->channel, $contact, '[Figurinha]', 'https://files.test/fig.webp', 'sticker')['message'];
        $this->assertSame('sent', $msg['status'], (string) ($msg['error_message'] ?? ''));
        $call = collect($this->calls)->firstWhere(0, '/send/sticker');
        $this->assertNotNull($call, 'Figurinha não foi enviada por /send/sticker');
        $this->assertSame('5511999990000', $call[1]['number']);
        $this->assertSame('https://files.test/fig.webp', $call[1]['sticker']);
    }

    public function test_sincroniza_contatos_da_agenda(): void
    {
        Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => '5511933334444', 'phone' => '5511933334444']);
        $res = app(ContactsSync::class)->handle(Request::create('/', 'POST', ['tenant_id' => $this->tenant]), $this->admin());

        $this->assertSame(2, $res['total']);
        $this->assertSame(1, $res['created']);
        $this->assertSame(1, $res['updated']);
        $this->assertSame('Ana Agenda', DB::table('contacts')->where('phone', '5511911112222')->value('name'));
        $this->assertSame('Bruno', DB::table('contacts')->where('phone', '5511933334444')->value('name'));

        // de novo: nada duplicado
        $again = app(ContactsSync::class)->handle(Request::create('/', 'POST', ['tenant_id' => $this->tenant]), $this->admin());
        $this->assertSame(0, $again['created']);
        $this->assertSame(2, DB::table('contacts')->where('tenant_id', $this->tenant)->count());
    }

    public function test_atendente_nao_sincroniza(): void
    {
        $v = $this->admin();
        $v->adminTenantIds = [];
        $this->expectException(\App\Functions\FunctionException::class);
        app(ContactsSync::class)->handle(Request::create('/', 'POST', ['tenant_id' => $this->tenant]), $v);
    }
}
