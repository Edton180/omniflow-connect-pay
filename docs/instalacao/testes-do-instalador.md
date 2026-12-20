# Testes do instalador

`bash tests/instalador/executar.sh` (roda no CI a cada commit; não precisa de Docker: usa um `docker` de
mentira para provocar cada falha). Os cenários de instalação completa rodam no CI com Docker de verdade.

| # | Cenário | Onde é testado |
|---|---|---|
| 1 | Primeira instalação | CI "Instalação completa" (docker) e "Instalação direta no servidor" (vps) |
| 2 | Segunda execução | CI: roda de novo e entra com o mesmo administrador |
| 3 | Atualização | CI: `--atualizar` |
| 4 | `.env` como pasta | `env-pasta` (2 testes) + CI: recuperação da pasta |
| 5 | `.env` ausente | `env-ausente`, `env-link` |
| 6 | `.env` sem permissão | `env-permissao` (como usuário sem acesso) |
| 7 | Volume PostgreSQL existente | `banco-senha` (Evolution Go e API WhatsApp BOB) + teste manual com volume real (relatório técnico) |
| 8 | Senha divergente | `banco-senha`, `banco-fora` |
| 9 | Porta ocupada | `porta` |
| 10 | Docker ausente | `docker: Docker ausente` |
| 11 | Compose ausente | `docker: Compose ausente e Docker parado` |
| 12 | Contêiner unhealthy | `conteiner` |
| 13 | Evolution Go indisponível | `evolution` (todos os estados) |
| 14 | Banco indisponível | `banco-fora` |
| 15 | Instalação interrompida | `interrompida` |
| 16 | Recuperação | `recuperacao` (credenciais dos contêineres, contêineres de outra pasta) |
| 17 | Desinstalação mantendo dados | `desinstalar: simulação` + CI: nível 1 e reinstala com os mesmos dados |
| 18 | Desinstalação completa autorizada | `desinstalar: apagar dados exige confirmação` + teste manual (relatório) |
| 19 | Atualização mantendo configuração | CI: compara `APP_KEY` e `DB_PASSWORD` antes e depois do `--atualizar` |
| 20 | Pasta que não é Git | `atualizar` (4 testes: pasta fantasma, pasta errada, Git x pacote e isolamento da instalação real) |
| 21 | Interface que não compila na atualização | `atualizar: interface nova só entra quando compilou` (o site segue com a anterior) |

Os testes nunca enxergam a instalação real da máquina (`/opt/omniflow` e o cron ficam desviados), então podem rodar
num servidor em produção sem tocar nele.

Também: `seguranca` (registro e relatório sem segredos) e `compose` (nenhuma montagem de arquivo cria pasta).
