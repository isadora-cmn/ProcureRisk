/* ProcureRisk — conta da pessoa logada: avatar, menu, troca de senha, sair e tela de usuários (admin).
   O login de verdade é do servidor (cotacao/acesso.py); aqui é só a interface. */
(function () {
  'use strict';

  var A = window.PRApp, esc = A.esc;
  var btn = document.getElementById('avatar'), menu = document.getElementById('menu-conta');
  var usuarios = { lista: null, erro: null };

  function iniciais(nome) {
    var p = String(nome || '').trim().split(/\s+/);
    return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }

  function irParaLogin() {
    location.replace('entrar.html?volta=app.html' + (location.hash || ''));
  }

  function postar(url, dados) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados || {}) })
      .then(function (r) { return r.json().then(function (d) { d._ok = r.ok; d._status = r.status; return d; }); });
  }

  /* Sessão vencida em qualquer chamada /api/ → volta para a tela de entrada. */
  var fetchOriginal = window.fetch.bind(window);
  window.fetch = function (url, op) {
    return fetchOriginal(url, op).then(function (r) {
      if (r.status === 401 && String(url).indexOf('/api/') === 0 && String(url).indexOf('/api/auth/entrar') < 0) {
        r.clone().json().then(function (d) { if (d && d.login) irParaLogin(); }).catch(function () {});
      }
      return r;
    });
  };

  function abrirMenu(abrir) {
    menu.hidden = !abrir; btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    if (abrir) { var f = menu.querySelector('button, a:not([hidden])'); if (f) f.focus(); }
  }
  btn.addEventListener('click', function (e) { e.stopPropagation(); abrirMenu(menu.hidden); });
  document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) abrirMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { abrirMenu(false); btn.focus(); } });
  menu.addEventListener('click', function (e) { if (e.target.closest('a, button')) setTimeout(function () { abrirMenu(false); }, 0); });

  A.acoes['conta-sair'] = function () {
    postar('/api/auth/sair').then(function () { location.replace('entrar.html'); }, function () { location.replace('entrar.html'); });
  };

  A.acoes['conta-senha'] = function () {
    A.abrirModal('<h2>Trocar senha</h2>' +
      '<div class="field"><label for="s-atual">Senha atual</label><input class="input" type="password" id="s-atual" name="atual" autocomplete="current-password" required></div>' +
      '<div class="field"><label for="s-nova">Nova senha</label><input class="input" type="password" id="s-nova" name="nova" autocomplete="new-password" required><span class="hint">Pelo menos 8 caracteres, com letras e números.</span></div>' +
      '<div class="field"><label for="s-nova2">Repita a nova senha</label><input class="input" type="password" id="s-nova2" name="nova2" autocomplete="new-password" required></div>' +
      '<p class="err" data-erro></p><div class="row" style="justify-content:flex-end"><button class="btn btn-line btn-sm" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-grad btn-sm" type="submit">Salvar</button></div>',
      function (form) {
        var v = function (n) { return form.elements[n].value; }, err = form.querySelector('[data-erro]');
        if (v('nova') !== v('nova2')) { err.textContent = 'As senhas novas não conferem.'; return false; }
        err.textContent = 'Salvando…';
        postar('/api/auth/senha', { atual: v('atual'), nova: v('nova') }).then(function (d) {
          if (d._ok) { document.getElementById('modal').close(); A.toast('Senha alterada.'); }
          else err.textContent = d.erro || 'Não foi possível trocar a senha.';
        });
        return false;
      });
  };

  /* ================= FOTO DE PERFIL ================= */
  var arquivoFoto = document.getElementById('foto-arquivo'), trocaFoto = document.getElementById('foto-troca');

  function mostrarFoto(tem) {
    var u = A.usuario || {}, ini = esc(iniciais(u.nome));
    var html = tem ? '<img src="/api/auth/foto?v=' + Date.now() + '" alt="">' : ini;
    btn.innerHTML = html; trocaFoto.innerHTML = html;
    document.getElementById('conta-foto-remover').hidden = !tem;
  }

  /* Corta no centro e reduz para 256 × 256 em JPEG: a foto original nunca sai do computador. */
  function reduzir(arquivo) {
    return new Promise(function (ok, falha) {
      var img = new Image(), url = URL.createObjectURL(arquivo);
      img.onload = function () {
        var lado = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
        c.width = c.height = 256;
        var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 256, 256);
        ctx.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        var q = 0.88, dado = c.toDataURL('image/jpeg', q);
        while (dado.length > 250000 && q > 0.4) { q -= 0.12; dado = c.toDataURL('image/jpeg', q); }
        ok(dado);
      };
      img.onerror = function () { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir essa imagem.')); };
      img.src = url;
    });
  }

  A.acoes['conta-foto'] = function () { arquivoFoto.value = ''; arquivoFoto.click(); };
  arquivoFoto.addEventListener('change', function () {
    var f = arquivoFoto.files && arquivoFoto.files[0];
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return A.toast('Escolha uma imagem PNG, JPG ou WEBP.');
    if (f.size > 15 * 1024 * 1024) return A.toast('Imagem grande demais (máximo 15 MB).');
    reduzir(f).then(function (dado) { return postar('/api/auth/foto', { imagem: dado }); })
      .then(function (d) {
        if (!d._ok) return A.toast(d.erro || 'Não foi possível salvar a foto.');
        mostrarFoto(true); A.toast('Foto atualizada.');
      }, function (e) { A.toast(e.message || 'Não foi possível salvar a foto.'); });
  });
  A.acoes['conta-foto-remover'] = function () {
    postar('/api/auth/foto/remover').then(function (d) { if (d._ok) { mostrarFoto(false); A.toast('Foto removida.'); } });
  };

  /* ================= USUÁRIOS (só admin) ================= */
  function carregarUsuarios() {
    fetch('/api/auth/usuarios', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
      usuarios.lista = d.usuarios || null; usuarios.erro = d.erro || null;
      if (location.hash.indexOf('#/usuarios') === 0) A.rerender();
    });
  }

  var CHIP_PAPEL = { admin: 'chip-info', aprovador: 'chip-ok', comprador: 'chip-excl' };

  function telaUsuarios() {
    var eu = A.usuario || {};
    A.topo('Usuários', 'ProcureRisk › Governança', '<button class="btn btn-grad btn-sm" type="button" data-act="usuario-novo">Nova conta</button>');
    if (eu.papel && eu.papel !== 'admin') {
      A.view.innerHTML = '<section class="panel">' + A.banner('info', 'Só administradores gerenciam contas', 'Peça a um administrador para criar ou desativar contas.') + '</section>';
      return;
    }
    if (!usuarios.lista && !usuarios.erro) { A.view.innerHTML = '<section class="panel"><p class="muted">Carregando…</p></section>'; carregarUsuarios(); return; }
    var h = '<section class="panel"><div class="panel-head"><div><h2>Contas da plataforma</h2><p class="muted small">Senhas guardadas só como hash, fora do projeto. Desativar uma conta encerra a sessão dela na hora.</p></div></div>';
    if (usuarios.erro) h += A.banner('err', 'Usuários', esc(usuarios.erro));
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>Nome</th><th>Login</th><th>Papel</th><th>Situação</th><th>Criada em</th><th></th></tr></thead><tbody>';
    (usuarios.lista || []).forEach(function (u) {
      h += '<tr' + (u.ativo ? '' : ' class="muted"') + '><td><strong>' + esc(u.nome) + '</strong>' + (u.login === eu.login ? ' <span class="chip chip-info">você</span>' : '') + '</td><td>' + esc(u.login) + '</td>' +
        '<td><span class="chip papel-chip ' + (CHIP_PAPEL[u.papel] || '') + '">' + esc(u.papel_nome) + '</span></td>' +
        '<td>' + (u.ativo ? '<span class="chip chip-ok">Ativa</span>' : '<span class="chip chip-excl">Desativada</span>') + '</td>' +
        '<td>' + A.dataBR(u.criado_em) + '</td><td class="num">' +
        (u.login === eu.login ? '' : '<button class="btn ' + (u.ativo ? 'btn-danger' : 'btn-line') + ' btn-sm" type="button" data-act="usuario-ativo" data-login="' + esc(u.login) + '" data-ativo="' + (u.ativo ? '0' : '1') + '">' + (u.ativo ? 'Desativar' : 'Reativar') + '</button>') + '</td></tr>';
    });
    h += '</tbody></table></div></section>';
    h += '<section class="panel"><h2>O que cada papel pode fazer</h2><div class="grid-3" style="margin-top:14px">' +
      '<div><span class="chip chip-excl">Comprador(a)</span><p class="muted small" style="margin-top:8px">Cria requisições, importa e revisa propostas, compara e registra a recomendação.</p></div>' +
      '<div><span class="chip chip-ok">Aprovador(a)</span><p class="muted small" style="margin-top:8px">Tudo do comprador, e aparece como responsável pela aprovação dentro da sua alçada.</p></div>' +
      '<div><span class="chip chip-info">Administrador(a)</span><p class="muted small" style="margin-top:8px">Tudo acima, e cria ou desativa contas.</p></div></div></section>';
    A.view.innerHTML = h;
  }

  A.acoes['usuario-novo'] = function () {
    A.abrirModal('<h2>Nova conta</h2>' +
      '<div class="field"><label for="u-nome">Nome</label><input class="input" id="u-nome" name="nome" required></div>' +
      '<div class="grid-2"><div class="field"><label for="u-login">Login</label><input class="input" id="u-login" name="login" autocapitalize="none" spellcheck="false" required></div>' +
      '<div class="field"><label for="u-papel">Papel</label><select class="select" id="u-papel" name="papel"><option value="comprador">Comprador(a)</option><option value="aprovador">Aprovador(a)</option><option value="admin">Administrador(a)</option></select></div></div>' +
      '<div class="field"><label for="u-senha">Senha inicial</label><input class="input" type="password" id="u-senha" name="senha" autocomplete="new-password" required><span class="hint">Pelo menos 8 caracteres, com letras e números. Combine com a pessoa um jeito seguro de passar a senha; ela pode trocar depois.</span></div>' +
      '<p class="err" data-erro></p><div class="row" style="justify-content:flex-end"><button class="btn btn-line btn-sm" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-grad btn-sm" type="submit">Criar conta</button></div>',
      function (form) {
        var v = function (n) { return form.elements[n].value.trim(); }, err = form.querySelector('[data-erro]');
        err.textContent = 'Criando…';
        postar('/api/auth/usuarios', { nome: v('nome'), login: v('login').toLowerCase(), papel: v('papel'), senha: form.elements.senha.value }).then(function (d) {
          if (!d._ok) { err.textContent = d.erro || 'Não foi possível criar a conta.'; return; }
          document.getElementById('modal').close(); A.toast('Conta criada para ' + d.usuario.nome + '.'); carregarUsuarios();
        });
        return false;
      });
  };

  A.acoes['usuario-ativo'] = function (b) {
    var login = b.getAttribute('data-login'), ativar = b.getAttribute('data-ativo') === '1';
    if (!ativar && !confirm('Desativar a conta "' + login + '"? A pessoa sai da plataforma na hora.')) return;
    postar('/api/auth/usuarios/ativo', { login: login, ativo: ativar }).then(function (d) {
      if (!d._ok) return A.toast(d.erro || 'Não foi possível alterar a conta.');
      A.toast('Conta ' + (ativar ? 'reativada' : 'desativada') + '.'); carregarUsuarios();
    });
  };

  A.telas.usuarios = telaUsuarios;

  /* ---------- Quem está logado ---------- */
  fetch('/api/auth/eu', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
    if (!d.usuario) return irParaLogin();
    var u = A.usuario = d.usuario;
    mostrarFoto(!!u.foto); btn.title = u.nome + ' · ' + u.papel_nome;
    document.getElementById('conta-nome').textContent = u.nome;
    document.getElementById('conta-papel').textContent = u.papel_nome + ' · ' + u.login;
    document.getElementById('conta-usuarios').hidden = u.papel !== 'admin';
    var r = location.hash.slice(2).split('/')[0];
    if (r === 'inicio' || r === '' || r === 'painel' || r === 'usuarios') A.rerender();  // saudação com o nome
  }).catch(function () {
    btn.textContent = '?'; btn.title = 'Sem servidor local: abra pelo "python servidor.py" para entrar.';
  });
})();
