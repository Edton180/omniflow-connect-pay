<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Central de suporte: os tutoriais passam a abrir o manual do próprio sistema (/manual). */
return new class extends Migration
{
    private const MAP = [
        'inicio/configurar-empresa' => 'configurações-da-empresa',
        'inicio/convidar-equipe' => 'empresas-usuários-e-visões-gerais',
        'inicio/primeiro-canal' => 'canais',
        'inicio/primeiro-atendimento' => 'atendimentos',
        'inicio/chatbot-ia' => 'chatbot-com-ia',
        'canais/zapi' => 'canais',
        'canais/waba' => 'canais',
        'canais/telegram' => 'canais',
        'canais/webchat' => 'chat-do-site',
        'canais/email' => 'canais',
        'canais/gerenciar' => 'canais',
        'tickets/conceito' => 'atendimentos',
        'tickets/criar-manual' => 'atendimentos',
        'tickets/transferir' => 'atendimentos',
        'tickets/filas' => 'filas',
        'tickets/fechar-reabrir' => 'atendimentos',
        'tickets/templates' => 'atendimentos',
        'pagamentos/asaas' => 'pagamentos-e-faturas',
        'pagamentos/mercadopago' => 'pagamentos-e-faturas',
        'pagamentos/cakto' => 'pagamentos-e-faturas',
        'pagamentos/cryptomus' => 'pagamentos-e-faturas',
        'pagamentos/pdv' => 'ordens-de-serviço-e-pdv',
        'pagamentos/faturas' => 'faturas-da-empresa',
        'pagamentos/transacoes' => 'pagamentos-e-faturas',
        'relatorios/analytics' => 'analytics',
        'relatorios/agentes' => 'relatórios-de-agentes',
        'relatorios/exportar' => 'exportar-relatórios',
        'relatorios/fiscal' => 'relatórios-financeiros-e-fiscais',
        'relatorios/filtros' => 'analytics',
        'configuracao/fiscal' => 'configurações-da-empresa',
        'configuracao/usuarios' => 'empresas-usuários-e-visões-gerais',
        'configuracao/setores' => 'departamentos',
        'configuracao/chatbot' => 'chatbot-com-ia',
        'configuracao/n8n' => 'n8n',
        'configuracao/avaliacoes' => 'avaliações',
        'geral/chat-interno' => 'chat-interno',
        'geral/crm' => 'crm--kanban',
        'geral/contatos' => 'contatos',
        'geral/ordens-servico' => 'ordens-de-serviço-e-pdv',
        'geral/tema-idioma' => 'meu-perfil',
    ];

    public function up(): void
    {
        foreach (self::MAP as $old => $anchor) {
            DB::table('help_resources')->where('url', 'https://docs.omniflow.app/'.$old)->update(['url' => '/manual#'.$anchor]);
        }
    }

    public function down(): void
    {
        foreach (self::MAP as $old => $anchor) {
            DB::table('help_resources')->where('url', '/manual#'.$anchor)->update(['url' => 'https://docs.omniflow.app/'.$old]);
        }
    }
};
