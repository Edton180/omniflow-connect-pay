---
titulo: Servidor: saúde, backup, atualização e domínios
resumo: Acompanhe a saúde do servidor, faça e restaure backups, atualize o sistema pelo GitHub e configure domínios com HTTPS.
categoria: Super admin
ordem: 7
telas: /admin/saude, /admin/backup, /admin/atualizacao, /admin/dominios
perfil: super
video: super-admin/servidor-backup-e-atualizacao
---

Estas telas cuidam do servidor onde a plataforma roda.

## Saúde do sistema

Uso de disco, memória e processador, a fila de envios, o tamanho das tabelas e dos arquivos. **Afinação para o hardware** sugere os ajustes para a máquina (processos do PHP, cache do banco, conexões); **Aplicar afinação** grava os valores. **Retenção dos dados** define por quanto tempo guardar registros antigos; **Limpar agora** apaga o que passou do prazo.

![Saúde do sistema](midia/super-admin/servidor-backup-e-atualizacao-1.jpg)

## Backup

**Gerar backup agora**: completo, só o banco ou só os arquivos. O completo leva o banco, os arquivos enviados (logos, mídias, comprovantes) e um manifesto de conferência; é o indicado para mudar de servidor. Os **Backups guardados** podem ser baixados ou apagados. **Enviar backup** guarda no servidor um backup trazido de fora (de outro servidor, por exemplo). O quadro **Pelo terminal (VPS)** mostra os comandos para gerar e restaurar um backup. Guarde uma cópia fora do servidor.

![Backup](midia/super-admin/servidor-backup-e-atualizacao-2.jpg)

## Atualização do sistema

Mostra a versão instalada e a última versão no GitHub. **Procurar atualização** confere; **Atualizar agora** instala o código mais novo com backup antes; se a versão nova não subir, a anterior volta sozinha. Os canais continuam recebendo mensagens durante a troca. Em **Acesso ao GitHub**, informe o token quando o repositório for privado. **Atualizar só a API WhatsApp BOB** atualiza o servidor de WhatsApp. O **Histórico** guarda as atualizações feitas.

![Atualização do sistema](midia/super-admin/servidor-backup-e-atualizacao-3.jpg)

## Domínios e SSL

1. Aponte o DNS do domínio para o IP do servidor.
2. Informe os domínios (por exemplo, atendimento.suaempresa.com.br).
3. Clique em **Verificar DNS e SSL**. O sistema emite o certificado HTTPS.
