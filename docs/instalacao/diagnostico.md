# Diagnóstico

```bash
sudo bash /opt/omniflow/instalar.sh --diagnostico                       # na tela
sudo bash /opt/omniflow/instalar.sh --diagnostico --relatorio           # + arquivo para compartilhar
sudo bash /opt/omniflow/instalar.sh --diagnostico --relatorio /tmp/r.txt
```

Cada item sai como **APROVADO**, **ALERTA**, **FALHA** ou **REQUER INTERVENÇÃO**, com causa provável e
correção segura. Termina com código 1 se houver FALHA ou REQUER INTERVENÇÃO.

O que é conferido:

1. Instalação: pasta, código (Git/pacote, versão), arquivos Compose e Dockerfile, origem dos contêineres,
   instalação interrompida, último resultado do instalador.
2. Arquivos `.env`: tipo (arquivo, pasta, link quebrado), permissões, chaves obrigatórias (sem mostrar
   valores), chave da Evolution igual nos dois arquivos, pastas que sobraram.
3. Docker: instalado, rodando, permissão, Compose v2, configuração válida.
4. Contêineres e saúde; imagens (e se a imagem é do mesmo commit do código).
5. Volumes, rede, montagens (arquivo que virou pasta ou sumiu).
6. Bancos: MySQL (senha do `.env` aceita?) e PostgreSQL da Evolution Go (erro 28P01?).
7. Evolution Go: instalada, iniciada, saudável, **licença pendente (não é falha)**, indisponível, falha do PostgreSQL.
8. Laravel: `/up`, super administrador, migrações pendentes, fila e falhas, agendador, `APP_DEBUG`.
9. Servidor: portas, disco, memória, HTTPS, Nginx/systemd/cron (modo vps), cron (hospedagem).

O relatório (`--relatorio`) lista a configuração mostrando só valores que não são segredo; senhas, tokens e
chaves aparecem como `(definido)` ou `(vazio)`. Os registros do instalador também passam por um filtro que
mascara senhas, tokens do GitHub, `Bearer`, URLs com senha e chaves `base64:`.
