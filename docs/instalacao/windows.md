# 🪟 Instalar no Windows

[← Guia de instalação](README.md)

O `instalar-windows.bat` tem duas opções:

| | Opção 1: completo (recomendado) | Opção 2: simples |
|---|---|---|
| Precisa de | **Docker Desktop** | **Laragon** ou **XAMPP** (PHP 8.3+ e MySQL) |
| WhatsApp por QR Code (Evolution Go) | ✅ instalado junto | ➖ só usando uma Evolution Go de outro servidor |
| Fila e tarefas agendadas | Rodam sozinhas, mesmo com a janela fechada | Rodam enquanto a janela do instalador estiver aberta |
| Super administrador | Criado pelo instalador | Criado no instalador do navegador |
| Endereço | `http://localhost:8080` | `http://127.0.0.1:8000` |
| Memória recomendada | 8 GB no computador | 4 GB |

## Baixar o sistema

| Opção | O que baixar |
|---|---|
| 1 (Docker Desktop) | O código: no GitHub, botão verde **Code** › **Download ZIP** (o Docker compila tudo) |
| 2 (Laragon/XAMPP) | O pacote pronto **`omniflow.zip`** (já traz bibliotecas e interface). Veja [onde encontrar](antes-de-comecar.md#2-baixar-o-sistema) |

Clique com o botão direito no zip › **Extrair tudo** › escolha uma pasta **sem espaços nem acentos**, por
exemplo `C:\omniflow` (opção 1) ou `C:\laragon\www\omniflow` (opção 2).

---

## Opção 1: completo, com o Docker Desktop

### Passo 1: instalar o Docker Desktop

1. Baixe em <https://www.docker.com/products/docker-desktop> (**Download for Windows**).
2. Instale com as opções padrão (deixe marcado **Use WSL 2**). Se o Windows pedir, reinicie.
3. Abra o **Docker Desktop**, aceite os termos e espere aparecer **Engine running** (verde, embaixo à
   esquerda). Não precisa criar conta.
4. Em **Settings › Resources**, deixe pelo menos **4 GB** de memória.

> **"WSL 2 installation is incomplete" ou "Virtualization disabled":** abra o **PowerShell como
> administrador**, rode `wsl --install`, reinicie e abra o Docker Desktop de novo. Se ainda reclamar de
> virtualização, ative *Intel VT-x* / *AMD-V* (SVM) na BIOS do computador.

### Passo 2: rodar o instalador

1. Abra a pasta do sistema (ex.: `C:\omniflow`) e dê **dois cliques em `instalar-windows.bat`**.
   Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações › Executar assim
   mesmo**.
2. Escolha **1** e aperte **Enter**.
3. Responda: porta (Enter = 8080), nome da empresa, seu nome, seu e-mail (o login), senha (Enter gera
   uma) e o e-mail da licença da Evolution Go (Enter para ativar depois).
4. Na primeira vez leva de 10 a 20 minutos (monta a imagem e baixa MySQL, Evolution Go e PostgreSQL).

No fim o navegador abre em `http://localhost:8080`. O login e a senha ficam em
`C:\Users\SEU_USUARIO\omniflow-credenciais.txt`. Siga os [Primeiros passos](depois-de-instalar.md):
**Sistema › Evolution Go › Ativar licença** e depois **Canais** › conectar o WhatsApp pelo QR Code.

### Como usar no dia a dia

- O sistema liga sozinho quando o Docker Desktop abre (deixe marcado *Start Docker Desktop when you sign
  in* em **Settings › General**).
- Para desligar ou ligar: **Docker Desktop › Containers › omniflow** › botão **Stop** / **Start**.
- Registros: **Docker Desktop › Containers › omniflow › omniflow-app** › aba **Logs**.
- Atualizar: baixe o zip da versão nova, extraia **por cima** da mesma pasta (sem apagar o `.env` e a
  pasta `infra\evolution-go\.env`) e rode o `instalar-windows.bat` de novo (opção 1). Os dados e o
  WhatsApp conectado são mantidos.
- Os dados ficam em volumes do Docker; apagar a pasta do sistema não apaga os dados. Para recomeçar do
  zero: **Docker Desktop › Volumes** › apague os que começam com `omniflow_`.

---

## Opção 2: simples, com Laragon ou XAMPP

### Passo 1: instalar o Laragon (recomendado) ou o XAMPP

**Laragon:** baixe o **Laragon Full** em <https://laragon.org/download>, instale e clique em
**Start All**. Confira em **Menu › PHP › Version** que é 8.3 ou mais novo. Se não for, baixe o PHP 8.3+
*Thread Safe* (zip) em <https://windows.php.net/download>, extraia em `C:\laragon\bin\php\php-8.3.x` e
escolha essa versão no menu.

**XAMPP:** instale o XAMPP com **PHP 8.3** ou mais novo (<https://www.apachefriends.org>). No painel,
clique em **Start** no **MySQL**. Em **Apache › Config › PHP (php.ini)**, tire o `;` do começo das linhas
`extension=gd`, `extension=zip`, `extension=intl` e `extension=fileinfo` e salve.

### Passo 2: rodar o instalador

1. Extraia o `omniflow.zip` em `C:\laragon\www\omniflow` (ou `C:\xampp\htdocs\omniflow`).
2. Dê **dois cliques em `instalar-windows.bat`** e escolha **2**.
3. O instalador acha o PHP do Laragon/XAMPP sozinho, confere as extensões, **cria o banco `omniflow`**
   (usuário `root`, senha em branco) e abre o navegador em `http://127.0.0.1:8000`.
4. No instalador do navegador: confira o nome e o endereço, o banco já vem preenchido (deixe a senha em
   branco no Laragon/XAMPP), crie o super administrador e clique em **Instalar**.

**Deixe a janela preta aberta** enquanto usa o sistema; uma segunda janela minimizada roda as tarefas
agendadas (fila de envios, e-mails, cobranças). Para abrir outro dia, rode o `instalar-windows.bat` de
novo e escolha 2.

### WhatsApp na opção 2

A opção 2 não tem Docker, então não roda a Evolution Go. Use o **WhatsApp oficial (Cloud API da Meta)**
ou informe uma Evolution Go de outro servidor no passo **WhatsApp** do instalador (ou depois, em
**Canais** › Evolution Go › **Servidor próprio**).

---

## Problemas comuns no Windows

| Mensagem | Solução |
|---|---|
| `Docker Desktop nao encontrado` | Instale o Docker Desktop (opção 1, passo 1) e abra-o uma vez |
| `O Docker Desktop não respondeu` | Abra o Docker Desktop e espere **Engine running**; rode de novo |
| `A porta 8080 está em uso` | Rode de novo e escolha outra porta (ex.: 8081) |
| `PHP nao encontrado` | Instale o Laragon ou o XAMPP; o instalador procura em `C:\laragon` e `C:\xampp` |
| `Extensao do PHP desativada: gd` | Tire o `;` da linha `extension=gd` no `php.ini` mostrado e rode de novo |
| `Nao deu para criar o banco` | Ligue o MySQL (Laragon: **Start All**; XAMPP: **Start** no MySQL) |
| O antivírus bloqueia o `.bat` | Libere a pasta do sistema no antivírus ou rode pelo **Terminal** do Laragon |
| Página em branco | Veja `storage\logs\laravel.log` (opção 2) ou os Logs do contêiner `omniflow-app` (opção 1) |

Mais em [Problemas comuns](problemas-comuns.md).
