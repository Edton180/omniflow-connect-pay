<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Opções do sistema (todas com padrão; mude no .env só se precisar).
 */

return [
    // Maior backup aceito no envio pelo painel (MB)
    'backup_upload_max_mb' => (int) env('OMNIFLOW_BACKUP_UPLOAD_MAX_MB', 4096),

    // Quantos backups automáticos de cada tipo manter
    'backup_keep' => (int) env('OMNIFLOW_BACKUP_KEEP', 7),

    // Por quantos dias guardar a auditoria (0 = para sempre)
    'audit_retention_days' => (int) env('OMNIFLOW_AUDIT_RETENTION_DAYS', 365),

    // Atualização pelo painel: repositório das versões no GitHub e token (só se o repositório for privado)
    'update_repo' => env('OMNIFLOW_UPDATE_REPO', 'Edton180/omniflow-connect-pay'),
    'update_token' => env('OMNIFLOW_UPDATE_TOKEN'),
    'update_asset' => env('OMNIFLOW_UPDATE_ASSET', 'omniflow.zip'),
];
