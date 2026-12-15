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
    A.topo('Início', 'ProcureRisk › Central de comando', '');
    var v = visaoGeral(), sug = sugestoes(v);
    var fala = !v.lista.length
      ? 'Ainda não há requisições. Que tal abrir um <b>exemplo</b> para ver o fluxo completo?'
      : sug.length
        ? 'Encontrei <b>' + sug.length + ' coisa(s)</b> pedindo atenção. A mais urgente: ' + esc(sug[0].t) + '.'
        : 'Tudo em ordem: nenhuma pendência nas <b>' + v.lista.length + '</b> requisição(ões).';

    var h = '<section class="inicio-hero"><div><p class="ola">' + saudacao() + (A.usuario ? ', ' + esc(A.usuario.nome.split(' ')[0]) : '') + ' · Cotação Certa</p>' +
      '<h2>Compre melhor com regras claras e uma IA que mostra as fontes.</h2>' +
      '<p>Receba as propostas pelo Gmail, deixe o sistema ler e comparar, veja o risco de cada fornecedor e saiba quem precisa aprovar. A IA explica; quem calcula é o motor de regras.</p>' +
      '<div class="row"><a class="btn btn-grad" href="#/nova">Nova requisição</a><a class="btn btn-line" href="#/caixa">Abrir caixa de propostas</a><a class="btn btn-ghost" href="#/assistente">Perguntar à Cota →</a></div></div>' +
      '<div class="mascote-box"><img src="assets/img/mascote.svg" alt="Cota, a assistente"><div class="balao">' + fala + '</div></div></section>';

    var cards = [
      { c: 't-amber' + (v.revisar ? ' quente' : ''), ic: SVG.revisar, n: v.revisar, t: 'Propostas para revisar', d: 'Campos lidos pelo extrator esperando sua confirmação.', h: '#/requisicoes' },
      { c: 't-rose' + (v.alertas ? ' quente' : ''), ic: SVG.alerta, n: v.alertas + v.atribuir, t: 'Alertas', d: 'Repetidas, divergentes ou sem código confirmado.', h: sug.length ? sug[0].h : '#/requisicoes' },
      { c: 't-violet', ic: SVG.aprovar, n: v.aprovar, t: 'Aguardando aprovação', d: 'Recomendação calculada e alçada definida.', h: '#/requisicoes' },
      { c: 't-cyan', ic: SVG.caixa, n: (A.estado.caixa && A.estado.caixa.itens) ? A.estado.caixa.itens.length : '—', t: 'Caixa do Gmail', d: 'E-mails de orçamento encontrados na última varredura.', h: '#/caixa' }
    ];
    h += '<div class="acoes-grid">' + cards.map(function (k) {
      return '<a class="acao ' + k.c + '" href="' + k.h + '"><span class="seta">' + SVG.seta + '</span><span class="ic">' + k.ic + '</span><strong class="n">' + k.n + '</strong><div><h3>' + k.t + '</h3><p>' + k.d + '</p></div></a>';
    }).join('') + '</div>';

    var etapas = [['Pedido', SVG.pedido, 'requisição'], ['Propostas', SVG.propostas, 'leitura e revisão'], ['Comparação', SVG.comparar, 'custo direto'], ['Risco', SVG.risco, 'custo esperado'], ['Aprovação', SVG.aprovar, 'alçada e registro']];
    var maior = v.porPasso.indexOf(Math.max.apply(null, v.porPasso));
    h += '<section class="panel"><div class="panel-head"><div><h2>Fluxo das compras</h2><p class="muted small">Quantas requisições estão em cada etapa.</p></div></div><div class="fluxo">' +
      etapas.map(function (e, i) {
        return '<a href="#/requisicoes"><span class="no' + (v.lista.length && i === maior ? ' ativo' : '') + '">' + e[1] + '</span><strong>' + e[0] + ' · ' + v.porPasso[i] + '</strong><span>' + e[2] + '</span></a>';
      }).join('') + '</div></section>';

    h += '<div class="dupla"><section class="panel"><div class="panel-head"><div><h2>Requisições recentes</h2></div><a class="btn btn-ghost btn-sm" href="#/requisicoes">Ver todas</a></div>';
    if (!v.lista.length) {
      h += '<div class="empty"><h3>Nenhuma requisição ainda</h3><p>Abra um exemplo com dados fictícios para ver tudo funcionando.</p><div class="row"><button class="btn btn-grad btn-sm" type="button" data-act="exemplo" data-ex="prd">Exemplo do PRD</button><button class="btn btn-line btn-sm" type="button" data-act="exemplo" data-ex="pendencia">Exemplo com pendências</button></div></div>';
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
    h += '</section><section class="panel"><div class="panel-head"><div><h2>A Cota sugere</h2><p class="muted small">Próximos passos, em ordem de urgência.</p></div></div>';
    h += sug.length ? sug.slice(0, 5).map(function (s) {
      return '<div class="sug ' + s.n + '"><span class="dot"></span><div><strong>' + esc(s.t) + '</strong><p>' + esc(s.d) + '</p><a href="' + s.h + '">Resolver →</a></div></div>';
    }).join('') : '<p class="muted">Nada pendente. ' + (v.lista.length ? 'Bom trabalho!' : 'Comece por um exemplo.') + '</p>';
    h += '</section></div>';

    h += '<div class="grid-3">' +
      '<a class="quick" href="#/fornecedores"><img src="assets/img/icone-decisao.png" alt=""><div><h3>Fornecedores</h3><p>Situação cadastral de um CNPJ em base pública real.</p></div></a>' +
      '<a class="quick" href="#/precos"><img src="assets/img/icone-risco.png" alt=""><div><h3>Preços de referência</h3><p>Compare com preços pagos em compras públicas.</p></div></a>' +
      '<a class="quick" href="#/decisoes"><img src="assets/img/icone-transparencia.png" alt=""><div><h3>Decisões</h3><p>Registro auditável das compras e do projeto.</p></div></a></div>';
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
      '<button class="btn btn-grad btn-sm" type="button" data-act="caixa-varrer"' + (c.carregando ? ' disabled' : '') + '>' + (c.carregando ? 'Procurando…' : 'Varrer Gmail') + '</button></div>';
    if (c.erro) h += A.banner('err', 'Gmail', esc(c.erro));
    if (c.itens) {
      if (!c.itens.length) h += '<p class="muted small">Nenhum e-mail com cara de orçamento nesse período.</p>';
      else {
        var ligados = 0;
        h += '<div class="table-wrap"><table class="table"><thead><tr><th>Recebido</th><th>De / assunto</th><th>O que o sistema leu</th><th>Requisição</th><th></th></tr></thead><tbody>';
        c.itens.forEach(function (it, i) {
          var m = acharCodigo(it, lista), ja = jaImportado(it, lista);
          if (m) ligados++;
          var dest = c.destino[i] !== undefined ? c.destino[i] : (m ? m.a.id : '');
          var opcoes = '<option value="">Escolher…</option>' + lista.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === dest ? ' selected' : '') + '>' + esc(a.requisicao.codigo || a.id) + ' · ' + esc(a.requisicao.item || '') + '</option>'; }).join('');
          h += '<tr' + (ja ? ' class="muted"' : '') + '><td class="small">' + esc(new Date(it.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })) + '</td>' +
            '<td class="small">' + esc(it.remetente) + '<div class="muted">' + esc(it.assunto) + '</div></td>' +
            '<td class="small">' + previa(it) + '</td>' +
            '<td class="small">' + (m ? '<span class="chip chip-ok">' + esc(m.a.requisicao.codigo) + ' pelo ' + m.onde + '</span>' : '<span class="chip chip-info">Sem código válido</span>') +
            (ja ? '<div><span class="chip chip-excl">já importada</span></div>' : '<div style="margin-top:6px"><label class="sr-only" for="cx-dest-' + i + '">Requisição de destino</label><select class="select cx-dest" id="cx-dest-' + i + '" data-i="' + i + '">' + opcoes + '</select></div>') + '</td>' +
            '<td class="num">' + (ja || !it.texto ? '' : '<button class="btn btn-line btn-sm" type="button" data-act="caixa-importar" data-i="' + i + '">Importar</button>') + '</td></tr>';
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
    c.carregando = true; c.erro = null; c.destino = {}; A.rerender();
    fetch('/api/gmail/varrer?inicio=' + c.inicio + '&fim=' + c.fim + '&termo=' + encodeURIComponent(c.termo), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { c.carregando = false; if (d.erro) { c.erro = d.erro; c.itens = null; } else c.itens = d.propostas || []; A.rerender(); })
      .catch(function () { c.carregando = false; c.erro = 'Sem resposta do servidor local. Abra a plataforma com "python servidor.py" para usar o Gmail.'; A.rerender(); });
  };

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
  var chat = { msgs: [], ocupado: false, modo: 'regras', ia: null, rascunho: '' };

  var PERGUNTAS = ['Qual a melhor proposta de cada requisição?', 'O que está pendente?', 'Tem proposta repetida ou divergente?', 'Como o custo esperado é calculado?', 'Quem precisa aprovar?', 'O que faço com proposta sem código?'];

  function fonte(txt) { return '<span class="chip chip-info">' + esc(txt) + '</span>'; }

  /* Respostas em modo regras: lê as análises e o motor; nada é inventado. */
  function responderRegras(q) {
    var t = q.toLowerCase(), v = visaoGeral(), passos = [], corpo, fontes = [];
    passos.push('Pergunta: "' + q + '"');
    passos.push('Li ' + v.lista.length + ' requisição(ões) salvas neste navegador.');
    if (/pend|falta|incomplet/.test(t)) {
      passos.push('Rodei o motor de regras (v' + R.VERSAO_REGRAS + ') e filtrei as propostas com situação "pendente".');
      var linhas = [];
      v.itens.forEach(function (x) { x.res.pendentes.forEach(function (p) { linhas.push('<b>' + esc(x.a.requisicao.codigo || x.a.id) + '</b> · ' + esc(p.fornecedor) + ': ' + esc(p.motivos.join(' ')) ); }); if (x.naoRev.length) linhas.push('<b>' + esc(x.a.requisicao.codigo || x.a.id) + '</b> · ' + x.naoRev.length + ' proposta(s) ainda não revisada(s).'); });
      corpo = linhas.length ? '<p>Encontrei isto pendente:</p><p>' + linhas.join('<br>') + '</p>' : '<p>Nenhuma pendência nas requisições salvas.</p>';
      fontes = ['Motor de regras · RN02/RN03', 'docs/prd.md'];
    } else if (/repet|diverg|conflit|alerta|duplic/.test(t)) {
      passos.push('Rodei a verificação de alertas: mesma empresa (CNPJ, e-mail ou nome) com valores iguais ou diferentes.');
      var al = [];
      v.itens.forEach(function (x) { x.alertas.forEach(function (a) { al.push('<b>' + esc(x.a.requisicao.codigo || x.a.id) + '</b> · ' + esc(a.mensagem)); }); });
      corpo = al.length ? '<p>' + al.join('<br>') + '</p>' : '<p>Nenhuma proposta repetida ou divergente.</p>';
      fontes = ['alertas.js', 'docs/ofertas.md'];
    } else if (/custo esperado|f[oó]rmula|calcul|como .*funciona/.test(t)) {
      passos.push('Consultei as regras de cálculo documentadas no PRD.');
      corpo = '<p><b>Custo direto:</b> D = P × Q + F (preço unitário vezes quantidade, mais o frete).</p><p><b>Custo esperado:</b> E = D + p × L, em que <i>p</i> é a probabilidade de problema com o fornecedor e <i>L</i> o prejuízo se acontecer.</p><p>Um valor que falta nunca vira zero: a proposta fica pendente até você completar. A IA só lê e explica; quem calcula é o motor de regras.</p>';
      fontes = ['docs/prd.md · RN01, RN05', 'D01 · D04'];
    } else if (/aprov|al[cç]ada/.test(t)) {
      passos.push('Para cada requisição com recomendação, consultei a tabela de alçadas pelo custo direto.');
      var ap = v.itens.filter(function (x) { return x.res.alcada; }).map(function (x) { return '<b>' + esc(x.a.requisicao.codigo || x.a.id) + '</b> · ' + R.formatarBRL(x.res.recomendacao.D) + ' → ' + esc(x.res.alcada.papel) + ' (' + esc(x.res.alcada.faixa) + ')'; });
      corpo = ap.length ? '<p>' + ap.join('<br>') + '</p>' : '<p>Nenhuma requisição tem recomendação ainda, então não há alçada definida.</p>';
      fontes = ['Motor de regras · alçada', 'docs/prd.md'];
    } else if (/c[oó]digo|gmail|e-?mail/.test(t)) {
      passos.push('Consultei a regra de atribuição de propostas recebidas pelo Gmail.');
      corpo = '<p>1. Com o código no assunto ou no texto, a proposta entra direto na requisição.</p><p>2. Sem código, o sistema procura na conversa o pedido de cotação que você enviou e pede para você <b>confirmar</b>.</p><p>3. Se não achar, ela entra marcada como <b>"sem código válido"</b>, com a data e a empresa, e participa da comparação.</p>';
      fontes = ['docs/gmail.md', 'cotacao/gmail.py'];
    } else if (/melhor|recomend|ganh|venc|barat/.test(t)) {
      passos.push('Rodei o motor de regras em cada requisição e peguei o 1º lugar do ranking (econômico quando há riscos, senão custo direto).');
      var rec = v.itens.map(function (x) {
        var r = x.res.recomendacao;
        return '<b>' + esc(x.a.requisicao.codigo || x.a.id) + '</b> · ' + (r ? esc(r.fornecedor) + ', ' + R.formatarBRL(r.D) + ' de custo direto' + (r.E !== undefined && r.E !== null ? ', ' + R.formatarBRL(r.E) + ' esperado' : '') + (x.res.provisoria ? ' <i>(provisória: há pendências)</i>' : '') : 'sem recomendação ainda');
      });
      corpo = rec.length ? '<p>' + rec.join('<br>') + '</p>' : '<p>Ainda não há requisições. Abra um exemplo na tela Início.</p>';
      fontes = ['Motor de regras v' + R.VERSAO_REGRAS, 'RN05 · ranking'];
    } else {
      passos.push('Não reconheci o assunto entre os que sei responder sem a IA local.');
      corpo = '<p>No modo regras eu respondo sobre: melhor proposta, pendências, alertas, custo esperado, alçada e propostas sem código. Com a IA local ligada, vou poder responder qualquer pergunta usando só as fontes do projeto.</p>';
      fontes = ['Ajuda'];
    }
    passos.push('Os valores vêm do motor de regras; eu só organizei o texto.');
    return { corpo: corpo, pensamento: passos.join('\n'), fontes: fontes };
  }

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
    var titulo = m.digitando ? (m.pensamento ? 'Pensando…' : 'Lendo as fontes…') : 'Como pensei' + (m.segundos ? ' · ' + String(m.segundos).replace('.', ',') + ' s' : '');
    var corpo = m.ia ? (m.texto ? formatarIA(m.texto, m.fontes) : '') : (m.corpo || '');
    if (m.digitando && !m.texto) corpo += '<span class="digitando" aria-label="Pensando"><span></span><span></span><span></span></span>';
    else if (m.digitando) corpo += '<span class="cursor-ia"></span>';
    return corpo +
      (m.pensamento ? '<details class="pensando"' + (m.digitando || m.abrir ? ' open' : '') + '><summary>' + titulo + '</summary><pre>' + esc(m.pensamento) + '</pre></details>' : '') +
      (m.avisos && m.avisos.length ? '<div class="aviso-ia">' + m.avisos.map(esc).join('<br>') + '</div>' : '') +
      (m.erro ? '<div class="aviso-ia erro">' + esc(m.erro) + '</div>' : '') +
      (!m.digitando && (m.fontes || []).length ? '<div class="fontes">' + chipsFontes(m) + '</div>' : '') +
      (m.digitando && m.ia ? '<button class="btn btn-ghost btn-sm" type="button" data-act="chat-parar" style="margin-top:8px">Parar</button>' : '');
  }

  function htmlMsg(m, i) {
    if (m.eu) return '<div class="msg eu"><span class="quem avatar" style="border-radius:12px">' + esc(document.getElementById('avatar').textContent) + '</span><div class="corpo"><p>' + esc(m.texto) + '</p></div></div>';
    return '<div class="msg"><span class="quem"><img src="assets/img/mascote.svg" alt=""></span><div class="corpo" id="msg-' + i + '">' + corpoMsg(m) + '</div></div>';
  }

  /* Atualiza só a mensagem que está chegando, sem redesenhar a tela (não perde o que se digita). */
  function atualizar(m) {
    var el = document.getElementById('msg-' + chat.msgs.indexOf(m));
    if (!el) return;
    var pre = el.querySelector('.pensando pre'), rolou = pre && pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
    var aberto = el.querySelector('.pensando'); if (aberto && !aberto.open && !m.digitando) m.abrir = false;
    el.innerHTML = corpoMsg(m);
    pre = el.querySelector('.pensando pre'); if (pre && (rolou || m.digitando)) pre.scrollTop = pre.scrollHeight;
    var c = document.getElementById('chat'); if (c) el.scrollIntoView({ block: 'end' });
  }

  function telaAssistente() {
    var ia = chat.ia && chat.ia.disponivel;
    var chip = chat.modo === 'regras' ? '<span class="chip chip-pend">Modo regras</span>' : '<span class="chip chip-ok">IA local · ' + esc(chat.ia.modelo || '') + '</span>';
    A.topo('Assistente IA', 'ProcureRisk › Inteligência', chip);
    var boasVindas = { corpo: '<p>Oi! Eu sou a <b>Cota</b>. Respondo sobre as suas requisições e sobre as regras do ProcureRisk, sempre citando de onde tirei a informação.</p><p>Os números vêm do motor de regras, nunca de mim.</p>', fontes: [] };
    var h = '<section class="panel"><div class="chat" id="chat">' + [boasVindas].concat(chat.msgs).map(function (m, i) { return htmlMsg(m, i - 1); }).join('') + '</div></section>';
    var modos = ia ? '<div class="modos-ia" role="radiogroup" aria-label="Modo de resposta">' +
      [['direto', 'Rápido', 'Responde citando as fontes (~15 s)'], ['guiado', 'Passo a passo', 'Escreve um raciocínio curto antes de responder (~20 a 45 s)'], ['profundo', 'Pensar a fundo', 'Raciocínio completo do modelo, bem mais lento'], ['regras', 'Só regras', 'Respostas prontas do motor, instantâneas']].map(function (x) {
        return '<button type="button" role="radio" aria-checked="' + (chat.modo === x[0]) + '" class="chip chip-btn' + (chat.modo === x[0] ? ' ativo' : '') + '" data-act="chat-modo" data-modo="' + x[0] + '" title="' + x[2] + '">' + x[1] + '</button>';
      }).join('') + '</div>' : '';
    h += '<section class="panel">' + modos + '<div class="sugestoes-chat">' + PERGUNTAS.map(function (p) { return '<button class="chip chip-btn" type="button" data-act="chat-sugestao">' + esc(p) + '</button>'; }).join('') + '</div>' +
      '<form class="entrada-chat" id="chat-form" style="margin-top:14px"><label class="sr-only" for="chat-q">Pergunta</label><textarea class="textarea" id="chat-q" maxlength="2000" placeholder="Pergunte algo… (Enter envia)" style="flex:1">' + esc(chat.rascunho || '') + '</textarea><button class="btn btn-grad" type="submit"' + (chat.ocupado ? ' disabled' : '') + '>Enviar</button></form>' +
      '<p class="muted small" style="margin-top:8px">' + (chat.modo === 'regras'
        ? (ia ? 'Modo regras: respostas prontas a partir do motor e da documentação.' : 'Modo regras: respostas montadas a partir do motor e da documentação.' + (chat.ia && chat.ia.motivo ? ' IA local indisponível: ' + esc(chat.ia.motivo) : ''))
        : 'IA local rodando neste computador: lê só as fontes do projeto e as suas requisições, e cita cada uma. Nada sai daqui.') + '</p></section>';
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
    chat.rascunho = '';
    chat.msgs.push({ eu: true, texto: q });
    if (chat.modo !== 'regras') {
      var r = { ia: true, digitando: true, texto: '', pensamento: '', fontes: [] };
      chat.msgs.push(r); chat.ocupado = true; A.rerender();
      return perguntarIA(q, r);
    }
    var resp = { digitando: true, pensamento: 'Lendo as requisições e as regras…' };
    chat.msgs.push(resp); chat.ocupado = true; A.rerender();
    setTimeout(function () {  // dá tempo de ver o "pensando"
      var r = responderRegras(q);
      resp.digitando = false; resp.corpo = r.corpo; resp.pensamento = r.pensamento; resp.fontes = r.fontes;
      chat.ocupado = false;
      if (location.hash.indexOf('#/assistente') === 0) A.rerender();
    }, 700);
  }

  A.acoes['chat-sugestao'] = function (b) { perguntar(b.textContent); };
  A.acoes['chat-parar'] = function () { if (chat.ctrl) chat.ctrl.abort(); };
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

  /* Liga a IA local se o servidor e o Ollama estiverem de pé. */
  fetch('/api/ia/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    chat.ia = d;
    if (d.disponivel && chat.modo === 'regras' && !chat.msgs.length) chat.modo = 'direto';
    if (location.hash.indexOf('#/assistente') === 0 && !chat.ocupado) A.rerender();
  }).catch(function () { chat.ia = { disponivel: false }; });

  /* ================= BUSCA Ctrl+K ================= */
  var pal = document.getElementById('paleta'), palQ = document.getElementById('paleta-q'), palL = document.getElementById('paleta-lista'), palSel = 0;

  function itensPaleta() {
    var it = [
      { t: 'Início', s: 'tela', h: '#/inicio' }, { t: 'Caixa de propostas', s: 'tela', h: '#/caixa' }, { t: 'Requisições', s: 'tela', h: '#/requisicoes' },
      { t: 'Assistente IA', s: 'tela', h: '#/assistente' }, { t: 'Fornecedores', s: 'tela', h: '#/fornecedores' }, { t: 'Preços de referência', s: 'tela', h: '#/precos' },
      { t: 'Decisões', s: 'tela', h: '#/decisoes' }, { t: 'Ajuda', s: 'tela', h: '#/ajuda' },
      { t: 'Nova requisição', s: 'ação', h: '#/nova' }, { t: 'Abrir exemplo do PRD', s: 'ação', ex: 'prd' }, { t: 'Abrir exemplo com pendências', s: 'ação', ex: 'pendencia' }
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

  /* ---------- Situação do Gmail no topo ---------- */
  fetch('/api/gmail/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    var p = document.getElementById('pill-gmail');
    if (p) p.innerHTML = '<span class="dot-status' + (d.conectado ? ' on' : '') + '"></span>Gmail ' + (d.conectado ? 'conectado' : 'desconectado');
  }).catch(function () {
    var p = document.getElementById('pill-gmail'); if (p) p.innerHTML = '<span class="dot-status"></span>Gmail offline';
  });

  A.telas.inicio = telaInicio;
  A.telas.caixa = telaCaixa;
  A.telas.assistente = telaAssistente;
})();
