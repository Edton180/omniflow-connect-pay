{{-- OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados. Desenvolvido por Edton Braz (https://www.linkedin.com/in/edton-braz-8b61732a0) --}}
@php
    $fieldsByStep = [
        1 => ['app_name', 'app_url'],
        2 => ['db_host', 'db_port', 'db_database', 'db_username', 'db_password'],
        3 => ['admin_name', 'admin_email', 'admin_password'],
        4 => ['evolution_url', 'evolution_key'],
    ];
    $start = 1;
    foreach ($fieldsByStep as $n => $fields) {
        if (collect($fields)->contains(fn ($f) => $errors->has($f))) { $start = $n; break; }
    }
    if (session('error') && $start === 1) { $start = 2; }
    $steps = [1 => 'Sistema', 2 => 'Banco de dados', 3 => 'Administrador', 4 => 'WhatsApp'];
    $field = function (string $name, string $label, array $o = []) use ($errors) {
        $type = $o['type'] ?? 'text';
        $value = $type === 'password' ? '' : old($name, $o['value'] ?? '');
        $html = '<label class="field'.($o['wide'] ?? false ? ' wide' : '').'"><span>'.e($label).(! empty($o['required']) ? ' *' : '').'</span>'
            .'<input type="'.$type.'" name="'.$name.'" value="'.e((string) $value).'"'
            .(! empty($o['required']) ? ' required' : '').(isset($o['placeholder']) ? ' placeholder="'.e($o['placeholder']).'"' : '')
            .($type === 'password' ? ' autocomplete="new-password"' : '').'>';
        if (isset($o['help'])) $html .= '<small>'.e($o['help']).'</small>';
        if ($errors->has($name)) $html .= '<b class="err">'.e($errors->first($name)).'</b>';

        return $html.'</label>';
    };
@endphp
<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Instalação · OmniFlow</title>
    <link rel="icon" href="/favicon.ico">
    <style>
        :root { --p:#2563eb; --pd:#1d4ed8; --bg:#f1f5f9; --card:#fff; --tx:#0f172a; --mu:#64748b; --bd:#e2e8f0; --ok:#047857; --okb:#ecfdf5; --er:#be123c; --erb:#fff1f2; }
        * { box-sizing: border-box; }
        body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--tx); }
        .wrap { max-width: 760px; margin: 0 auto; padding: 32px 16px 48px; }
        .brand { display:flex; align-items:center; gap:10px; font-weight:700; font-size:20px; margin-bottom:20px; }
        .brand img { width:34px; height:34px; display:block; }
        .card { background: var(--card); border:1px solid var(--bd); border-radius:14px; padding:28px; box-shadow:0 1px 3px rgba(0,0,0,.04); }
        h1 { font-size:20px; margin:0 0 4px; } h2 { font-size:16px; margin:0 0 14px; color:var(--pd); }
        p.sub { margin:0; color:var(--mu); font-size:14px; }
        details { margin-top:20px; border:1px solid var(--bd); border-radius:10px; padding:12px; }
        summary { cursor:pointer; font-weight:600; font-size:14px; }
        .req { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:8px; margin-top:12px; }
        .req div { display:flex; justify-content:space-between; gap:8px; border-radius:8px; padding:7px 10px; font-size:13px; border:1px solid; }
        .ok { color:var(--ok); } .bad { color:var(--er); }
        .req .ok { border-color:#a7f3d0; background:var(--okb); } .req .bad { border-color:#fecdd3; background:var(--erb); }
        .steps { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin:24px 0; padding:0; list-style:none; }
        .steps button { width:100%; border:0; border-radius:10px; padding:9px 4px; font-size:12px; cursor:pointer; background:#f1f5f9; color:var(--mu); }
        .steps button b { display:block; font-size:16px; }
        .steps button.on { background:var(--p); color:#fff; } .steps button.done { background:var(--okb); color:var(--ok); }
        section { display:none; } section.on { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        section h2, section .wide, section .note { grid-column:1/-1; }
        .field span { display:block; font-size:13px; font-weight:600; margin-bottom:5px; }
        .field input { width:100%; padding:10px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px; }
        .field input:focus { outline:2px solid #bfdbfe; border-color:var(--p); }
        .field small { display:block; color:var(--mu); font-size:12px; margin-top:4px; }
        .err { display:block; color:var(--er); font-size:12px; font-weight:500; margin-top:4px; }
        .note { font-size:13px; color:var(--mu); background:#f8fafc; border:1px solid var(--bd); border-radius:8px; padding:10px 12px; }
        .alert { margin-top:18px; border-radius:10px; padding:12px 14px; font-size:14px; background:var(--erb); color:var(--er); border:1px solid #fecdd3; }
        .warn { background:#fffbeb; color:#92400e; border-color:#fcd34d; display:flex; gap:8px; align-items:flex-start; }
        .actions { display:flex; justify-content:space-between; margin-top:28px; }
        .btn { border:0; border-radius:8px; padding:11px 20px; font-size:14px; font-weight:600; cursor:pointer; }
        .btn.pri { background:var(--p); color:#fff; } .btn.pri:hover { background:var(--pd); } .btn.sec { background:#e2e8f0; color:var(--tx); }
        .btn[disabled] { opacity:.6; cursor:wait; }
        footer { text-align:center; font-size:12px; color:var(--mu); margin-top:22px; }
        footer a { color:inherit; }
        @media (max-width:560px) { section.on { grid-template-columns:1fr; } .steps span { display:none; } .card { padding:20px; } }
    </style>
</head>
<body>
<div class="wrap">
    <div class="brand"><img src="/logo.png" alt="" width="34" height="34"> OmniFlow</div>
    <div class="card">
        <h1>Instalação do sistema</h1>
        <p class="sub">Quatro passos rápidos. Tenha em mãos os dados de um banco MySQL ou MariaDB já criado e vazio.</p>

        <details @if (! $ready) open @endif>
            <summary class="{{ $ready ? 'ok' : 'bad' }}">{{ $ready ? 'Servidor pronto: todos os requisitos atendidos' : 'Requisitos do servidor pendentes' }}</summary>
            <div class="req">
                @foreach ($requirements as $item)
                    <div class="{{ $item['ok'] ? 'ok' : 'bad' }}"><span>{{ $item['label'] }}</span><strong>{{ $item['detail'] }}</strong></div>
                @endforeach
            </div>
        </details>

        @if (session('error'))
            <div class="alert">{{ session('error') }}</div>
        @endif

        @if ($ready)
            <form method="POST" action="{{ url('/install') }}" id="f">
                @csrf
                <ol class="steps">
                    @foreach ($steps as $n => $label)
                        <li><button type="button" data-go="{{ $n }}"><b>{{ $n }}</b><span>{{ $label }}</span></button></li>
                    @endforeach
                </ol>

                <section data-step="1">
                    <h2>Dados do sistema</h2>
                    {!! $field('app_name', 'Nome do sistema', ['value' => 'OmniFlow', 'required' => true, 'help' => 'Aparece no título das páginas e nos e-mails.']) !!}
                    {!! $field('app_url', 'Endereço do sistema', ['type' => 'url', 'value' => $defaults['app_url'], 'required' => true, 'help' => 'Endereço aberto agora. Use https quando o certificado já estiver ativo.']) !!}
                </section>

                <section data-step="2">
                    <h2>Banco de dados MySQL/MariaDB</h2>
                    {!! $field('db_host', 'Servidor', ['value' => $defaults['db_host'], 'required' => true, 'help' => 'Na hospedagem e no computador, normalmente localhost.']) !!}
                    {!! $field('db_port', 'Porta', ['type' => 'number', 'value' => $defaults['db_port'], 'required' => true]) !!}
                    {!! $field('db_database', 'Nome do banco', ['value' => $defaults['db_database'], 'required' => true, 'help' => 'No cPanel o nome leva o prefixo da conta (ex.: conta_omniflow).']) !!}
                    {!! $field('db_username', 'Usuário', ['value' => $defaults['db_username'], 'required' => true]) !!}
                    {!! $field('db_password', 'Senha', ['type' => 'password', 'help' => 'No Laragon e no XAMPP: usuário root e senha em branco. Se o auto instalador criou o banco, pode deixar em branco: ele usa a senha que já gravou.']) !!}
                    @if (session('db_previous') || old('db_reset'))
                        <label class="note warn"><input type="checkbox" name="db_reset" value="1" @checked(old('db_reset'))>
                            <span>Apagar a instalação anterior do OmniFlow neste banco e instalar do zero. Todos os dados cadastrados nele serão perdidos.</span></label>
                    @endif
                </section>

                <section data-step="3">
                    <h2>Super administrador</h2>
                    {!! $field('admin_name', 'Nome', ['value' => 'Administrador', 'required' => true]) !!}
                    {!! $field('admin_email', 'E-mail de acesso', ['type' => 'email', 'required' => true]) !!}
                    {!! $field('admin_password', 'Senha', ['type' => 'password', 'required' => true, 'help' => 'Mínimo de 8 caracteres.']) !!}
                    {!! $field('admin_password_confirmation', 'Repita a senha', ['type' => 'password', 'required' => true]) !!}
                    <p class="note">O super administrador cria as empresas, os planos e configura pagamentos, domínios e canais.</p>
                </section>

                <section data-step="4">
                    <h2>WhatsApp pela Evolution Go (opcional)</h2>
                    <p class="note">A Evolution Go roda em um servidor com Docker (VPS). Na hospedagem compartilhada ela não pode ser instalada: informe aqui uma Evolution Go já instalada em outro servidor, ou deixe em branco e use WhatsApp Cloud API, Telegram, Instagram, e-mail e webchat. Dá para preencher depois em Super Admin › Evolution Go.</p>
                    {!! $field('evolution_url', 'Endereço da Evolution Go', ['type' => 'url', 'placeholder' => 'https://evo.suaempresa.com.br', 'wide' => true]) !!}
                    {!! $field('evolution_key', 'GLOBAL_API_KEY', ['type' => 'password', 'wide' => true]) !!}
                </section>

                <div class="actions">
                    <button type="button" class="btn sec" id="back">Voltar</button>
                    <span></span>
                    <button type="button" class="btn pri" id="next">Continuar</button>
                    <button type="submit" class="btn pri" id="go">Instalar</button>
                </div>
            </form>
        @else
            <div class="alert">Corrija os itens em vermelho no servidor e recarregue esta página. O guia de instalação explica cada um (docs/instalacao).</div>
        @endif
    </div>
    <footer>OmniFlow {{ config('app.version') }} · Desenvolvido por <a href="https://www.linkedin.com/in/edton-braz-8b61732a0" target="_blank" rel="noopener">Edton Braz</a></footer>
</div>
@if ($ready)
<script>
(function () {
    var step = {{ $start }}, total = 4, f = document.getElementById('f');
    function show() {
        f.querySelectorAll('section').forEach(function (s) { s.classList.toggle('on', +s.dataset.step === step); });
        f.querySelectorAll('[data-go]').forEach(function (b) {
            var n = +b.dataset.go; b.className = n === step ? 'on' : (n < step ? 'done' : '');
        });
        document.getElementById('back').style.visibility = step > 1 ? 'visible' : 'hidden';
        document.getElementById('next').style.display = step < total ? '' : 'none';
        document.getElementById('go').style.display = step === total ? '' : 'none';
    }
    function valid() {
        var ok = true;
        f.querySelector('section[data-step="' + step + '"]').querySelectorAll('input').forEach(function (i) {
            if (ok && !i.checkValidity()) { i.reportValidity(); ok = false; }
        });
        return ok;
    }
    f.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { var n = +b.dataset.go; if (n < step || valid()) { step = n; show(); } }; });
    document.getElementById('next').onclick = function () { if (valid()) { step++; show(); } };
    document.getElementById('back').onclick = function () { step--; show(); };
    f.onsubmit = function () {
        // campos obrigatórios de passos escondidos: volta ao primeiro com problema
        for (var n = 1; n <= total; n++) {
            var bad = f.querySelector('section[data-step="' + n + '"] input:invalid');
            if (bad) { step = n; show(); bad.reportValidity(); return false; }
        }
        var g = document.getElementById('go'); g.disabled = true; g.textContent = 'Instalando... (pode levar alguns minutos)';
        return true;
    };
    show();
})();
</script>
@endif
</body>
</html>
