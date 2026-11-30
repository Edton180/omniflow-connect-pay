<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\DomainService;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * system-domain (Super Admin › Domínios e SSL)
 *  {action: get}                       domínios atuais, modo e situação
 *  {action: check, domain}             DNS e certificado de um domínio
 *  {action: save, system_domain, evolution_domain, acme_email}
 *  {action: certificates}              confere a validade dos certificados agora
 *  {action: renew}                     pede ao servidor para renovar agora (Docker e VPS)
 */
class SystemDomain extends ServerFunction
{
    public function __construct(private readonly DomainService $domains) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        try {
            return match ((string) $request->input('action', 'get')) {
                'check' => $this->check((string) $request->input('domain', '')),
                'save' => ['success' => true] + $this->domains->request(
                    (string) $request->input('system_domain', ''),
                    (string) $request->input('evolution_domain', ''),
                    (string) $request->input('acme_email', ''),
                    $viewer->id,
                ),
                'certificates' => ['success' => true, 'certificates' => $this->domains->checkCertificates(false) + $this->domains->certificates()],
                'renew' => ['success' => true] + $this->domains->requestRenewal($viewer->id),
                default => [
                    'success' => true,
                    'mode' => $this->domains->mode(),
                    'agent' => $this->domains->usesAgent(),
                    'server_ip' => $this->domains->publicIp(),
                    'current' => $this->domains->current(),
                    'request' => $this->domains->read('pedido.json'),
                    'status' => $this->domains->read('status.json'),
                    'certificates' => $this->domains->certificates(),
                ],
            };
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function check(string $domain): array
    {
        $domain = DomainService::normalize($domain);
        if ($domain === '') {
            $this->fail('Informe o domínio.');
        }

        return ['success' => true, 'dns' => $this->domains->dns($domain), 'ssl' => $this->domains->ssl($domain)];
    }
}
