<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * Atualizações pedidas pelo painel e aplicadas pelo agente do servidor (scripts/atualizador.sh,
 * no cron do root a cada minuto). Necessário no Docker e na VPS: o site não tem permissão para
 * recompilar contêineres, baixar o código e reiniciar serviços; o agente tem.
 *
 *   sistema    instalar.sh --atualizar (backup, código novo, migrações, reinício)
 *   evolution  scripts/evolution-go.sh update (versão fixada no OmniFlow ou última oficial)
 *   whatsapp_bob  scripts/whatsapp-bob.sh atualizar (último código do repositório da BOB)
 */
class UpdateAgent
{
    public const TARGETS = ['sistema', 'evolution', 'whatsapp_bob'];

    private function dir(): string
    {
        $dir = storage_path('app/private/update-agent');
        if (! is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        return $dir;
    }

    private function read(string $file): ?array
    {
        $path = $this->dir().'/'.$file;

        return is_file($path) ? (json_decode((string) file_get_contents($path), true) ?: null) : null;
    }

    private function write(string $file, array $data): void
    {
        file_put_contents($this->dir().'/'.$file, json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX);
    }

    /** O agente rodou nos últimos 3 minutos? */
    public function online(): bool
    {
        $ping = $this->read('ping.json');

        return $ping && isset($ping['at']) && time() - strtotime((string) $ping['at']) < 180;
    }

    public function ping(): void
    {
        $this->write('ping.json', ['at' => now()->toIso8601String()]);
    }

    public function request(string $target, string $source, ?string $userId): array
    {
        if (! in_array($target, self::TARGETS, true)) {
            throw new InvalidArgumentException('Atualização desconhecida.');
        }
        $status = $this->read('status.json');
        // Pedido parado porque o agente está fora do ar não trava o botão: o pedido novo o substitui
        $busy = ($status['state'] ?? '') === 'running' || (($status['state'] ?? '') === 'pending' && $this->online());
        if ($busy && time() - strtotime((string) ($status['updated_at'] ?? 'now')) < 3600) {
            throw new InvalidArgumentException('Já existe uma atualização em andamento.');
        }
        $req = [
            'id' => (string) Str::uuid(),
            'target' => $target,
            'source' => $source === 'oficial' ? 'oficial' : 'omniflow',
            'requested_by' => $userId,
            'requested_at' => now()->toIso8601String(),
        ];
        $this->write('pedido.json', $req);
        $this->write('status.json', ['state' => 'pending', 'target' => $target, 'request_id' => $req['id'],
            'message' => $this->online() ? 'Aguardando o servidor começar (até 1 minuto).' : 'Pedido registrado, mas o agente de atualização não respondeu nos últimos minutos.',
            'updated_at' => now()->toIso8601String()]);

        return $req;
    }

    /** Usado pelo agente: devolve o pedido pendente e marca como em andamento. */
    public function takePending(): ?array
    {
        $this->ping();
        $req = $this->read('pedido.json');
        $status = $this->read('status.json');
        // O agente só chama isto com a trava dele: "em andamento" aqui é de uma execução que morreu no meio
        // (servidor reiniciado, falta de memória). Sem isto o painel ficava 1 hora recusando um novo pedido.
        if (($status['state'] ?? '') === 'running') {
            $this->report('error', 'A atualização anterior foi interrompida no meio (servidor reiniciado ou sem memória). '
                .'Nenhum dado foi apagado. Clique em Atualizar de novo; se repetir, rode no servidor: sudo bash instalar.sh --diagnostico');

            return null;
        }
        if (! $req || ($status['request_id'] ?? null) !== $req['id'] || ($status['state'] ?? '') !== 'pending') {
            return null;
        }
        $this->report('running', match ($req['target']) {
            'evolution' => 'Atualizando a Evolution Go...',
            'whatsapp_bob' => 'Atualizando a API WhatsApp BOB (backup, código novo e reinício só dela)...',
            default => 'Atualizando o sistema (backup, código novo e reinício)...',
        });

        return $req;
    }

    public function report(string $state, string $message): void
    {
        $req = $this->read('pedido.json');
        $this->write('status.json', ['state' => $state, 'target' => $req['target'] ?? null, 'request_id' => $req['id'] ?? null,
            'message' => mb_substr($message, 0, 2000), 'updated_at' => now()->toIso8601String()]);
    }

    /** Comando para rodar no servidor, com a pasta do sistema lá (no Docker, base_path() é a do contêiner). */
    public static function serverCommand(string $script): string
    {
        $root = (string) config('omniflow.host_root');
        if ($root === '' && (config('app.install_mode') === 'docker' || is_file('/.dockerenv'))) {
            return 'cd PASTA-DO-OMNIFLOW && sudo bash '.$script.'  (PASTA-DO-OMNIFLOW = onde você rodou o instalar.sh, ex.: /opt/omniflow)';
        }

        return 'sudo bash '.rtrim($root !== '' ? $root : base_path(), '/').'/'.$script;
    }

    public function status(): array
    {
        $online = $this->online();
        $install = self::serverCommand('scripts/atualizador.sh --instalar-cron');
        $job = $this->read('status.json');
        // O painel desliga os botões enquanto há pedido "em andamento". Pedido que ninguém vai aplicar
        // (agente fora do ar) ou execução que morreu no meio não podem deixar os botões cinza para sempre.
        $age = $job ? time() - (int) strtotime((string) ($job['updated_at'] ?? 'now')) : 0;
        if (($job['state'] ?? '') === 'pending' && ! $online && $age > 120) {
            $job['state'] = 'error';
            $job['message'] = 'O pedido não foi aplicado: o agente de atualização do servidor não está respondendo. '
                .'Rode uma vez no servidor: '.$install.' (ou atualize direto: sudo bash instalar.sh --atualizar, na pasta do OmniFlow) e clique em Atualizar de novo.';
        } elseif (($job['state'] ?? '') === 'running' && $age > ($job['target'] === 'sistema' ? 7500 : 3900)) {
            // além do tempo máximo que o agente dá a cada atualização (scripts/atualizador.sh, limite)
            $job['state'] = 'error';
            $job['message'] = 'A atualização anterior parou no meio e não terminou. Nenhum dado foi apagado. Clique em Atualizar de novo; '
                .'se repetir, veja no servidor o registro /var/log/omniflow-atualizacao-*.log e rode: sudo bash instalar.sh --diagnostico';
        }

        return ['agent_online' => $online, 'agent_install' => $install, 'job' => $job];
    }
}
