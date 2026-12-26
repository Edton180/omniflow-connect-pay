<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Finance;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Finance\FinanceService;
use App\Services\Finance\LedgerService;
use App\Services\Finance\ReconcileService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Conciliação: OFX lido, repetido ignorado, conciliação sozinha, ligar, criar, pagar conta e desfazer. */
class ReconcileTest extends TestCase
{
    use RefreshDatabase;

    private const OFX = "OFXHEADER:100\nDATA:OFXSGML\nCHARSET:1252\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>\n"
        ."<STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261210120000[-3:BRT]\n<TRNAMT>250.00\n<FITID>A1\n<MEMO>PIX RECEBIDO JOAO\n</STMTTRN>\n"
        ."<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261211\n<TRNAMT>-1500,00\n<FITID>A2\n<MEMO>PAGTO ALUGUEL\n</STMTTRN>\n"
        ."<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261212\n<TRNAMT>-12.90\n<FITID>A3\n<NAME>TARIFA\n<MEMO>PACOTE SERVICOS\n</STMTTRN>\n"
        .'</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';

    public function test_conciliacao_completa(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $owner = new Viewer;
        $owner->id = Schema::newId();
        $owner->tenantIds = [$tenant];
        $owner->adminTenantIds = [$tenant];
        $l = app(LedgerService::class);
        $f = app(FinanceService::class);
        $r = app(ReconcileService::class);

        $this->assertCount(3, ReconcileService::parseOfx(self::OFX));
        $bank = $l->saveAccount($tenant, ['name' => 'Banco'])['id'];
        $pix = $l->addManual($tenant, $owner->id, ['account_id' => $bank, 'direction' => 'in', 'amount' => 250, 'description' => 'Venda João', 'date' => '2026-12-10']);
        $payable = $f->savePayable($owner, $tenant, ['description' => 'Aluguel', 'amount' => 1500, 'due_date' => '2026-12-10'])[0]['id'];

        $res = $r->import($tenant, $bank, self::OFX, $owner->id);
        $this->assertSame(['read' => 3, 'added' => 3, 'duplicates' => 0, 'auto_matched' => 1], $res);
        $this->assertSame(3, $r->import($tenant, $bank, self::OFX, $owner->id)['duplicates'], 'mesmo arquivo de novo não duplica');

        $list = $r->lines($tenant, $bank);
        $this->assertSame(2, $list['pending']);
        $rent = collect($list['lines'])->firstWhere('fitid', 'A2');
        $this->assertSame($payable, $rent['payables'][0]['id']);
        $fee = collect($list['lines'])->firstWhere('fitid', 'A3');

        $r->payPayable($tenant, $rent['id'], $payable, $owner->id);
        $this->assertSame('paid', DB::table('accounts_payable')->where('id', $payable)->value('status'));
        $r->create($tenant, $fee['id'], $owner->id, ['description' => 'Tarifa do banco']);
        $this->assertSame(0, $r->lines($tenant, $bank)['pending']);
        $this->assertEquals(250 - 1500 - 12.9, $l->statement($tenant, $bank, '2026-12-01', '2026-12-31')['closing']);

        $this->expectException(InvalidArgumentException::class);
        try {
            $r->match($tenant, $fee['id'], $pix['id'], $owner->id);
        } finally {
            $r->undo($tenant, $rent['id']);
            $this->assertSame('pending', DB::table('accounts_payable')->where('id', $payable)->value('status'), 'desfazer reabre a conta');
            $this->assertSame(1, $r->lines($tenant, $bank)['pending']);
        }
    }
}
