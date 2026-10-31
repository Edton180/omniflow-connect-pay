<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use RuntimeException;

/**
 * Cliente IMAP mínimo (sem a extensão php-imap, que não vem mais no PHP 8.4):
 * login, caixa de entrada, não lidos, baixar e marcar como lido.
 */
class ImapClient
{
    /** @var resource */
    private $socket;

    private int $tag = 0;

    public function __construct(string $host, int $port, string $user, string $password, int $timeout = 20)
    {
        $tls = $port === 993;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true]]);
        $socket = @stream_socket_client(($tls ? 'ssl://' : 'tcp://')."{$host}:{$port}", $errno, $errstr, $timeout, STREAM_CLIENT_CONNECT, $ctx);
        if (! $socket) {
            throw new RuntimeException("não conectou em {$host}:{$port} ({$errstr})");
        }
        stream_set_timeout($socket, $timeout);
        $this->socket = $socket;
        $this->line(); // saudação
        if (! $tls) {
            $this->command('STARTTLS');
            if (! stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                throw new RuntimeException('STARTTLS falhou');
            }
        }
        $this->command('LOGIN '.self::quote($user).' '.self::quote($password));
        $this->command('SELECT INBOX');
    }

    public static function fromSettings(array $s): self
    {
        return new self($s['imap_host'], (int) ($s['imap_port'] ?? 993), $s['imap_user'] ?? $s['email'], $s['password']);
    }

    /** @return int[] UIDs dos não lidos (mais antigos primeiro) */
    public function unseen(int $limit = 25): array
    {
        $uids = [];
        foreach ($this->command('UID SEARCH UNSEEN') as $line) {
            if (str_starts_with($line, '* SEARCH')) {
                $uids = array_map('intval', array_filter(explode(' ', trim(substr($line, 8)))));
            }
        }
        sort($uids);

        return array_slice($uids, 0, $limit);
    }

    /** Mensagem completa (RFC 822), sem marcar como lida. */
    public function fetch(int $uid): string
    {
        $parts = array_filter($this->command("UID FETCH {$uid} (BODY.PEEK[])", true), 'is_array');

        return implode('', array_column($parts, 0));
    }

    public function markSeen(int $uid): void
    {
        $this->command("UID STORE {$uid} +FLAGS (\\Seen)");
    }

    public function close(): void
    {
        try {
            $this->command('LOGOUT');
        } catch (\Throwable) {
        }
        if (is_resource($this->socket)) {
            fclose($this->socket);
        }
    }

    /**
     * Envia o comando e lê até a resposta marcada. Literais {n} viram [conteúdo]
     * na lista devolvida quando $literals = true.
     */
    private function command(string $cmd, bool $literals = false): array
    {
        $tag = 'A'.(++$this->tag);
        fwrite($this->socket, "{$tag} {$cmd}\r\n");
        $out = [];
        while (true) {
            $line = $this->line();
            if (preg_match('/\{(\d+)\}\r\n$/', $line, $m)) {
                $data = '';
                $left = (int) $m[1];
                while ($left > 0) {
                    $chunk = fread($this->socket, min(65536, $left));
                    if ($chunk === false || $chunk === '') {
                        throw new RuntimeException('conexão IMAP interrompida');
                    }
                    $data .= $chunk;
                    $left -= strlen($chunk);
                }
                $out[] = $literals ? [$data] : $line;

                continue;
            }
            if (str_starts_with($line, $tag.' ')) {
                if (! preg_match('/^'.$tag.' OK/i', $line)) {
                    throw new RuntimeException(trim(substr($line, strlen($tag) + 1)));
                }

                return $out;
            }
            $out[] = rtrim($line, "\r\n");
        }
    }

    private function line(): string
    {
        $line = fgets($this->socket);
        if ($line === false) {
            throw new RuntimeException('o servidor IMAP não respondeu');
        }

        return $line;
    }

    private static function quote(string $s): string
    {
        return '"'.addcslashes($s, '"\\').'"';
    }
}
