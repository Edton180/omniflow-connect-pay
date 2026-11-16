# Aparecer bem no Google (SEO)

A interface do OmniFlow é React: o HTML que chega ao navegador vem praticamente vazio e a tela é
montada depois. Buscadores e prévias de link (WhatsApp, Facebook, LinkedIn) muitas vezes leem só esse
primeiro HTML, então o servidor passou a entregar, em cada endereço público, o título, a descrição, o
endereço canônico, as marcações de compartilhamento, os dados estruturados (schema.org) e um resumo do
conteúdo em texto. Quem faz isso é `app/Services/Seo/PublicSeo.php`, aplicado em `SpaController`.

## O que aparece na busca

| Endereço | O que o Google recebe |
| --- | --- |
| `/` (página inicial) | Nome do sistema + frase do topo, descrição e recursos vindos do Editor da página inicial, mais Organization, WebSite e SoftwareApplication em schema.org |
| `/signup` (criar conta) | Título e descrição próprios |
| `/auth` (entrar) | Título e descrição próprios |
| `/manual` | Manual do sistema |
| `/ajuda/{empresa}` e `/ajuda/{empresa}/{artigo}` | Central de ajuda da empresa: título do artigo, resumo, data de atualização, Article e BreadcrumbList |

Todo o resto (painel, atendimentos, CRM, administração, telas de pagamento) sai com
`noindex, nofollow` e sem endereço canônico, no HTML e no cabeçalho `X-Robots-Tag`. Ao navegar entre
telas sem recarregar, `src/lib/seo.ts` mantém isso em dia.

- `/robots.txt` é gerado pelo sistema, bloqueia `/api/`, `/files/`, `/admin/` e as demais áreas
  internas, e aponta para o sitemap.
- `/sitemap.xml` lista a inicial, cadastro, entrar, manual e as centrais de ajuda públicas com os
  artigos publicados, sempre com o endereço por onde o sistema foi aberto.

## O que dá para ajustar sem programar

No super admin, em **Editor da página inicial**: título e frase do topo, descrição (meta description),
imagem de compartilhamento (og:image), logo e os textos de recursos e vantagens. Tudo isso vai direto
para o que o Google lê. Uma descrição boa tem até 160 caracteres e diz o que o sistema faz.

Na **Central de ajuda** de cada empresa, os artigos publicados entram na busca com título, resumo e
data; os não publicados ficam fora.

## O que depende de configuração fora do sistema

1. Usar um domínio próprio com HTTPS. O endereço canônico e o sitemap seguem o domínio pelo qual o
   sistema é aberto, então vale escolher um só (com ou sem `www`) e redirecionar o outro.
2. Cadastrar o site no [Google Search Console](https://search.google.com/search-console), confirmar a
   propriedade e enviar `https://seu-dominio/sitemap.xml`.
3. Criar o Perfil da Empresa no Google (Google Business Profile) se o atendimento tiver endereço ou
   telefone comercial.
4. Preencher as redes sociais no Editor da página inicial: elas viram `sameAs` nos dados estruturados
   e ajudam o Google a ligar o site à empresa.
