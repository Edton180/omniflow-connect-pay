<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\EvolutionGo;

use RuntimeException;

/** Erro devolvido pela Evolution Go (ou falha de conexão com ela). */
class EvolutionGoException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly int $status = 0,
        public readonly ?string $apiCode = null,
        public readonly array $body = [],
    ) {
        parent::__construct($message, $status);
    }

    /** A API está no ar, mas a licença da Evolution Foundation não foi ativada. */
    public function isLicenseRequired(): bool
    {
        return $this->apiCode === 'LICENSE_REQUIRED';
    }

    /** Não foi possível falar com a API (fora do ar, porta errada, DNS). */
    public function isUnreachable(): bool
    {
        return $this->status === 0;
    }

    public function isUnauthorized(): bool
    {
        return $this->status === 401;
    }

    /** Mensagem em português para mostrar nas telas. */
    public function friendly(): string
    {
        return match (true) {
            $this->isUnreachable() => 'Não foi possível conectar à Evolution Go. Confira se o serviço está rodando (bash scripts/evolution-go.sh status).',
            $this->isLicenseRequired() => 'A Evolution Go está no ar, mas a licença ainda não foi ativada. Ative em Configurações › Evolution Go.',
            $this->isUnauthorized() => 'Chave da Evolution Go recusada. Confira EVOLUTION_GO_API_KEY ou o token da instância.',
            default => 'Evolution Go: '.$this->getMessage(),
        };
    }
}
