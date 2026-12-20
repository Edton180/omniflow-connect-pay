<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\MessageAction;
use App\Support\MediaStorage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Apagar a conversa inteira (libera espaço): só administradores, qualquer canal, arquivos incluídos. */
class DeleteConversationTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.url' => 'https://omniflow.test']);
        Storage::fake((string) config('evolution-go.media_disk', 'public'));
        Http::fake();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function viewer(bool $admin): Viewer
    {
        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$this->tenant];
        $v->adminTenantIds = $admin ? [$this->tenant] : [];

        return $v;
    }

    private function run_(Viewer $v, string $ticketId): array
    {
        return app(MessageAction::class)->handle(Request::create('/', 'POST', ['action' => 'delete_conversation', 'ticketId' => $ticketId]), $v);
    }

    /** Conversa com texto, uma foto só dela e uma foto encaminhada que outra conversa também usa. */
    private function conversation(string $channel): array
    {
        $db = Store::system();
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente', 'phone' => '5511988887777']);
        $t = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => $channel, 'status' => 'open']);
        [, $own] = MediaStorage::put('ticket-media', 'teste', 'foto', 'image/jpeg');
        [, $shared] = MediaStorage::put('ticket-media', 'teste', 'encaminhada', 'image/jpeg');
        $db->insert('messages', ['ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => 'Oi', 'is_from_contact' => true, 'status' => 'received']);
        $db->insert('messages', ['ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => '', 'media_url' => $own, 'media_type' => 'image', 'is_from_contact' => true, 'status' => 'received']);
        $db->insert('messages', ['ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => '', 'media_url' => $shared, 'media_type' => 'image', 'is_from_contact' => false, 'status' => 'sent']);
        $other = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => $channel, 'status' => 'closed']);
        $db->insert('messages', ['ticket_id' => $other['id'], 'contact_id' => $c['id'], 'content' => '', 'media_url' => $shared, 'media_type' => 'image', 'is_from_contact' => false, 'status' => 'sent']);

        return [$t, $c, $own, $shared, $other];
    }

    public function test_administrador_apaga_a_conversa_e_os_arquivos(): void
    {
        foreach (['whatsapp_bob', 'evolution_go', 'telegram'] as $channel) {
            [$t, $c, $own, $shared, $other] = $this->conversation($channel);
            $call = Store::system()->insert('calls', ['tenant_id' => $this->tenant, 'channel_id' => Schema::newId(), 'ticket_id' => $t['id'], 'direction' => 'inbound', 'status' => 'ended', 'phone' => '5511988887777', 'external_call_id' => 'C-'.$channel, 'started_at' => now()->utc()->format('Y-m-d H:i:s.u')]);

            $out = $this->run_($this->viewer(true), $t['id']);

            $this->assertTrue($out['success']);
            $this->assertSame(3, $out['mensagens']);
            $this->assertSame(1, $out['midias']);
            $this->assertNull(Store::system()->find('tickets', $t['id']));
            $this->assertSame(0, DB::table('messages')->where('ticket_id', $t['id'])->count());
            $this->assertNull(MediaStorage::localPath($own), 'a foto da conversa sai do disco');
            $this->assertNotNull(MediaStorage::localPath($shared), 'a foto usada em outra conversa fica');
            $this->assertNotNull(Store::system()->find('tickets', $other['id']));
            $this->assertNotNull(Store::system()->find('contacts', $c['id']), 'o contato continua');
            $this->assertNull(DB::table('calls')->where('id', $call['id'])->value('ticket_id'));
        }
        Http::assertNothingSent();
    }

    public function test_atendente_nao_apaga_conversa(): void
    {
        [$t] = $this->conversation('whatsapp_bob');
        try {
            $this->run_($this->viewer(false), $t['id']);
            $this->fail('Atendente apagou a conversa.');
        } catch (FunctionException $e) {
            $this->assertSame(403, $e->status);
        }
        $this->assertNotNull(Store::system()->find('tickets', $t['id']));
        // Nem direto pela API de dados: apagar ticket é só de administrador
        $this->assertSame(['tenant_admin'], (require base_path('app/Data/policies.php'))['tickets']['delete']);
    }
}
