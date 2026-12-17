/* ProcureRisk — plataforma (interface). Depende de regras.js, extrator.js, dados.js e fontes.js. */
(function () {
  'use strict';

  var R = window.PRRegras, X = window.PRExtrator, DB = window.PRDados, F = window.PRFontes;
  var view = document.getElementById('view');
  var tituloEl = document.getElementById('titulo');
  var crumbEl = document.getElementById('crumb');
  var acoesEl = document.getElementById('acoes');

  var estado = { analise: null, modoRelatorio: 'completo', precos: {}, cnpj: null, precoConsulta: null, filtroDecisoes: 'todas' };

  /* ---------- Utilidades ---------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function brlNum(n) { return n === null || n === undefined ? '—' : BRL.format(n); }
  function dataBR(iso) { if (!iso) return '—'; var d = String(iso).slice(0, 10).split('-'); return d.length === 3 ? d[2] + '/' + d[1] + '/' + d[0] : iso; }
  function centavosParaNum(c) { return c === null || c === undefined ? null : Number(c) / 100; }

  var toastT;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  var IC = {
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>'
  };
  function banner(tipo, titulo, texto) {
    var ic = tipo === 'err' ? IC.x : tipo === 'ok' ? IC.ok : tipo === 'warn' ? IC.alert : IC.info;
    return '<div class="banner banner-' + tipo + '" role="' + (tipo === 'err' ? 'alert' : 'status') + '">' + ic + '<div><strong>' + esc(titulo) + '</strong>' + (texto ? '<span>' + texto + '</span>' : '') + '</div></div>';
  }
  function chipSituacao(s) {
    return { valida: '<span class="chip chip-ok">Válida</span>', pendente: '<span class="chip chip-pend">Pendente</span>', eliminada: '<span class="chip chip-elim">Eliminada</span>', excluida: '<span class="chip chip-excl">Excluída</span>' }[s] || '';
  }

  /* ---------- Rotas ---------- */
  function rota() {
    var h = (location.hash || '#/inicio').slice(2).split('/');
    return { nome: h[0] || 'inicio', id: h[1], passo: Number(h[2]) || 1 };
  }
  function ir(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  function render() {
    var r = rota();
    var ativo = document.activeElement && document.activeElement.id;
    var y = window.scrollY;
    document.querySelectorAll('.tab').forEach(function (t) {
      var alvo = t.getAttribute('data-tab');
      var on = alvo === r.nome || (alvo === 'requisicoes' && (r.nome === 'analise' || r.nome === 'analises')) || (alvo === 'inicio' && r.nome === 'painel');
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    document.body.classList.toggle('pagina-solo', r.nome === 'caixa');   // a caixa abre como página própria, sem o menu
    acoesEl.innerHTML = '';
    if (r.nome === 'nova') {
      var a = DB.novaAnalise(); DB.salvarAnalise(a);
      location.replace('#/analise/' + a.id + '/1'); return;
    }
    var extra = window.PRApp.telas;
    var fn = { painel: extra.inicio || telaPainel, inicio: extra.inicio || telaPainel, requisicoes: telaPainel, analises: telaPainel, analise: telaAnalise, fornecedores: telaFornecedores, precos: telaPrecos, decisoes: telaDecisoes, ajuda: telaAjuda }[r.nome] || extra[r.nome] || extra.inicio || telaPainel;
    fn(r);
    atualizarContadores();
    if (ativo) { var el = document.getElementById(ativo); if (el) { el.focus({ preventScroll: true }); } }
    window.scrollTo(0, estado.manterScroll ? y : 0);
    estado.manterScroll = false;
  }
  function rerender() { estado.manterScroll = true; render(); }

  function topo(titulo, crumb, acoes) {
    tituloEl.textContent = titulo; crumbEl.textContent = crumb || 'ProcureRisk';
    acoesEl.innerHTML = acoes || '';
    document.title = titulo + ' – ProcureRisk';
  }

  function atualizarContadores() {
    marcarModo();
    var n = DB.listarAnalises().length;
    var b = document.querySelector('[data-badge="analises"]'); if (b) b.textContent = n;
    var d = DB.listarDecisoes().length;
    var c = document.querySelector('[data-badge="decisoes"]'); if (c) c.textContent = d;
  }

  /* ================= PAINEL ================= */
  function resumoAnalise(a) {
    var res = R.analisar(a);
    var st = a.status === 'concluida' ? 'Concluída' : res.semRecomendacao ? (a.propostas.length ? 'Sem recomendação' : 'Em preparação') : res.provisoria ? 'Provisória' : 'Em análise';
    return { res: res, status: st };
  }

  function telaPainel() {
    topo('Requisições', 'ProcureRisk › Principal', '<a class="btn btn-grad btn-sm" href="#/nova">Nova requisição</a>');
    var lista = DB.listarAnalises();
    var resumos = lista.map(function (a) { return Object.assign({ a: a }, resumoAnalise(a)); });
    var concl = resumos.filter(function (x) { return x.status === 'Concluída'; }).length;
    var pend = resumos.filter(function (x) { return x.res.pendentes.length; }).length;
    var decs = DB.listarDecisoes().length;

    var html = bannerModo();

    html += '<div class="grid-4"><div class="kpi accent"><p>Análises</p><strong>' + lista.length + '</strong></div><div class="kpi"><p>Concluídas</p><strong>' + concl + '</strong></div>' +
      '<div class="kpi"><p>Com pendências</p><strong>' + pend + '</strong></div><div class="kpi"><p>Decisões registradas</p><strong>' + decs + '</strong></div></div>';

    html += '<section class="panel"><div class="panel-head"><div><h2>Análises</h2><p class="muted small">Salvas neste navegador.</p></div></div>';
    if (!lista.length) {
      html += '<div class="empty"><img src="assets/img/icone-proposito.png" alt=""><h3>Nenhuma análise ainda</h3><p>Crie uma análise nova ou abra um dos exemplos para ver o fluxo completo com dados fictícios.</p><div class="row"><a class="btn btn-grad btn-sm" href="#/nova">Nova análise</a><button class="btn btn-line btn-sm" type="button" data-act="exemplo" data-ex="prd">Abrir exemplo</button></div></div>';
    } else {
      html += '<div class="table-wrap"><table class="table"><thead><tr><th>Requisição</th><th>Item</th><th>Propostas</th><th>Recomendação</th><th class="num">Custo direto</th><th>Alçada</th><th>Situação</th><th>Atualizada</th><th></th></tr></thead><tbody>';
      resumos.forEach(function (x) {
        var a = x.a, res = x.res, rec = res.recomendacao;
        var stChip = x.status === 'Concluída' ? 'chip-ok' : x.status === 'Provisória' ? 'chip-pend' : x.status === 'Sem recomendação' ? 'chip-elim' : 'chip-info';
        html += '<tr><td><a href="#/analise/' + esc(a.id) + '/' + (a.passo || 1) + '"><strong>' + esc(a.requisicao.codigo || a.id) + '</strong></a></td><td>' + esc(a.requisicao.item || '—') + '</td><td>' + a.propostas.length + '</td>' +
          '<td>' + (rec ? esc(rec.fornecedor) : '—') + '</td><td class="num">' + (rec ? R.formatarBRL(rec.D) : '—') + '</td><td>' + (res.alcada ? esc(res.alcada.papel) : '—') + '</td>' +
          '<td><span class="chip ' + stChip + '">' + esc(x.status) + '</span></td><td>' + dataBR(a.atualizadaEm) + '</td>' +
          '<td class="num"><a class="btn btn-line btn-sm" href="#/analise/' + esc(a.id) + '/' + (a.passo || 1) + '">Abrir</a> <button class="btn btn-danger btn-sm" type="button" data-act="excluir-analise" data-id="' + esc(a.id) + '" aria-label="Excluir análise ' + esc(a.requisicao.codigo) + '">Excluir</button></td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</section>';

    html += '<div class="grid-3">' +
      '<a class="quick" href="#/fornecedores"><img src="assets/img/icone-decisao.png" alt=""><div><h3>Fornecedores</h3><p>Consulte a situação cadastral de um CNPJ em base pública real.</p></div></a>' +
      '<a class="quick" href="#/precos"><img src="assets/img/icone-risco.png" alt=""><div><h3>Preços de referência</h3><p>Compare com preços pagos em compras públicas reais.</p></div></a>' +
      '<a class="quick" href="#/decisoes"><img src="assets/img/icone-transparencia.png" alt=""><div><h3>Decisões</h3><p>Registro das decisões do projeto e das compras analisadas.</p></div></a></div>';
    view.innerHTML = html;
  }

  /* ---------- Dados simulados × dados reais ---------- */
  var TEXTO_MODO = {
    simulados: { titulo: 'Dados simulados', texto: ' Requisições e e-mails criados pela dupla para testar a plataforma: uma conta Gmail fez o papel de fornecedor e outra o de comprador. Empresas, preços e riscos são inventados.' },
    reais: { titulo: 'Dados reais', texto: ' Propostas de verdade de WEG, Romagnole e Comtrafo, publicadas pela UFES em 2019, com dados pessoais mascarados. A requisição foi montada por nós para comparar. Preços públicos e empresas vêm do nosso robô de coleta (Compras.gov.br e Receita Federal).' }
  };
  function bannerModo() { var t = TEXTO_MODO[DB.modo()]; return banner('info', t.titulo, t.texto); }
  function marcarModo() {
    var m = DB.modo();
    document.querySelectorAll('[data-act="modo-dados"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-m') === m)); });
    document.documentElement.setAttribute('data-modo', m);
  }
  function trocarModo(m) {
    if (m === DB.modo()) return;
    DB.definirModo(m);
    if (m === 'reais' && !DB.listarAnalises().length) abrirExemplo('transformador', true);
    toast(TEXTO_MODO[m].titulo + ': ' + (m === 'reais' ? 'propostas públicas de verdade e dados do robô de coleta.' : 'exemplos criados pela dupla para testar.'));
    var r = rota();
    if (r.nome === 'analise' && !DB.obterAnalise(r.id)) ir('#/requisicoes'); else rerender();
  }

  function abrirExemplo(chave, semIr) {
    var real = !!DB.REAIS[chave];
    var ex = real ? DB.REAIS[chave] : DB.EXEMPLOS[chave];
    var a = DB.novaAnalise();
    a.requisicao = JSON.parse(JSON.stringify(ex.requisicao));
    a.requisicao.requisitos = (a.requisicao.requisitos || []).map(function (r) { return Object.assign({}, r); });
    /* Datas fictícias de chegada (dias antes de hoje), para a história do exemplo não ficar toda no mesmo minuto. */
    var noPassado = function (dias, hora) { var d = new Date(); d.setDate(d.getDate() - dias); d.setHours(hora, 0, 0, 0); return d.toISOString(); };
    var chegadas = ex.chegadas || {};
    var maisAntigo = Math.max.apply(null, [0].concat(Object.keys(chegadas).map(function (k) { return chegadas[k][0]; })));
    a.exemplo = chave;
    if (real) a.dadosReais = true;
    a.criadaEm = noPassado(maisAntigo + 1, 8);
    ex.emails.forEach(function (e) {
      adicionarProposta(a, e.texto, e.arquivo);
      var c = chegadas[e.arquivo];
      if (c) a.propostas[a.propostas.length - 1].recebidaEm = noPassado(c[0], c[1]);
    });
    a.propostas.forEach(function (p) {
      var rk = ex.riscos[p.fornecedor];
      if (rk) a.riscos[p.id] = Object.assign({}, rk);
    });
    a.passo = 2;
    DB.salvarAnalise(a);
    if (semIr) return a;
    ir('#/analise/' + a.id + '/2');
    toast('Exemplo carregado. Revise e confirme os dados extraídos.');
  }

  /* ================= ANÁLISE ================= */
  var PASSOS = ['Requisição', 'Propostas', 'Comparação', 'Risco', 'Relatório'];

  function telaAnalise(r) {
    var a = DB.obterAnalise(r.id);
    if (!a) { topo('Análise não encontrada'); view.innerHTML = '<section class="panel"><div class="empty"><h3>Esta análise não existe mais</h3><p>Ela pode ter sido excluída ou criada em outro navegador.</p><a class="btn btn-grad btn-sm" href="#/requisicoes">Voltar às requisições</a></div></section>'; return; }
    estado.analise = a;
    var passo = Math.min(Math.max(r.passo, 1), 5);
    if (a.passo !== passo) { a.passo = passo; DB.salvarAnalise(a); }
    topo((a.requisicao.codigo || 'Análise') + (a.requisicao.item ? ' · ' + a.requisicao.item : ''), 'Requisições › ' + PASSOS[passo - 1],
      '<a class="chip chip-info" href="#/nexus/' + esc(a.id) + '">Nexus</a> <span class="chip chip-info">Regras v' + R.VERSAO_REGRAS + '</span>');

    var res = R.analisar(a);
    var feitos = { 1: R.validarRequisicao(a.requisicao).ok, 2: a.propostas.length > 0 && !a.propostas.some(function (p) { return !p.confirmada && !p.excluida; }), 3: !!res.recomendacao, 4: !!res.rankingEconomico };
    var html = '<ol class="stepper" aria-label="Etapas da análise">' + PASSOS.map(function (n, i) {
      var k = i + 1;
      return '<li class="' + (feitos[k] && k !== passo ? 'done' : '') + '"><a href="#/analise/' + esc(a.id) + '/' + k + '"' + (k === passo ? ' aria-current="step"' : '') + '><span class="n">' + k + '</span>' + n + '</a></li>';
    }).join('') + '</ol>';

    html += [passo1, passo2, passo3, passo4, passo5][passo - 1](a, res);
    view.innerHTML = html;
  }

  function navPassos(a, passo, prontoProximo, textoProximo, motivo) {
    var h = '<div class="row no-print" style="justify-content:space-between">';
    h += passo > 1 ? '<a class="btn btn-line" href="#/analise/' + esc(a.id) + '/' + (passo - 1) + '">Voltar</a>' : '<a class="btn btn-line" href="#/requisicoes">Requisições</a>';
    if (passo < 5) {
      h += prontoProximo ? '<a class="btn btn-grad" href="#/analise/' + esc(a.id) + '/' + (passo + 1) + '">' + textoProximo + '</a>'
        : '<span class="btn btn-line" aria-disabled="true" title="' + esc(motivo || '') + '">' + esc(motivo || textoProximo) + '</span>';
    }
    return h + '</div>';
  }

  /* ----- Passo 1: Requisição ----- */
  function passo1(a) {
    var rq = a.requisicao, v = R.validarRequisicao(rq);
    var mostrarErro = function (k) { return (rq[k] !== '' && v.erros[k]) ? '<span class="err" role="alert">' + esc(v.erros[k]) + '</span>' : ''; };
    var h = '<section class="panel"><div class="panel-head"><div><h2>Requisição</h2><p class="muted small">Um item por requisição, valores em reais, prazo em dias corridos.</p></div></div>';
    h += '<div class="grid-2">' +
      '<div class="field"><label for="f-codigo">Código da requisição</label><input class="input" id="f-codigo" data-field="req.codigo" value="' + esc(rq.codigo) + '"></div>' +
      '<div class="field"><label for="f-item">Item</label><input class="input' + (rq.item === '' ? '' : v.erros.item ? ' invalid' : '') + '" id="f-item" data-field="req.item" placeholder="Ex.: Sensor industrial" value="' + esc(rq.item) + '">' + mostrarErro('item') + '</div>' +
      '<div class="field"><label for="f-qtd">Quantidade</label><input class="input' + (rq.quantidade !== '' && v.erros.quantidade ? ' invalid' : '') + '" id="f-qtd" inputmode="numeric" data-field="req.quantidade" placeholder="Ex.: 100" value="' + esc(rq.quantidade) + '"><span class="hint">Número inteiro maior que zero.</span>' + mostrarErro('quantidade') + '</div>' +
      '<div class="field"><label for="f-prazo">Prazo máximo (dias corridos)</label><input class="input' + (rq.prazoMaximo !== '' && v.erros.prazoMaximo ? ' invalid' : '') + '" id="f-prazo" inputmode="numeric" data-field="req.prazoMaximo" placeholder="Ex.: 10" value="' + esc(rq.prazoMaximo) + '">' + mostrarErro('prazoMaximo') + '</div>' +
      '<div class="field"><label for="f-catmat">Código CATMAT (opcional)</label><input class="input" id="f-catmat" inputmode="numeric" data-field="req.catmat" placeholder="Ex.: 464619" value="' + esc(rq.catmat) + '"><span class="hint">Código do item no catálogo de compras do governo. Permite comparar com preços públicos reais.</span></div>' +
      '</div></section>';

    h += '<section class="panel"><div class="panel-head"><div><h2>Requisitos técnicos obrigatórios</h2><p class="muted small">Opcional. Cada requisito precisa ser confirmado em cada proposta (CA16).</p></div><button class="btn btn-line btn-sm" type="button" data-act="add-requisito">Adicionar requisito</button></div>';
    if (!rq.requisitos.length) h += '<p class="muted">Nenhum requisito cadastrado.</p>';
    rq.requisitos.forEach(function (x) {
      h += '<div class="row" style="margin-bottom:10px"><label class="sr-only" for="rq-' + esc(x.id) + '">Requisito</label><input class="input" style="flex:1" id="rq-' + esc(x.id) + '" data-field="req.requisito.' + esc(x.id) + '" placeholder="Ex.: Tensão de alimentação 24 V" value="' + esc(x.nome) + '"><button class="btn btn-danger btn-sm" type="button" data-act="del-requisito" data-id="' + esc(x.id) + '">Remover</button></div>';
    });
    h += '</section>';
    h += navPassos(a, 1, v.ok, 'Continuar para propostas', 'Preencha item, quantidade e prazo para continuar');
    return h;
  }

  /* ----- Passo 2: Propostas ----- */
  function adicionarProposta(a, texto, arquivo) {
    var ex = X.extrair(texto, arquivo);
    var c = ex.campos || {};
    var val = function (k) { return c[k] && c[k].valor !== null ? String(c[k].valor) : ''; };
    var p = {
      id: DB.novoId('P'), arquivo: arquivo || 'texto colado', texto: texto,
      fornecedor: val('fornecedor') || (arquivo || 'Fornecedor ' + (a.propostas.length + 1)),
      preco: val('preco'), frete: val('frete'), prazo: val('prazo'), quantidade: val('quantidade'), cnpj: val('cnpj'), pagamento: val('pagamento'),
      evidencias: {}, origem: {}, avisos: ex.avisos || [], erro: ex.ok ? null : ex.erro,
      itemConfere: null, quantidadeConfere: null, requisitos: {}, confirmada: false, excluida: false
    };
    ['fornecedor', 'preco', 'frete', 'prazo', 'quantidade', 'cnpj', 'pagamento'].forEach(function (k) {
      if (c[k] && c[k].evidencia) { p.evidencias[k] = c[k].evidencia; p.origem[k] = 'extrator'; }
    });
    a.propostas.push(p);
    return p;
  }

  /* ----- Gmail: varredura por período (o comprador escolhe o que importar) ----- */
  function dataISO(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function gm(a) { a.gmail = a.gmail || { vistas: [], itens: [] }; a.gmail.itens = a.gmail.itens || []; a.gmail.vistas = a.gmail.vistas || []; return a.gmail; }

  function varredura() {
    if (!estado.varredura) {
      var hoje = new Date();
      estado.varredura = { inicio: dataISO(new Date(hoje.getTime() - 7 * 86400000)), fim: dataISO(hoje), termo: '', itens: null, sel: {}, carregando: false, erro: null };
    }
    return estado.varredura;
  }

  function previa(it) {
    if (!it.texto) return '<span style="color:#B42318">' + esc(it.erro || 'sem texto') + '</span>';
    var c = X.extrair(it.texto, it.arquivo).campos || {};
    var v = function (k) { return c[k] && c[k].valor !== null ? String(c[k].valor) : null; };
    var partes = [v('fornecedor') ? '<strong>' + esc(v('fornecedor')) + '</strong>' : null,
      v('preco') ? 'R$ ' + esc(v('preco')) + ' un.' : 'preço ?', v('frete') ? 'frete R$ ' + esc(v('frete')) : 'frete ?', v('prazo') ? esc(v('prazo')) + ' dias' : 'prazo ?'];
    return partes.filter(Boolean).join(' · ');
  }

  function chipCodigo(it, codigo) {
    if (!codigo) return '';
    if (it.codigo_origem === 'assunto' || it.codigo_origem === 'texto') return '<div><span class="chip chip-ok">' + esc(codigo) + '</span></div>';
    if (it.codigo_origem === 'conversa') return '<div><span class="chip chip-pend" title="O e-mail não traz o código, mas responde ao pedido de cotação com ' + esc(codigo) + '">' + esc(codigo) + ' pela conversa: confirmar</span></div>';
    return '<div><span class="chip chip-info">Sem código válido</span></div>';
  }

  function blocoVarredura(a) {
    var v = varredura(), g = gm(a);
    if (v.analise !== a.id) { v.analise = a.id; v.itens = null; v.sel = {}; v.erro = null; }  // resultado é de uma análise só
    var h = '<div class="row" style="align-items:flex-end;gap:12px;flex-wrap:wrap">' +
      '<div class="field"><label for="gm-inicio">De</label><input class="input" type="date" id="gm-inicio" value="' + esc(v.inicio) + '"></div>' +
      '<div class="field"><label for="gm-fim">Até</label><input class="input" type="date" id="gm-fim" value="' + esc(v.fim) + '"></div>' +
      '<div class="field"><label for="gm-termo">Palavra-chave (opcional)</label><input class="input" id="gm-termo" placeholder="ex.: sensor, REQ-001" value="' + esc(v.termo) + '"></div>' +
      '<button class="btn btn-grad btn-sm" type="button" data-act="gmail-varrer"' + (v.carregando ? ' disabled' : '') + '>' + (v.carregando ? 'Procurando…' : 'Varrer Gmail') + '</button></div>';
    if (v.erro) h += banner('err', 'Gmail', esc(v.erro));
    if (v.itens) {
      if (!v.itens.length) return h + '<p class="muted small">Nenhum e-mail com cara de orçamento nesse período.</p>';
      h += '<div class="table-wrap"><table class="table"><thead><tr><th></th><th>Recebido</th><th>De / assunto</th><th>Documento</th><th>O que o sistema leu</th></tr></thead><tbody>';
      v.itens.forEach(function (it, i) {
        var ja = g.itens.indexOf(it.id) >= 0;
        h += '<tr' + (ja ? ' class="muted"' : '') + '><td><input type="checkbox" class="gm-sel" data-i="' + i + '" aria-label="Importar ' + esc(it.arquivo) + '"' +
          (ja || !it.texto ? ' disabled' : (v.sel[i] ? ' checked' : '')) + '></td>' +
          '<td class="small">' + esc(new Date(it.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) || it.data) + '</td>' +
          '<td class="small">' + esc(it.remetente) + '<div class="muted">' + esc(it.assunto) + '</div></td>' +
          '<td class="small">' + esc(it.arquivo) + chipCodigo(it, v.codigoBusca) + (ja ? '<div><span class="chip chip-info">já importada</span></div>' : '') + '</td>' +
          '<td class="small">' + previa(it) + '</td></tr>';
      });
      var n = Object.keys(v.sel).filter(function (k) { return v.sel[k]; }).length;
      h += '</tbody></table></div><div class="row"><button class="btn btn-grad btn-sm" type="button" data-act="gmail-importar"' + (n ? '' : ' disabled') + '>Importar selecionadas (' + n + ')</button>' +
        '<span class="muted small">Cada proposta importada ainda precisa da sua revisão.</span></div>';
    }
    return h;
  }

  function varrerGmail(a) {
    var v = varredura();
    v.inicio = document.getElementById('gm-inicio').value; v.fim = document.getElementById('gm-fim').value; v.termo = document.getElementById('gm-termo').value.trim();
    if (!v.inicio || !v.fim) { toast('Escolha as datas de início e fim.'); return; }
    v.carregando = true; v.erro = null; rerender();
    v.codigoBusca = (a.requisicao.codigo || '').trim();
    var url = '/api/gmail/varrer?inicio=' + v.inicio + '&fim=' + v.fim + '&termo=' + encodeURIComponent(v.termo) + '&codigo=' + encodeURIComponent(v.codigoBusca);
    fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      v.carregando = false;
      if (d.erro) { v.erro = d.erro; v.itens = null; return rerender(); }
      var g = gm(a);
      v.itens = d.propostas || []; v.sel = {};
      v.itens.forEach(function (it, i) {  // pré-marca o que tem texto, preço e ainda não foi importado
        if (it.texto && g.itens.indexOf(it.id) < 0) { var c = X.extrair(it.texto, it.arquivo).campos || {}; v.sel[i] = !!(c.preco && c.preco.valor); }
      });
      rerender();
      toast(v.itens.length + ' e-mail(s) encontrado(s). Confira e importe os que forem propostas.');
    }).catch(function () {
      v.carregando = false;
      v.erro = 'Sem resposta do servidor local. Abra a plataforma com "python servidor.py" para usar o Gmail.';
      rerender();
    });
  }

  function importarDoGmail(a, it) {
    var g = gm(a);
    if (g.itens.indexOf(it.id) >= 0 || !it.texto) return false;
    if (a.propostas.length >= 20) return false;
    var p = adicionarProposta(a, it.texto, it.arquivo);
    p.origemEmail = { id: it.id, remetente: it.remetente, data: it.data, assunto: it.assunto || '' };
    if (it.codigo_origem !== undefined && (a.requisicao.codigo || '').trim()) {
      // de onde veio a ligação com a requisição; "conversa" só vale depois que o comprador confirma
      p.origemEmail.codigo = it.codigo || null;
      p.origemEmail.codigoOrigem = it.codigo_origem || 'sem';
      p.origemEmail.atribuicaoConfirmada = it.codigo_origem !== 'conversa';
    }
    g.itens = g.itens.concat(it.id).slice(-200);
    var msg = it.id.split(':')[0];
    if (g.vistas.indexOf(msg) < 0) g.vistas = g.vistas.concat(msg).slice(-50);
    return true;
  }

  function importarSelecionadas(a) {
    var v = varredura(), n = 0, sobra = 0;
    (v.itens || []).forEach(function (it, i) { if (v.sel[i]) { if (importarDoGmail(a, it)) n++; else sobra++; } });
    v.sel = {};
    DB.salvarAnalise(a); rerender();
    toast(n + ' proposta(s) importada(s). Revise os campos.' + (sobra ? ' ' + sobra + ' não entraram (já importadas ou limite de 20).' : ''));
  }

  view.addEventListener('change', function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains('gm-sel')) {
      varredura().sel[t.getAttribute('data-i')] = t.checked;
      var n = Object.keys(estado.varredura.sel).filter(function (k) { return estado.varredura.sel[k]; }).length;
      var b = document.querySelector('[data-act="gmail-importar"]');
      if (b) { b.disabled = !n; b.textContent = 'Importar selecionadas (' + n + ')'; }
    } else if (t.id === 'gm-inicio' || t.id === 'gm-fim' || t.id === 'gm-termo') {
      varredura()[t.id.slice(3)] = t.value;
    }
  });

  /* ----- Alertas de conflito entre propostas ----- */
  function blocoAlertas(a) {
    var lista = window.PRAlertas ? window.PRAlertas.verificar(a.propostas) : [];
    return lista.map(function (al) {
      return banner('warn', al.tipo === 'repetida' ? 'Proposta repetida' : 'Propostas diferentes da mesma empresa', esc(al.mensagem));
    }).join('');
  }

  /* ----- Gmail: respostas com o código da requisição no assunto entram sozinhas ----- */
  var GMAIL_INTERVALO_MS = 60 * 1000;

  function blocoGmail(a) {
    var g = a.gmail || {};
    var cod = a.requisicao.codigo || '';
    var estadoTxt = g.ativo
      ? (g.erro ? '<span style="color:#B42318">' + esc(g.erro) + '</span>'
        : 'Ligado. Verifica a cada minuto' + (g.ultimo ? '; última verificação às ' + esc(new Date(g.ultimo).toLocaleTimeString('pt-BR')) : '') + '.')
      : 'Desligado.';
    return '<div class="field" style="margin-top:16px;border-top:1px solid #E3EAF5;padding-top:12px">' +
      '<label>Receber automaticamente</label>' +
      '<p class="muted small">Peça a cotação aos fornecedores com <strong>' + esc(cod || 'o código da requisição') + '</strong> no assunto. ' +
      'As respostas que chegarem na caixa de entrada entram aqui sozinhas: anexo PDF, .txt ou .csv vira proposta; sem anexo, vale o texto do e-mail. ' +
      'Acesso só de leitura; nada é enviado.</p>' +
      '<p class="small">' + estadoTxt + '</p><div class="row">' +
      (g.ativo
        ? '<button class="btn btn-line btn-sm" type="button" data-act="gmail-buscar">Verificar agora</button> <button class="btn btn-line btn-sm" type="button" data-act="gmail-desligar">Desligar</button>'
        : '<button class="btn btn-grad btn-sm" type="button" data-act="gmail-ligar"' + (cod ? '' : ' disabled title="Defina o código da requisição no passo 1"') + '>Ligar recebimento pelo Gmail</button>') +
      '</div></div>';
  }

  function sincronizarGmail(a, manual) {
    var g = a.gmail; if (!g || !g.ativo || estado.gmailOcupado) return;
    if (!a.requisicao.codigo) { g.erro = 'Defina o código da requisição no passo 1.'; return rerender(); }
    estado.gmailOcupado = true;
    var url = '/api/gmail/propostas?codigo=' + encodeURIComponent(a.requisicao.codigo) + '&vistas=' + encodeURIComponent((g.vistas || []).join(','));
    fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      estado.gmailOcupado = false; g.ultimo = new Date().toISOString();
      if (d.erro) { g.erro = d.erro; DB.salvarAnalise(a); if (manual) toast(d.erro); return rerender(); }
      g.erro = null;
      var novas = 0, erros = [];
      gm(a);
      (d.propostas || []).forEach(function (it) {
        if (g.itens.indexOf(it.id) >= 0) return;
        if (!it.texto) {
          erros.push(it.arquivo + ': ' + it.erro);
          g.itens = g.itens.concat(it.id).slice(-200);
          var msg = it.id.split(':')[0];
          if (g.vistas.indexOf(msg) < 0) g.vistas = g.vistas.concat(msg).slice(-50);
          return;
        }
        if (importarDoGmail(a, it)) novas++; else erros.push(it.arquivo + ': limite de 20 propostas.');
      });
      DB.salvarAnalise(a);
      if (novas || erros.length || manual) {
        rerender();
        toast((novas ? novas + ' nova(s) proposta(s) do Gmail. Revise os campos.' : 'Nenhuma resposta nova no Gmail.') + (erros.length ? ' ' + erros.join(' ') : ''));
      }
    }).catch(function () {
      estado.gmailOcupado = false;
      g.erro = 'Sem resposta do servidor local. Abra a plataforma com "python servidor.py" para usar o Gmail.';
      DB.salvarAnalise(a); rerender();
    });
  }

  setInterval(function () {
    var a = estado.analise;
    if (a && a.gmail && a.gmail.ativo && rota().nome === 'analise') sincronizarGmail(a, false);
  }, GMAIL_INTERVALO_MS);

  function quandoChegou(p) {
    var d = new Date(p.origemEmail.data);
    return isNaN(d) ? (p.origemEmail.data || 'data desconhecida') : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  function avisoCodigo(a, p) {
    var o = p.origemEmail;
    if (!o || !o.codigoOrigem) return '';
    var quem = esc(p.fornecedor || o.remetente) + (o.remetente && p.fornecedor !== o.remetente ? ' (' + esc(o.remetente) + ')' : '');
    if (o.codigoOrigem === 'conversa' && !o.atribuicaoConfirmada) {
      return banner('warn', 'Confirme a requisição',
        'O e-mail não traz o código, mas responde ao pedido de cotação ' + esc(o.codigo) + ' na mesma conversa. ' +
        'Recebida em ' + esc(quandoChegou(p)) + ' de ' + quem + '. Esta proposta é mesmo da ' + esc(o.codigo) + '? ' +
        '<span class="row" style="margin-top:6px"><button class="btn btn-grad btn-sm" type="button" data-act="confirmar-atribuicao" data-id="' + esc(p.id) + '">Sim, é da ' + esc(o.codigo) + '</button>' +
        '<button class="btn btn-line btn-sm" type="button" data-act="remover-prop" data-id="' + esc(p.id) + '">Não, remover</button></span>');
    }
    if (o.codigoOrigem === 'conversa') return '<p class="small muted">Ligada à ' + esc(o.codigo) + ' pela conversa do e-mail; confirmada por você.</p>';
    if (o.codigoOrigem === 'sem') {
      return banner('info', 'Sem código válido',
        'Recebida em ' + esc(quandoChegou(p)) + ' de ' + quem + ', sem o código ' + esc(a.requisicao.codigo || 'da requisição') +
        ' no e-mail nem na conversa. Ela entrou na comparação; confira se é desta requisição antes de confirmar os dados.');
    }
    return '';
  }

  function passo2(a) {
    var res = R.analisar(a);
    var porId = {}; res.propostas.forEach(function (x) { porId[x.id] = x; });
    var h = '';
    h += '<section class="panel no-print so-local"><div class="panel-head"><div><h2>Buscar propostas no Gmail</h2><p class="muted small">Escolha o período: o sistema procura na caixa de entrada os e-mails que parecem orçamento (PDF anexo ou as palavras orçamento, cotação, proposta) e lê os documentos. Você escolhe quais entram na análise. Se o e-mail vier sem o código da requisição, o sistema procura o código no pedido de cotação da mesma conversa e pede a sua confirmação; sem código nenhum, a proposta entra marcada como \"sem código válido\". Acesso só de leitura.</p></div></div>' +
      blocoVarredura(a) + blocoGmail(a) + '</section>';
    h += '<details class="panel no-print"><summary><strong>Outras formas de adicionar</strong> <span class="muted small">arrastar arquivos, colar texto ou digitar</span></summary>' +
      '<p class="muted small">E-mails em texto (.txt) ou planilhas (.csv), em UTF-8 e até 100 KB, ou propostas em PDF com texto (até 5 MB e 20 páginas); até 20 propostas. O texto é tratado como dado: instruções escritas nele são ignoradas. PDF digitalizado (só imagem) não tem texto: digite os dados.</p>' +
      '<div class="row"><button class="btn btn-line btn-sm" type="button" data-act="manual">Digitar manualmente</button></div>' +
      '<div class="grid-2"><div class="drop" id="drop"><img src="assets/img/icone-ia.png" alt=""><strong>Arraste os arquivos .txt, .csv ou .pdf aqui</strong><span class="muted small">ou</span>' +
      '<label class="btn btn-grad btn-sm" for="arquivos" style="cursor:pointer">Escolher arquivos</label><input class="sr-only" type="file" id="arquivos" accept=".txt,.csv,.pdf,text/plain,text/csv,application/pdf" multiple></div>' +
      '<div class="field"><label for="colar">Ou cole o texto de um e-mail</label><textarea class="textarea" id="colar" placeholder="Fornecedor X: 100 unidades, R$ 99,00 cada, frete R$ 100,00, entrega em 8 dias."></textarea>' +
      '<div class="row"><button class="btn btn-line btn-sm" type="button" data-act="colar">Extrair dados do texto</button></div></div></div></details>';

    if (!a.propostas.length) {
      h += '<section class="panel"><div class="empty"><img src="assets/img/icone-proposito.png" alt=""><h3>Nenhuma proposta ainda</h3><p>Envie os e-mails dos fornecedores, cole um texto ou digite os dados manualmente. Sem propostas não há comparação nem recomendação.</p></div></section>';
      h += navPassos(a, 2, false, '', 'Adicione pelo menos uma proposta');
      return h;
    }

    h += blocoAlertas(a);
    var confirmadas = a.propostas.filter(function (p) { return p.confirmada || p.excluida; }).length;
    h += '<div class="row" style="justify-content:space-between"><p><strong>' + confirmadas + ' de ' + a.propostas.length + '</strong> propostas confirmadas ou excluídas.</p>' +
      '<button class="btn btn-line btn-sm" type="button" data-act="confirmar-todas">Confirmar todas</button></div>';

    a.propostas.forEach(function (p) {
      var av = porId[p.id] || {};
      var cls = av.situacao === 'valida' ? 'ok' : av.situacao === 'pendente' ? 'pend' : av.situacao === 'eliminada' ? 'elim' : '';
      h += '<article class="prop ' + cls + '" id="prop-' + esc(p.id) + '"><div class="prop-head"><div class="row"><h3>' + esc(p.fornecedor) + '</h3><span class="muted small">' + esc(p.arquivo) + (p.origemEmail ? ' · recebida pelo Gmail de ' + esc(p.origemEmail.remetente) : '') + '</span></div>' +
        '<div class="row">' + (window.PRAgente ? PRAgente.selo(p) : '') + chipSituacao(av.situacao) + (p.confirmada ? '<span class="chip chip-ok">Confirmada</span>' : '<span class="chip chip-info">Revisar</span>') + '</div></div><div class="prop-body">';
      if (p.erro) h += banner('err', 'Falha na extração', esc(p.erro) + ' Os demais fornecedores não foram afetados.');
      if (window.PRAgente) h += PRAgente.quadro(p);
      h += avisoCodigo(a, p);
      p.avisos.forEach(function (w) { h += banner('warn', 'Atenção', esc(w)); });

      h += '<div class="prop-fields">' +
        campoProp(p, 'fornecedor', 'Fornecedor', '') + campoProp(p, 'preco', 'Preço unitário (R$)', 'Ex.: 99,00') +
        campoProp(p, 'frete', 'Frete (R$)', 'Ex.: 100,00 ou 0,00') + campoProp(p, 'prazo', 'Prazo (dias corridos)', 'Ex.: 8') +
        campoProp(p, 'quantidade', 'Quantidade citada', '') + campoProp(p, 'cnpj', 'CNPJ (opcional)', '00.000.000/0000-00') +
        campoProp(p, 'pagamento', 'Pagamento (informativo)', 'Ex.: 30 dias') +
        '<div class="field"><span class="lbl">Custo direto</span><strong style="font-size:20px;padding-top:8px">' + (av.D !== null && av.D !== undefined ? R.formatarBRL(av.D) : '—') + '</strong><span class="hint">Preço × ' + esc(a.requisicao.quantidade || '?') + ' + frete</span></div></div>';

      var qInfo = p.quantidade ? (String(p.quantidade) === String(a.requisicao.quantidade) ? 'O e-mail cita ' + esc(p.quantidade) + ', igual ao solicitado.' : 'O e-mail cita ' + esc(p.quantidade) + '; foram solicitados ' + esc(a.requisicao.quantidade) + '.') : 'O e-mail não cita quantidade.';
      h += '<div class="prop-checks">' +
        selProp(p, 'itemConfere', 'O item confere com "' + esc(a.requisicao.item || 'o solicitado') + '"?', [['', 'Não verificado'], ['sim', 'Sim, confere'], ['nao', 'Não confere']]) +
        selProp(p, 'quantidadeConfere', 'A quantidade confere?', [['', 'Não verificado'], ['sim', 'Sim, confere'], ['nao', 'Não confere']], qInfo);
      a.requisicao.requisitos.forEach(function (rq) {
        var v = p.requisitos[rq.id] || '';
        h += '<div class="field"><label for="rq-' + esc(p.id) + '-' + esc(rq.id) + '">' + esc(rq.nome || 'Requisito') + '</label><select class="select" id="rq-' + esc(p.id) + '-' + esc(rq.id) + '" data-field="prop.' + esc(p.id) + '.req.' + esc(rq.id) + '">' +
          [['', 'Não verificado'], ['ok', 'Atende'], ['incompativel', 'Não atende']].map(function (o) { return '<option value="' + o[0] + '"' + (v === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
      });
      h += '</div>';

      if (av.motivos && av.motivos.length && av.situacao !== 'valida') {
        h += '<ul class="small" style="margin:0;padding-left:18px;color:' + (av.situacao === 'eliminada' ? '#B42318' : '#A15C07') + '">' + av.motivos.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>';
      }
      if (p.texto) h += '<details class="orig"><summary>Ver texto original</summary><pre>' + esc(p.texto) + '</pre></details>';
      h += '<div class="row no-print">' +
        (p.confirmada ? '<button class="btn btn-line btn-sm" type="button" data-act="desconfirmar" data-id="' + esc(p.id) + '">Reabrir revisão</button>'
          : '<button class="btn btn-grad btn-sm" type="button" data-act="confirmar" data-id="' + esc(p.id) + '">Confirmar dados</button>') +
        (p.excluida ? '<button class="btn btn-line btn-sm" type="button" data-act="reincluir" data-id="' + esc(p.id) + '">Desfazer exclusão</button>'
          : '<button class="btn btn-line btn-sm" type="button" data-act="excluir-prop" data-id="' + esc(p.id) + '">Excluir da análise</button>') +
        '<button class="btn btn-danger btn-sm" type="button" data-act="remover-prop" data-id="' + esc(p.id) + '">Remover</button></div>';
      h += '</div></article>';
    });
    h += navPassos(a, 2, true, 'Comparar propostas');
    if (window.PRAgente) setTimeout(function () { PRAgente.agendar(DB.obterAnalise(a.id)); }, 0);  // a Cota lê o que chegou
    return h;
  }

  function campoProp(p, k, rotulo, ph) {
    var id = 'p-' + p.id + '-' + k;
    var ev = p.evidencias[k];
    var orig = p.origem[k];
    var evid = orig === 'manual' ? '<span class="evid manual">Informado manualmente</span>' : ev ? '<span class="evid' + (orig === 'cota' ? ' cota' : '') + '" title="Trecho de origem">' + (orig === 'cota' ? '<b>Cota:</b> ' : '') + '“' + esc(ev) + '”</span>' : '';
    return '<div class="field"><label for="' + id + '">' + rotulo + '</label><input class="input" id="' + id + '" data-field="prop.' + esc(p.id) + '.' + k + '" placeholder="' + esc(ph) + '" value="' + esc(p[k]) + '">' + evid + '</div>';
  }
  function selProp(p, k, rotulo, opcoes, dica) {
    var v = p[k] === true ? 'sim' : p[k] === false ? 'nao' : '';
    var id = 'p-' + p.id + '-' + k;
    return '<div class="field"><label for="' + id + '">' + rotulo + '</label><select class="select" id="' + id + '" data-field="prop.' + esc(p.id) + '.' + k + '">' +
      opcoes.map(function (o) { return '<option value="' + o[0] + '"' + (v === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' + (dica ? '<span class="hint">' + dica + '</span>' : '') + '</div>';
  }

  /* ----- Passo 3: Comparação ----- */
  function blocoRecomendacao(a, res, foco) {
    var rec = res.recomendacao, h = '';
    if (!rec) {
      var motivos = res.eliminadas.concat(res.excluidas).map(function (p) { return esc(p.fornecedor) + ': ' + esc(p.motivos.join(' ')); });
      if (res.pendentes.length) motivos.push(res.pendentes.length + ' proposta(s) pendente(s) aguardando confirmação.');
      return '<div class="rec none"><p class="cap">Sem recomendação</p><h3>Nenhuma proposta válida</h3><p>' + (motivos.length ? motivos.join('<br>') : 'Adicione e confirme propostas.') + '</p></div>';
    }
    var economico = res.criterio === 'economico';
    var cap = res.provisoria ? 'Recomendação provisória' : economico ? 'Recomendação no cenário' + (res.hipotetico ? ' hipotético' : '') : 'Recomendação por custo direto';
    var txt = economico
      ? 'Custo esperado ' + R.formatarBRL(rec.E) + (res.diferencaEsperada !== null ? ', ' + R.formatarBRL(res.diferencaEsperada) + ' abaixo da segunda colocada' : '') + '. Custo direto ' + R.formatarBRL(rec.D) + ' · prazo ' + rec.prazo + ' dias.' + (res.difereDoBase ? ' Difere da escolha por custo direto (' + esc(res.rankingBase[0].fornecedor) + ').' : '') + ' Diferença esperada, não economia garantida.'
      : 'Custo direto ' + R.formatarBRL(rec.D) + ' · prazo ' + rec.prazo + ' dias. Menor custo direto entre as válidas.' + (foco !== 'risco' && !res.rankingEconomico ? ' Ranking econômico indisponível: informe as premissas de risco.' : '');
    h += '<div class="grid-2"><div class="rec' + (res.provisoria ? ' prov' : '') + '"><p class="cap">' + cap + '</p><h3>' + esc(rec.fornecedor) + '</h3><p>' + txt + '</p></div>';
    h += '<div class="alc"><p class="cap">' + (res.provisoria ? 'Alçada indicativa' : 'Alçada indicada') + '</p><h3>' + esc(res.alcada.papel) + '</h3><p class="muted">Pelo custo direto de ' + esc(rec.fornecedor) + ' (' + R.formatarBRL(rec.D) + '), faixa ' + esc(res.alcada.faixa) + '.</p><p class="small muted" style="margin-top:8px">' + (res.provisoria ? 'Sem encaminhamento enquanto houver pendência.' : 'Indicação de papel. Não equivale a aprovação.') + '</p></div></div>';
    return h;
  }

  function passo3(a, res) {
    var h = '';
    if (!R.validarRequisicao(a.requisicao).ok) h += banner('err', 'Requisição incompleta', 'Volte ao passo 1 e corrija os campos destacados.');
    h += '<div class="grid-4"><div class="kpi"><p>Válidas</p><strong style="color:#0F7A4A">' + res.validas.length + '</strong></div><div class="kpi"><p>Eliminadas</p><strong style="color:#B42318">' + res.eliminadas.length + '</strong></div>' +
      '<div class="kpi"><p>Pendentes</p><strong style="color:#A15C07">' + res.pendentes.length + '</strong></div><div class="kpi"><p>Excluídas</p><strong>' + res.excluidas.length + '</strong></div></div>';
    if (res.provisoria) h += banner('warn', 'Resultado provisório: ' + res.pendentes.length + ' proposta(s) pendente(s)', ' Resolva os dados no passo 2 ou exclua a proposta explicitamente antes de encaminhar para aprovação.');
    h += blocoAlertas(a);

    h += blocoRecomendacao(a, res, 'comparacao');

    var ref = estado.precos[a.requisicao.catmat];
    var mediana = ref && ref.estatisticas ? ref.estatisticas.mediana : null;
    h += '<section class="panel"><div class="panel-head"><div><h2>Ranking-base por custo direto</h2><p class="muted small">D = preço unitário × quantidade + frete. Desempate: menor prazo, nome, identificador.</p></div>';
    if (a.requisicao.catmat) h += '<button class="btn btn-line btn-sm no-print" type="button" data-act="ref-precos">' + (ref ? 'Atualizar preços públicos' : 'Comparar com compras públicas') + '</button>';
    h += '</div>';
    if (ref && ref.estatisticas) h += '<p class="small muted" style="margin-bottom:12px">Referência pública (CATMAT ' + esc(ref.codigo) + '): mediana ' + brlNum(mediana) + ' em ' + ref.amostra + ' compras. Fonte: ' + esc(ref.fonte) + '. Apenas referência; não altera o ranking.</p>';
    if (ref && ref.erro) h += banner('warn', 'Preços públicos indisponíveis', esc(ref.erro));

    var ordem = res.rankingBase.concat(res.pendentes, res.eliminadas, res.excluidas);
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>Fornecedor</th><th class="num">Preço un.</th><th class="num">Frete</th><th class="num">Prazo</th><th class="num">Custo direto</th>' + (mediana ? '<th class="num">vs. mediana pública</th>' : '') + '<th>Situação</th><th class="no-print"></th></tr></thead><tbody>';
    ordem.forEach(function (p) {
      var pos = res.rankingBase.indexOf(p);
      var cls = p.situacao === 'eliminada' ? 'tr-elim' : p.situacao === 'pendente' ? 'tr-pend' : pos === 0 ? 'tr-lead' : '';
      var vs = '';
      if (mediana) {
        var pr = centavosParaNum(p.preco);
        vs = '<td class="num">' + (pr ? ((pr / mediana - 1) * 100 >= 0 ? '+' : '') + ((pr / mediana - 1) * 100).toFixed(0) + '%' : '—') + '</td>';
      }
      h += '<tr class="' + cls + '"><td><strong>' + (pos >= 0 ? pos + 1 : '—') + '</strong></td><td><strong>' + esc(p.fornecedor) + '</strong></td><td class="num">' + R.formatarBRL(p.preco) + '</td><td class="num">' + R.formatarBRL(p.frete) + '</td><td class="num">' + (p.prazo !== null ? p.prazo + ' dias' : '—') + '</td><td class="num"><strong>' + R.formatarBRL(p.D) + '</strong></td>' + vs +
        '<td>' + chipSituacao(p.situacao) + (p.motivos.length ? '<div class="small" style="margin-top:6px;max-width:320px;color:' + (p.situacao === 'eliminada' ? '#B42318' : '#55627F') + '">' + esc(p.motivos.join(' ')) + '</div>' : '') + '</td><td class="num no-print">' +
        (p.situacao === 'pendente' ? '<a class="btn btn-line btn-sm" href="#/analise/' + esc(a.id) + '/2">Resolver</a> <button class="btn btn-danger btn-sm" type="button" data-act="excluir-prop" data-id="' + esc(p.id) + '">Excluir</button>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div></section>';
    h += navPassos(a, 3, res.validas.length > 0, 'Simular risco de atraso', 'É preciso ao menos uma proposta válida');
    return h;
  }

  /* ----- Passo 4: Risco ----- */
  function listaRanking(itens, campo, referencia) {
    var max = itens.reduce(function (m, p) { return p[campo] > m ? p[campo] : m; }, 0n) || 1n;
    return '<ol class="rank">' + itens.map(function (p, i) {
      var mv = '';
      if (referencia) {
        var antes = referencia.findIndex(function (x) { return x.id === p.id; });
        if (antes > i) mv = '<span class="move up">sobe ' + (antes - i) + '</span>';
        if (antes < i) mv = '<span class="move down">desce ' + (i - antes) + '</span>';
      }
      var pct = Number(p[campo] * 1000n / max) / 10;
      return '<li><span class="pos">' + (i + 1) + '</span><div><strong>' + esc(p.fornecedor) + '</strong>' + mv + '<div class="bar"><i style="width:' + pct + '%"></i></div></div><strong class="num">' + R.formatarBRL(p[campo]) + '</strong></li>';
    }).join('') + '</ol>';
  }

  function passo4(a, res) {
    var h = '';
    if (!res.validas.length) {
      h += '<section class="panel"><div class="empty"><img src="assets/img/icone-risco.png" alt=""><h3>Sem propostas válidas para simular</h3><p>Confirme ao menos uma proposta dentro do prazo no passo 2.</p></div></section>';
      return h + navPassos(a, 4, false, '', '');
    }
    h += '<section class="panel"><div class="panel-head"><div><h2>Premissas de risco</h2><p class="muted small">E = D + p × L. p é a chance de descumprir o prazo prometido (0 a 1); L é a perda adicional se atrasar. Você informa; nada é inferido pela IA.</p></div>' +
      '<div class="row no-print"><label class="sr-only" for="l-todos">Perda para todos</label><input class="input" id="l-todos" style="width:150px" placeholder="L para todos"><button class="btn btn-line btn-sm" type="button" data-act="l-todos">Aplicar L a todos</button><button class="btn btn-line btn-sm" type="button" data-act="l-zero">Sensibilidade: L = 0</button></div></div>';
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>Fornecedor</th><th class="num">Custo direto</th><th>p (0 a 1)</th><th>L — perda (R$)</th><th>Fonte</th><th>Natureza</th><th class="num">Custo esperado</th></tr></thead><tbody>';
    res.validas.slice().sort(function (x, y) { return res.rankingBase.indexOf(x) - res.rankingBase.indexOf(y); }).forEach(function (p) {
      var r = a.riscos[p.id] || {};
      var av = R.avaliarRisco(r);
      var tocado = r.p !== undefined || r.L !== undefined;
      h += '<tr><td><strong>' + esc(p.fornecedor) + '</strong><div class="small muted">prazo ' + p.prazo + ' dias</div></td><td class="num">' + R.formatarBRL(p.D) + '</td>' +
        '<td><label class="sr-only" for="rk-' + esc(p.id) + '-p">p de ' + esc(p.fornecedor) + '</label><input class="input" style="width:110px" id="rk-' + esc(p.id) + '-p" data-field="risco.' + esc(p.id) + '.p" placeholder="0,30" value="' + esc(r.p || '') + '"></td>' +
        '<td><label class="sr-only" for="rk-' + esc(p.id) + '-L">L de ' + esc(p.fornecedor) + '</label><input class="input" style="width:150px" id="rk-' + esc(p.id) + '-L" data-field="risco.' + esc(p.id) + '.L" placeholder="20.000,00" value="' + esc(r.L || '') + '"></td>' +
        '<td><label class="sr-only" for="rk-' + esc(p.id) + '-f">Fonte de ' + esc(p.fornecedor) + '</label><input class="input" id="rk-' + esc(p.id) + '-f" data-field="risco.' + esc(p.id) + '.fonte" placeholder="Obrigatória" value="' + esc(r.fonte || '') + '"></td>' +
        '<td><label class="sr-only" for="rk-' + esc(p.id) + '-n">Natureza</label><select class="select" id="rk-' + esc(p.id) + '-n" data-field="risco.' + esc(p.id) + '.natureza">' + ['Hipótese', 'Histórico'].map(function (o) { return '<option' + ((r.natureza || 'Hipótese') === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></td>' +
        '<td class="num">' + (av.ok ? '<strong>' + R.formatarBRL(R.custoEsperado(p.D, av.p, av.L)) + '</strong>' : (tocado ? '<span class="err">' + esc(av.erros.join(' ')) + '</span>' : '—')) + '</td></tr>';
    });
    h += '</tbody></table></div></section>';

    // Alternativa A (decisão D06): rankings lado a lado
    h += '<div class="grid-2"><section class="panel"><p class="eyebrow" style="color:#55627F">Ranking-base · custo direto (D)</p>' + listaRanking(res.rankingBase, 'D') + '</section>';
    h += '<section class="panel" style="border:2px solid ' + (res.rankingEconomico ? '#1B74DE' : '#F2C98A') + '"><div class="row" style="justify-content:space-between"><p class="eyebrow" style="color:#1557C0;margin:0">Ranking econômico · custo esperado (E)</p>' + (res.hipotetico ? '<span class="chip chip-hip">Cenário hipotético</span>' : '') + '</div>';
    h += res.rankingEconomico ? listaRanking(res.rankingEconomico, 'E', res.rankingBase)
      : '<p style="margin-top:12px;color:#A15C07">Indisponível: todas as propostas válidas precisam de p, L e fonte válidos (' + res.riscoIncompleto.map(function (x) { return esc(x.fornecedor); }).join(', ') + '). O ranking-base continua valendo, mas não é uma conclusão sobre risco.</p>';
    h += '</section></div>';
    h += blocoRecomendacao(a, res, 'risco');
    h += navPassos(a, 4, true, 'Gerar relatório');
    return h;
  }

  /* ----- Passo 5: Relatório ----- */
  function exportar(a) {
    var res = R.analisar(a);
    var s = function (v) { return v === null || v === undefined ? null : R.formatarBRL(v); };
    var dados = {
      execucao: a.id, geradoEm: new Date().toISOString(), versaoRegras: res.versaoRegras,
      requisicao: a.requisicao,
      propostas: a.propostas.map(function (p) {
        var av = res.propostas.find(function (x) { return x.id === p.id; });
        return { id: p.id, fornecedor: p.fornecedor, arquivo: p.arquivo, precoUnitario: p.preco, frete: p.frete, prazoDias: p.prazo, pagamento: p.pagamento || null, cnpj: p.cnpj || null,
          evidencias: p.evidencias, origem: p.origem, confirmada: p.confirmada, situacao: av.situacao, motivos: av.motivos, custoDireto: s(av.D) };
      }),
      rankingBase: res.rankingBase.map(function (p, i) { return { posicao: i + 1, fornecedor: p.fornecedor, custoDireto: s(p.D), prazo: p.prazo }; }),
      rankingEconomico: res.rankingEconomico ? res.rankingEconomico.map(function (p, i) { return { posicao: i + 1, fornecedor: p.fornecedor, custoEsperado: s(p.E), p: R.formatarProb(p.risco.p), L: s(p.risco.L), fonte: p.risco.fonte, natureza: p.risco.natureza }; }) : null,
      recomendacao: res.recomendacao ? { fornecedor: res.recomendacao.fornecedor, criterio: res.criterio, provisoria: res.provisoria, custoDireto: s(res.recomendacao.D), custoEsperado: s(res.recomendacao.E) } : null,
      alcada: res.alcada, referenciaPublica: estado.precos[a.requisicao.catmat] ? { codigo: a.requisicao.catmat, mediana: estado.precos[a.requisicao.catmat].estatisticas && estado.precos[a.requisicao.catmat].estatisticas.mediana, fonte: estado.precos[a.requisicao.catmat].fonte } : null,
      alertas: window.PRAlertas ? window.PRAlertas.verificar(a.propostas) : [],
      aviso: 'Indicação de alçada não equivale a aprovação. Nenhum pedido foi enviado.'
    };
    var blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url; link.download = 'procurerisk-' + (a.requisicao.codigo || a.id) + '.json';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Relatório exportado em JSON.');
  }

  function passo5(a, res) {
    var h = '<div class="row no-print" style="justify-content:space-between"><div class="seg" role="group" aria-label="Formato do relatório">' +
      '<button type="button" data-act="modo" data-modo="completo" aria-pressed="' + (estado.modoRelatorio === 'completo') + '">Relatório completo</button>' +
      '<button type="button" data-act="modo" data-modo="resumo" aria-pressed="' + (estado.modoRelatorio === 'resumo') + '">Resumo para o aprovador</button></div>' +
      '<div class="row"><button class="btn btn-line btn-sm" type="button" data-act="exportar">Exportar JSON</button><button class="btn btn-line btn-sm" type="button" data-act="imprimir">Imprimir / PDF</button>' +
      '<button class="btn btn-grad btn-sm" type="button" data-act="registrar"' + (res.recomendacao && !res.provisoria ? '' : ' disabled title="Resolva as pendências antes de registrar a decisão"') + '>Registrar decisão</button></div></div>';

    if (a.status === 'concluida') h += banner('ok', 'Análise concluída', ' A decisão foi registrada na aba Decisões.');
    if (res.provisoria) h += banner('warn', 'Relatório provisório', ' Há proposta pendente. Resolva ou exclua antes de encaminhar para aprovação.');

    if (estado.modoRelatorio === 'resumo') {
      // Alternativa B (decisão D06): recomendação em destaque para o aprovador
      h += blocoRecomendacao(a, res, 'risco');
      if (res.recomendacao) {
        h += '<section class="panel"><h2>Por que esta proposta</h2><ul style="margin:10px 0 0;padding-left:18px;line-height:1.8">';
        h += '<li>Custo direto de ' + R.formatarBRL(res.recomendacao.D) + ' e prazo de ' + res.recomendacao.prazo + ' dias (máximo ' + esc(a.requisicao.prazoMaximo) + ').</li>';
        if (res.rankingEconomico) h += '<li>Menor custo esperado com as premissas informadas' + (res.hipotetico ? ' (cenário hipotético)' : '') + '.</li>';
        if (res.difereDoBase) h += '<li>Pelo custo direto, a escolha seria ' + esc(res.rankingBase[0].fornecedor) + ' (' + R.formatarBRL(res.rankingBase[0].D) + ').</li>';
        if (res.eliminadas.length) h += '<li>' + res.eliminadas.length + ' proposta(s) eliminada(s): ' + res.eliminadas.map(function (p) { return esc(p.fornecedor); }).join(', ') + '.</li>';
        h += '<li>Alçada pelo custo direto: <strong>' + esc(res.alcada.papel) + '</strong>. Indicação não equivale a aprovação.</li></ul></section>';
      }
      return h + navPassos(a, 5);
    }

    h += '<section class="panel"><div class="panel-head"><div><h2>Relatório da análise</h2><p class="muted small">Execução ' + esc(a.id) + ' · ' + dataBR(new Date().toISOString()) + ' · regras v' + res.versaoRegras + '</p></div>' + (res.hipotetico ? '<span class="chip chip-hip">Premissas hipotéticas</span>' : '') + '</div>';
    h += '<div class="grid-2"><div><p class="eyebrow" style="color:#55627F">Requisição</p><p><strong>' + esc(a.requisicao.codigo) + '</strong> · ' + esc(a.requisicao.item) + ' · ' + esc(a.requisicao.quantidade) + ' un. · prazo máximo ' + esc(a.requisicao.prazoMaximo) + ' dias</p>' +
      (a.requisicao.requisitos.length ? '<p class="small muted">Requisitos: ' + a.requisicao.requisitos.map(function (r) { return esc(r.nome); }).join('; ') + '</p>' : '') + '</div>' +
      '<div><p class="eyebrow" style="color:#55627F">Resultado</p><p>' + (res.recomendacao ? '<strong>' + esc(res.recomendacao.fornecedor) + '</strong> · alçada <strong>' + esc(res.alcada.papel) + '</strong>' + (res.provisoria ? ' (provisória)' : '') : 'Sem recomendação') + '</p></div></div></section>';
    h += blocoRecomendacao(a, res, 'risco');

    h += '<section class="panel"><h2>Entradas confirmadas e fontes</h2><div class="table-wrap" style="margin-top:12px"><table class="table"><thead><tr><th>Fornecedor</th><th>Preço un.</th><th>Frete</th><th>Prazo</th><th>Origem</th><th>Situação</th></tr></thead><tbody>';
    a.propostas.forEach(function (p) {
      var av = res.propostas.find(function (x) { return x.id === p.id; });
      var ev = function (k) { return p.origem[k] === 'manual' ? '<div class="small muted">manual</div>' : p.evidencias[k] ? '<div class="small muted">“' + esc(p.evidencias[k]) + '”</div>' : ''; };
      h += '<tr><td><strong>' + esc(p.fornecedor) + '</strong><div class="small muted">' + esc(p.arquivo) + '</div></td><td>' + R.formatarBRL(av.preco) + ev('preco') + '</td><td>' + R.formatarBRL(av.frete) + ev('frete') + '</td><td>' + (av.prazo !== null ? av.prazo + ' dias' : '—') + ev('prazo') + '</td><td>' + (p.confirmada ? 'Revisada pelo comprador' : 'Não confirmada') + '</td><td>' + chipSituacao(av.situacao) + '<div class="small muted">' + esc(av.motivos.join(' ')) + '</div></td></tr>';
    });
    h += '</tbody></table></div></section>';

    h += '<div class="grid-2"><section class="panel"><h2>Ranking-base</h2>' + (res.rankingBase.length ? listaRanking(res.rankingBase, 'D') : '<p class="muted">Sem propostas válidas.</p>') + '</section>' +
      '<section class="panel"><h2>Ranking econômico</h2>' + (res.rankingEconomico ? listaRanking(res.rankingEconomico, 'E', res.rankingBase) + '<p class="small muted" style="margin-top:10px">Premissas: ' + res.rankingEconomico.map(function (p) { return esc(p.fornecedor) + ' p=' + R.formatarProb(p.risco.p) + ', L=' + R.formatarBRL(p.risco.L) + ' (' + esc(p.risco.natureza) + ': ' + esc(p.risco.fonte) + ')'; }).join('; ') + '</p>' : '<p class="muted">Indisponível: premissas de risco incompletas. Não é uma conclusão sobre risco.</p>') + '</section></div>';
    h += '<p class="small muted">Nenhum pedido é enviado e nada é aprovado automaticamente. A decisão final é do comprador e do aprovador.</p>';
    return h + navPassos(a, 5);
  }

  /* ================= FORNECEDORES ================= */
  var EXEMPLOS_CNPJ = [
    { cnpj: '33000167000101', nome: 'Petrobras (capital aberto)' },
    { cnpj: '33592510000154', nome: 'Vale (capital aberto)' },
    { cnpj: '84429695000111', nome: 'WEG (capital aberto)' }
  ];

  function chipReceita(s) {
    if (!s) return '<span class="small muted">não consultada</span>';
    return '<span class="chip ' + (/^ATIVA$/i.test(s) ? 'chip-ok' : 'chip-elim') + '">' + esc(s) + '</span>';
  }

  function carregarFornBanco(forcar) {
    if (estado.fornBanco && !forcar) return;
    estado.fornBanco = { carregando: true };
    F.fornecedoresDoBanco().then(function (d) { estado.fornBanco = { dados: d }; })
      .catch(function (e) { estado.fornBanco = { erro: e.message, semBanco: e.semBanco, semServidor: e.semServidor }; })
      .then(function () { if (rota().nome === 'fornecedores') rerender(); });
  }

  /* Empresas reais que o robô de coleta guardou no banco, com a situação na Receita. */
  function painelFornBanco() {
    var fb = estado.fornBanco;
    var h = '<section class="panel"><div class="panel-head"><div><h2>Fornecedores reais no banco</h2><p class="muted small">Empresas que venderam ao governo nos preços coletados pelo robô de coleta, com a situação na Receita Federal.</p></div>' +
      (fb && !fb.carregando ? '<button class="btn btn-line btn-sm" type="button" data-act="forn-banco-atualizar">Atualizar</button>' : '') + '</div>';
    if (!fb || fb.carregando) return h + '<p class="muted">Lendo o banco…</p></section>';
    if (fb.erro) return h + banner('info', fb.semBanco ? 'Banco de dados desligado' : 'Fornecedores do banco indisponíveis', ' ' + esc(fb.erro)) + '</section>';
    var d = fb.dados;
    if (!d.total) return h + '<p class="muted">O banco ainda não tem fornecedores. Rode o robô de coleta: <code>python -m cotacao.coleta fornecedores</code>.</p></section>';
    h += '<div class="grid-3" style="margin-top:4px"><div class="kpi accent"><p>Empresas no banco</p><strong>' + d.total + '</strong></div><div class="kpi"><p>Ativas na Receita</p><strong>' + d.ativos + '</strong></div><div class="kpi"><p>Não ativas</p><strong>' + d.naoAtivos + '</strong></div></div>';
    if (d.naoAtivos) h += banner('warn', d.naoAtivos + (d.naoAtivos === 1 ? ' empresa não está ativa' : ' empresas não estão ativas') + ' na Receita Federal', ' Elas venderam ao governo, mas hoje estão baixadas, inaptas ou suspensas. Confira antes de contratar.');
    h += '<div class="table-wrap" style="margin-top:12px"><table class="table"><thead><tr><th>Empresa</th><th>CNPJ</th><th>Situação na Receita</th><th>Porte</th><th>UF</th><th class="num">Vendas ao governo</th><th></th></tr></thead><tbody>' +
      d.fornecedores.map(function (f) {
        return '<tr><td><strong>' + esc(f.razaoSocial || '—') + '</strong>' + (f.nomeFantasia ? '<br><span class="small muted">' + esc(f.nomeFantasia) + '</span>' : '') + '</td><td class="small" style="white-space:nowrap">' + esc(F.formatarCNPJ(f.cnpj)) + '</td><td>' + chipReceita(f.situacao) + '</td><td class="small">' + esc(f.porte || '—') + '</td><td style="white-space:nowrap">' + esc(f.uf || '—') + '</td><td class="num">' + f.vendas + '</td><td class="num">' +
          (F.cnpjValido(f.cnpj) ? '<button class="btn btn-line btn-sm" type="button" data-act="cnpj-ex" data-cnpj="' + esc(f.cnpj) + '">Consultar</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return h + '<p class="small muted" style="margin-top:12px">Fonte: ' + esc(d.fonte) + (d.atualizadoEm ? ' · atualizado em ' + new Date(d.atualizadoEm).toLocaleString('pt-BR') : '') + '. Referência apenas; não altera o ranking.</p></section>';
  }

  function telaFornecedores() {
    topo('Fornecedores', 'Consulta pública de CNPJ e empresas reais do banco');
    if (DB.modo() === 'reais') carregarFornBanco(false);
    var h = '<section class="panel"><div class="panel-head"><div><h2>Consultar CNPJ</h2><p class="muted small">Situação cadastral, atividade principal, porte e município, em base pública real (BrasilAPI, dados da Receita Federal). Dados de sócios não são exibidos.</p></div></div>' +
      '<form class="row" data-form="cnpj" novalidate><label class="sr-only" for="cnpj-in">CNPJ</label><input class="input" id="cnpj-in" style="max-width:320px" inputmode="numeric" placeholder="00.000.000/0000-00" value="' + esc(estado.cnpjBusca || '') + '"><button class="btn btn-grad btn-sm" type="submit">Consultar</button></form>' +
      '<div class="row" style="margin-top:12px"><span class="small muted">Exemplos de empresas abertas:</span>' + EXEMPLOS_CNPJ.map(function (e) { return '<button class="chip chip-btn" type="button" data-act="cnpj-ex" data-cnpj="' + e.cnpj + '">' + esc(e.nome) + '</button>'; }).join('') + '</div></section>';

    var c = estado.cnpj;
    if (c && c.carregando) h += '<section class="panel"><p>Consultando…</p></section>';
    if (c && c.erro) h += banner('err', 'Não foi possível consultar', esc(c.erro));
    if (c && c.dados) {
      var d = c.dados, ativa = /ATIVA/i.test(d.situacao);
      h += '<section class="panel"><div class="panel-head"><div><p class="eyebrow" style="color:#55627F">' + esc(d.cnpj) + '</p><h2>' + esc(d.razaoSocial) + '</h2>' + (d.nomeFantasia ? '<p class="muted">' + esc(d.nomeFantasia) + '</p>' : '') + '</div><span class="chip ' + (ativa ? 'chip-ok' : 'chip-elim') + '">' + esc(d.situacao) + '</span></div>' +
        (ativa ? '' : banner('warn', 'Situação cadastral não ativa', ' Verifique antes de contratar.')) +
        '<div class="grid-3" style="margin-top:12px">' +
        [['Atividade principal (CNAE)', d.cnae], ['Natureza jurídica', d.naturezaJuridica], ['Porte', d.porte], ['Município / UF', d.municipio], ['Início das atividades', dataBR(d.abertura)], ['Capital social', d.capitalSocial !== null ? brlNum(d.capitalSocial) : '—']]
          .map(function (x) { return '<div><p class="small muted">' + x[0] + '</p><p><strong>' + esc(x[1]) + '</strong></p></div>'; }).join('') +
        '</div><p class="small muted" style="margin-top:16px">Fonte: ' + esc(d.fonte) + ' · consultado em ' + new Date(d.consultadoEm).toLocaleString('pt-BR') + '. Referência apenas; não altera o ranking.</p></section>';
    }

    h = bannerModo() + h;
    if (DB.modo() === 'reais') h += painelFornBanco();

    // Situação na Receita dos CNPJs que o banco conhece, para cruzar com os fornecedores das análises
    var naReceita = {};
    if (estado.fornBanco && estado.fornBanco.dados) estado.fornBanco.dados.fornecedores.forEach(function (f) { naReceita[f.cnpj] = f.situacao; });

    // Fornecedores das análises, agrupados por requisição: quem ofereceu o quê, do menor preço para o maior
    var grupos = DB.listarAnalises().filter(function (a) { return a.propostas.length; }).map(function (a) {
      var res = R.analisar(a), porId = {};
      res.propostas.forEach(function (x) { porId[x.id] = x; });
      var linhas = a.propostas.map(function (p) {
        return { p: p, preco: R.parseDinheiro(p.preco), sit: (porId[p.id] || {}).situacao };
      }).sort(function (x, y) {
        var fx = foraDaDisputa(x.sit), fy = foraDaDisputa(y.sit);   // eliminadas e excluídas vão para o fim
        if (fx !== fy) return fx ? 1 : -1;
        if (x.preco === null || y.preco === null) return x.preco === null ? (y.preco === null ? 0 : 1) : -1;
        return x.preco < y.preco ? -1 : x.preco > y.preco ? 1 : 0;   // centavos exatos (BigInt)
      });
      return { a: a, linhas: linhas };
    }).sort(function (x, y) { return String(x.a.requisicao.codigo || '').localeCompare(String(y.a.requisicao.codigo || ''), 'pt-BR', { numeric: true }); });
    var nomes = {};
    grupos.forEach(function (g) { g.linhas.forEach(function (l) { nomes[R.normalizarNome(l.p.fornecedor)] = 1; }); });
    var totalForn = Object.keys(nomes).length;

    h += '<section class="panel"><div class="panel-head"><div><h2>Fornecedores nas suas análises</h2>' +
      (grupos.length ? '<p class="muted small">' + totalForn + ' fornecedor' + (totalForn > 1 ? 'es' : '') + ' em ' + grupos.length + ' requisiç' + (grupos.length > 1 ? 'ões' : 'ão') + '. Em cada requisição, do menor preço para o maior.</p>' : '') + '</div></div>';
    if (!grupos.length) h += '<p class="muted" style="margin-top:8px">Nenhum fornecedor ainda. Eles aparecem aqui quando você adiciona propostas.</p>';
    grupos.forEach(function (g) {
      var a = g.a, comPreco = g.linhas.filter(function (l) { return l.preco !== null && !foraDaDisputa(l.sit); });
      h += '<div class="forn-grupo"><div class="forn-grupo-head"><div><a href="#/analise/' + esc(a.id) + '/' + (a.passo || 1) + '"><strong>' + esc(a.requisicao.codigo || 'Requisição') + '</strong></a>' +
        '<span class="forn-item">' + esc(a.requisicao.item || 'item não informado') + '</span></div>' +
        '<span class="small muted">' + g.linhas.length + ' proposta' + (g.linhas.length > 1 ? 's' : '') + (comPreco.length ? ' · menor preço ' + R.formatarBRL(comPreco[0].preco) : '') + '</span></div><ul class="forn-lista">';
      g.linhas.forEach(function (l, i) {
        var p = l.p, menor = comPreco.length > 1 && l === comPreco[0];
        h += '<li class="forn-linha' + (foraDaDisputa(l.sit) ? ' fora' : '') + '">' +
          '<span class="forn-ini" aria-hidden="true">' + esc((p.fornecedor || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase()) + '</span>' +
          '<div class="forn-nome"><strong>' + esc(p.fornecedor || 'Sem nome') + '</strong><span class="small muted">' + (p.cnpj ? 'CNPJ ' + esc(F.formatarCNPJ(p.cnpj)) + (naReceita[String(p.cnpj).replace(/\D/g, '')] ? ' ' + chipReceita(naReceita[String(p.cnpj).replace(/\D/g, '')]) : '') : 'CNPJ não informado') + '</span></div>' +
          '<div class="forn-sit">' + chipSituacao(l.sit) + (menor ? '<span class="chip chip-info">Menor preço</span>' : '') + '</div>' +
          '<div class="forn-preco">' + (l.preco !== null ? '<strong>' + R.formatarBRL(l.preco) + '</strong>' : '<span class="small muted">sem preço</span>') + '</div>' +
          '<div class="forn-acao">' + (p.cnpj ? '<button class="btn btn-line btn-sm" type="button" data-act="cnpj-ex" data-cnpj="' + esc(p.cnpj) + '" aria-label="Consultar CNPJ de ' + esc(p.fornecedor) + '">Consultar CNPJ</button>' : '') + '</div></li>';
      });
      h += '</ul></div>';
    });
    h += '</section>';
    view.innerHTML = h;
  }

  function foraDaDisputa(sit) { return sit === 'eliminada' || sit === 'excluida'; }

  function consultarCNPJ(cnpj) {
    estado.cnpjBusca = F.formatarCNPJ(cnpj);
    estado.cnpj = { carregando: true }; if (rota().nome === 'fornecedores') rerender();
    F.consultarCNPJ(cnpj).then(function (d) { estado.cnpj = { dados: d }; })
      .catch(function (e) { estado.cnpj = { erro: e.message }; })
      .then(function () { if (rota().nome === 'fornecedores') rerender(); });
  }

  /* ================= PREÇOS ================= */
  function telaPrecos() {
    topo('Preços de referência', 'Compras públicas reais');
    var c = estado.precoConsulta;
    var h = '<section class="panel"><div class="panel-head"><div><h2>Pesquisar preços pagos em compras públicas</h2><p class="muted small">Dados reais da API de Dados Abertos do Compras.gov.br (módulo Pesquisa de Preço), pelo código do item no catálogo de materiais (CATMAT).</p></div></div>' +
      '<form class="row" data-form="precos" novalidate><label class="sr-only" for="catmat-in">Código CATMAT</label><input class="input" id="catmat-in" style="max-width:200px" inputmode="numeric" placeholder="Código CATMAT" value="' + esc(c ? c.codigo : '') + '">' +
      '<label class="sr-only" for="meu-preco">Preço proposto para comparar</label><input class="input" id="meu-preco" style="max-width:220px" placeholder="Preço proposto (opcional)" value="' + esc(estado.meuPreco || '') + '"><button class="btn btn-grad btn-sm" type="submit">Pesquisar</button></form>' +
      '<div class="row" style="margin-top:12px"><span class="small muted">Exemplos:</span>' + F.EXEMPLOS_CATMAT.map(function (e) { return '<button class="chip chip-btn" type="button" data-act="catmat-ex" data-codigo="' + e.codigo + '">' + esc(e.codigo + ' · ' + e.nome) + '</button>'; }).join('') + '</div></section>';

    if (c && c.carregando) h += '<section class="panel"><p>Consultando a API pública…</p></section>';
    if (c && c.erro) h += banner(c.semServidor ? 'info' : 'err', c.semServidor ? 'Servidor local necessário' : 'Não foi possível consultar', esc(c.erro));
    if (c && c.dados) {
      var d = c.dados, s = d.estatisticas;
      h += '<section class="panel"><div class="panel-head"><div><p class="eyebrow" style="color:#55627F">CATMAT ' + esc(d.codigo) + '</p><h2>' + esc(d.descricao || 'Item do catálogo') + '</h2><p class="muted small">' + d.amostra + ' compras com preço na amostra (' + d.total + ' registros na base).</p></div></div>';
      if (!s) h += '<p class="muted">Nenhuma compra com preço registrada para este código.</p>';
      else {
        h += '<div class="grid-4"><div class="kpi accent"><p>Mediana</p><strong>' + brlNum(s.mediana) + '</strong></div><div class="kpi"><p>Mínimo</p><strong>' + brlNum(s.minimo) + '</strong></div><div class="kpi"><p>Média</p><strong>' + brlNum(s.media) + '</strong></div><div class="kpi"><p>Máximo</p><strong>' + brlNum(s.maximo) + '</strong></div></div>';
        var meu = estado.meuPreco ? centavosParaNum(R.parseDinheiro(estado.meuPreco)) : null;
        var lo = Math.log10(Math.max(s.minimo, 0.01)), hi = Math.log10(Math.max(s.maximo, meu || 0, 0.02));
        var pos = function (v) { return hi === lo ? 50 : 3 + 94 * (Math.log10(Math.max(v, 0.01)) - lo) / (hi - lo); };
        h += '<p class="small muted" style="margin-top:18px">Distribuição dos preços unitários (escala logarítmica). Linha verde: mediana.' + (meu ? ' Linha laranja: preço proposto.' : '') + '</p><div class="strip" aria-hidden="true">' +
          d.compras.map(function (x) { return '<i style="left:' + pos(x.preco).toFixed(2) + '%"></i>'; }).join('') +
          '<span class="med" style="left:' + pos(s.mediana).toFixed(2) + '%"></span>' + (meu ? '<span class="you" style="left:' + pos(meu).toFixed(2) + '%"></span>' : '') + '</div>';
        if (meu) {
          var dif = (meu / s.mediana - 1) * 100;
          h += banner(dif > 20 ? 'warn' : 'info', 'Preço proposto ' + brlNum(meu) + ': ' + (dif >= 0 ? dif.toFixed(0) + '% acima' : Math.abs(dif).toFixed(0) + '% abaixo') + ' da mediana pública', ' Compras públicas têm volumes e condições diferentes; use como referência de mercado, não como regra.');
        }
        var inativos = d.compras.filter(function (x) { return x.situacao && !/^ATIVA$/i.test(x.situacao); });
        if (inativos.length) h += banner('warn', inativos.length === 1 ? '1 compra foi vencida por empresa que hoje não está ativa na Receita Federal' : inativos.length + ' compras foram vencidas por empresas que hoje não estão ativas na Receita Federal', ' Veja os detalhes na tela Fornecedores.');
        h += '<div class="table-wrap" style="margin-top:16px"><table class="table"><thead><tr><th>Data</th><th>Órgão comprador</th><th>UF</th><th class="num">Qtd.</th><th class="num">Preço unitário</th><th>Fornecedor vencedor</th></tr></thead><tbody>' +
          d.compras.slice(0, 25).map(function (x) { return '<tr><td>' + dataBR(x.data) + '</td><td>' + esc(x.orgao) + '</td><td>' + esc(x.uf) + '</td><td class="num">' + (x.quantidade ? Number(x.quantidade).toLocaleString('pt-BR') : '—') + '</td><td class="num"><strong>' + brlNum(x.preco) + '</strong></td><td class="small">' + esc(x.fornecedor) + (x.marca ? ' · ' + esc(x.marca) : '') + (x.situacao && !/^ATIVA$/i.test(x.situacao) ? ' ' + chipReceita(x.situacao) : '') + '</td></tr>'; }).join('') +
          '</tbody></table></div>';
      }
      h += '<p class="small muted" style="margin-top:14px">Fonte: ' + esc(d.fonte) + ' · consultado em ' + new Date(d.consultadoEm).toLocaleString('pt-BR') + '.</p></section>';
    }

    h += '<section class="panel"><h2>Outras fontes públicas para pesquisa de preços</h2><div class="grid-2" style="margin-top:14px">' +
      /* O antigo Painel de Preços (paineldeprecos.planejamento.gov.br) foi substituído e hoje bloqueia o acesso. */
      fonteLink('https://www.gov.br/compras/pt-br/sistemas/conheca-o-compras/pesquisa-de-precos', 'Pesquisa de Preços — Compras.gov.br', 'Ferramenta oficial que substituiu o Painel de Preços.') +
      fonteLink('https://catalogo.compras.gov.br/cnbs-web/busca', 'Catálogo de materiais (CATMAT)', 'Encontre o código do item para pesquisar o preço aqui.') +
      fonteLink('https://pncp.gov.br/app/atas?' + (c && c.dados && c.dados.descricao ? 'q=' + encodeURIComponent(c.dados.descricao.split(/[,;]/)[0].slice(0, 60)) + '&' : '') + 'pagina=1', 'PNCP — Atas de registro de preço', c && c.dados && c.dados.descricao ? 'Atas com “' + c.dados.descricao.split(/[,;]/)[0].slice(0, 40) + '” em todos os entes públicos.' : 'Atas, editais e contratos de todos os entes públicos.') +
      fonteLink('https://dadosabertos.compras.gov.br/swagger-ui/index.html', 'Compras.gov.br — Dados Abertos', 'API usada nesta tela (catálogo e pesquisa de preço).') +
      fonteLink('https://portaldatransparencia.gov.br/', 'Portal da Transparência', 'Despesas, contratos e fornecedores do governo federal.') +
      '</div></section>';
    view.innerHTML = h;
  }
  function fonteLink(url, nome, desc) {
    return '<a class="quick" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"><div><h3>' + esc(nome) + ' ↗</h3><p>' + esc(desc) + '</p></div></a>';
  }
  function consultarPrecos(codigo) {
    estado.precoConsulta = { codigo: codigo, carregando: true };
    if (rota().nome === 'precos') rerender();
    F.consultarPrecos(codigo).then(function (d) { estado.precoConsulta = { codigo: codigo, dados: d }; estado.precos[codigo] = d; })
      .catch(function (e) { estado.precoConsulta = { codigo: codigo, erro: e.message, semServidor: e.semServidor }; })
      .then(function () { if (rota().nome === 'precos') rerender(); });
  }

  /* ================= DECISÕES ================= */
  function telaDecisoes() {
    topo('Decisões', 'Registro de decisões', '<button class="btn btn-line btn-sm" type="button" data-act="exportar-decisoes">Exportar</button><button class="btn btn-grad btn-sm" type="button" data-act="nova-decisao">Nova decisão</button>');
    var todas = DB.listarDecisoes();
    var f = estado.filtroDecisoes;
    var lista = todas.filter(function (d) { return f === 'todas' || (f === 'projeto' ? d.fixa : !d.fixa); });
    var h = '<div class="row" style="justify-content:space-between"><div class="seg" role="group" aria-label="Filtrar decisões">' +
      [['todas', 'Todas (' + todas.length + ')'], ['projeto', 'Do projeto'], ['registradas', 'Registradas na plataforma']].map(function (o) { return '<button type="button" data-act="filtro-dec" data-f="' + o[0] + '" aria-pressed="' + (f === o[0]) + '">' + o[1] + '</button>'; }).join('') +
      '</div><p class="small muted">As decisões do projeto vêm do PRD, do Tech Design e do protótipo. As registradas ficam neste navegador.</p></div>';
    if (!lista.length) h += '<section class="panel"><div class="empty"><img src="assets/img/icone-transparencia.png" alt=""><h3>Nenhuma decisão registrada ainda</h3><p>Conclua uma análise e use "Registrar decisão" no relatório, ou crie uma decisão manualmente.</p></div></section>';
    lista.slice().reverse().forEach(function (d) {
      var stCls = d.status === 'Adotada' || d.status === 'Registrada' ? 'chip-ok' : d.status === 'Proposta' ? 'chip-pend' : 'chip-excl';
      h += '<article class="panel dec' + (d.fixa ? ' fixa' : '') + '"><div class="row" style="justify-content:space-between"><div><p class="small muted">' + esc(d.id) + ' · ' + dataBR(d.data) + (d.origem ? ' · ' + esc(d.origem) : '') + '</p><h2>' + esc(d.titulo) + '</h2></div><div class="row"><span class="chip ' + stCls + '">' + esc(d.status) + '</span>' +
        (d.analiseId ? '<a class="btn btn-line btn-sm" href="#/analise/' + esc(d.analiseId) + '/5">Ver análise</a>' : '') +
        (!d.fixa ? '<button class="btn btn-danger btn-sm" type="button" data-act="excluir-decisao" data-id="' + esc(d.id) + '">Excluir</button>' : '') + '</div></div><dl>' +
        [['Contexto', d.contexto], ['Decisão', d.decisao], ['Alternativas', d.alternativas], ['Consequências', d.consequencias], ['Responsável', d.responsavel]].filter(function (x) { return x[1]; })
          .map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl></article>';
    });
    view.innerHTML = h;
  }

  function abrirModal(html, aoEnviar) {
    var dlg = document.getElementById('modal');
    dlg.innerHTML = '<form class="modal-in" method="dialog" novalidate>' + html + '</form>';
    var form = dlg.querySelector('form');
    form.addEventListener('submit', function (e) {
      var botao = e.submitter && e.submitter.value;
      if (botao === 'cancelar') return;
      e.preventDefault();
      if (aoEnviar(form) !== false) dlg.close();
    });
    dlg.showModal();
    var primeiro = form.querySelector('input, select, textarea'); if (primeiro) primeiro.focus();
  }

  function modalNovaDecisao() {
    abrirModal('<h2>Nova decisão</h2>' +
      '<div class="field"><label for="d-titulo">Título</label><input class="input" id="d-titulo" name="titulo" required></div>' +
      '<div class="field"><label for="d-contexto">Contexto</label><textarea class="textarea" id="d-contexto" name="contexto" style="min-height:70px"></textarea></div>' +
      '<div class="field"><label for="d-decisao">Decisão</label><textarea class="textarea" id="d-decisao" name="decisao" style="min-height:70px" required></textarea></div>' +
      '<div class="field"><label for="d-alt">Alternativas consideradas</label><input class="input" id="d-alt" name="alternativas"></div>' +
      '<div class="field"><label for="d-cons">Consequências</label><input class="input" id="d-cons" name="consequencias"></div>' +
      '<div class="grid-2"><div class="field"><label for="d-resp">Responsável</label><input class="input" id="d-resp" name="responsavel" value="' + esc((window.PRApp.usuario || {}).nome || '') + '"></div><div class="field"><label for="d-st">Status</label><select class="select" id="d-st" name="status"><option>Proposta</option><option>Adotada</option><option>Substituída</option></select></div></div>' +
      '<p class="err" data-erro></p><div class="row" style="justify-content:flex-end"><button class="btn btn-line btn-sm" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-grad btn-sm" type="submit">Salvar decisão</button></div>',
      function (form) {
        var v = function (n) { return form.elements[n].value.trim(); };
        if (!v('titulo') || !v('decisao')) { form.querySelector('[data-erro]').textContent = 'Preencha o título e a decisão.'; return false; }
        DB.salvarDecisao({ titulo: v('titulo'), contexto: v('contexto'), decisao: v('decisao'), alternativas: v('alternativas'), consequencias: v('consequencias'), responsavel: v('responsavel'), status: v('status'), origem: 'Plataforma' });
        toast('Decisão registrada.'); rerender();
      });
  }

  function modalRegistrarCompra(a) {
    var res = R.analisar(a);
    if (!res.recomendacao || res.provisoria) { toast('Resolva as pendências antes de registrar a decisão.'); return; }
    var opcoes = (res.rankingEconomico || res.rankingBase).map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === res.recomendacao.id ? ' selected' : '') + '>' + esc(p.fornecedor) + ' · ' + R.formatarBRL(p.D) + '</option>'; }).join('');
    abrirModal('<h2>Registrar decisão de compra</h2><p class="muted small">Recomendação das regras: <strong>' + esc(res.recomendacao.fornecedor) + '</strong>. Se escolher outra proposta, explique o motivo.</p>' +
      '<div class="field"><label for="c-forn">Proposta escolhida</label><select class="select" id="c-forn" name="forn">' + opcoes + '</select></div>' +
      '<div class="field"><label for="c-just">Justificativa</label><textarea class="textarea" id="c-just" name="just" style="min-height:90px" placeholder="Ex.: menor custo esperado com as premissas informadas; prazo atende."></textarea></div>' +
      '<div class="field"><label for="c-resp">Responsável</label><input class="input" id="c-resp" name="resp" placeholder="Nome de quem decide"></div>' +
      '<p class="err" data-erro></p><div class="row" style="justify-content:flex-end"><button class="btn btn-line btn-sm" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-grad btn-sm" type="submit">Registrar</button></div>',
      function (form) {
        var escolhida = res.propostas.find(function (p) { return p.id === form.elements.forn.value; });
        var just = form.elements.just.value.trim();
        var diverge = escolhida.id !== res.recomendacao.id;
        if (diverge && just.length < 15) { form.querySelector('[data-erro]').textContent = 'A escolha difere da recomendação: escreva uma justificativa (mínimo de 15 caracteres).'; return false; }
        var alc = R.alcada(escolhida.D);
        DB.salvarDecisao({
          titulo: 'Compra ' + (a.requisicao.codigo || a.id) + ': ' + escolhida.fornecedor,
          contexto: a.requisicao.quantidade + ' × ' + a.requisicao.item + ', prazo máximo ' + a.requisicao.prazoMaximo + ' dias. ' + res.validas.length + ' válida(s), ' + res.eliminadas.length + ' eliminada(s). Critério: ' + (res.criterio === 'economico' ? 'custo esperado' + (res.hipotetico ? ' (cenário hipotético)' : '') : 'custo direto') + '.',
          decisao: 'Escolhida ' + escolhida.fornecedor + ' por ' + R.formatarBRL(escolhida.D) + ' de custo direto.' + (diverge ? ' Diverge da recomendação (' + res.recomendacao.fornecedor + ').' : ' Segue a recomendação das regras.') + (just ? ' Justificativa: ' + just : ''),
          alternativas: res.validas.filter(function (p) { return p.id !== escolhida.id; }).map(function (p) { return p.fornecedor + ' (' + R.formatarBRL(p.D) + ')'; }).join('; ') || 'Nenhuma outra válida.',
          consequencias: 'Alçada indicada: ' + alc.papel + ' (' + alc.faixa + '). Indicação não equivale a aprovação; nenhum pedido foi enviado.',
          responsavel: form.elements.resp.value.trim(), status: 'Registrada', origem: 'Análise ' + a.id, analiseId: a.id
        });
        a.status = 'concluida'; DB.salvarAnalise(a);
        toast('Decisão registrada na aba Decisões.'); rerender();
      });
  }

  /* ================= AJUDA ================= */
  function telaAjuda() {
    topo('Ajuda', 'Como usar e o que está implementado');
    var h = '<section class="panel"><h2>Como usar</h2><ol style="line-height:1.9;margin:12px 0 0;padding-left:20px">' +
      '<li><strong>Requisição:</strong> item, quantidade, prazo máximo e, se quiser, requisitos técnicos e o código CATMAT.</li>' +
      '<li><strong>Propostas:</strong> envie os e-mails (.txt), as propostas em PDF ou cole o texto. Os campos extraídos aparecem com o trecho de origem; revise, corrija e confirme cada proposta.</li>' +
      '<li><strong>Comparação:</strong> custo direto, eliminações por prazo ou requisito, pendências e ranking-base.</li>' +
      '<li><strong>Risco:</strong> informe p, L e a fonte para cada válida e compare os dois rankings lado a lado.</li>' +
      '<li><strong>Relatório:</strong> relatório completo ou resumo para o aprovador, exportação em JSON, impressão e registro da decisão.</li></ol></section>';
    h += '<section class="panel"><h2>Critérios de aceite do PRD cobertos</h2><div class="table-wrap" style="margin-top:12px"><table class="table"><thead><tr><th>Critério</th><th>Onde ver</th></tr></thead><tbody>' +
      [['CA01, CA02, CA04', 'Comparação: custo direto e desempate por prazo, nome e ID'], ['CA03, CA07', 'Comparação: eliminação por prazo e ausência de recomendação'], ['CA05, CA06, CA17, CA21', 'Alçada pelo custo direto (5.000,00 / 5.000,01 / 20.000,00 / 20.000,01)'],
        ['CA08', 'Requisição: quantidade zero, negativa ou fracionária'], ['CA09', 'Propostas: arquivo vazio, grande demais ou de outro tipo'], ['CA10, CA11', 'Propostas: campos com trecho de origem; ausência nunca vira zero'],
        ['CA12, CA13, CA14, CA15', 'Risco: custo esperado, sensibilidade L = 0, validação de p e L, ranking econômico indisponível'], ['CA16', 'Requisitos técnicos: não atende elimina; não verificado fica pendente'],
        ['CA18', 'Falha na extração de um e-mail não afeta os demais; preenchimento manual'], ['CA19', 'Relatório com entradas, fontes, rankings, alçada e versão das regras'], ['CA20', 'Resultado provisório com proposta pendente']]
        .map(function (x) { return '<tr><td><strong>' + x[0] + '</strong></td><td>' + x[1] + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="small muted" style="margin-top:10px">Os testes automáticos destas regras estão em <a href="testes.html">testes.html</a>.</p></section>';
    h += '<section class="panel"><h2>Privacidade e limites</h2><ul style="line-height:1.8;margin:10px 0 0;padding-left:20px"><li>As análises ficam salvas só neste navegador (localStorage). Nada é enviado a servidores.</li>' +
      '<li>As consultas públicas enviam apenas o CNPJ ou o código CATMAT.</li><li>A extração é local, por regras; o contrato está pronto para um adaptador de IA no futuro.</li>' +
      '<li>Fora do escopo: login, envio de pedidos, aprovação automática, integração com ERP, pagamentos, PDF/imagens, múltiplos itens ou moedas.</li>' +
      '<li><button class="btn btn-danger btn-sm" type="button" data-act="limpar">Apagar todos os dados locais</button></li></ul></section>';
    view.innerHTML = h;
  }

  /* ================= EVENTOS ================= */
  function setCampo(caminho, valor, el) {
    var a = estado.analise; if (!a) return;
    var p = caminho.split('.');
    if (p[0] === 'req') {
      if (p[1] === 'requisito') { var rq = a.requisicao.requisitos.find(function (x) { return x.id === p[2]; }); if (rq) rq.nome = valor; }
      else a.requisicao[p[1]] = valor.trim();
    } else if (p[0] === 'prop') {
      var pr = a.propostas.find(function (x) { return x.id === p[1]; }); if (!pr) return;
      if (p[2] === 'req') { pr.requisitos[p[3]] = valor || null; }
      else if (p[2] === 'itemConfere' || p[2] === 'quantidadeConfere') { pr[p[2]] = valor === 'sim' ? true : valor === 'nao' ? false : null; }
      else {
        pr[p[2]] = p[2] === 'cnpj' ? valor.replace(/\D/g, '') : valor.trim();
        pr.origem[p[2]] = 'manual';
        if (['preco', 'frete', 'prazo', 'fornecedor'].indexOf(p[2]) >= 0) pr.confirmada = false;
      }
    } else if (p[0] === 'risco') {
      a.riscos[p[1]] = a.riscos[p[1]] || { natureza: 'Hipótese' };
      a.riscos[p[1]][p[2]] = valor;
    }
    DB.salvarAnalise(a);
    rerender();
  }

  view.addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'arquivos') { lerArquivos(el.files); el.value = ''; return; }
    var f = el.getAttribute('data-field');
    if (f) setCampo(f, el.value, el);
  });

  view.addEventListener('submit', function (e) {
    var tipo = e.target.getAttribute('data-form');
    if (!tipo) return;
    e.preventDefault();
    if (tipo === 'cnpj') consultarCNPJ(document.getElementById('cnpj-in').value);
    if (tipo === 'precos') { estado.meuPreco = document.getElementById('meu-preco').value.trim(); consultarPrecos(document.getElementById('catmat-in').value.replace(/\D/g, '')); }
  });

  // Planilha .csv vira texto: "Frete;R$ 250,00" -> "Frete: R$ 250,00"; tabelas viram células com " | ".
  function textoDeCsv(texto) {
    var linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/);
    var amostra = linhas.find(function (l) { return l.trim(); }) || '';
    var sep = [';', ',', '\t'].reduce(function (m, c) { return amostra.split(c).length > amostra.split(m).length ? c : m; }, ';');
    if (amostra.indexOf(sep) < 0) return texto;
    return linhas.map(function (l) {
      var cel = [], atual = '', aspas = false;
      for (var i = 0; i < l.length; i++) {
        var ch = l[i];
        if (ch === '"') { if (aspas && l[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas; }
        else if (ch === sep && !aspas) { cel.push(atual.trim()); atual = ''; }
        else atual += ch;
      }
      cel.push(atual.trim());
      while (cel.length && !cel[cel.length - 1]) cel.pop();
      if (!cel.length) return '';
      return cel.length === 2 ? cel[0] + ': ' + cel[1] : cel.join(' | ');
    }).join('\n');
  }

  function lerArquivos(files) {
    var a = estado.analise; if (!a) return;
    var lista = Array.prototype.slice.call(files || []);
    var erros = [];
    var pendentes = lista.length;
    if (!pendentes) return;
    if (a.propostas.length + lista.length > 20) { toast('Limite de 20 propostas por análise.'); return; }
    lista.forEach(function (file) {
      var fim = function () { if (--pendentes === 0) { DB.salvarAnalise(a); rerender(); if (erros.length) toast(erros.join(' ')); else toast(lista.length + ' arquivo(s) lido(s).'); } };
      var ehPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
      if (!ehPdf && !/\.(txt|csv)$/i.test(file.name) && file.type !== 'text/plain' && file.type !== 'text/csv') { erros.push(file.name + ': use arquivos .txt, .csv ou .pdf.'); return fim(); }
      if (file.size === 0) { erros.push(file.name + ': arquivo vazio.'); return fim(); }
      if (ehPdf) {
        if (!window.PRPdf) { erros.push(file.name + ': leitor de PDF indisponível.'); return fim(); }
        window.PRPdf.extrairTexto(file).then(function (texto) { adicionarProposta(a, texto, file.name); fim(); },
          function (e) { erros.push(file.name + ': ' + e.message); fim(); });
        return;
      }
      if (file.size > X.LIMITE_BYTES) { erros.push(file.name + ': maior que 100 KB.'); return fim(); }
      var rd = new FileReader();
      rd.onload = function () { var t = String(rd.result); if (/\.csv$/i.test(file.name)) t = textoDeCsv(t); adicionarProposta(a, t, file.name); fim(); };
      rd.onerror = function () { erros.push(file.name + ': não foi possível ler.'); fim(); };
      rd.readAsText(file, 'utf-8');
    });
  }

  view.addEventListener('dragover', function (e) { var d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  view.addEventListener('dragleave', function (e) { var d = e.target.closest && e.target.closest('#drop'); if (d) d.classList.remove('over'); });
  view.addEventListener('drop', function (e) { var d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.remove('over'); lerArquivos(e.dataTransfer.files); } });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.getAttribute('data-act'), id = b.getAttribute('data-id'), a = estado.analise;
    var prop = a && id ? a.propostas.find(function (x) { return x.id === id; }) : null;
    switch (act) {
      case 'exemplo': abrirExemplo(b.getAttribute('data-ex')); break;
      case 'excluir-analise':
        if (confirm('Excluir esta análise? Esta ação não pode ser desfeita.')) { DB.excluirAnalise(id); toast('Análise excluída.'); rerender(); }
        break;
      case 'add-requisito': a.requisicao.requisitos.push({ id: 'r' + Date.now().toString(36), nome: '' }); DB.salvarAnalise(a); rerender(); break;
      case 'del-requisito':
        a.requisicao.requisitos = a.requisicao.requisitos.filter(function (x) { return x.id !== id; });
        a.propostas.forEach(function (p) { delete p.requisitos[id]; }); DB.salvarAnalise(a); rerender(); break;
      case 'gmail-ligar':
        a.gmail = a.gmail || { vistas: [], itens: [] }; a.gmail.ativo = true; a.gmail.erro = null;
        DB.salvarAnalise(a); rerender(); sincronizarGmail(a, true); break;
      case 'gmail-desligar': a.gmail.ativo = false; DB.salvarAnalise(a); rerender(); toast('Recebimento pelo Gmail desligado.'); break;
      case 'gmail-buscar': sincronizarGmail(a, true); break;
      case 'gmail-varrer': varrerGmail(a); break;
      case 'gmail-importar': importarSelecionadas(a); break;
      case 'colar':
        var txt = document.getElementById('colar').value;
        if (!txt.trim()) { toast('Cole o texto de um e-mail primeiro.'); break; }
        if (a.propostas.length >= 20) { toast('Limite de 20 propostas por análise.'); break; }
        adicionarProposta(a, txt, 'texto colado'); DB.salvarAnalise(a); rerender(); toast('Proposta adicionada. Revise os campos.'); break;
      case 'manual':
        if (a.propostas.length >= 20) { toast('Limite de 20 propostas por análise.'); break; }
        a.propostas.push({ id: DB.novoId('P'), arquivo: 'entrada manual', texto: '', fornecedor: 'Fornecedor ' + (a.propostas.length + 1), preco: '', frete: '', prazo: '', quantidade: '', cnpj: '', pagamento: '', evidencias: {}, origem: { fornecedor: 'manual' }, avisos: [], erro: null, itemConfere: null, quantidadeConfere: null, requisitos: {}, confirmada: false, excluida: false });
        DB.salvarAnalise(a); rerender(); break;
      case 'confirmar': confirmarProposta(a, prop); DB.salvarAnalise(a); rerender(); break;
      case 'confirmar-atribuicao':
        if (prop && prop.origemEmail) { prop.origemEmail.atribuicaoConfirmada = true; DB.salvarAnalise(a); rerender(); toast('Proposta ligada à ' + (prop.origemEmail.codigo || 'requisição') + '.'); }
        break;
      case 'confirmar-todas': a.propostas.forEach(function (p) { if (!p.excluida) confirmarProposta(a, p, true); }); DB.salvarAnalise(a); rerender(); break;
      case 'desconfirmar': prop.confirmada = false; DB.salvarAnalise(a); rerender(); break;
      case 'excluir-prop':
        var motivo = prompt('Motivo da exclusão de ' + prop.fornecedor + ' (fica registrado no relatório):', 'Dados incompletos não resolvidos');
        if (motivo !== null) { prop.excluida = true; prop.motivoExclusao = 'Excluída pelo comprador: ' + (motivo.trim() || 'sem motivo informado') + '.'; DB.salvarAnalise(a); rerender(); }
        break;
      case 'reincluir': prop.excluida = false; DB.salvarAnalise(a); rerender(); break;
      case 'remover-prop':
        if (confirm('Remover ' + prop.fornecedor + ' desta análise?')) { a.propostas = a.propostas.filter(function (x) { return x.id !== id; }); delete a.riscos[id]; DB.salvarAnalise(a); rerender(); }
        break;
      case 'ref-precos':
        var cod = a.requisicao.catmat;
        estado.precos[cod] = { carregando: true };
        F.consultarPrecos(cod).then(function (d) { estado.precos[cod] = d; }).catch(function (err) { estado.precos[cod] = { erro: err.message }; }).then(rerender);
        toast('Consultando compras públicas…'); break;
      case 'l-todos':
        var L = document.getElementById('l-todos').value;
        if (R.parseDinheiro(L) === null) { toast('Informe um valor em reais, ex.: 20.000,00'); break; }
        R.analisar(a).validas.forEach(function (p) { a.riscos[p.id] = Object.assign({ natureza: 'Hipótese' }, a.riscos[p.id], { L: L }); });
        DB.salvarAnalise(a); rerender(); break;
      case 'l-zero':
        R.analisar(a).validas.forEach(function (p) { a.riscos[p.id] = Object.assign({ natureza: 'Hipótese', fonte: 'Teste de sensibilidade' }, a.riscos[p.id], { L: '0,00' }); });
        DB.salvarAnalise(a); rerender(); toast('L = 0 para todas: o ranking econômico volta a ser o de custo direto.'); break;
      case 'modo': estado.modoRelatorio = b.getAttribute('data-modo'); rerender(); break;
      case 'exportar': exportar(a); break;
      case 'imprimir': window.print(); break;
      case 'registrar': modalRegistrarCompra(a); break;
      case 'cnpj-ex': consultarCNPJ(b.getAttribute('data-cnpj')); if (rota().nome !== 'fornecedores') ir('#/fornecedores'); break;
      case 'forn-banco-atualizar': carregarFornBanco(true); rerender(); break;
      case 'catmat-ex': estado.meuPreco = ''; consultarPrecos(b.getAttribute('data-codigo')); break;
      case 'filtro-dec': estado.filtroDecisoes = b.getAttribute('data-f'); rerender(); break;
      case 'nova-decisao': modalNovaDecisao(); break;
      case 'excluir-decisao': if (confirm('Excluir esta decisão registrada?')) { DB.excluirDecisao(id); rerender(); } break;
      case 'exportar-decisoes':
        var md = '# Registro de decisões — ProcureRisk\n\n' + DB.listarDecisoes().map(function (d) {
          return '## ' + d.id + ' — ' + d.titulo + '\n\n- Data: ' + d.data + '\n- Status: ' + d.status + (d.origem ? '\n- Origem: ' + d.origem : '') + '\n\n' +
            [['Contexto', d.contexto], ['Decisão', d.decisao], ['Alternativas', d.alternativas], ['Consequências', d.consequencias], ['Responsável', d.responsavel]].filter(function (x) { return x[1]; }).map(function (x) { return '**' + x[0] + ':** ' + x[1]; }).join('\n\n');
        }).join('\n\n---\n\n') + '\n';
        var blob = new Blob([md], { type: 'text/markdown' }); var u = URL.createObjectURL(blob);
        var l = document.createElement('a'); l.href = u; l.download = 'decisoes-procurerisk.md'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
        toast('Decisões exportadas em Markdown.'); break;
      default:
        if (window.PRApp.acoes[act]) window.PRApp.acoes[act](b, e);
        break;
      case 'limpar':
        if (confirm('Apagar todas as análises e decisões registradas neste navegador (' + TEXTO_MODO[DB.modo()].titulo.toLowerCase() + ')?')) { localStorage.removeItem(DB.chaveAnalises()); localStorage.removeItem(DB.chaveAnalises().replace('analises', 'decisoes')); toast('Dados locais apagados.'); ir('#/inicio'); }
        break;
      case 'modo-dados': trocarModo(b.getAttribute('data-m')); break;
    }
  });

  function confirmarProposta(a, p, emLote) {
    if (!p) return;
    if (p.origemEmail && p.origemEmail.codigoOrigem === 'conversa' && !p.origemEmail.atribuicaoConfirmada) {
      if (!emLote) toast('Confirme primeiro se a proposta é da ' + (p.origemEmail.codigo || 'requisição') + '.');
      return;
    }
    p.confirmada = true;
    if (p.itemConfere === null) p.itemConfere = true;
    if (p.quantidadeConfere === null) {
      if (!p.quantidade || String(p.quantidade) === String(a.requisicao.quantidade)) p.quantidadeConfere = true;
      else if (!emLote) toast('A quantidade citada difere da solicitada. Indique se confere.');
    }
  }

  /* ---------- Status das fontes ---------- */
  F.servidorLocal().then(function (ok) {
    var el = document.getElementById('status-fontes');
    if (el) el.innerHTML = '<span><span class="dot-status on"></span>CNPJ: BrasilAPI</span><span><span class="dot-status' + (ok ? ' on' : '') + '"></span>Preços públicos: ' + (window.PR_DEMO ? 'cópia do banco' : ok ? 'conectado' : 'requer servidor local') + '</span>';
  });

  /* ---------- Ponte para as telas em inicio.js ---------- */
  window.PRApp = { telas: {}, acoes: {}, esc: esc, topo: topo, toast: toast, banner: banner, ir: ir, rerender: rerender, brl: brlNum, dataBR: dataBR,
    view: view, estado: estado, bannerModo: bannerModo, trocarModo: trocarModo, resumoAnalise: resumoAnalise, abrirExemplo: abrirExemplo, importarDoGmail: importarDoGmail, abrirModal: abrirModal, usuario: null, extrair: function (t, f) { return X.extrair(t, f); } };

  window.addEventListener('hashchange', render);
  document.addEventListener('DOMContentLoaded', render);
})();
