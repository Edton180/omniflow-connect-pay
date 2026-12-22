# Schemas da NFS-e nacional

Schemas oficiais (XSD) da DPS e do pedido de registro de evento da NFS-e nacional,
leiaute 1.01, usados para validar a nota antes do envio à Sefin Nacional.

Única alteração local: em `tiposSimples_v1.01.xsd`, o padrão da série da DPS
(`TSSerieDPS`) estava escrito com `^` e `$`. Em XSD esses sinais não são âncoras,
são caracteres comuns, e o validador do PHP (libxml) recusaria toda série. O padrão
ficou `0{0,4}\d{1,5}`, que é o mesmo que o governo quis dizer.
