/* ProcureRisk Nexus — período, histórico de preços, árvore por tema e galeria de fornecedores.
   Tudo sai das requisições salvas neste navegador. A data de uma proposta é a do e-mail (quando veio do
   Gmail) ou a da requisição. Os preços aparecem como foram confirmados; mínimos, médias e variações são
   contas simples feitas aqui, no código, e nunca pela IA (D01). Preço ausente não entra no histórico (D04). */
(() => {
  const A = window.PRApp, DB = window.PRDados, R = window.PRRegras, e = A.esc;
  const CHAVE_PER = 'procurerisk.nexus.periodo';
  /* Paleta categórica validada (ordem fixa; a cor segue o fornecedor dentro do gráfico, nunca a posição). */
  const CORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
  const PERIODOS = [['1m', 'Último mês'], ['3m', 'Últimos 3 meses'], ['6m', 'Últimos 6 meses'], ['12m', 'Últimos 12 meses'], ['24m', 'Últimos 24 meses'], ['tudo', 'Todo o histórico'], ['custom', 'Personalizado…']];
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const DIA = 86400000;

  /* ---------- Texto e números ---------- */
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const palavras = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
  const raiz = w => w.length >= 6 ? w.slice(0, 5) : w.replace(/s$/, '');
  const raizes = s => palavras(s).filter(w => w.length >= 3 && /[a-z]/.test(w)).map(raiz);
  const mesAno = d => MES[d.getMonth()] + '/' + String(d.getFullYear()).slice(2);
  const diaBR = d => d.toLocaleDateString('pt-BR');
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const brl = c => c == null ? '—' : R.formatarBRL(BigInt(Math.round(Number(c))));
  const pct = (de, para) => { const v = (para - de) / de * 100; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; };
  const seta = (de, para) => para > de ? '↑' : para < de ? '↓' : '→';
  const iniciais = n => palavras(n).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : (p || s + 's'));

  /* ---------- Período escolhido pelo comprador ---------- */
  function periodo() { try { return JSON.parse(localStorage.getItem(CHAVE_PER)) || { tipo: '12m' }; } catch (_) { return { tipo: '12m' }; } }
  function salvarPeriodo(p) { localStorage.setItem(CHAVE_PER, JSON.stringify(p)); }
  function limites(p = periodo()) {
    if (p.tipo === 'tudo') return [null, null];
    if (p.tipo === 'custom') return [p.de ? new Date(p.de + 'T00:00:00') : null, p.ate ? new Date(p.ate + 'T23:59:59') : null];
    const d = new Date(); d.setMonth(d.getMonth() - (parseInt(p.tipo, 10) || 12)); return [d, null];
  }
  const noPeriodo = (data, lim = limites()) => (!lim[0] || data >= lim[0]) && (!lim[1] || data <= lim[1]);
  function rotuloPeriodo(p = periodo()) {
    if (p.tipo === 'custom') return 'de ' + (p.de ? diaBR(new Date(p.de + 'T12:00')) : 'o início') + ' até ' + (p.ate ? diaBR(new Date(p.ate + 'T12:00')) : 'hoje');
    return { '1m': 'no último mês', '3m': 'nos últimos 3 meses', '6m': 'nos últimos 6 meses', '12m': 'nos últimos 12 meses', '24m': 'nos últimos 24 meses', tudo: 'em todo o histórico' }[p.tipo] || 'nos últimos 12 meses';
  }

  /* ---------- Cotações: uma linha por proposta com preço ---------- */
  const cache = new Map();
  function analisar(a) { const k = a.id + '|' + a.atualizadaEm; if (!cache.has(k)) cache.set(k, R.analisar(a)); return cache.get(k); }
  const chaveForn = p => palavras(p.fornecedor).join(' ') || (p.cnpj || '').replace(/\D/g, '') || p.id;
  const chaveItem = r => palavras(r.item).join(' ') || '—';
  function dataDe(a, p) { const d = new Date((p.origemEmail && p.origemEmail.data) || a.criadaEm); return isNaN(d) ? new Date(a.criadaEm) : d; }
  const dataReq = a => new Date(a.criadaEm);

  function cotacoes(lim) {
    const out = [];
    DB.listarAnalises().forEach(a => {
      const res = analisar(a);
      const comD = a.propostas.map((p, i) => ({ p, v: res.propostas[i] || {} })).filter(x => !x.p.excluida && x.v.D != null).sort((x, y) => (x.v.D < y.v.D ? -1 : x.v.D > y.v.D ? 1 : 0));
      a.propostas.forEach((p, i) => {
        if (p.excluida) return;
        const preco = R.parseDinheiro(p.preco); if (preco === null) return;
        const data = dataDe(a, p); if (lim && !noPeriodo(data, lim)) return;
        const v = res.propostas[i] || {};
        const pos = comD.findIndex(x => x.p.id === p.id);
        out.push({ a, p, data, preco: Number(preco), D: v.D, situacao: v.situacao, venceu: !!(res.recomendacao && res.recomendacao.id === p.id),
          pos: pos >= 0 ? pos + 1 : null, total: comD.length, forn: p.fornecedor || 'Sem nome', fk: chaveForn(p), cnpj: p.cnpj || '',
          item: a.requisicao.item || 'Sem item', ik: chaveItem(a.requisicao), catmat: a.requisicao.catmat || '' });
      });
    });
    return out.sort((x, y) => x.data - y.data);
  }

  function mesmoItem(r, c) {
    if (r.catmat && c.catmat && r.catmat === c.catmat) return true;
    const x = new Set(raizes(r.item)), y = new Set(raizes(c.item));
    if (!x.size || !y.size) return false;
    let comum = 0; x.forEach(w => { if (y.has(w)) comum++; });
    return comum / (x.size + y.size - comum) >= 0.6;
  }
  function temaCombina(termos, item) { const r = raizes(item); return termos.some(t => r.indexOf(t) >= 0); }

  function agrupar(lista, chave) { const m = new Map(); lista.forEach(c => { const k = chave(c); if (!m.has(k)) m.set(k, []); m.get(k).push(c); }); return m; }

  /* Resumo de um fornecedor num item: primeira, última, menor e maior cotação. */
  function resumo(lista) {
    const ord = lista.slice().sort((x, y) => x.data - y.data);
    const min = ord.reduce((m, c) => c.preco < m.preco ? c : m, ord[0]), max = ord.reduce((m, c) => c.preco > m.preco ? c : m, ord[0]);
    return { primeira: ord[0], ultima: ord[ord.length - 1], min, max, n: ord.length, ord };
  }

  /* ---------- Barra comum: abas da Nexus + período ---------- */
  function barra(ativo, extra) {
    const p = periodo();
    const abas = [['req', 'Árvore da requisição', '#/nexus'], ['tema', 'Árvore por tema', '#/nexus/tema'], ['forn', 'Galeria de fornecedores', '#/nexus/fornecedores'], ['chronos', 'Chronos 3D', '#/nexus/chronos'], ['espacial', 'Chronos Espacial', '#/nexus/espacial']];
    return `<div class="nx-barra"><nav class="nx-abas" aria-label="Visões da Nexus">${abas.map(([k, t, h]) => `<a href="${h}"${k === ativo ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
      <div class="nx-periodo"><label for="nx-per">Comparar</label><select class="select" id="nx-per">${PERIODOS.map(([k, t]) => `<option value="${k}"${k === p.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <span class="nx-custom"${p.tipo === 'custom' ? '' : ' hidden'}><input class="input" type="date" id="nx-de" value="${e(p.de || '')}" aria-label="De"><span>até</span><input class="input" type="date" id="nx-ate" value="${e(p.ate || '')}" aria-label="Até"></span>${extra || ''}<button class="btn btn-line btn-sm nx-cheia-btn" type="button">Tela cheia</button></div></div>`;
  }
  /* Tela cheia na página toda (não no quadro): trocar de requisição, fornecedor ou período não tira dela.
     Sai com Esc ou ao deixar a Nexus. */
  function telaCheia() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  const naNexus = () => location.hash.indexOf('#/nexus') === 0;
  function marcarCheia() {
    const cheia = !!document.fullscreenElement && naNexus();
    document.body.classList.toggle('nx-cheia', cheia);
    document.querySelectorAll('.nx-cheia-btn').forEach(b => { b.textContent = cheia ? 'Sair da tela cheia' : 'Tela cheia'; b.title = cheia ? 'Ou aperte Esc' : ''; });
  }
  document.addEventListener('fullscreenchange', marcarCheia);
  window.addEventListener('hashchange', () => { if (!naNexus() && document.fullscreenElement && document.body.classList.contains('nx-cheia')) document.exitFullscreen(); });

  function ligarBarra(root) {
    root.querySelectorAll('.nx-cheia-btn').forEach(b => b.onclick = telaCheia);
    marcarCheia();
    const sel = root.querySelector('#nx-per'); if (!sel) return;
    sel.onchange = () => {
      const p = periodo(); p.tipo = sel.value;
      if (p.tipo === 'custom' && !p.de) { const d = new Date(); d.setFullYear(d.getFullYear() - 1); p.de = iso(d); p.ate = iso(new Date()); }
      salvarPeriodo(p); A.rerender();
    };
    [['nx-de', 'de'], ['nx-ate', 'ate']].forEach(([id, k]) => { const el = root.querySelector('#' + id); if (el) el.onchange = () => { const p = periodo(); p[k] = el.value; salvarPeriodo(p); A.rerender(); }; });
  }

  /* ---------- Gráfico de linhas (SVG) com linha-guia e leitura ao passar o mouse ---------- */
  let gid = 0;
  function grafico(series, titulo) {
    series = series.filter(s => s.pontos.length);
    if (!series.length) return '';
    const W = 760, H = 260, L = 78, Rt = series.length <= 4 ? 132 : 18, T = 16, B = 34;
    const todos = series.flatMap(s => s.pontos);
    let x0 = Math.min(...todos.map(p => +p.data)), x1 = Math.max(...todos.map(p => +p.data));
    if (x1 - x0 < 20 * DIA) { x0 -= 15 * DIA; x1 += 15 * DIA; }
    let y0 = Math.min(...todos.map(p => p.valor)), y1 = Math.max(...todos.map(p => p.valor));
    const folga = (y1 - y0) * 0.12 || y1 * 0.1 || 100; y0 = Math.max(0, y0 - folga); y1 += folga;
    const X = t => L + (t - x0) / (x1 - x0) * (W - L - Rt), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const ticksY = [0, 1, 2, 3].map(i => y0 + (y1 - y0) * i / 3);
    const ticksX = []; { const d = new Date(x0); d.setDate(1); d.setMonth(d.getMonth() + 1); const passo = Math.max(1, Math.ceil((x1 - x0) / DIA / 30 / 6)); for (; +d <= x1; d.setMonth(d.getMonth() + passo)) ticksX.push(new Date(d)); }
    const id = 'g' + (++gid);
    const dados = series.map(s => ({ n: s.nome, c: s.cor, p: s.pontos.map(p => [+p.data, p.valor, p.rotulo || '']) }));
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(titulo)}" preserveAspectRatio="xMidYMid meet">`;
    svg += ticksY.map(v => `<line x1="${L}" x2="${W - Rt}" y1="${Y(v)}" y2="${Y(v)}" class="grade"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" class="eixo">${e(brl(v))}</text>`).join('');
    svg += ticksX.map(d => `<text x="${X(+d)}" y="${H - 10}" text-anchor="middle" class="eixo">${mesAno(d)}</text>`).join('');
    const finais = [];
    series.forEach(s => {
      const pts = s.pontos.map(p => [X(+p.data), Y(p.valor)]);
      if (pts.length > 1) svg += `<polyline points="${pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${s.cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${s.tracejado ? ' stroke-dasharray="5 4"' : ''}/>`;
      svg += pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="${s.cor}" stroke="#fff" stroke-width="2"/>`).join('');
      if (series.length <= 4) finais.push({ y: pts[pts.length - 1][1], x: pts[pts.length - 1][0], nome: s.nome });
    });
    finais.sort((a, b) => a.y - b.y).forEach((f, i, l) => { if (i && f.y - l[i - 1].y < 14) f.y = l[i - 1].y + 14; });
    svg += finais.map(f => `<text x="${W - Rt + 10}" y="${f.y + 4}" class="rotulo-fim">${e(f.nome.length > 18 ? f.nome.slice(0, 17) + '…' : f.nome)}</text>`).join('');
    svg += `<line class="guia" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/><rect class="alvo" x="${L}" y="${T}" width="${W - L - Rt}" height="${H - T - B}" fill="transparent"/></svg>`;
    const legenda = series.length >= 2 ? `<ul class="nx-legenda">${series.map(s => `<li><i style="border-color:${s.cor}"${s.tracejado ? ' class="tracejado"' : ''}></i>${e(s.nome)}</li>`).join('')}</ul>` : '';
    return `<figure class="nx-grafico" id="${id}" data-g='${e(JSON.stringify({ dados, x0, x1, L, Rt, W }))}'>${legenda}<div class="area">${svg}<div class="dica" hidden></div></div></figure>`;
  }

  function ligarGraficos(root) {
    root.querySelectorAll('.nx-grafico').forEach(fig => {
      const g = JSON.parse(fig.dataset.g), svg = fig.querySelector('svg'), guia = svg.querySelector('.guia'), dica = fig.querySelector('.dica'), alvo = svg.querySelector('.alvo');
      const X = t => g.L + (t - g.x0) / (g.x1 - g.x0) * (g.W - g.L - g.Rt);
      const datas = [...new Set(g.dados.flatMap(s => s.p.map(p => p[0])))].sort((a, b) => a - b);
      function mostrar(ev) {
        const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * g.W;
        const t = datas.reduce((m, d) => Math.abs(X(d) - x) < Math.abs(X(m) - x) ? d : m, datas[0]);
        guia.setAttribute('x1', X(t)); guia.setAttribute('x2', X(t)); guia.setAttribute('visibility', 'visible');
        dica.replaceChildren();
        const cab = document.createElement('div'); cab.className = 'cab'; cab.textContent = diaBR(new Date(t)); dica.appendChild(cab);
        g.dados.forEach(s => {
          const p = s.p.find(q => Math.abs(q[0] - t) < 16 * DIA); if (!p) return;
          const li = document.createElement('div'), k = document.createElement('i'), b = document.createElement('b'), n = document.createElement('span');
          k.style.borderColor = s.c; b.textContent = brl(p[1]); n.textContent = ' ' + s.n + (p[2] ? ' · ' + p[2] : '');
          li.append(k, b, n); dica.appendChild(li);
        });
        dica.hidden = false;
        const px = X(t) / g.W * r.width; dica.style.left = Math.min(Math.max(px + 12, 0), r.width - dica.offsetWidth - 4) + 'px';
      }
      alvo.addEventListener('pointermove', mostrar);
      alvo.addEventListener('pointerleave', () => { guia.setAttribute('visibility', 'hidden'); dica.hidden = true; });
    });
  }

  /* Séries por fornecedor (até 6 cores; o resto fica na tabela). */
  function seriesPorFornecedor(lista, destaque) {
    const grupos = [...agrupar(lista, c => c.fk).values()].sort((x, y) => (destaque && x[0].fk === destaque ? -1 : 0) || y.length - x.length);
    return grupos.slice(0, 6).map((g, i) => ({ nome: g[0].forn, cor: CORES[i], pontos: g.map(c => ({ data: c.data, valor: c.preco, rotulo: c.a.requisicao.codigo || '' })) }));
  }

  function linhaSituacao(c) {
    if (c.venceu) return '<span class="chip chip-ok">recomendada</span>';
    return { valida: '<span class="chip chip-info">válida</span>', eliminada: '<span class="chip chip-elim">eliminada</span>', pendente: '<span class="chip chip-pend">pendente</span>' }[c.situacao] || '';
  }

  function tabela(lista, comFornecedor) {
    return `<div class="table-wrap"><table class="table nx-tab"><thead><tr><th>Data</th><th>Requisição</th>${comFornecedor ? '<th>Fornecedor</th>' : ''}<th class="num">Preço un.</th><th class="num">Qtd.</th><th class="num">Custo direto</th><th>Posição</th><th>Situação</th></tr></thead><tbody>` +
      lista.slice().sort((x, y) => y.data - x.data).map(c => `<tr><td>${diaBR(c.data)}</td><td><a href="#/nexus/${encodeURIComponent(c.a.id)}">${e(c.a.requisicao.codigo || 'Requisição')}</a></td>${comFornecedor ? `<td><a href="#/nexus/fornecedores/${encodeURIComponent(c.fk)}">${e(c.forn)}</a></td>` : ''}<td class="num"><b>${e(brl(c.preco))}</b></td><td class="num">${e(c.a.requisicao.quantidade || '—')}</td><td class="num">${e(c.D != null ? R.formatarBRL(c.D) : '—')}</td><td>${c.pos ? c.pos + 'º de ' + c.total : '—'}</td><td>${linhaSituacao(c)}</td></tr>`).join('') +
      '</tbody></table></div>';
  }

  /* ---------- Bloco "Histórico deste item" dentro da árvore da requisição ---------- */
  function blocoRequisicao(a) {
    const r = a.requisicao, lim = limites();
    const todas = cotacoes(lim).filter(c => mesmoItem(r, c));
    const passadas = todas.filter(c => c.a.id !== a.id), agora = todas.filter(c => c.a.id === a.id);
    let h = `<section class="nx-hist" aria-labelledby="nx-hist-t"><div class="nx-hist-cab"><div><p class="eyebrow">Histórico</p><h3 id="nx-hist-t">${e(r.item || 'Item')} · ${e(rotuloPeriodo())}</h3></div>` +
      `<a class="btn btn-line btn-sm" href="#/nexus/tema/${encodeURIComponent(r.item || '')}">Abrir árvore por tema</a></div>`;
    if (!passadas.length) return h + `<p class="muted">Não há outras cotações deste item ${e(rotuloPeriodo())}. Aumente o período no seletor acima para comparar com orçamentos mais antigos.</p></section>`;
    const res = analisar(a), rec = res.recomendacao && agora.find(c => c.p.id === res.recomendacao.id);
    const melhorAgora = rec || agora.filter(c => c.situacao !== 'eliminada').sort((x, y) => x.preco - y.preco)[0];
    const minHist = passadas.reduce((m, c) => c.preco < m.preco ? c : m, passadas[0]);
    let veredito;
    if (!melhorAgora) veredito = `O menor preço por unidade ${e(rotuloPeriodo())} foi <b>${e(brl(minHist.preco))}</b>, da ${e(minHist.forn)} em ${mesAno(minHist.data)}.`;
    else if (minHist.preco < melhorAgora.preco) veredito = `<b>Já esteve mais barato.</b> ${e(minHist.forn)} cotou <b>${e(brl(minHist.preco))}</b> por unidade em ${mesAno(minHist.data)} (${e(minHist.a.requisicao.codigo || '')}). A melhor proposta de agora, ${e(melhorAgora.forn)} a ${e(brl(melhorAgora.preco))}, está <b>${pct(minHist.preco, melhorAgora.preco)}</b> acima.`;
    else veredito = `<b>Melhor preço do período.</b> ${e(melhorAgora.forn)} a ${e(brl(melhorAgora.preco))} por unidade é o menor valor ${e(rotuloPeriodo())}; o menor anterior foi ${e(brl(minHist.preco))} (${e(minHist.forn)}, ${mesAno(minHist.data)}).`;
    /* Quem está nesta requisição e já cotou antes: quanto mudou. */
    const ultimas = [...agrupar(agora, c => c.fk).values()].map(g => g[g.length - 1]);
    const mudancas = ultimas.map(c => {
      const antes = passadas.filter(x => x.fk === c.fk); if (!antes.length) return null;
      const prim = antes.reduce((m, x) => x.data < m.data ? x : m, antes[0]);
      return { c, prim };
    }).filter(Boolean).sort((x, y) => (y.c.preco / y.prim.preco) - (x.c.preco / x.prim.preco));
    h += `<p class="nx-veredito">${veredito}</p>`;
    if (mudancas.length) h += `<ul class="nx-mudancas">${mudancas.map(m => `<li><a href="#/nexus/fornecedores/${encodeURIComponent(m.c.fk)}">${e(m.c.forn)}</a> <span class="${m.c.preco > m.prim.preco ? 'sobe' : 'cai'}">${seta(m.prim.preco, m.c.preco)} ${pct(m.prim.preco, m.c.preco)}</span> <small>desde ${mesAno(m.prim.data)} (${e(brl(m.prim.preco))} → ${e(brl(m.c.preco))})</small></li>`).join('')}</ul>`;
    h += grafico(seriesPorFornecedor(todas), 'Preço por unidade de ' + (r.item || 'item') + ' ao longo do tempo');
    h += `<details class="nx-detalhe"><summary>Ver as ${passadas.length} cotações anteriores</summary>${tabela(passadas, true)}</details>`;
    return h + '</section>';
  }

  /* ---------- Árvore por tema ---------- */
  function sugestoesTema() {
    const cont = new Map();
    DB.listarAnalises().forEach(a => { const k = a.requisicao.item; if (k) cont.set(k, (cont.get(k) || 0) + 1); });
    return [...cont.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(x => x[0]);
  }

  function tema(termo, itemSel) {
    A.topo('Árvore por tema', 'ProcureRisk Nexus');
    const lim = limites(), termos = raizes(termo);
    let h = `<section class="nx">${barra('tema')}<form class="nx-tema" id="nx-tema-form"><label for="nx-tema-q">Tema</label><div class="row"><input class="input" id="nx-tema-q" placeholder="ex.: sensor, luva, cabo" value="${e(termo)}" autocomplete="off"><button class="btn btn-grad" type="submit">Criar árvore</button></div>` +
      `<p class="muted small">A árvore junta todos os fornecedores que já cotaram o tema, os de agora e os antigos, e compara os preços ${e(rotuloPeriodo())}.</p>` +
      `<div class="row nx-sugestoes">${sugestoesTema().map(s => `<a class="chip chip-btn" href="#/nexus/tema/${encodeURIComponent(s)}">${e(s)}</a>`).join('')}</div></form>`;
    if (!termo || !termos.length) { A.view.innerHTML = h + '</section>'; ligar(A.view); return; }
    const achadas = cotacoes(lim).filter(c => temaCombina(termos, c.item));
    if (!achadas.length) {
      A.view.innerHTML = h + `<div class="panel empty"><h3>Nada sobre “${e(termo)}” ${e(rotuloPeriodo())}</h3><p>Tente outro tema ou aumente o período.</p></div></section>`; ligar(A.view); return;
    }
    const itens = [...agrupar(achadas, c => c.ik).values()].sort((x, y) => y.length - x.length);
    const escolhido = itens.find(g => g[0].ik === itemSel) || itens[0];
    if (itens.length > 1) h += `<div class="nx-itens"><span class="muted small">Itens com esse tema:</span>${itens.map(g => `<a class="chip chip-btn${g === escolhido ? ' ativo' : ''}" href="#/nexus/tema/${encodeURIComponent(termo)}/${encodeURIComponent(g[0].ik)}">${e(g[0].item)} <b>${g.length}</b></a>`).join('')}</div>`;
    const ultimaData = Math.max(...escolhido.map(c => +c.data));
    const forn = [...agrupar(escolhido, c => c.fk).values()].map(g => {
      const s = resumo(g); s.atual = +s.ultima.data >= ultimaData - 90 * DIA; s.fk = g[0].fk; s.nome = s.ultima.forn; return s;
    }).sort((x, y) => (y.atual - x.atual) || (x.ultima.preco - y.ultima.preco));
    const min = escolhido.reduce((m, c) => c.preco < m.preco ? c : m, escolhido[0]);
    const recentes = escolhido.filter(c => +c.data >= ultimaData - 90 * DIA);
    const melhorRecente = recentes.reduce((m, c) => c.preco < m.preco ? c : m, recentes[0]);
    const atuais = forn.filter(f => f.atual).length;
    const nome = escolhido[0].item;
    const rel = melhorRecente.preco > min.preco
      ? `Hoje o melhor preço é <b>${e(brl(melhorRecente.preco))}</b> (${e(melhorRecente.forn)}, ${mesAno(melhorRecente.data)}), <b>${pct(min.preco, melhorRecente.preco)}</b> acima do menor do período: <b>${e(brl(min.preco))}</b> com ${e(min.forn)} em ${mesAno(min.data)}.`
      : `O melhor preço recente, <b>${e(brl(melhorRecente.preco))}</b> (${e(melhorRecente.forn)}), é também o menor do período.`;
    h += `<div class="nx-resumo-tema"><div><strong>${forn.length}</strong><span>fornecedores</span></div><div><strong>${atuais}</strong><span>atuais</span></div><div><strong>${forn.length - atuais}</strong><span>antigos</span></div><div><strong>${escolhido.length}</strong><span>cotações</span></div><p>${rel}</p></div>`;
    h += `<div class="viewport"><div class="branches"><div class="root" role="img" aria-label="Tema ${e(termo)}"><svg width="44" height="44" viewBox="0 0 40 40" fill="none" stroke="#829cc9" stroke-width="2" aria-hidden="true"><circle cx="20" cy="20" r="15"/><path d="M5 20h30M20 5c5 5 5 25 0 30M20 5c-5 5-5 25 0 30"/></svg><strong>${e(termo)}</strong><span>${e(nome)}</span></div>` +
      `<div class="leaves${forn.length > 3 ? ' many' : ''}">${forn.map(f => {
        const varia = f.n > 1 ? `<span class="${f.ultima.preco > f.primeira.preco ? 'sobe' : 'cai'}">${seta(f.primeira.preco, f.ultima.preco)} ${pct(f.primeira.preco, f.ultima.preco)} desde ${mesAno(f.primeira.data)}</span>` : '<span>1 cotação</span>';
        const maisBarato = f.min.preco < f.ultima.preco ? `<br><small class="ja">Já cotou ${e(brl(f.min.preco))} em ${mesAno(f.min.data)}</small>` : '';
        return `<div><a class="leaf leaf-forn" href="#/nexus/fornecedores/${encodeURIComponent(f.fk)}/${encodeURIComponent(termo)}"><span class="avatar-forn">${e(iniciais(f.nome))}</span>
          <span><strong>${e(f.nome)}</strong><em>${e(brl(f.ultima.preco))} <i>em ${mesAno(f.ultima.data)}</i></em><small class="${f.atual ? 'valida' : 'excluida'}">${f.atual ? 'Atual' : 'Antigo'}</small> ${varia}${maisBarato}</span></a></div>`;
      }).join('')}</div></div></div>`;
    h += `<section class="nx-hist"><h3>Preço por unidade de ${e(nome)} · ${e(rotuloPeriodo())}</h3>${grafico(seriesPorFornecedor(escolhido), 'Preço por unidade de ' + nome)}<details class="nx-detalhe"><summary>Ver as ${escolhido.length} cotações</summary>${tabela(escolhido, true)}</details></section>`;
    A.view.innerHTML = h + '</section>';
    ligar(A.view);
  }

  /* ---------- Galeria de fornecedores ---------- */
  let busca = '', ordem = 'propostas';
  function fornecedores(fk, temaVolta) {
    if (fk) return relatorio(fk, temaVolta);
    A.topo('Galeria de fornecedores', 'ProcureRisk Nexus');
    const lim = limites(), lista = cotacoes(lim);
    const grupos = [...agrupar(lista, c => c.fk).values()].map(g => {
      const porItem = [...agrupar(g, c => c.ik).values()].sort((x, y) => y.length - x.length);
      const princ = resumo(porItem[0]);
      return { fk: g[0].fk, nome: g[g.length - 1].forn, cnpj: (g.find(c => c.cnpj) || {}).cnpj || '', n: g.length, reqs: new Set(g.map(c => c.a.id)).size,
        venceu: g.filter(c => c.venceu).length, primeira: g[0].data, ultima: g[g.length - 1].data, itens: porItem.map(x => x[0].item), princ,
        varia: princ.n > 1 ? (princ.ultima.preco - princ.primeira.preco) / princ.primeira.preco : 0 };
    });
    const q = norm(busca);
    const vis = grupos.filter(f => !q || norm(f.nome + ' ' + f.itens.join(' ') + ' ' + f.cnpj).indexOf(q) >= 0)
      .sort({ propostas: (x, y) => y.n - x.n, nome: (x, y) => x.nome.localeCompare(y.nome), recente: (x, y) => y.ultima - x.ultima, aumento: (x, y) => y.varia - x.varia, vitorias: (x, y) => y.venceu - x.venceu }[ordem]);
    const extra = `<label class="sr-only" for="nx-busca">Buscar</label><input class="input" id="nx-busca" placeholder="Buscar fornecedor ou item" value="${e(busca)}"><label class="sr-only" for="nx-ordem">Ordenar</label><select class="select" id="nx-ordem">${[['propostas', 'Mais propostas'], ['vitorias', 'Mais vitórias'], ['recente', 'Contato mais recente'], ['aumento', 'Maior aumento de preço'], ['nome', 'Nome (A–Z)']].map(([k, t]) => `<option value="${k}"${k === ordem ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    let h = `<section class="nx">${barra('forn', extra)}<p class="muted small">${plural(vis.length, 'fornecedor', 'fornecedores')} com cotação ${e(rotuloPeriodo())}. Clique em um cartão para ver o mini-relatório.</p><div class="nx-galeria">`;
    h += vis.map(f => {
      const pts = f.princ.ord.map(c => c.preco), mn = Math.min(...pts), mx = Math.max(...pts);
      const spark = pts.length > 1 ? `<svg class="spark" viewBox="0 0 120 32" aria-hidden="true"><polyline fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map((v, i) => (4 + i / (pts.length - 1) * 112).toFixed(1) + ',' + (mx === mn ? 16 : 28 - (v - mn) / (mx - mn) * 24).toFixed(1)).join(' ')}"/></svg>` : '';
      return `<a class="nx-card" href="#/nexus/fornecedores/${encodeURIComponent(f.fk)}"><div class="topo"><span class="avatar-forn">${e(iniciais(f.nome))}</span><div><strong>${e(f.nome)}</strong><small>${e(f.cnpj ? formatarCnpj(f.cnpj) : 'CNPJ não informado')}</small></div></div>` +
        `<dl><div><dt>${f.n}</dt><dd>${f.n === 1 ? 'proposta' : 'propostas'}</dd></div><div><dt>${f.reqs}</dt><dd>${f.reqs === 1 ? 'requisição' : 'requisições'}</dd></div><div><dt>${f.venceu}</dt><dd>${f.venceu === 1 ? 'vitória' : 'vitórias'}</dd></div></dl>` +
        `<div class="tendencia"><span><small>${e(f.princ.primeira.item)}</small>${f.princ.n > 1 ? `<b class="${f.varia > 0 ? 'sobe' : 'cai'}">${seta(f.princ.primeira.preco, f.princ.ultima.preco)} ${pct(f.princ.primeira.preco, f.princ.ultima.preco)}</b> <small>desde ${mesAno(f.princ.primeira.data)}</small>` : `<b>${e(brl(f.princ.ultima.preco))}</b>`}</span>${spark}</div>` +
        `<div class="itens">${f.itens.slice(0, 3).map(i => `<span>${e(i)}</span>`).join('')}${f.itens.length > 3 ? `<span>+${f.itens.length - 3}</span>` : ''}</div><small class="quando">Primeira ${mesAno(f.primeira)} · última ${mesAno(f.ultima)}</small></a>`;
    }).join('') || '<div class="panel empty"><h3>Nenhum fornecedor no período</h3><p>Aumente o período ou importe propostas.</p></div>';
    A.view.innerHTML = h + '</div></section>';
    ligar(A.view);
    const b = A.view.querySelector('#nx-busca');
    if (b) { b.oninput = () => { busca = b.value; const pos = b.selectionStart; fornecedores(); const n = A.view.querySelector('#nx-busca'); n.focus(); n.setSelectionRange(pos, pos); }; }
    const o = A.view.querySelector('#nx-ordem'); if (o) o.onchange = () => { ordem = o.value; fornecedores(); };
  }
  const formatarCnpj = c => { const d = String(c).replace(/\D/g, ''); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c; };

  /* ---------- Mini-relatório de um fornecedor ---------- */
  const filtro = { ano: '', req: '' };
  function relatorio(fk, temaVolta) {
    const todas = cotacoes(null), dele = todas.filter(c => c.fk === fk);
    A.topo('Mini-relatório do fornecedor', 'ProcureRisk Nexus › Galeria');
    const volta = `<nav class="nx-volta"><a class="btn btn-line btn-sm" href="#/nexus/fornecedores">← Galeria</a>${temaVolta ? `<a class="btn btn-line btn-sm" href="#/nexus/tema/${encodeURIComponent(temaVolta)}">← Árvore de “${e(temaVolta)}”</a>` : ''}<button class="btn btn-line btn-sm" type="button" id="nx-imprimir">Imprimir</button></nav>`;
    if (!dele.length) { A.view.innerHTML = `<section class="nx">${volta}<div class="panel empty"><h3>Fornecedor não encontrado</h3></div></section>`; return; }
    if (filtro.fk !== fk) { filtro.fk = fk; filtro.ano = ''; filtro.req = ''; }
    const nome = dele[dele.length - 1].forn, cnpj = (dele.find(c => c.cnpj) || {}).cnpj || '';
    const anos = [...new Set(dele.map(c => c.data.getFullYear()))].sort((a, b) => b - a);
    const reqs = [...new Map(dele.map(c => [c.a.id, c.a])).values()].sort((x, y) => dataReq(y) - dataReq(x));
    const vis = dele.filter(c => (!filtro.ano || c.data.getFullYear() === +filtro.ano) && (!filtro.req || c.a.id === filtro.req));
    const temaTermos = temaVolta ? raizes(temaVolta) : null;
    const ultimaGeral = Math.max(...todas.map(c => +c.data));
    const atual = +dele[dele.length - 1].data >= ultimaGeral - 90 * DIA;
    const venceu = vis.filter(c => c.venceu).length;
    let h = `<section class="nx nx-rel">${volta}<header class="nx-rel-cab"><span class="avatar-forn grande">${e(iniciais(nome))}</span><div><h2>${e(nome)}</h2><p class="muted">${e(cnpj ? formatarCnpj(cnpj) : 'CNPJ não informado')} · <span class="chip ${atual ? 'chip-ok' : 'chip-excl'}">${atual ? 'Fornecedor atual' : 'Fornecedor antigo'}</span></p></div></header>` +
      `<form class="nx-filtros" id="nx-rel-filtros"><label>Ano<select class="select" name="ano"><option value="">Todos</option>${anos.map(a => `<option${String(a) === filtro.ano ? ' selected' : ''}>${a}</option>`).join('')}</select></label>` +
      `<label>Orçamento<select class="select" name="req"><option value="">Todos</option>${reqs.map(a => `<option value="${e(a.id)}"${a.id === filtro.req ? ' selected' : ''}>${e(a.requisicao.codigo || a.id)} · ${e(a.requisicao.item || '')} · ${mesAno(dataReq(a))}</option>`).join('')}</select></label></form>`;
    if (!vis.length) { A.view.innerHTML = h + '<p class="muted">Nenhuma cotação com esse filtro.</p></section>'; ligarRelatorio(fk, temaVolta); return; }
    h += `<div class="nx-resumo-tema"><div><strong>${vis.length}</strong><span>${vis.length === 1 ? 'proposta' : 'propostas'}</span></div><div><strong>${new Set(vis.map(c => c.a.id)).size}</strong><span>orçamentos</span></div><div><strong>${venceu}</strong><span>${venceu === 1 ? 'vitória' : 'vitórias'}</span></div><div><strong>${new Set(vis.map(c => c.ik)).size}</strong><span>itens</span></div>` +
      `<p>Primeira cotação em ${diaBR(vis[0].data)}, última em ${diaBR(vis[vis.length - 1].data)}.${venceu ? ` Foi a recomendada em ${venceu} de ${vis.length} (${Math.round(venceu / vis.length * 100)}%).` : ''}</p></div>`;
    const porItem = [...agrupar(vis, c => c.ik).values()].sort((x, y) => (temaTermos ? temaCombina(temaTermos, y[0].item) - temaCombina(temaTermos, x[0].item) : 0) || y.length - x.length);
    const secoes = [], cartoes = [];
    porItem.forEach((g, gi) => {
      const s = resumo(g), item = g[0].item;
      /* Menor oferta de cada orçamento em que ele participou (dos outros fornecedores), para comparar. */
      const menorOutros = [...new Set(g.map(c => c.a.id))].map(id => {
        const outros = todas.filter(c => c.a.id === id && c.fk !== fk);
        if (!outros.length) return null;
        const m = outros.reduce((x, c) => c.preco < x.preco ? c : x, outros[0]);
        return { data: g.find(c => c.a.id === id).data, valor: m.preco, rotulo: m.forn };
      }).filter(Boolean).sort((x, y) => x.data - y.data);
      const anosItem = [...agrupar(g, c => c.data.getFullYear()).entries()].sort((x, y) => x[0] - y[0]).map(([ano, l]) => ({ ano, media: l.reduce((t, c) => t + c.preco, 0) / l.length, n: l.length }));
      const frase = s.n > 1
        ? `Foi de <b>${e(brl(s.primeira.preco))}</b> (${mesAno(s.primeira.data)}) para <b>${e(brl(s.ultima.preco))}</b> (${mesAno(s.ultima.data)}): <b class="${s.ultima.preco > s.primeira.preco ? 'sobe' : 'cai'}">${pct(s.primeira.preco, s.ultima.preco)}</b>. Menor: ${e(brl(s.min.preco))} em ${mesAno(s.min.data)} · maior: ${e(brl(s.max.preco))} em ${mesAno(s.max.data)}.`
        : `Uma cotação: <b>${e(brl(s.ultima.preco))}</b> em ${diaBR(s.ultima.data)}.`;
      const ult = s.ultima, comp = ult.pos ? ` Na última cotação ficou em <b>${ult.pos}º de ${ult.total}</b> pelo custo direto.` : '';
      const pts = s.ord.map(c => c.preco), mn = Math.min(...pts), mx = Math.max(...pts);
      cartoes.push(`<button class="nx-item-card" type="button" data-item="${gi}"><span class="nome">${e(item)}</span>` +
        `<span class="preco"><b>${e(brl(s.ultima.preco))}</b> <small>em ${mesAno(s.ultima.data)}</small></span>` +
        (pts.length > 1 ? `<svg class="spark" viewBox="0 0 160 40" aria-hidden="true"><polyline fill="none" stroke="${CORES[0]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map((v, i) => (4 + i / (pts.length - 1) * 152).toFixed(1) + ',' + (mx === mn ? 20 : 36 - (v - mn) / (mx - mn) * 32).toFixed(1)).join(' ')}"/></svg>` : '<span class="spark vazio">1 cotação</span>') +
        `<span class="rodape">${s.n > 1 ? `<b class="${s.ultima.preco > s.primeira.preco ? 'sobe' : 'cai'}">${seta(s.primeira.preco, s.ultima.preco)} ${pct(s.primeira.preco, s.ultima.preco)}</b> desde ${mesAno(s.primeira.data)}` : diaBR(s.ultima.data)}${ult.pos ? ` · ${ult.pos}º de ${ult.total}` : ''}</span><span class="n">${plural(s.n, 'cotação', 'cotações')}</span></button>`);
      secoes.push(`<section class="nx-hist"><div class="nx-hist-cab"><div><p class="eyebrow">Item</p><h3>${e(item)}</h3></div><a class="btn btn-line btn-sm" href="#/nexus/tema/${encodeURIComponent(item)}">Ver árvore do item</a></div>` +
        `<p class="nx-veredito">${frase}${comp}</p>` +
        (anosItem.length > 1 ? `<ul class="nx-anos">${anosItem.map((y, i) => `<li><b>${y.ano}</b> média ${e(brl(y.media))} <small>(${plural(y.n, 'cotação', 'cotações')})</small>${i ? ` <span class="${y.media > anosItem[i - 1].media ? 'sobe' : 'cai'}">${pct(anosItem[i - 1].media, y.media)}</span>` : ''}</li>`).join('')}</ul>` : '') +
        grafico([{ nome: nome, cor: CORES[0], pontos: s.ord.map(c => ({ data: c.data, valor: c.preco, rotulo: c.a.requisicao.codigo || '' })) }, { nome: 'Menor oferta dos outros no mesmo orçamento', cor: CORES[1], tracejado: true, pontos: menorOutros }], 'Preço de ' + nome + ' em ' + item) +
        `<details class="nx-detalhe"><summary>Ver ${g.length === 1 ? 'a cotação' : 'as ' + g.length + ' cotações'}</summary>${tabela(g, false)}</details></section>`);
    });
    h += `<h3 class="nx-sub">Itens cotados <small>clique em um item para ver grande</small></h3><div class="nx-itens-grid">${cartoes.join('')}</div>` +
      `<div class="nx-so-impressao">${secoes.join('')}</div><dialog class="nx-dlg-item" aria-label="Item"></dialog>`;
    A.view.innerHTML = h + '</section>';
    ligarRelatorio(fk, temaVolta);
    const dlg = A.view.querySelector('.nx-dlg-item');
    A.view.querySelectorAll('[data-item]').forEach(b => b.onclick = () => {
      dlg.innerHTML = '<button class="btn btn-line btn-sm fechar" type="button">Fechar</button>' + secoes[+b.dataset.item];
      dlg.querySelector('.fechar').onclick = () => dlg.close();
      dlg.showModal(); dlg.scrollTop = 0; ligarGraficos(dlg);
    });
    dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });
  }
  function ligarRelatorio(fk, temaVolta) {
    ligar(A.view);
    const f = A.view.querySelector('#nx-rel-filtros');
    if (f) f.onchange = ev => { filtro[ev.target.name] = ev.target.value; relatorio(fk, temaVolta); };
    const p = A.view.querySelector('#nx-imprimir'); if (p) p.onclick = () => window.print();
  }

  function ligar(root) {
    ligarBarra(root); ligarGraficos(root);
    const f = root.querySelector('#nx-tema-form');
    if (f) f.onsubmit = ev => { ev.preventDefault(); const q = f.querySelector('input').value.trim(); if (q) A.ir('#/nexus/tema/' + encodeURIComponent(q)); };
  }

  window.PRNexusHist = { barra, ligar, telaCheia, limites, noPeriodo, rotuloPeriodo, blocoRequisicao, tema, fornecedores };
})();
