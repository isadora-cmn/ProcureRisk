/* ProcureRisk — telas novas: Início (central de comando), Caixa de propostas, Assistente IA e busca Ctrl+K.
   Usa a ponte window.PRApp exposta por app.js. Os números vêm sempre do motor de regras (D01). */
(function () {
  'use strict';

  var A = window.PRApp, R = window.PRRegras, DB = window.PRDados;
  var esc = A.esc;

  var SVG = {
    caixa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5.5 5h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6Z"/></svg>',
    revisar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6M9 4a2 2 0 0 0-2 2v0h10v0a2 2 0 0 0-2-2M7 6H5v15h14V6h-2"/><path d="m9 14 2 2 4-4"/></svg>',
    alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>',
    aprovar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z"/><path d="m8.8 12 2.2 2.2 4.4-4.4"/></svg>',
    pedido: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    propostas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7 9 6 9-6"/><rect x="3" y="5" width="18" height="14" rx="2"/></svg>',
    comparar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    risco: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    seta: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>'
  };

  /* ---------- Visão geral calculada a partir das análises salvas ---------- */
  function visaoGeral() {
    var lista = DB.listarAnalises();
    var v = { lista: lista, itens: [], revisar: 0, alertas: 0, aprovar: 0, atribuir: 0, porPasso: [0, 0, 0, 0, 0] };
    lista.forEach(function (a) {
      var r = A.resumoAnalise(a);
      var al = window.PRAlertas ? window.PRAlertas.verificar(a.propostas) : [];
      var naoRev = a.propostas.filter(function (p) { return !p.confirmada && !p.excluida; });
      var atrib = a.propostas.filter(function (p) { return p.origemEmail && p.origemEmail.codigoOrigem === 'conversa' && !p.origemEmail.atribuicaoConfirmada && !p.excluida; });
      var concluida = a.status === 'concluida';
      v.revisar += naoRev.length; v.alertas += al.length; v.atribuir += atrib.length;
      if (r.res.recomendacao && !concluida) v.aprovar++;
      v.porPasso[concluida ? 4 : Math.min(Math.max((a.passo || 1), 1), 5) - 1]++;
      v.itens.push({ a: a, res: r.res, status: r.status, alertas: al, naoRev: naoRev, atrib: atrib, concluida: concluida });
    });
    return v;
  }

  function sugestoes(v) {
    var s = [];
    v.itens.forEach(function (x) {
      var a = x.a, cod = esc(a.requisicao.codigo || a.id), link = '#/analise/' + esc(a.id) + '/';
      if (x.atrib.length) s.push({ n: 'alta', t: cod + ': confirme de qual requisição são ' + x.atrib.length + ' proposta(s)', d: 'Vieram sem código; o sistema achou a ligação pela conversa do e-mail.', h: link + '2' });
      if (x.alertas.length) s.push({ n: 'alta', t: cod + ': ' + x.alertas.length + ' alerta(s) de propostas repetidas ou divergentes', d: x.alertas[0].mensagem, h: link + '2' });
      if (x.naoRev.length) s.push({ n: 'media', t: cod + ': ' + x.naoRev.length + ' proposta(s) aguardando sua revisão', d: 'Confira os campos lidos pelo extrator antes de comparar.', h: link + '2' });
      if (x.res.pendentes.length) s.push({ n: 'media', t: cod + ': ' + x.res.pendentes.length + ' pendente(s) no motor de regras', d: x.res.pendentes[0].fornecedor + ' — ' + x.res.pendentes[0].motivos[0], h: link + '3' });
      if (x.res.recomendacao && !x.concluida && !x.res.provisoria) s.push({ n: 'baixa', t: cod + ': recomendação pronta para registrar', d: x.res.recomendacao.fornecedor + ' · ' + R.formatarBRL(x.res.recomendacao.D) + (x.res.alcada ? ' · aprova: ' + x.res.alcada.papel : ''), h: link + '5' });
    });
    var ordem = { alta: 0, media: 1, baixa: 2 };
    return s.sort(function (a, b) { return ordem[a.n] - ordem[b.n]; });
  }

  function saudacao() {
    var h = new Date().getHours();
    return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  }

  /* ================= INÍCIO ================= */
  function telaInicio() {
    A.topo('Início', 'ProcureRisk', '');
    var v = visaoGeral(), sug = sugestoes(v);
    var fala = !v.lista.length
      ? 'Nenhuma requisição ainda. Abra um exemplo para ver o fluxo.'
      : sug.length
        ? '<b>' + sug.length + '</b> coisa(s) pedindo atenção. A mais urgente: ' + esc(sug[0].t) + '.'
        : 'Tudo em ordem nas <b>' + v.lista.length + '</b> requisição(ões).';

    var h = '<section class="inicio-topo"><div class="quem"><img src="assets/img/cota.webp" alt=""><div><h2>' + saudacao() + (A.usuario ? ', ' + esc(A.usuario.nome.split(' ')[0]) : '') + '</h2><p>' + fala + '</p></div></div>' +
      '<div class="row"><a class="btn btn-grad" href="#/nova">Nova requisição</a><a class="btn btn-line" href="#/assistente">Perguntar à Cota</a></div></section>';

    var cards = [
      { c: 't-amber' + (v.revisar ? ' quente' : ''), ic: SVG.revisar, n: v.revisar, t: 'Para revisar', d: 'Campos lidos esperando confirmação', h: '#/requisicoes' },
      { c: 't-rose' + (v.alertas ? ' quente' : ''), ic: SVG.alerta, n: v.alertas + v.atribuir, t: 'Alertas', d: 'Repetidas, divergentes ou sem código', h: sug.length ? sug[0].h : '#/requisicoes' },
      { c: 't-violet', ic: SVG.aprovar, n: v.aprovar, t: 'Aguardando aprovação', d: 'Recomendação e alçada prontas', h: '#/requisicoes' }
    ];
    h += '<div class="acoes-grid">' + cards.map(function (k) {
      return '<a class="acao ' + k.c + '" href="' + k.h + '"><span class="ic">' + k.ic + '</span><strong class="n">' + k.n + '</strong><div><h3>' + k.t + '</h3><p>' + k.d + '</p></div></a>';
    }).join('') + '</div>';

    var etapas = [['Pedido', SVG.pedido], ['Propostas', SVG.propostas], ['Comparação', SVG.comparar], ['Risco', SVG.risco], ['Aprovação', SVG.aprovar]];
    var maior = v.porPasso.indexOf(Math.max.apply(null, v.porPasso));
    h += '<section class="panel"><div class="panel-head"><h2>Fluxo das compras</h2></div><div class="fluxo">' +
      etapas.map(function (e, i) {
        return '<a href="#/requisicoes"><span class="no' + (v.lista.length && i === maior ? ' ativo' : '') + '">' + e[1] + '</span><strong>' + e[0] + ' · ' + v.porPasso[i] + '</strong></a>';
      }).join('') + '</div></section>';

    h += '<div class="dupla"><section class="panel"><div class="panel-head"><h2>Requisições recentes</h2><a class="btn btn-ghost btn-sm" href="#/requisicoes">Ver todas</a></div>';
    if (!v.lista.length) {
      h += '<div class="empty"><h3>Nenhuma requisição ainda</h3><div class="row"><button class="btn btn-grad btn-sm" type="button" data-act="exemplo" data-ex="prd">Exemplo do PRD</button><button class="btn btn-line btn-sm" type="button" data-act="exemplo" data-ex="pendencia">Exemplo com pendências</button><button class="btn btn-line btn-sm" type="button" data-act="exemplo" data-ex="dificil">E-mails difíceis (a Cota lê)</button></div></div>';
    } else {
      v.itens.slice(0, 5).forEach(function (x) {
        var a = x.a, rec = x.res.recomendacao, passo = x.concluida ? 5 : (a.passo || 1);
        var st = x.naoRev.length && !x.res.recomendacao ? 'Em revisão' : x.status;
        var chip = x.concluida ? 'chip-ok' : st === 'Em revisão' || st === 'Provisória' ? 'chip-pend' : st === 'Sem recomendação' ? 'chip-elim' : 'chip-info';
        h += '<a class="req-linha" href="#/analise/' + esc(a.id) + '/' + (a.passo || 1) + '"><div><strong>' + esc(a.requisicao.codigo || a.id) + '</strong> <span class="muted">· ' + esc(a.requisicao.item || 'sem item') + '</span>' +
          '<div class="muted small">' + a.propostas.length + ' proposta(s)' + (rec ? ' · melhor: ' + esc(rec.fornecedor) + ' ' + R.formatarBRL(rec.D) : '') + '</div></div>' +
          '<span class="chip ' + chip + '">' + esc(st) + '</span><span class="prog"><i style="width:' + (passo * 20) + '%"></i></span></a>';
      });
    }
    h += '</section><section class="panel"><div class="panel-head"><h2>A Cota sugere</h2></div>';
    h += sug.length ? sug.slice(0, 4).map(function (s) {
      return '<div class="sug ' + s.n + '"><span class="dot"></span><div><strong>' + esc(s.t) + '</strong><p>' + esc(s.d) + '</p><a href="' + s.h + '">Resolver →</a></div></div>';
    }).join('') : '<p class="muted">Nada pendente.</p>';
    h += '</section></div>';
    A.view.innerHTML = h;
  }

  /* ================= CAIXA DE PROPOSTAS (todas as requisições) ================= */
  function caixa() {
    if (!A.estado.caixa) {
      var hoje = new Date(), iso = function (d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
      A.estado.caixa = { inicio: iso(new Date(hoje.getTime() - 7 * 86400000)), fim: iso(hoje), termo: '', itens: null, destino: {}, carregando: false, erro: null };
    }
    return A.estado.caixa;
  }

  function acharCodigo(it, lista) {
    var alvo = ((it.assunto || '') + '\n' + (it.texto || '')).toUpperCase();
    for (var i = 0; i < lista.length; i++) {
      var cod = (lista[i].requisicao.codigo || '').trim().toUpperCase();
      if (!cod) continue;
      if ((it.assunto || '').toUpperCase().indexOf(cod) >= 0) return { a: lista[i], onde: 'assunto' };
      if (alvo.indexOf(cod) >= 0) return { a: lista[i], onde: 'texto' };
    }
    return null;
  }

  function previa(it) {
    if (!it.texto) return '<span class="muted">' + esc(it.erro || 'sem texto') + '</span>';
    var c = A.extrair(it.texto, it.arquivo).campos || {};
    var val = function (k) { return c[k] && c[k].valor !== null ? String(c[k].valor) : null; };
    return [val('fornecedor') ? '<strong>' + esc(val('fornecedor')) + '</strong>' : null, val('preco') ? 'R$ ' + esc(val('preco')) + ' un.' : 'preço ?', val('prazo') ? esc(val('prazo')) + ' dias' : 'prazo ?'].filter(Boolean).join(' · ');
  }

  function jaImportado(it, lista) {
    return lista.some(function (a) { return a.gmail && (a.gmail.itens || []).indexOf(it.id) >= 0; });
  }

  function telaCaixa() {
    A.topo('Caixa de propostas', 'ProcureRisk › Principal', '');
    var c = caixa(), lista = DB.listarAnalises();
    var h = '<section class="panel"><div class="panel-head"><div><h2>Orçamentos que chegaram no Gmail</h2><p class="muted small">Uma caixa só para todas as requisições. O código no assunto ou no texto liga o e-mail à requisição; sem código, você escolhe para onde vai e ele entra marcado como "sem código válido".</p></div></div>' +
      '<div class="row" style="align-items:flex-end;gap:12px;flex-wrap:wrap">' +
      '<div class="field"><label for="cx-inicio">De</label><input class="input" type="date" id="cx-inicio" value="' + esc(c.inicio) + '"></div>' +
      '<div class="field"><label for="cx-fim">Até</label><input class="input" type="date" id="cx-fim" value="' + esc(c.fim) + '"></div>' +
      '<div class="field"><label for="cx-termo">Palavra-chave (opcional)</label><input class="input" id="cx-termo" placeholder="ex.: sensor" value="' + esc(c.termo) + '"></div>' +
      '<button class="btn btn-grad btn-sm" type="button" data-act="caixa-varrer"' + (c.carregando ? ' disabled' : '') + '>' + (c.carregando ? 'Procurando…' : 'Varredura Gmail') + '</button></div>';
    if (c.erro) h += A.banner('err', 'Gmail', esc(c.erro));
    if (c.itens) {
      if (!c.itens.length) h += '<p class="muted small">Nenhum e-mail com cara de orçamento nesse período.</p>';
      else {
        var ligados = 0;
        h += '<div class="table-wrap"><table class="table"><thead><tr><th>Recebido</th><th>De / assunto</th><th>O que o sistema leu</th><th>Requisição</th><th></th></tr></thead><tbody>';
        c.itens.forEach(function (it, i) {
          var m = acharCodigo(it, lista), ja = jaImportado(it, lista);
          var vinculada = lista.find(function (a) {
            return a.propostas.some(function (p) { return p.origemEmail && p.origemEmail.id === it.id; });
          });
          if (m) ligados++;
          var dest = c.destino[i] !== undefined ? c.destino[i] : (m ? m.a.id : '');
          var opcoes = '<option value="">Escolher…</option>' + lista.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === dest ? ' selected' : '') + '>' + esc(a.requisicao.codigo || a.id) + ' · ' + esc(a.requisicao.item || '') + '</option>'; }).join('');
          h += '<tr' + (ja ? ' class="muted"' : '') + '><td class="small">' + esc(new Date(it.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })) + '</td>' +
            '<td class="small">' + esc(it.remetente) + '<div class="muted">' + esc(it.assunto) + '</div></td>' +
            '<td class="small">' + previa(it) + '</td>' +
            '<td class="small">' + (m ? '<span class="chip chip-ok">' + esc(m.a.requisicao.codigo) + ' pelo ' + m.onde + '</span>' : '<span class="chip chip-info">Sem código válido</span>') +
            (ja ? '<div><span class="chip chip-excl">já importada</span></div>' : '<div style="margin-top:6px"><label class="sr-only" for="cx-dest-' + i + '">Requisição de destino</label><select class="select cx-dest" id="cx-dest-' + i + '" data-i="' + i + '">' + opcoes + '</select></div>') + '</td>' +
            '<td class="num">' + (vinculada ? '<a class="btn btn-line btn-sm" href="#/nexus/' + esc(vinculada.id) + '">Ver árvore</a>' : ja || !it.texto ? '' : '<button class="btn btn-line btn-sm" type="button" data-act="caixa-importar" data-i="' + i + '">Importar</button>') + '</td></tr>';
        });
        h += '</tbody></table></div><p class="muted small">' + c.itens.length + ' e-mail(s); ' + ligados + ' ligado(s) a uma requisição pelo código.</p>';
      }
    } else if (!lista.length) {
      h += A.banner('info', 'Crie uma requisição primeiro', 'As propostas da caixa precisam de uma requisição de destino. <a href="#/nova">Nova requisição</a>');
    }
    A.view.innerHTML = h + '</section>';
  }

  A.view.addEventListener('change', function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains('cx-dest')) caixa().destino[t.getAttribute('data-i')] = t.value;
    else if (t.id === 'cx-inicio' || t.id === 'cx-fim' || t.id === 'cx-termo') caixa()[t.id.slice(3)] = t.value;
  });

  A.acoes['caixa-varrer'] = function () {
    var c = caixa();
    c.inicio = document.getElementById('cx-inicio').value; c.fim = document.getElementById('cx-fim').value; c.termo = document.getElementById('cx-termo').value.trim();
    if (!c.inicio || !c.fim) return A.toast('Escolha as datas de início e fim.');
    varrer();
  };

  function varrer() {
    var c = caixa();
    c.carregando = true; c.erro = null; c.destino = {};
    if (location.hash.indexOf('#/caixa') === 0) A.rerender();
    desenharCaixaTopo();
    var fim = function () { c.carregando = false; if (location.hash.indexOf('#/caixa') === 0) A.rerender(); desenharCaixaTopo(); };
    fetch('/api/gmail/varrer?inicio=' + c.inicio + '&fim=' + c.fim + '&termo=' + encodeURIComponent(c.termo), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.erro) { c.erro = d.erro; c.itens = null; } else c.itens = d.propostas || []; fim(); })
      .catch(function () { c.erro = 'Sem resposta do servidor local.'; fim(); });
  }

  A.acoes['caixa-importar'] = function (b) {
    var c = caixa(), i = b.getAttribute('data-i'), it = c.itens[i], lista = DB.listarAnalises();
    var m = acharCodigo(it, lista);
    var dest = c.destino[i] !== undefined ? c.destino[i] : (m ? m.a.id : '');
    var a = dest && DB.obterAnalise(dest);
    if (!a) return A.toast('Escolha a requisição de destino.');
    var copia = Object.assign({}, it);
    var bate = m && m.a.id === a.id;
    copia.codigo = bate ? a.requisicao.codigo : null;
    copia.codigo_origem = bate ? m.onde : '';
    if (!A.importarDoGmail(a, copia)) return A.toast('Não entrou: já importada ou a requisição chegou a 20 propostas.');
    DB.salvarAnalise(a); A.rerender();
    A.toast('Proposta enviada para ' + (a.requisicao.codigo || 'a requisição') + (bate ? '.' : ' como "sem código válido".') + ' Revise lá.');
  };

  /* ================= ASSISTENTE ================= */
  /* A Cota é a IA local (Ollama): sempre consulta as fontes e pensa antes de responder. */
  var chat = { msgs: [], ocupado: false, modo: 'guiado', ia: null, rascunho: '' };

  var PERGUNTAS = ['Qual a melhor proposta de cada requisição?', 'O que está pendente?', 'Tem proposta repetida ou divergente?', 'Como o custo esperado é calculado?', 'Quem precisa aprovar?', 'O que faço com proposta sem código?'];

  /* Texto da IA → HTML seguro: escapa tudo e só então troca [S#] por selos e **x** por negrito. */
  function formatarIA(txt, fontes) {
    var mapa = {}; (fontes || []).forEach(function (f) { mapa[f.id] = f; });
    var blocos = esc(txt || '').trim().split(/\n{2,}/);
    return blocos.map(function (b) {
      b = b.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\[(S\d{1,2})\]/g, function (_, id) {
        var f = mapa[id];
        return '<sup class="cita" title="' + (f ? esc(f.rotulo) : id) + '">' + id.slice(1) + '</sup>';
      });
      var linhas = b.split('\n');
      if (linhas.length > 1 && linhas.every(function (l) { return /^\s*([-•*]|\d+[.)])\s/.test(l); }))
        return '<ul>' + linhas.map(function (l) { return '<li>' + l.replace(/^\s*([-•*]|\d+[.)])\s/, '') + '</li>'; }).join('') + '</ul>';
      return '<p>' + linhas.join('<br>') + '</p>';
    }).join('');
  }

  function chipsFontes(m) {
    if (m.ia) {
      var citadas = (m.fontes || []).filter(function (f) { return (m.citadas || []).indexOf(f.id) >= 0; });
      return citadas.map(function (f) { return '<span class="chip chip-info" title="' + esc(f.trecho || '') + '"><b>' + esc(f.id.slice(1)) + '</b> ' + esc(f.rotulo) + '</span>'; }).join('');
    }
    return (m.fontes || []).map(fonte).join('');
  }

  function corpoMsg(m) {
    var titulo = m.digitando ? (m.texto ? 'Respondendo…' : m.pensamento ? 'Pensando…' : 'Lendo as fontes…') : 'Como pensei' + (m.segundos ? ' · ' + String(m.segundos).replace('.', ',') + ' s' : '');
    var corpo = m.ia ? (m.texto ? formatarIA(m.texto, m.fontes) : '') : (m.corpo || '');
    if (m.digitando && !m.texto) corpo += '<span class="digitando" aria-label="Pensando"><span></span><span></span><span></span></span>';
    else if (m.digitando) corpo += '<span class="cursor-ia"></span>';
    return (m.pensamento ? '<details class="pensando"' + (m.digitando ? ' data-vivo open' : '') + '><summary>' + titulo + '</summary><pre>' + esc(m.pensamento) + '</pre></details>' : '') +
      corpo +
      (m.avisos && m.avisos.length ? '<div class="aviso-ia">' + m.avisos.map(esc).join('<br>') + '</div>' : '') +
      (m.erro ? '<div class="aviso-ia erro">' + esc(m.erro) + '</div>' : '') +
      (!m.digitando && (m.fontes || []).length ? '<div class="fontes">' + chipsFontes(m) + '</div>' : '') +
      (m.digitando && m.ia ? '<button class="btn btn-ghost btn-sm" type="button" data-act="chat-parar" style="margin-top:8px">Parar</button>' : '');
  }

  function htmlMsg(m, i) {
    if (m.eu) return '<div class="msg eu"><span class="quem avatar">' + document.getElementById('avatar').innerHTML + '</span><div class="corpo"><p>' + esc(m.texto) + '</p></div></div>';
    return '<div class="msg"><span class="quem"><img src="assets/img/cota.webp" alt=""></span><div class="corpo" id="msg-' + i + '">' + corpoMsg(m) + '</div></div>';
  }

  /* Atualiza só a mensagem que está chegando, sem redesenhar a tela (não perde o que se digita). */
  function atualizar(m) {
    var el = document.getElementById('msg-' + chat.msgs.indexOf(m));
    if (!el) return;
    var pre = el.querySelector('.pensando pre'), rolou = pre && pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
    el.innerHTML = corpoMsg(m);
    pre = el.querySelector('.pensando pre'); if (pre && (rolou || m.digitando)) pre.scrollTop = pre.scrollHeight;
    var c = document.getElementById('chat'); if (c) el.scrollIntoView({ block: 'end' });
  }

  /* Painel do agente: o que a Cota leu, corrigiu e deixou para o comprador resolver. */
  function painelAgente(ia) {
    var log = window.PRAgente ? PRAgente.log() : [];
    var soma = function (k) { return log.reduce(function (t, x) { return t + (x[k] || 0); }, 0); };
    var tempos = log.filter(function (x) { return x.segundos; }).map(function (x) { return x.segundos; });
    var medio = tempos.length ? (tempos.reduce(function (t, x) { return t + x; }, 0) / tempos.length).toFixed(1).replace('.', ',') + ' s' : '—';
    var fila = window.PRAgente ? PRAgente.fila() : 0;
    var estado = window.PR_DEMO ? '<span class="chip chip-info">Demonstração: leituras gravadas dos exemplos</span>'
      : !chat.ia ? '<span class="chip chip-info">Verificando a IA local…</span>'
      : ia ? '<span class="chip chip-ok">Ligada · ' + esc(chat.ia.modelo || '') + '</span>' : '<span class="chip chip-pend">Desligada: ' + esc(chat.ia.motivo || 'abra o Ollama') + '</span>';
    var h = '<section class="panel agente-topo"><div class="agente-quem"><img src="assets/img/cota.webp" alt=""><div><h2>Cota, agente de propostas</h2>' +
      '<p class="muted">Cada proposta que chega pelo Gmail, PDF ou texto colado é lida pela Cota: ela preenche preço, frete, prazo e quantidade e mostra o trecho do e-mail de onde tirou cada valor. O que não está escrito fica em branco para você pedir ao fornecedor. Quem calcula é o motor de regras.</p>' +
      '<div class="row" style="margin-top:8px">' + estado + (fila ? '<span class="chip chip-cota lendo"><i></i>' + fila + ' na fila</span>' : '') + '</div></div></div>' +
      '<div class="agente-kpis">' + [[log.length, 'propostas lidas'], [soma('preenchidos'), 'campos preenchidos'], [soma('mudancas'), 'correções sobre a leitura por regras'], [soma('pendencias'), 'dados que faltam no e-mail'], [medio, 'por proposta']].map(function (k) {
        return '<div><strong>' + k[0] + '</strong><span>' + k[1] + '</span></div>';
      }).join('') + '</div></section>';
    h += '<section class="panel"><div class="panel-head"><h2>Últimas leituras</h2>' + (log.length ? '' : '') + '</div>';
    if (!log.length) {
      h += '<div class="empty"><h3>A Cota ainda não leu nenhuma proposta</h3><p>Abra um exemplo: ela começa a ler sozinha assim que as propostas aparecem.</p><div class="row"><button class="btn btn-grad btn-sm" type="button" data-act="exemplo" data-ex="dificil">Ver a Cota ler e-mails difíceis</button><button class="btn btn-line btn-sm" type="button" data-act="exemplo" data-ex="prd">Exemplo do PRD</button></div></div>';
    } else {
      h += '<ul class="agente-feed">' + log.slice(0, 12).map(function (x) {
        var quando = new Date(x.hora).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
        var det = [x.preenchidos + ' campo(s)', x.mudancas ? x.mudancas + ' correção(ões)' : null, x.pendencias ? x.pendencias + ' faltando no e-mail' : 'nada faltando'].filter(Boolean).join(' · ');
        return '<li><span class="ponto' + (x.pendencias ? ' pend' : '') + '"></span><div><b>' + esc(x.fornecedor || 'Proposta') + '</b> · ' + esc(x.analise) + '<div class="muted small">' + esc(det) + (x.segundos ? ' · ' + String(x.segundos).replace('.', ',') + ' s' : '') + '</div></div>' +
          '<span class="muted small">' + esc(quando) + '</span>' + (x.analiseId ? '<a class="btn btn-line btn-sm" href="#/analise/' + esc(x.analiseId) + '/2">Revisar</a>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    return h + '</section>';
  }

  function telaAssistente() {
    var ia = chat.ia && chat.ia.disponivel;
    A.topo('Cota · agente', 'ProcureRisk › Inteligência', '');
    var h = painelAgente(ia);
    if (!ia) {
      if (chat.rascunho) h += '<section class="panel" id="nexus-pergunta"><h2>Pergunta para a Cota</h2><p>' + esc(chat.rascunho) + '</p><p class="muted">Para enviar a pergunta, conecte a IA local.</p><a href="#/nexus">Voltar à árvore</a></section>';
      A.view.innerHTML = h; return;
    }
    var boasVindas = { corpo: '<p>Quer entender algo? Pergunte: eu consulto só as fontes do projeto e as suas requisições, penso antes de responder e cito de onde tirei cada informação.</p>', fontes: [] };
    h += '<section class="panel"><h2 style="margin-bottom:12px">Perguntar à Cota</h2><div class="chat" id="chat">' + [boasVindas].concat(chat.msgs).map(function (m, i) { return htmlMsg(m, i - 1); }).join('') + '</div></section>';
    var modos = '<div class="modos-ia" role="radiogroup" aria-label="Como a Cota pensa">' +
      [['guiado', 'Pensar', 'Escreve o raciocínio em português e responde (~20 a 45 s)'], ['profundo', 'Pensar a fundo', 'Raciocínio longo do modelo, bem mais lento']].map(function (x) {
        return '<button type="button" role="radio" aria-checked="' + (chat.modo === x[0]) + '" class="chip chip-btn' + (chat.modo === x[0] ? ' ativo' : '') + '" data-act="chat-modo" data-modo="' + x[0] + '" title="' + x[2] + '">' + x[1] + '</button>';
      }).join('') + '</div>';
    h += '<section class="panel">' + modos + '<div class="sugestoes-chat">' + PERGUNTAS.map(function (p) { return '<button class="chip chip-btn" type="button" data-act="chat-sugestao">' + esc(p) + '</button>'; }).join('') + '</div>' +
      '<form class="entrada-chat" id="chat-form" style="margin-top:14px"><label class="sr-only" for="chat-q">Pergunta</label><textarea class="textarea" id="chat-q" maxlength="2000" placeholder="Pergunte algo… (Enter envia)" style="flex:1">' + esc(chat.rascunho || '') + '</textarea><button class="btn btn-grad" type="submit"' + (chat.ocupado || !ia ? ' disabled' : '') + '>Enviar</button></form>' +
      '<p class="muted small" style="margin-top:8px">' + (ia ? 'Roda neste computador. Os números vêm sempre do motor de regras.' : 'Verificando a IA local…') + '</p></section>';
    A.view.innerHTML = h;
    var c = document.getElementById('chat'); if (c && chat.msgs.length) c.lastElementChild.scrollIntoView({ block: 'nearest' });
  }

  /* Cabe no limite do servidor: manda as análises mais recentes primeiro. */
  function analisesParaIA() {
    var out = [], tam = 0;
    DB.listarAnalises().slice().reverse().some(function (a) {
      var n = JSON.stringify(a).length; if (tam + n > 240000) return true;
      out.push(a); tam += n; return false;
    });
    return out;
  }

  function historicoIA() {
    return chat.msgs.filter(function (m) { return m.eu || (m.ia && !m.digitando && m.texto); }).slice(-6)
      .map(function (m) { return { papel: m.eu ? 'user' : 'assistant', texto: m.texto }; });
  }

  function perguntarIA(q, resp) {
    var hist = historicoIA().slice(0, -1);
    chat.ctrl = new AbortController();
    var fim = function () {
      resp.digitando = false; chat.ocupado = false; chat.ctrl = null;
      if (location.hash.indexOf('#/assistente') === 0) A.rerender();
    };
    fetch('/api/ia/perguntar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: chat.ctrl.signal,
      body: JSON.stringify({ pergunta: q, modo: chat.modo, historico: hist, analises: analisesParaIA() }) })
      .then(function (r) {
        if (!r.ok || !r.body) return r.json().then(function (d) { resp.erro = d.erro || 'A IA não respondeu.'; });
        var leitor = r.body.getReader(), dec = new TextDecoder(), buf = '';
        var passo = function () {
          return leitor.read().then(function (x) {
            buf += dec.decode(x.value || new Uint8Array(), { stream: !x.done });
            var linhas = buf.split('\n'); buf = x.done ? '' : linhas.pop();
            linhas.forEach(function (l) { if (l.trim()) evento(resp, JSON.parse(l)); });
            atualizar(resp);
            if (!x.done) return passo();
          });
        };
        return passo();
      })
      .catch(function (e) { if (e.name !== 'AbortError') resp.erro = 'Sem resposta do servidor local.'; else resp.avisos = (resp.avisos || []).concat('Resposta interrompida.'); })
      .then(fim);
  }

  function evento(m, ev) {
    if (ev.tipo === 'fontes') { m.fontes = ev.fontes; m.pensamento = 'Consultei ' + ev.fontes.length + ' trecho(s): ' + ev.fontes.map(function (f) { return f.id + ' ' + f.rotulo; }).join('; ') + '\n\n'; }
    else if (ev.tipo === 'pensamento') m.pensamento += ev.texto;
    else if (ev.tipo === 'texto') m.texto = (m.texto || '') + ev.texto;
    else if (ev.tipo === 'ferramenta') { m.pensamento += '\n→ Usei a ferramenta ' + ev.nome + '.\n'; m.fontes = (m.fontes || []).concat(ev.fontes || []); m.texto = ''; }
    else if (ev.tipo === 'aviso') { if (!/longo|tempo/.test(ev.texto)) return; m.pensamento += '\n(' + ev.texto + ')\n'; }
    else if (ev.tipo === 'erro') m.erro = ev.texto;
    else if (ev.tipo === 'reinicio') { m.texto = ''; m.pensamento += '\n(' + ev.texto + ')\n'; }
    else if (ev.tipo === 'fim') {
      m.texto = ev.resposta; m.citadas = ev.citadas; m.avisos = ev.avisos; m.segundos = ev.segundos;
      if (ev.fontes) m.fontes = ev.fontes;
      m.pensamento = m.pensamento.trim();
    }
  }

  function perguntar(q) {
    q = (q || '').trim(); if (!q || chat.ocupado) return;
    if (!(chat.ia && chat.ia.disponivel)) return A.toast('A Cota está desligada: abra o Ollama.');
    chat.rascunho = '';
    chat.msgs.push({ eu: true, texto: q });
    var r = { ia: true, digitando: true, texto: '', pensamento: '', fontes: [] };
    chat.msgs.push(r); chat.ocupado = true; A.rerender();
    perguntarIA(q, r);
  }

  A.acoes['chat-sugestao'] = function (b) { perguntar(b.textContent); };
  A.acoes['chat-parar'] = function () { if (chat.ctrl) chat.ctrl.abort(); };
  A.acoes['chat-status'] = function () { chat.ia = null; A.rerender(); verificarIA(); };
  A.acoes['chat-modo'] = function (b) {
    var q = document.getElementById('chat-q'); chat.rascunho = q ? q.value : '';
    chat.modo = b.getAttribute('data-modo'); A.rerender();
  };
  A.view.addEventListener('submit', function (e) {
    if (e.target.id !== 'chat-form') return;
    e.preventDefault(); perguntar(document.getElementById('chat-q').value);
  });
  A.view.addEventListener('keydown', function (e) {
    if (e.target.id === 'chat-q' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); perguntar(e.target.value); }
  });

  /* Confere se o servidor e o Ollama estão de pé. */
  function verificarIA() {
    fetch('/api/ia/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      chat.ia = d;
    }).catch(function () {
      chat.ia = { disponivel: false, motivo: 'Sem resposta do servidor local.' };
    }).then(function () { if (location.hash.indexOf('#/assistente') === 0 && !chat.ocupado) A.rerender(); });
  }
  verificarIA();

  /* ================= BUSCA Ctrl+K ================= */
  var pal = document.getElementById('paleta'), palQ = document.getElementById('paleta-q'), palL = document.getElementById('paleta-lista'), palSel = 0;

  function itensPaleta() {
    var it = [
      { t: 'Início', s: 'tela', h: '#/inicio' }, { t: 'Caixa de propostas', s: 'tela', h: '#/caixa' }, { t: 'Requisições', s: 'tela', h: '#/requisicoes' },
      { t: 'Assistente IA', s: 'tela', h: '#/assistente' }, { t: 'Fornecedores', s: 'tela', h: '#/fornecedores' }, { t: 'Preços de referência', s: 'tela', h: '#/precos' },
      { t: 'Decisões', s: 'tela', h: '#/decisoes' }, { t: 'Ajuda', s: 'tela', h: '#/ajuda' },
      { t: 'Árvore documental', s: 'Nexus', h: '#/nexus' }, { t: 'Nova requisição', s: 'ação', h: '#/nova' }, { t: 'Abrir exemplo do PRD', s: 'ação', ex: 'prd' }, { t: 'Abrir exemplo com pendências', s: 'ação', ex: 'pendencia' }
    ];
    var vistos = {};
    DB.listarAnalises().forEach(function (a) {
      it.push({ t: (a.requisicao.codigo || a.id) + ' · ' + (a.requisicao.item || 'sem item'), s: 'requisição', h: '#/analise/' + a.id + '/' + (a.passo || 1) });
      a.propostas.forEach(function (p) {
        var k = (p.fornecedor || '').toLowerCase(); if (!k || vistos[k + a.id]) return; vistos[k + a.id] = 1;
        it.push({ t: p.fornecedor, s: 'fornecedor em ' + (a.requisicao.codigo || a.id), h: '#/analise/' + a.id + '/2' });
      });
    });
    return it;
  }

  function desenharPaleta() {
    var q = palQ.value.trim().toLowerCase();
    var lista = itensPaleta().filter(function (x) { return !q || (x.t + ' ' + x.s).toLowerCase().indexOf(q) >= 0; }).slice(0, 12);
    if (q) lista.push({ t: 'Perguntar à Cota: "' + palQ.value.trim() + '"', s: 'assistente', pergunta: palQ.value.trim() });
    palSel = Math.min(palSel, Math.max(lista.length - 1, 0));
    palL.innerHTML = lista.length ? lista.map(function (x, i) {
      return '<li><a href="' + esc(x.h || '#') + '" role="option" data-i="' + i + '"' + (i === palSel ? ' aria-selected="true"' : '') + '>' + esc(x.t) + '<small>' + esc(x.s) + '</small></a></li>';
    }).join('') : '<li class="vazio">Nada encontrado.</li>';
    palL._itens = lista;
  }

  function escolher(i) {
    var x = (palL._itens || [])[i]; if (!x) return;
    pal.close();
    if (x.ex) A.abrirExemplo(x.ex);
    else if (x.pergunta) { A.ir('#/assistente'); setTimeout(function () { perguntar(x.pergunta); }, 50); }
    else A.ir(x.h);
  }

  function abrirPaleta() { palQ.value = ''; palSel = 0; desenharPaleta(); pal.showModal(); palQ.focus(); }
  A.acoes.paleta = abrirPaleta;
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (pal.open) pal.close(); else abrirPaleta(); }
  });
  palQ.addEventListener('input', function () { palSel = 0; desenharPaleta(); });
  palQ.addEventListener('keydown', function (e) {
    var n = (palL._itens || []).length;
    if (e.key === 'ArrowDown') { e.preventDefault(); palSel = (palSel + 1) % Math.max(n, 1); desenharPaleta(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = (palSel - 1 + n) % Math.max(n, 1); desenharPaleta(); }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(palSel); }
  });
  palL.addEventListener('click', function (e) { var l = e.target.closest('a[data-i]'); if (l) { e.preventDefault(); escolher(Number(l.getAttribute('data-i'))); } });
  pal.addEventListener('click', function (e) { if (e.target === pal) pal.close(); });

  /* ---------- Caixa de entrada no topo (ícone ao lado da foto) ---------- */
  var cxBtn = document.getElementById('caixa-btn'), cxPop = document.getElementById('caixa-pop'), cxQtd = document.getElementById('caixa-qtd');
  var gmail = null; // null = verificando; {conectado:bool} ou {offline:true}

  function quando(iso) {
    var d = new Date(iso), seg = (Date.now() - d.getTime()) / 1000;
    if (isNaN(seg)) return '';
    if (seg < 3600) return Math.max(1, Math.round(seg / 60)) + ' min';
    if (seg < 86400) return Math.round(seg / 3600) + ' h';
    if (seg < 7 * 86400) return Math.round(seg / 86400) + ' d';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }
  function iniciais(t) {
    var nome = String(t || '?').replace(/<.*>/, '').replace(/["']/g, '').trim() || '?';
    var p = nome.split(/[\s@.]+/).filter(Boolean);
    return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
  }
  function nomeRemetente(t) { var n = String(t || '').replace(/<.*>/, '').replace(/["']/g, '').trim(); return n || String(t || 'Desconhecido'); }

  function desenharCaixaTopo() {
    if (!cxBtn) return;
    var c = caixa(), lista = DB.listarAnalises();
    var novos = (c.itens || []).filter(function (it) { return !jaImportado(it, lista); });
    cxQtd.hidden = !novos.length; cxQtd.textContent = novos.length > 99 ? '99+' : novos.length;
    cxBtn.setAttribute('aria-label', 'Caixa de entrada' + (novos.length ? ', ' + novos.length + ' nova(s)' : ''));
    if (cxPop.hidden) return;
    var st = gmail === null ? 'verificando…' : gmail.offline ? 'servidor offline' : gmail.conectado ? 'Gmail conectado' : 'Gmail desconectado';
    var h = '<header><div><strong>Caixa de entrada</strong><div class="muted small">' + st + ' · últimos 7 dias</div></div>' +
      (gmail && gmail.conectado ? '<button class="btn btn-ghost btn-sm" type="button" data-act="caixa-topo-atualizar"' + (c.carregando ? ' disabled' : '') + '>' + (c.carregando ? 'Buscando…' : 'Atualizar') + '</button>' : '') + '</header>';
    if (gmail && !gmail.conectado) h += '<div class="vazio">' + (gmail.offline ? 'Abra a plataforma pelo servidor local para ver o Gmail.' : 'Conecte o Gmail para receber as propostas aqui.<br><a href="#/ajuda">Como conectar</a>') + '</div>';
    else if (c.erro) h += '<div class="vazio">' + esc(c.erro) + '</div>';
    else if (!c.itens) h += '<div class="vazio">' + (c.carregando ? 'Buscando e-mails…' : 'Nada carregado ainda.') + '</div>';
    else if (!c.itens.length) h += '<div class="vazio">Nenhuma proposta nos últimos dias.</div>';
    else {
      h += '<ul>' + c.itens.slice(0, 8).map(function (it) {
        var nova = !jaImportado(it, lista);
        return '<li class="' + (nova ? 'nova' : '') + '"><a href="#/caixa"><span class="ini">' + esc(iniciais(it.remetente)) + '</span><span style="min-width:0"><div class="de">' + esc(nomeRemetente(it.remetente)) + '</div><div class="as">' + esc(it.assunto || '(sem assunto)') + '</div></span><span class="qd">' + esc(quando(it.data)) + '</span></a></li>';
      }).join('') + '</ul>';
    }
    h += '<footer><span class="muted small">' + (c.itens ? novos.length + ' nova(s)' : '') + '</span><a class="btn btn-line btn-sm" href="#/caixa">Abrir caixa completa</a></footer>';
    cxPop.innerHTML = h;
  }

  function abrirCaixa(abrir) {
    if (!cxBtn) return;
    cxPop.hidden = !abrir; cxBtn.setAttribute('aria-expanded', String(abrir));
    if (abrir) {
      var mc = document.getElementById('menu-conta'), av = document.getElementById('avatar');
      if (mc && !mc.hidden) { mc.hidden = true; if (av) av.setAttribute('aria-expanded', 'false'); }
      var c = caixa(); if (gmail && gmail.conectado && !c.itens && !c.carregando && !c.erro) varrer(); desenharCaixaTopo(); }
  }
  if (cxBtn) {
    cxBtn.addEventListener('click', function () { abrirCaixa(cxPop.hidden); });
    var av = document.getElementById('avatar'); if (av) av.addEventListener('click', function () { abrirCaixa(false); });
    cxPop.addEventListener('click', function (e) { if (e.target.closest('a[href]')) abrirCaixa(false); });
    document.addEventListener('click', function (e) { if (!cxPop.hidden && e.target.isConnected && !e.target.closest('.caixa-top')) abrirCaixa(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !cxPop.hidden) { abrirCaixa(false); cxBtn.focus(); } });
  }
  A.acoes['caixa-topo-atualizar'] = function () { varrer(); };
  window.addEventListener('hashchange', desenharCaixaTopo);

  fetch('/api/gmail/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    gmail = { conectado: !!d.conectado };
    if (gmail.conectado) varrer(); else desenharCaixaTopo();
  }).catch(function () { gmail = { offline: true }; desenharCaixaTopo(); });

  A.telas.inicio = telaInicio;
  A.telas.caixa = telaCaixa;
  A.perguntarNexus = function (codigo, fornecedor) {
    chat.rascunho = 'Quais evidências e riscos justificam a situação de ' + (fornecedor || 'fornecedor sem nome') + ' na requisição ' + (codigo || 'sem código') + '?';
    A.ir('#/assistente');
  };
  A.telas.assistente = telaAssistente;
})();
