# Segurança do OmniFlow

OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.

## Como o sistema protege os dados

**Isolamento entre empresas.** Toda leitura e gravação passa pela API de dados do Laravel
(`app/Data`), que aplica as regras de acesso de `app/Data/policies.php` por empresa e por perfil (super
admin, administrador da empresa, gerente e atendente). Tabelas sem regra são exclusivas do super admin.

**Contas e sessões.** Senhas com hash bcrypt, sessão por cookie `HttpOnly` com proteção CSRF, cookie
seguro sob HTTPS e limite de tentativas no login (30 por minuto) e no cadastro (10 por minuto).

**Segredos.** Chaves de API, credenciais dos gateways de pagamento e dos canais ficam criptografadas no
banco com a `APP_KEY` e nunca voltam para o navegador (a tela mostra apenas "salvo"). O `.env` não é
versionado e, na hospedagem, o `.htaccess` bloqueia o acesso a ele e às pastas internas.

**Webhooks.** Cada canal tem um endereço com segredo próprio. Nos pagamentos, o aviso do gateway só diz
qual cobrança mudou: a situação é sempre consultada de novo na API do gateway antes de baixar a fatura, e
avisos com assinatura inválida são recusados (401) e registrados.

**Cobrança.** Faturas, pagamentos, assinaturas e vencimento da empresa só são alterados pelo servidor ou
pelo super admin; a empresa não consegue mudar o próprio plano ou vencimento.

**Arquivos.** Uploads com limite de tamanho, servidos por `/files`: os privados (mídias das conversas, comprovantes) exigem login, SVG enviado por usuário nunca é exibido e o navegador não adivinha o tipo (`nosniff`).

**Backups.** Banco todo dia e arquivos toda semana, em `storage/app/private/backups` (fora da pasta
pública), com download só para o super admin.

## Boas práticas na instalação

- Use HTTPS (automático na VPS; AutoSSL no cPanel).
- Guarde uma cópia da `APP_KEY` (arquivo `.env`): sem ela, os segredos criptografados não podem ser lidos.
- Baixe os backups para fora do servidor com frequência.
- Mantenha o sistema atualizado (`sudo bash instalar.sh --atualizar` ou `php artisan omniflow:atualizar`).
- Dê a cada pessoa o menor perfil necessário e desative quem saiu da equipe.

## Relatar uma falha de segurança

Não abra uma issue pública. Escreva para o titular pelo
[LinkedIn](https://www.linkedin.com/in/edton-braz-8b61732a0) com os passos para reproduzir e aguarde a
correção antes de divulgar.
