<?php

use App\Services\Flows\MenuToFlow;
use Illuminate\Database\Migrations\Migration;

/**
 * Os menus dos canais passam a ser fluxos do robô: cada menu ligado vira um fluxo com o mesmo
 * comportamento e o menu antigo fica desligado (os dados continuam no banco).
 */
return new class extends Migration
{
    public function up(): void
    {
        MenuToFlow::convertAll();
    }

    public function down(): void
    {
        // Os fluxos criados ficam; para voltar ao menu antigo, ligue o menu do canal de novo no banco.
    }
};
