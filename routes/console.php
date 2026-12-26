<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Rotinas agendadas. No servidor, um único cron roda tudo:
 *   * * * * * cd /caminho/do/omniflow && php artisan schedule:run >> /dev/null 2>&1
 */

use App\Services\System\UpdateService;
use Illuminate\Support\Facades\Schedule;

// Fila de envios e webhooks (hospedagem sem supervisor/systemd, ex.: cPanel)
Schedule::command('queue:work --stop-when-empty --max-time=55 --tries=3')
    ->everyMinute()
    ->withoutOverlapping(5)
    ->runInBackground()
    ->when(fn () => config('queue.default') === 'database' && ! config('queue.worker_daemon'))
    ->skip(fn () => UpdateService::updating());

// Evolution Go: provisiona até concluir e mantém webhooks e conexões em dia
Schedule::command('evolution-go:provision --quiet-if-done')
    ->everyFiveMinutes()
    ->withoutOverlapping()
    ->when(fn () => config('evolution-go.enabled') && config('evolution-go.provision.auto'));
Schedule::command('evolution-go:reconnect')
    ->everyTenMinutes()
    ->withoutOverlapping()
    ->when(fn () => config('evolution-go.enabled'));
// Sanitização diária: reinicia (sem novo QR) instâncias "zumbis", conectadas sem eventos
Schedule::command('evolution-go:reconnect --sanitizar')
    ->dailyAt('04:30')
    ->withoutOverlapping(30)
    ->when(fn () => config('evolution-go.enabled'));

// API WhatsApp BOB: mesmas rotinas, só quando instalada
Schedule::command('whatsapp-bob:provision --quiet-if-done')
    ->everyFiveMinutes()
    ->withoutOverlapping()
    ->when(fn () => config('whatsapp-bob.enabled') && config('whatsapp-bob.provision.auto'));
Schedule::command('whatsapp-bob:reconnect')
    ->everyTenMinutes()
    ->withoutOverlapping()
    ->when(fn () => config('whatsapp-bob.enabled'));
Schedule::command('whatsapp-bob:reconnect --sanitizar')
    ->dailyAt('04:40')
    ->withoutOverlapping(30)
    ->when(fn () => config('whatsapp-bob.enabled'));

// Tempo real: limpa eventos antigos
Schedule::command('realtime:prune')->everyTenMinutes();

// Canais de e-mail: lê a caixa de entrada (IMAP)
Schedule::command('channels:poll-email')->everyMinute()->withoutOverlapping(5);

// Atendimento: encerra as conversas paradas (Canais › Configurar › Atendimento)
Schedule::command('tickets:auto-close')->everyFiveMinutes()->withoutOverlapping(10);
// Transbordo das filas: dono offline com o cliente esperando passa para outro atendente online
Schedule::command('tickets:overflow')->everyMinute()->withoutOverlapping(5);
// Fluxos do robô: bloco "Esperar" continua sozinho quando o tempo passa
Schedule::command('flows:resume')->everyMinute()->withoutOverlapping(5);
// Parabéns no aniversário do contato: de hora em hora das 9h às 20h no fuso da empresa (continua o lote e tenta de novo o que falhou)
// Segurança do Trabalho: validade do CA dos EPIs pela base pública
Schedule::command('sst:caepi')->weeklyOn(1, '05:00')->withoutOverlapping(60);
Schedule::command('sst:esocial-check')->everyTenMinutes()->withoutOverlapping(30);

Schedule::command('contacts:birthdays')->hourly()->between('9:00', '20:59')->timezone((string) config('app.business_timezone', 'America/Sao_Paulo'))->withoutOverlapping(60);

// Anúncios: investimento do Meta Ads e do Google Ads (relatório de anúncios)
Schedule::command('ads:sync')->everyThreeHours()->withoutOverlapping(60);

// Pagamentos: confere cobranças pendentes nos gateways (reforço aos webhooks)
Schedule::command('payments:check-pending')->everyFiveMinutes()->withoutOverlapping(10);

// Renovação das assinaturas: fatura antes do vencimento e bloqueio das telas de quem venceu (canais seguem conectados)
Schedule::command('billing:check')->hourly()->withoutOverlapping(30);

// Backup diário do banco (e semanal dos arquivos), mantendo os 7 últimos de cada tipo
Schedule::command('omniflow:backup')->dailyAt('02:00')->withoutOverlapping(60);
Schedule::command('omniflow:backup --completo')->weeklyOn(0, '03:00')->withoutOverlapping(120);
Schedule::command('audit:prune')->dailyAt('04:00')->withoutOverlapping(30);

// Governança de dados: prazos de retenção (0 = guardar para sempre) e guardião do disco e do hardware
Schedule::command('data:prune')->dailyAt('03:30')->withoutOverlapping(120)->runInBackground();
// Privacidade (LGPD/GDPR): anonimiza contatos parados além do prazo de cada empresa
Schedule::command('privacy:anonymize-inactive')->dailyAt('03:50')->withoutOverlapping(120)->runInBackground();
Schedule::command('tef:sweep')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('tef:reconcile')->dailyAt('05:10')->withoutOverlapping(60);
Schedule::command('fiscal:retry')->everyTenMinutes()->withoutOverlapping(15);

// Certificado HTTPS: confere a validade, avisa o super admin perto de vencer e emite quando o DNS propagar
Schedule::command('omniflow:dominios --certificados')->twiceDaily(7, 19)->withoutOverlapping(10);
Schedule::command('system:guardian')->everyFiveMinutes()->withoutOverlapping(10);

// Disparos em massa: inicia os agendados e envia a fila respeitando o intervalo
Schedule::command('broadcasts:run')->everyMinute()->withoutOverlapping(10)->runInBackground();

// Motor em Go: webhooks recebidos por ele ficam numa fila do Redis e são processados aqui
if (config('omniflow.engine.enabled')) {
    Schedule::command('engine:webhooks --segundos=55')->everyMinute()->withoutOverlapping(2)->runInBackground();
}

// Mensagens agendadas para contatos
Schedule::command('messages:send-scheduled')->everyMinute()->withoutOverlapping(5);
// Sequências: próxima etapa de cada contato inscrito, dentro da janela de horário
Schedule::command('sequences:run')->everyMinute()->withoutOverlapping(5);
// Agentes de IA: follow-up quando o cliente para de responder
Schedule::command('ai:follow-ups')->everyMinute()->withoutOverlapping(5);
// Financeiro: contas fixas do mês e aviso de vencimento no WhatsApp do dono (de hora em hora das 8h às 21h; o aviso sai uma vez por dia).
Schedule::command('finance:daily')->hourly()->between('8:00', '20:59')->timezone((string) config('app.business_timezone', 'America/Sao_Paulo'))->withoutOverlapping(30);
// CRM: perda automática por inatividade e lixeira de 30 dias
Schedule::command('crm:housekeeping')->hourly()->withoutOverlapping(30);

// WhatsApp oficial: custo real do mês na Meta e avisos de franquia (1.000 respostas grátis) e limite de gastos
Schedule::command('waba:costs-sync')->everyThreeHours()->withoutOverlapping(30);
