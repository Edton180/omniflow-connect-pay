<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Opções do sistema (todas com padrão; mude no .env só se precisar).
 */

return [
    // HSTS: por quantos segundos o navegador só aceita HTTPS neste endereço (0 desliga)
    'hsts_max_age' => (int) env('OMNIFLOW_HSTS_MAX_AGE', 31536000),
    // Maior backup aceito no envio pelo painel (MB)
    'backup_upload_max_mb' => (int) env('OMNIFLOW_BACKUP_UPLOAD_MAX_MB', 4096),

    // Quantos backups automáticos de cada tipo manter
    'backup_keep' => (int) env('OMNIFLOW_BACKUP_KEEP', 7),

    // Por quantos dias guardar a auditoria (0 = para sempre)
    'audit_retention_days' => (int) env('OMNIFLOW_AUDIT_RETENTION_DAYS', 365),

    // Atualização pelo painel: acompanha o último código do ramo no GitHub (não depende de versão
    // publicada). Token só se o repositório for privado.
    'update_repo' => env('OMNIFLOW_UPDATE_REPO', 'Edton180/omniflow-connect-pay'),
    'update_branch' => env('OMNIFLOW_UPDATE_BRANCH', 'main'),
    // Commit instalado, se a pasta não tiver o arquivo COMMIT nem o .git
    'commit' => env('OMNIFLOW_COMMIT'),
    'update_token' => env('OMNIFLOW_UPDATE_TOKEN'),
    'update_asset' => env('OMNIFLOW_UPDATE_ASSET', 'omniflow.zip'),
    // Release fixa com o pacote do último código (montada pelo GitHub Actions a cada push na main)
    'update_package_tag' => env('OMNIFLOW_UPDATE_PACKAGE_TAG', 'codigo-atual'),
];
