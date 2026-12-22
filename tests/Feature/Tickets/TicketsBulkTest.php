<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tickets;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\TicketsBulk;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;
use ZipArchive;

/** Encerrar atendimentos em massa (com código por e-mail) e exportar mensagens em .zip. */
class TicketsBulkTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private ?string $mailed = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Ana', 'email' => 'ana@empresa.test', 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $db = Store::system();
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Bruno', 'phone' => '5511988887777']);
        foreach (['open', 'pending', 'closed'] as $status) {
            $t = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => 'webchat', 'status' => $status]);
            $db->insert('messages', ['ticket_id' => $t['id'], 'content' => "Oi ($status)", 'is_from_contact' => true, 'status' => 'received']);
        }
    }

    private function bulk(array $body, ?Viewer $viewer = null): array
    {
        return app(TicketsBulk::class)->handle(Request::create('/', 'POST', $body + ['tenantId' => $this->tenant]), $viewer ?? $this->admin);
    }

    private function code(): string
    {
        Mail::shouldReceive('raw')->once()->andReturnUsing(function (string $body) {
            preg_match('/(\d{6})/', $body, $m);
            $this->mailed = $m[1];
        });
        $res = $this->bulk(['action' => 'request_code']);
        $this->assertSame('an***@empresa.test', $res['sent_to']);

        return $this->mailed;
    }

    public function test_encerra_os_nao_encerrados_com_o_codigo_do_email(): void
    {
        $this->assertSame(2, $this->bulk(['action' => 'count'])['count']);
        $code = $this->code();

        $res = $this->bulk(['action' => 'close', 'code' => $code]);

        $this->assertSame(2, $res['closed']);
        $this->assertSame(3, DB::table('tickets')->where('status', 'closed')->count());
        $this->assertSame(2, DB::table('tickets')->where('close_reason', 'Encerrado em massa')->count());
    }

    public function test_codigo_errado_nao_encerra_e_codigo_so_vale_uma_vez(): void
    {
        $code = $this->code();
        try {
            $this->bulk(['action' => 'close', 'code' => $code === '000000' ? '111111' : '000000']);
            $this->fail('Encerrou com código errado');
        } catch (FunctionException) {
        }
        $this->assertSame(1, DB::table('tickets')->where('status', 'closed')->count());

        $this->bulk(['action' => 'close', 'code' => $code]);
        $this->expectException(FunctionException::class);
        $this->bulk(['action' => 'close', 'code' => $code]);
    }

    public function test_limita_pedidos_de_codigo(): void
    {
        Mail::shouldReceive('raw')->times(5);
        for ($i = 0; $i < 5; $i++) {
            $this->bulk(['action' => 'request_code']);
        }
        $this->expectException(FunctionException::class);
        $this->bulk(['action' => 'request_code']);
    }

    public function test_atendente_nao_usa_acoes_em_massa(): void
    {
        $agent = new Viewer;
        $agent->id = Schema::newId();
        $agent->tenantIds = [$this->tenant];
        $this->expectException(FunctionException::class);
        $this->bulk(['action' => 'count'], $agent);
    }

    public function test_exporta_mensagens_em_zip(): void
    {
        $res = $this->bulk(['action' => 'export', 'filters' => ['status' => 'closed']]);

        $this->assertSame(1, $res['count']);
        $file = tempnam(sys_get_temp_dir(), 'z');
        file_put_contents($file, base64_decode($res['zip']));
        $zip = new ZipArchive;
        $zip->open($file);
        $this->assertSame(1, $zip->numFiles);
        $this->assertStringContainsString('Bruno: Oi (closed)', $zip->getFromIndex(0));
        $zip->close();
        unlink($file);
    }
}
