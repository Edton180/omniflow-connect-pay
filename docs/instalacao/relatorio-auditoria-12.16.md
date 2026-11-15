# Relatório técnico: auditoria do instalador do OmniFlow (12.16.0)

Data: 15/11/2026 · Ramo `claude/project-thread-ax7tf3`. Desenvolvido por Edton Braz.

## 1. Problemas encontrados
1. `infra/evolution-go/.env` criado como **pasta**, e os contêineres não sobem ("not a directory").
2. PostgreSQL da Evolution Go recusa a senha (**28P01**). O MySQL tem o mesmo problema ("Access denied").
3. A subida não tinha ordem nem diagnóstico. Uma parte opcional que falhava derrubava a instalação inteira.
4. `--atualizar` rodado numa pasta que não era a instalação (por exemplo `~/omniflow` contendo só o `.env`-pasta). O script tratava essa pasta como instalação Git e com Dockerfile.
5. Comandos de recuperação eram sugeridos sem que a causa fosse verificada antes.
6. Achado nos testes: a desinstalação parava sem nenhuma mensagem quando não havia imagem da Evolution Go.
7. Achado nos testes: a BOB montava o script de init do PostgreSQL com a mesma sintaxe que transforma o arquivo em pasta.
8. Navegação: Atendimento → Kanban → Voltar levava ao menu principal. Vários botões "Voltar" iam direto ao Dashboard.

## 2. Causas raiz
Reproduzidas com Docker real no ambiente de testes.
- **(1)** O Compose usava montagem de arquivo em sintaxe curta (`./infra/evolution-go/.env:/run/...:ro`). A pasta do sistema foi apagada ou movida enquanto os contêineres continuavam existindo, com `restart: unless-stopped`. Quando o Docker reiniciou, ele recriou o caminho que faltava como pasta. Isso explica também a pasta "fantasma" `~/omniflow` do item 4.
- **(2)** `POSTGRES_PASSWORD` e `MYSQL_PASSWORD` só são aplicadas quando o volume é criado. Uma reinstalação gerou senhas novas no `.env`, mas o volume antigo continuou com as senhas anteriores.
- **(4)** O instalador não procurava a instalação real: label `working_dir` do Compose, `/opt/omniflow`, cron. Ele também não distinguia uma instalação Git de uma instalação por pacote.
- **(6)** Um `grep` sem resultado dentro de um pipe, com `set -o pipefail`.

## 3. Arquivos alterados
`instalar.sh`, `scripts/lib/instalador-comum.sh` (novo), `scripts/diagnostico.sh` (novo), `scripts/desinstalar.sh` (novo), `scripts/lib/evolution-go-common.sh`, `scripts/lib/instalar-hospedagem.sh`, `scripts/atualizador.sh`, `scripts/evolution-go.sh`, `scripts/install-evolution-go.sh`, `scripts/windows/instalar-docker.ps1`, `docker-compose.yml`, `infra/evolution-go/docker-compose.yml`, `infra/whatsapp-bob/docker-compose.yml`, `Dockerfile` (label do commit), `tests/instalador/executar.sh` (novo), `.github/workflows/ci.yml`, docs em `docs/instalacao/` (6 guias novos, `problemas-comuns.md`, `README.md`), `README.md`, `INSTALACAO.txt`, `CHANGELOG.md`, versão 12.16.0.

Navegação: `src/hooks/useVoltar.ts` (novo), `TicketsImproved.tsx`, `TicketDetail.tsx`, `Softphone.tsx`, `CRM.tsx`, `SuperAdminTickets.tsx` e as páginas cujo botão Voltar agora volta à tela anterior (Filas, Usuários, Contatos, Canais, Configurações, Perfil, Relatórios e outras).

## 4. Melhorias
- **Montagens de arquivo** usam `create_host_path: false`. Se o arquivo sumir, o Docker avisa em vez de criar uma pasta. Quando encontra uma pasta no lugar do arquivo, o instalador a guarda (nunca apaga), aproveita o `.env` que estiver dentro dela e recupera as senhas dos contêineres antigos.
- **Sincronização de senhas**, sem apagar volumes:
  - PostgreSQL: testa a senha pela rede do contêiner e troca com `ALTER ROLE` pelo socket local.
  - MySQL: tenta a senha do `.env`, depois a de root, e por último o modo de manutenção sem rede.
- **Detecção da situação da pasta:** primeira instalação, reinstalação, interrompida, volumes antigos ou contêineres de outra pasta. Se os contêineres vêm de outra instalação válida, o instalador para.
- **Subida em ordem**, com healthcheck, tempo limite e novas tentativas:
  - MySQL e OmniFlow são críticos. PostgreSQL, Evolution Go, BOB e Caddy são opcionais.
  - Cada falha vem com "Causa identificada" e "Ação recomendada".
- **`--atualizar`, nos 14 passos pedidos:**
  - Faz backup obrigatório antes e copia os `.env`.
  - Usa Git ou pacote, conforme a instalação.
  - Só monta a imagem de novo se o commit mudou.
  - Roda as migrações e os testes no fim.
  - Se algo falhar, volta para o código anterior. A mensagem diz claramente quando a volta não foi possível.
- **`--diagnostico`** marca cada item como APROVADO, ALERTA, FALHA ou REQUER INTERVENÇÃO. `--relatorio` gera um arquivo sem segredos.
- **`--desinstalar`** em 5 níveis:
  - Mostra o plano antes e permite `--simular`.
  - Faz uma cópia de segurança antes de remover.
  - Apagar dados exige a confirmação escrita "APAGAR DADOS".
  - Nunca toca em recursos de outros projetos do Docker.
- **Registro** em `storage/logs/instalador/`, com senhas, tokens e chaves mascarados. Também é gravado um relatório da instalação e um marcador de instalação interrompida.
- **Estados da Evolution Go:** não instalada, instalada, iniciada, saudável, licença pendente (não é falha), indisponível, falha do PostgreSQL. A lógica de licença não foi alterada.
- **Windows (Docker Desktop):** corrige o `.env`-pasta, recupera e sincroniza as senhas e sobe os serviços em ordem.

## 5. Testes executados
- `tests/instalador/executar.sh`: 23 testes. Rodaram como root e como usuário sem privilégio.
- **Instalação real com Docker** (`--docker`, a partir de um clone do ramo), sobre volumes antigos com senhas diferentes:
  - MySQL sincronizado em modo de manutenção.
  - PostgreSQL sincronizado com `ALTER ROLE`.
  - Todos os contêineres ficaram saudáveis. Evolution Go: "saudável · licença pendente".
- Testes isolados de sincronização:
  - PostgreSQL: a senha nova é aceita, a antiga é recusada e os bancos faltantes são criados.
  - MySQL: os dados foram mantidos (o valor de controle 42 continuou lá).
- `--diagnostico --relatorio` na instalação real: código 0, tudo APROVADO exceto o ALERTA da licença.
- Busca nos registros: nenhuma senha do admin, `DB_PASSWORD` ou `GLOBAL_API_KEY` vazada.
- Verificações locais: ShellCheck, sintaxe do PowerShell (`pwsh`), TypeScript (`tsc`) e ESLint, todos sem erro.
- **CI**, no PR, com Docker real:
  - Instalação docker e vps, segunda execução, `--atualizar` mantendo `APP_KEY`/`DB_PASSWORD`.
  - Recuperação do `.env`-pasta e relatório sem segredos.
  - Desinstalação nível 1 seguida de reinstalação com os mesmos dados.

## 6. Testes aprovados
Todos os 23 testes automáticos e a instalação real descrita acima. O resultado do CI está no PR.

## 7. Testes que falharam
- Na primeira rodada falharam 3 dos 23 testes:
  - Um por um texto esperado errado no próprio teste.
  - Dois por um defeito real: a desinstalação parava sem mensagem. Foi corrigido.
- Durante a instalação real apareceram 4 defeitos, todos corrigidos antes do commit:
  - O `ERR` disparava dentro de subshell.
  - O aviso de "instalação interrompida" apontava para a etapa atual.
  - Um `ls` sem resultado interrompia o script.
  - O MySQL era conferido antes de estar pronto.

## 8. Limitações
- O `docker build` da imagem não roda aqui: o proxy do ambiente bloqueia o composer dentro do build. A instalação real usou uma imagem já existente. O build é testado no CI.
- **Windows, macOS e cPanel não foram executados de verdade.** No Windows foi conferida só a sintaxe. No cPanel, só a lógica, coberta pelos testes do modo hospedagem.
- A recuperação automática da senha no Windows não tem o modo de manutenção do MySQL. Sem a senha antiga, o script explica o que fazer.
- A senha do PostgreSQL da BOB ainda não é sincronizada pelo instalador. Só a da Evolution Go é.
- A navegação foi validada por código e pelo TypeScript, mas não num navegador.
- Os testes de desinstalação nos níveis 4 e 5 rodam simulados ou com recusa. A remoção de dados reais foi testada manualmente, não no CI.

## 9. Comandos atualizados
```
bash instalar.sh [--docker|--local|--cpanel|--modo docker|vps] [-y] [--tempo-limite SEG] [--tentativas N]
bash instalar.sh --atualizar
bash instalar.sh --diagnostico [--relatorio [ARQUIVO]]
bash instalar.sh --desinstalar [--nivel 1-5|nome] [--simular] [-y] [--confirmar-apagar-dados] [--sem-backup] [--apagar-copia]
bash scripts/evolution-go.sh estado | sincronizar-senha
bash tests/instalador/executar.sh
```

## 10. Instalação limpa
VPS:
```
sudo -E bash instalar.sh
```
Computador:
```
bash instalar.sh --docker
```
Windows: `instalar-windows.bat`, opção 1. O instalador confere os requisitos, cria o `.env`, sobe os serviços em ordem, testa e mostra o resumo. O registro fica em `storage/logs/instalador/`.

## 11. Atualização
```
sudo bash /opt/omniflow/instalar.sh --atualizar
```
O mesmo comando vale em todos os modos. Ele pode ser rodado de qualquer pasta, porque o instalador encontra a instalação real. Guia: `docs/instalacao/atualizacao.md`.

## 12. Recuperação
1. Rode `bash instalar.sh --diagnostico`.
2. Rode o mesmo comando de instalação de novo. Ele corrige o `.env`-pasta, sincroniza as senhas e continua uma instalação interrompida, sem apagar nada.
3. Se ainda houver problema, gere o relatório com `--diagnostico --relatorio` e envie ao suporte.

Guia: `docs/instalacao/recuperacao.md`.

## 13. Desinstalação
```
sudo bash /opt/omniflow/instalar.sh --desinstalar
```
O comando abre um menu. Os níveis 1 a 3 mantêm os bancos. Os níveis 4 e 5 apagam os dados, depois de backup e da confirmação escrita "APAGAR DADOS". Guia: `docs/instalacao/desinstalacao.md`.
