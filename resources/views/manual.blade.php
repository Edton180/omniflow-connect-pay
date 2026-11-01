<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Manual do sistema · {{ $name }}</title>
    <style>
        :root { --fg: #1f2937; --muted: #6b7280; --border: #e5e7eb; --bg: #fff; --soft: #f5f3ff; --link: #6d28d9; }
        @media (prefers-color-scheme: dark) { :root { --fg: #e5e7eb; --muted: #9ca3af; --border: #374151; --bg: #111827; --soft: #1f1b2e; --link: #a78bfa; } }
        * { box-sizing: border-box; }
        body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
        header { position: sticky; top: 0; background: var(--bg); border-bottom: 1px solid var(--border); padding: 12px 16px; display: flex; gap: 12px; align-items: center; z-index: 1; }
        header a { color: var(--link); text-decoration: none; font-weight: 600; }
        main { max-width: 980px; margin: 0 auto; padding: 24px 16px 64px; }
        h1, h2, h3 { line-height: 1.25; scroll-margin-top: 72px; }
        h2 { border-bottom: 1px solid var(--border); padding-bottom: 6px; margin-top: 40px; }
        a { color: var(--link); }
        img { max-width: 100%; height: auto; border: 1px solid var(--border); border-radius: 8px; }
        table { border-collapse: collapse; width: 100%; margin: 12px 0; display: block; overflow-x: auto; }
        th, td { border: 1px solid var(--border); padding: 6px 10px; vertical-align: top; }
        td img { display: block; }
        code { background: var(--soft); padding: 2px 5px; border-radius: 4px; font-size: .9em; }
        pre { background: var(--soft); padding: 12px; border-radius: 8px; overflow-x: auto; }
        pre code { padding: 0; background: none; }
        hr { border: 0; border-top: 1px solid var(--border); margin: 32px 0; }
        footer { text-align: center; color: var(--muted); font-size: 13px; padding: 24px; border-top: 1px solid var(--border); }
    </style>
</head>
<body>
<header><a href="/dashboard">← Voltar ao sistema</a><span style="color:var(--muted)">Manual do sistema</span></header>
<main>{!! $content !!}</main>
<footer>Desenvolvido por Edton Braz</footer>
</body>
</html>
