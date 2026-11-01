# 1️⃣ Antes de começar

[← Guia de instalação](README.md)

## 1. O que você precisa

| Item | Detalhe |
|---|---|
| **Domínio** | O endereço do atendimento, por exemplo `atendimento.suaempresa.com.br`. No computador não precisa. |
| **Servidor** | Uma **VPS** com Ubuntu 22.04/24.04 ou Debian 12 (mínimo 2 GB de memória e 20 GB de disco com a Evolution Go) **ou** uma hospedagem com **cPanel**. |
| **PHP 8.3 ou mais novo** | Com as extensões `pdo_mysql`, `mbstring`, `openssl`, `tokenizer`, `xml`, `ctype`, `json`, `fileinfo`, `gd`, `zip`, `curl`, `dom` e `zlib`. Na VPS o instalador usa o PHP 8.5 e instala tudo. |
| **Banco de dados** | MySQL 8 ou MariaDB 10.6 ou mais novo. |
| **Cron** | O agendador de tarefas. Ele envia a fila de mensagens, lê as caixas de e-mail, confere pagamentos e faz o backup diário. Na VPS é configurado sozinho. |
| **E-mail (SMTP)** | Para recuperar senha e mandar avisos (variáveis `MAIL_*` do arquivo `.env`). |

> **Dica:** antes de contratar uma hospedagem compartilhada, pergunte se ela oferece **PHP 8.3** e
> **cron**. Quase todas oferecem.

## 2. Baixar o sistema

| Onde vai instalar | O que baixar |
|---|---|
| cPanel ou Windows | **`omniflow.zip`**: pacote pronto, já traz as bibliotecas (`vendor/`) e a interface compilada (`public/build/`) |
| VPS ou Linux | O pacote pronto **ou** o código do repositório (o instalador baixa e compila o que faltar) |

**Onde encontrar o pacote pronto:**

- Junto com a licença do sistema.
- No GitHub: aba **Releases**, arquivo `omniflow.zip` da versão mais nova.
- Para gerar na hora: no GitHub, aba **Actions** › **Pacote para instalação** › **Run workflow**. Quando
  terminar (cerca de 3 minutos), abra a execução e baixe **omniflow** em *Artifacts*.

**Código do repositório (VPS ou computador):**

```bash
git clone https://github.com/Edton180/omniflow-connect-pay.git omniflow
```

**Repositório privado:** o GitHub não aceita a senha da conta no `git clone`. Crie um token em **Settings**
› **Developer settings** › **Personal access tokens** › **Fine-grained tokens**, só para este repositório,
com *Contents: Read-only*, e use-o como senha.

> O uso do sistema depende de autorização do titular, conforme o arquivo [LICENSE](../../LICENSE).

## 3. Depois de instalar

1. Entre com o super administrador criado na instalação.
2. **Domínios e SSL**: confira o endereço e o certificado (VPS).
3. **Evolution Go**: ative a licença da Evolution Foundation e o WhatsApp fica pronto para conectar.
4. **Pagamentos**: crie os planos e configure os gateways (Asaas, Mercado Pago, Stripe, PayPal, PagBank,
   Efí, Pagar.me, Cakto, Cryptomus ou o pagamento manual por Pix com comprovante).
5. **Todas Empresas**: cadastre as empresas clientes, ou deixe o cadastro aberto na página inicial.
6. **Backup/Restore**: faça o primeiro backup e baixe uma cópia.

Próximo passo: [VPS](vps.md) · [cPanel](cpanel.md) · [Computador](computador.md)
