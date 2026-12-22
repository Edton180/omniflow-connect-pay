<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\AI;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\MessageAction;
use App\Jobs\TranscribeAudio;
use App\Support\MediaStorage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Transcrição de áudio com a chave de IA da empresa. */
class TranscribeAudioTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $ticket;

    private Viewer $agent;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.url' => 'https://omniflow.test', 'evolution-go.media_disk' => 'public']);
        Storage::fake('public');
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $db = Store::system();
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente', 'phone' => '5511988887777']);
        $this->ticket = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => 'webchat', 'status' => 'open'])['id'];
        $this->agent = new Viewer;
        $this->agent->id = Schema::newId();
        $this->agent->tenantIds = [$this->tenant];
    }

    private function audio(string $url): array
    {
        return Store::system()->insert('messages', ['ticket_id' => $this->ticket, 'content' => '[Áudio]', 'media_url' => $url,
            'media_type' => 'audio/ogg', 'is_from_contact' => true, 'status' => 'received']);
    }

    private function localAudio(): string
    {
        return MediaStorage::put('ticket-media', $this->tenant, 'OggS-fake', 'audio/ogg')[1];
    }

    private function act(array $body): array
    {
        return app(MessageAction::class)->handle(HttpRequest::create('/', 'POST', $body), $this->agent);
    }

    public function test_transcreve_com_a_chave_da_empresa_e_guarda_o_texto(): void
    {
        Http::fake(['api.openai.com/*' => Http::response(['text' => 'Quero o boleto de dezembro'])]);
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        $m = $this->audio($this->localAudio());

        $res = $this->act(['action' => 'transcribe', 'messageId' => $m['id']]);

        $this->assertSame('Quero o boleto de dezembro', $res['text']);
        $this->assertSame('Quero o boleto de dezembro', Store::system()->find('messages', $m['id'])['payload']['transcription']['text']);
        Http::assertSent(fn (Request $r) => $r->url() === 'https://api.openai.com/v1/audio/transcriptions'
            && $r->hasHeader('Authorization', 'Bearer sk-empresa') && $r->isMultipart());
    }

    public function test_sem_chave_avisa_onde_cadastrar(): void
    {
        $m = $this->audio($this->localAudio());
        $this->expectExceptionMessage('Configurações › IA');
        $this->act(['action' => 'transcribe', 'messageId' => $m['id']]);
    }

    public function test_nao_baixa_arquivo_de_outro_servidor(): void
    {
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        Http::fake();
        $m = $this->audio('http://169.254.169.254/latest/meta-data');
        try {
            $this->act(['action' => 'transcribe', 'messageId' => $m['id']]);
            $this->fail('Transcreveu arquivo de fora');
        } catch (FunctionException) {
        }
        Http::assertNothingSent();
    }

    public function test_automatico_so_quando_a_empresa_liga(): void
    {
        Queue::fake();
        $this->audio($this->localAudio());
        Queue::assertNothingPushed();

        DB::table('tenants')->where('id', $this->tenant)->update(['auto_transcribe' => true]);
        $this->audio($this->localAudio());
        Queue::assertPushed(TranscribeAudio::class, 1);
    }

    public function test_falha_temporaria_volta_para_a_fila(): void
    {
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        Http::fake(['api.openai.com/*' => Http::response(['error' => ['message' => 'Rate limit']], 429)]);
        $m = $this->audio($this->localAudio());

        $job = new TranscribeAudio($m['id']);
        $this->expectException(\RuntimeException::class);
        app()->call([$job, 'handle']);
    }

    public function test_erro_definitivo_nao_repete(): void
    {
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-errada', 'is_active' => true]);
        Http::fake(['api.openai.com/*' => Http::response(['error' => ['message' => 'Invalid key']], 401)]);
        $m = $this->audio($this->localAudio());

        app()->call([new TranscribeAudio($m['id']), 'handle']);
        $this->assertArrayNotHasKey('transcription', Store::system()->find('messages', $m['id'])['payload'] ?? []);
    }
}
