/* ProcureRisk Nexus — canvas navegável (árvore hierárquica com zoom semântico).
   A Cota lê, o motor decide, a pessoa aprova: todo valor exibido vem da análise salva
   e do motor determinístico (PRRegras). Os cenários "E se?" rodam numa cópia da análise
   e nunca são gravados. O texto dos documentos é dado não confiável: só entra na página
   escapado ou via textContent (sem HTML, scripts, imagens ou links externos). */
(() => {
  'use strict';
  const A = window.PRApp, DB = window.PRDados, R = window.PRRegras;
  const e = A.esc;
  const brl = v => v == null ? '—' : R.formatarBRL(v);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const reduzido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pctTxt = micro => micro == null ? '—' : (Number(micro) / 1e4).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%';
  const centavosTxt = c => (c / 100n) + ',' + String(c % 100n).padStart(2, '0');
  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : p);
  const ESTADOS = new Map();                       /* estado de navegação por análise (sobrevive a re-render) */
  const CHAVE_CEN = 'procurerisk.nexus.cenarios';  /* só parâmetros de hipóteses, nunca dados das propostas */
  const ORIGEM = {extrator: 'leitura por regras', cota: 'lida pela Cota', manual: 'digitado pelo comprador'};
  const CAMPOS = {preco: 'Preço unitário', frete: 'Frete', prazo: 'Prazo', quantidade: 'Quantidade ofertada', cnpj: 'CNPJ', pagamento: 'Pagamento', fornecedor: 'Fornecedor'};
  const G = {FX: 330, FW: 270, FH: 132, IND: 26, GH: 60, DW: 82, DH: 124, DG: 12, CW: 190, CH: 150, CG: 66, VG: 22};
  const CENTROS = [
    {k: 'cota', nome: 'Extração', sub: 'A Cota lê'},
    {k: 'motor', nome: 'Inteligência', sub: 'Motor de regras'},
    {k: 'riscos', nome: 'Riscos', sub: 'Custo esperado'},
    {k: 'decisao', nome: 'Decisão', sub: 'Ranking'},
    {k: 'gov', nome: 'Governança', sub: 'A pessoa aprova'}
  ];
  const ICONE = {
    motor: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect x="6" y="6" width="28" height="28" rx="7"/><path d="M12 15h16M12 21h16M12 27h9"/></svg>',
    riscos: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M20 6 35 32H5Z"/><path d="M20 15v8M20 27v1"/></svg>',
    decisao: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M8 32V21M16 32V12M24 32V17M32 32V8"/></svg>',
    gov: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M20 5 33 10v9c0 8-5 13-13 16C12 32 7 27 7 19v-9Z"/><path d="m14 20 4 4 8-8"/></svg>'
  };
  const SIT = {
    rec: {i: '★', t: 'Recomendado', c: 'rec'},
    valida: {i: '✓', t: 'Elegível', c: 'ok'},
    pendente: {i: '!', t: 'Informações pendentes', c: 'pend'},
    eliminada: {i: '✕', t: 'Não elegível', c: 'elim'},
    excluida: {i: '⊘', t: 'Excluída', c: 'exc'}
  };
  const EST = {ok: '✓', parcial: '◐', humano: '✋', vazio: '○', falha: '✕'};

  /* ---------- Dados derivados (sem regra de negócio própria) ---------- */
  const chaveForn = p => norm(p.fornecedor).replace(/[^a-z0-9]+/g, ' ').trim() || String(p.cnpj || '').replace(/\D/g, '') || p.id;
  const dataDoc = p => { const d = new Date((p.origemEmail && p.origemEmail.data) || ''); return isNaN(d) ? null : d; };
  const dataCurta = d => d ? d.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'}) + ' ' + d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}) : '';
  const temPreco = p => R.parseDinheiro(p.preco) !== null;
  function tipoDoc(p) {
    if (/\.pdf$/i.test(p.arquivo || '')) return 'PDF';
    if (/\.csv$/i.test(p.arquivo || '')) return 'CSV';
    if (/\|/.test(p.texto || '') || /\t/.test(p.texto || '')) return 'Tabela';
    return p.origemEmail ? 'E-mail' : 'Texto';
  }
  function cnpjOk(c) {
    const d = String(c || '').replace(/\D/g, '');
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const dv = n => { let s = 0, w = n - 7; for (let i = 0; i < n; i++) { s += +d[i] * w--; if (w < 2) w = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === +d[12] && dv(13) === +d[13];
  }

  function modelo(a, res) {
    const mapa = new Map();
    a.propostas.forEach((p, i) => { const k = chaveForn(p); if (!mapa.has(k)) mapa.set(k, {k, idxs: []}); mapa.get(k).idxs.push(i); });
    const grupos = [...mapa.values()].map(g => {
      g.idxs.sort((x, y) => ((dataDoc(a.propostas[x]) || 0) - (dataDoc(a.propostas[y]) || 0)) || x - y);
      const ativos = g.idxs.filter(i => !a.propostas[i].excluida);
      const cp = ativos.filter(i => temPreco(a.propostas[i]));
      g.ambigua = cp.length > 1;
      g.divergente = new Set(cp.map(i => String(R.parseDinheiro(a.propostas[i].preco)))).size > 1;
      g.vigente = cp.length === 1 ? cp[0] : ativos.length === 1 ? ativos[0] : null;
      const rec = g.idxs.find(i => res.recomendacao && res.recomendacao.id === a.propostas[i].id);
      g.recomendado = rec !== undefined;
      g.principal = g.recomendado ? rec : g.vigente !== null ? g.vigente : (cp[cp.length - 1] ?? ativos[ativos.length - 1] ?? g.idxs[g.idxs.length - 1]);
      g.p = a.propostas[g.principal];
      g.v = res.propostas[g.principal];
      g.nome = g.p.fornecedor || 'Sem nome';
      const rk = a.riscos && a.riscos[g.p.id], pr = rk ? R.parseProbabilidade(rk.p) : null;
      g.temRisco = pr !== null;
      g.riscoAlto = pr !== null && pr >= 250000n;
      g.situacao = g.recomendado ? 'rec' : g.v.situacao;
      g.data = g.idxs.map(i => dataDoc(a.propostas[i])).filter(Boolean).sort((x, y) => x - y).pop() || null;
      g.pendencias = ['preco', 'frete', 'prazo'].filter(c => !String(g.p[c] || '').trim());
      return g;
    });
    return {grupos, a, res, grupoDe: i => grupos.find(g => g.idxs.includes(i)), porK: k => grupos.find(g => g.k === k)};
  }

  function papelDoc(g, i, a) {
    const p = a.propostas[i], pos = g.idxs.indexOf(i);
    if (p.excluida && /substitu/i.test(p.motivoExclusao || '')) return {t: 'Substituída', c: 'subst'};
    if (p.excluida && /complementar/i.test(p.motivoExclusao || '')) return {t: 'Complementar', c: 'comp'};
    if (p.excluida) return {t: 'Excluída', c: 'subst'};
    if (g.vigente === i && g.idxs.length > 1) return {t: 'Vigente', c: 'vig'};
    if (g.ambigua && temPreco(p)) return {t: g.divergente ? 'Divergente' : 'A confirmar', c: 'amb'};
    if (pos === 0) return {t: 'Original', c: 'orig'};
    if (!temPreco(p)) return {t: 'Complementar', c: 'comp'};
    return {t: 'Revisada', c: 'rev'};
  }

  /* Agrupamentos: só organizam a vista; não excluem nada nem mexem no cálculo. */
  const MODOS = {
    situacao: {nome: 'Por elegibilidade', cat: g => ({rec: ['rec', 'recomendado', 'recomendados'], valida: ['ok', 'elegível', 'elegíveis'], pendente: ['pend', 'com pendência', 'com pendências'], eliminada: ['elim', 'não elegível', 'não elegíveis'], excluida: ['exc', 'excluído', 'excluídos']})[g.situacao], ordem: ['rec', 'ok', 'pend', 'elim', 'exc']},
    pendencias: {nome: 'Por informações pendentes', cat: g => g.pendencias.length || g.v.situacao === 'pendente' ? ['pend', 'com informação faltando', 'com informações faltando'] : ['ok', 'com dados completos', 'com dados completos'], ordem: ['pend', 'ok']},
    risco: {nome: 'Por nível de risco', cat: g => g.riscoAlto ? ['alto', 'com risco alto (p ≥ 25%)', 'com risco alto (p ≥ 25%)'] : g.temRisco ? ['baixo', 'com risco baixo', 'com risco baixo'] : ['sem', 'sem premissa de risco', 'sem premissa de risco'], ordem: ['alto', 'baixo', 'sem']},
    recomendado: {nome: 'Por fornecedor recomendado', cat: g => g.recomendado ? ['rec', 'recomendado', 'recomendados'] : ['outros', 'demais', 'demais'], ordem: ['rec', 'outros']},
    docs: {nome: 'Por quantidade de documentos', cat: g => g.idxs.length >= 5 ? ['5', 'com 5+ documentos', 'com 5+ documentos'] : g.idxs.length > 1 ? ['2', 'com 2 a 4 documentos', 'com 2 a 4 documentos'] : ['1', 'com 1 documento', 'com 1 documento'], ordem: ['5', '2', '1']},
    data: {nome: 'Por data de recebimento', cat: g => { if (!g.data) return ['sem', 'sem data de recebimento', 'sem data de recebimento']; const h = (Date.now() - g.data) / 36e5; return h <= 24 ? ['24h', 'recebido nas últimas 24 h', 'recebidos nas últimas 24 h'] : h <= 168 ? ['7d', 'recebido nos últimos 7 dias', 'recebidos nos últimos 7 dias'] : ['antigo', 'recebido há mais de 7 dias', 'recebidos há mais de 7 dias']; }, ordem: ['24h', '7d', 'antigo', 'sem']}
  };

  /* ---------- Miniatura do documento: gerada do próprio texto ---------- */
  function folha(p, grande) {
    const t = String(p.texto || ''), tipo = tipoDoc(p);
    const ev = Object.values(p.evidencias || {}).filter(s => s && s !== 'nome do arquivo').map(norm);
    const linhas = t.split(/\r?\n/).filter(l => l.trim()).slice(0, grande ? 24 : 12);
    const lido = l => { const n = norm(l); return n.length > 2 && ev.some(s => n.includes(s.slice(0, 16)) || (n.length > 6 && s.includes(n))); };
    const corpo = linhas.map(l => {
      const c = lido(l) ? ' class="ev"' : '';
      if (tipo === 'Tabela' && l.includes('|')) return `<span${c} data-tb>${l.split('|').map(x => `<i>${e(x.trim().slice(0, 16))}</i>`).join('')}</span>`;
      return `<span${c}>${e(l.slice(0, grande ? 96 : 52))}</span>`;
    }).join('');
    const m = p.origemEmail || {};
    const cab = tipo === 'PDF' ? `<b class="fh pdf">${e((linhas[0] || p.arquivo || '').slice(0, 42))}</b>`
      : (m.remetente || m.assunto) ? `<b class="fh">${e(String(m.remetente || '').replace(/<.*>/, '').slice(0, 40))}</b><b class="fh sub">${e(String(m.assunto || '').slice(0, 48))}</b>` : '';
    return `<span class="nxc-folha t-${norm(tipo).replace(/[^a-z]/g, '')}${grande ? ' grande' : ''}" aria-hidden="true">${cab}${corpo || '<span>(sem texto)</span>'}<em>${tipo}</em></span>`;
  }

  function acharTrecho(texto, s) {
    if (!s || s === 'nome do arquivo') return null;
    const k = texto.indexOf(s);
    if (k >= 0) return [k, k + s.length];
    const partes = s.split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!partes.length) return null;
    const m = new RegExp(partes.join('\\s+')).exec(texto);
    return m ? [m.index, m.index + m[0].length] : null;
  }

  /* Texto integral com os trechos usados pela Cota marcados. Só textContent. */
  function montarTexto(pre, texto, evid) {
    const faixas = [];
    Object.keys(CAMPOS).forEach(c => { const f = acharTrecho(texto, evid && evid[c]); if (f) faixas.push({c, a: f[0], b: f[1]}); });
    faixas.sort((x, y) => x.a - y.a);
    const nos = []; let pos = 0;
    faixas.forEach(f => {
      if (f.a < pos) return;
      nos.push(document.createTextNode(texto.slice(pos, f.a)));
      const m = document.createElement('mark');
      m.textContent = texto.slice(f.a, f.b);
      m.dataset.campo = f.c;
      m.tabIndex = 0;
      m.title = 'Usado pela Cota: ' + CAMPOS[f.c];
      nos.push(m); pos = f.b;
    });
    nos.push(document.createTextNode(texto.slice(pos)));
    pre.replaceChildren(...nos);
    return faixas.length;
  }

  /* ---------- Cenário hipotético: cópia da análise + motor ---------- */
  function rodarCenario(a, P) {
    const c = JSON.parse(JSON.stringify(a)), req = c.requisicao, mods = [];
    c.riscos = c.riscos || {};
    if (P.qtd && String(P.qtd) !== String(req.quantidade)) { mods.push(`Quantidade: ${req.quantidade} → ${P.qtd}`); req.quantidade = String(P.qtd); }
    if (P.prazo !== '' && P.prazo != null && String(P.prazo) !== String(req.prazoMaximo)) { mods.push(`Prazo máximo: ${req.prazoMaximo} → ${P.prazo} dias`); req.prazoMaximo = String(P.prazo); }
    const pct = clamp(Math.round(Number(P.pct) || 0), -90, 500), addF = R.parseDinheiro(P.frete || '');
    if (pct) mods.push(`Preço ${pct > 0 ? '+' : ''}${pct}% ${P.alvo ? 'para ' + ((a.propostas.find(p => chaveForn(p) === P.alvo) || {}).fornecedor || 'um fornecedor') : 'para todos'}`);
    if (addF && addF > 0n) mods.push(`Frete + ${brl(addF)} (onde o frete é conhecido)`);
    const vistos = new Set();
    c.propostas.forEach(p => {
      const k = chaveForn(p), f = (P.f || {})[k] || {};
      if (f.fora) { p.excluida = true; p.motivoExclusao = 'Indisponível (cenário hipotético).'; if (!vistos.has(k + 'fora')) mods.push(`${p.fornecedor} indisponível`); vistos.add(k + 'fora'); }
      if (f.semFrete && p.frete !== '') { p.frete = ''; if (!vistos.has(k + 'fr')) mods.push(`${p.fornecedor} sem frete informado`); vistos.add(k + 'fr'); }
      if (pct && (!P.alvo || P.alvo === k)) { const c0 = R.parseDinheiro(p.preco); if (c0 !== null) p.preco = centavosTxt((2n * c0 * BigInt(100 + pct) + 100n) / 200n); }
      if (addF && addF > 0n) { const f0 = R.parseDinheiro(p.frete); if (f0 !== null) p.frete = centavosTxt(f0 + addF); }
    });
    const L = R.parseDinheiro(P.L || ''), algumP = Object.values(P.f || {}).some(f => String(f.p || '').trim());
    if (L !== null || algumP) {
      c.propostas.forEach(p => {
        const f = (P.f || {})[chaveForn(p)] || {}, ant = (a.riscos || {})[p.id] || {};
        const pp = String(f.p || '').trim() ? String(f.p).replace('%', '') + '%' : ant.p, LL = L !== null ? P.L : ant.L;
        if (pp && LL) c.riscos[p.id] = {p: pp, L: LL, fonte: 'Simulação Nexus (hipótese)', natureza: 'Hipótese'};
      });
      if (L !== null) mods.push(`Impacto de atraso L = ${brl(L)}`);
      if (algumP) mods.push('Probabilidades de atraso alteradas');
    }
    let res = R.analisar(c);
    const orc = R.parseDinheiro(P.orc || '');
    if (orc !== null) {
      const acima = res.validas.filter(v => v.D > orc).map(v => v.id);
      c.propostas.forEach(p => { if (acima.includes(p.id)) { p.excluida = true; p.motivoExclusao = 'Acima do orçamento simulado de ' + brl(orc) + ' (cenário hipotético).'; } });
      mods.push(`Orçamento de ${brl(orc)}` + (acima.length ? ` (${plural(acima.length, 'proposta acima', 'propostas acima')})` : ''));
      res = R.analisar(c);
    }
    return {params: P, analise: c, res, mods};
  }
  const lerCenarios = () => { try { return JSON.parse(localStorage.getItem(CHAVE_CEN)) || {}; } catch { return {}; } };

  /* =================================================================== */
  function montar(host, a, opts = {}) {
    const base = R.analisar(a), req = a.requisicao;
    let st = ESTADOS.get(a.id);
    if (!st) { st = {cam: null, sel: null, abertos: new Set(), modo: 'auto', secAbertas: null, centros: new Set(), hist: [], hp: -1, cenario: null, busca: ''}; ESTADOS.set(a.id, st); }
    if (st.cenario) st.cenario = rodarCenario(a, st.cenario.params);
    const path = '#/analise/' + encodeURIComponent(a.id) + '/';

    host.innerHTML = `<div class="nxc">
      <div class="nxc-barra">
        <nav class="nxc-trilha" aria-label="Onde você está"></nav>
        <label class="nxc-busca"><span class="sr">Buscar empresa, documento ou informação</span><input type="search" placeholder="Buscar empresa, documento ou valor" value="${e(st.busca)}"><small aria-live="polite"></small></label>
        <label class="nxc-agr"><span class="sr">Agrupar</span><select aria-label="Agrupar fornecedores">
          <option value="auto">Agrupar: automático</option><option value="nenhum">Sem agrupamento</option>
          ${Object.entries(MODOS).map(([k, m]) => `<option value="${k}">${m.nome}</option>`).join('')}</select></label>
        <div class="nxc-acoes">
          <button type="button" data-acao="sim" title="Simulador de cenários">E se?</button>
          <button type="button" data-acao="fronteira" title="Em que condições outro fornecedor vence">Fronteira</button>
          <button type="button" data-acao="fluxo" title="Mostra a passagem real pelos centros">Reproduzir fluxo</button>
          <button type="button" data-acao="tour" class="destaque" title="Apresentação guiada em tela cheia">Apresentar</button>
        </div>
      </div>
      <div class="nxc-palco" tabindex="0" role="application" aria-roledescription="árvore navegável" aria-label="Árvore da ${e(req.codigo || 'requisição')}. Setas movem, + e − aproximam, 0 enquadra, Esc fecha.">
        <div class="nxc-mundo"><svg class="nxc-fios" aria-hidden="true"></svg><div class="nxc-nos"></div></div>
        <div class="nxc-faixa" hidden></div>
        <div class="nxc-ctrl" role="toolbar" aria-label="Câmera">
          <button type="button" data-acao="voltar" aria-label="Voltar na navegação" title="Voltar (histórico)">←</button>
          <button type="button" data-acao="avancar" aria-label="Avançar na navegação" title="Avançar">→</button>
          <span></span>
          <button type="button" data-acao="menos" aria-label="Afastar">−</button>
          <button type="button" data-acao="cem" class="nxc-zoom" title="Voltar a 100%">100%</button>
          <button type="button" data-acao="mais" aria-label="Aproximar">+</button>
          <button type="button" data-acao="enquadrar" title="Enquadrar a árvore inteira" aria-label="Enquadrar a árvore inteira">⤢</button>
          <button type="button" data-acao="geral" title="Visão geral: fecha painéis e enquadra">Visão geral</button>
          <button type="button" data-acao="cheia" class="nxc-cheia-btn" title="Tela cheia (Esc sai)">Tela cheia</button>
          <button type="button" data-acao="legenda" aria-expanded="false">Legenda</button>
        </div>
        <canvas class="nxc-mini" width="180" height="116" role="img" aria-label="Minimapa: clique para levar a câmera até lá"></canvas>
        <div class="nxc-legenda" hidden>
          <p><b>Ligações</b></p>
          <p><i class="l f-origem"></i>Origem documental</p><p><i class="l f-documento"></i>Documento da empresa</p>
          <p><i class="l f-extracao"></i>Extração (Cota)</p><p><i class="l f-calculo"></i>Cálculo (motor)</p>
          <p><i class="l f-risco"></i>Risco</p><p><i class="l f-recomendacao"></i>Recomendação</p><p><i class="l f-aprovacao"></i>Aprovação humana</p>
          <p><b>Situação</b></p>${Object.values(SIT).map(s => `<p><span class="nxc-sit s-${s.c}"><b>${s.i}</b>${s.t}</span></p>`).join('')}
          <p class="muted">Zoom revela mais detalhes: longe só nomes, perto valores, prazos e fretes.</p>
        </div>
        <aside class="nxc-painel" hidden aria-live="polite"></aside>
        <div class="nxc-tour" hidden role="dialog" aria-label="Apresentação guiada"></div>
        <p class="nxc-status sr" aria-live="polite"></p>
      </div>
      <details class="nxc-lista"><summary>Ver a árvore em lista (texto)</summary><div></div></details>
      <dialog class="nxc-leitor" aria-label="Documento original"></dialog>
    </div>`;

    const root = host.querySelector('.nxc'), $ = s => root.querySelector(s);
    const palco = $('.nxc-palco'), mundo = $('.nxc-mundo'), fiosEl = $('.nxc-fios'), nosEl = $('.nxc-nos');
    const painel = $('.nxc-painel'), leitor = $('.nxc-leitor'), mini = $('.nxc-mini'), faixa = $('.nxc-faixa'), tourEl = $('.nxc-tour');
    const els = new Map(), pos = new Map();
    let M, Lay, noPorId = new Map(), paths = new Map(), achados = [], achadoPos = -1;
    $('.nxc-agr select').value = st.modo;

    const atual = () => st.cenario ? {a: st.cenario.analise, res: st.cenario.res} : {a, res: base};
    const modoEf = () => st.modo === 'auto' ? (M.grupos.length > 10 ? 'situacao' : 'nenhum') : st.modo;

    /* ---------- Layout hierárquico automático (esquerda → direita) ---------- */
    function secoes() {
      const modo = modoEf();
      if (modo === 'nenhum' || !MODOS[modo]) return null;
      const m = MODOS[modo], mapa = new Map();
      M.grupos.forEach(g => { const c = m.cat(g); if (!mapa.has(c[0])) mapa.set(c[0], {id: 's:' + c[0], sg: c[1], pl: c[2], membros: []}); mapa.get(c[0]).membros.push(g); });
      const lista = m.ordem.filter(k => mapa.has(k)).map(k => mapa.get(k));
      if (!st.secAbertas) st.secAbertas = new Set(lista.slice(0, lista[0] && lista[0].membros.length < 4 && lista[1] ? 2 : 1).map(s => s.id));
      lista.forEach(s => { s.aberto = st.secAbertas.has(s.id); s.rotulo = plural(s.membros.length, 'fornecedor ' + s.sg, 'fornecedores ' + s.pl); });
      return lista;
    }
    function layout() {
      const nos = [], fios = [], secs = secoes();
      let y = 0;
      const forn = (g, x, pai) => {
        const id = 'f:' + g.k;
        nos.push({id, tipo: 'forn', x, y, w: G.FW, h: G.FH, g});
        fios.push({de: pai, para: id, tipo: pai === 'raiz' ? 'origem' : 'ramo'});
        fios.push({de: id, para: 'c:cota', tipo: 'extracao', cls: 's-' + SIT[g.situacao].c});
        y += G.FH;
        if (g.idxs.length > 1 && st.abertos.has(g.k)) {
          const porLinha = 3, larg = porLinha * G.DW + (porLinha - 1) * G.DG, x0 = x + (G.FW - larg) / 2;
          g.idxs.forEach((i, n) => {
            const did = 'd:' + i;
            nos.push({id: did, tipo: 'doc', x: x0 + (n % porLinha) * (G.DW + G.DG), y: y + 20 + Math.floor(n / porLinha) * (G.DH + 30), w: G.DW, h: G.DH, g, i});
            fios.push({de: id, para: did, tipo: 'documento'});
          });
          y += 20 + Math.ceil(g.idxs.length / porLinha) * (G.DH + 30);
        }
        y += G.VG;
      };
      if (!M.grupos.length) { nos.push({id: 'vazio', tipo: 'vazio', x: G.FX, y: 0, w: G.FW, h: 170}); y = 170 + G.VG; }
      else if (!secs) M.grupos.forEach(g => forn(g, G.FX, 'raiz'));
      else secs.forEach(s => {
        nos.push({id: s.id, tipo: 'grupo', x: G.FX, y, w: G.FW + G.IND, h: G.GH, s});
        fios.push({de: 'raiz', para: s.id, tipo: 'origem'});
        y += G.GH + 14;
        if (s.aberto) s.membros.forEach(g => forn(g, G.FX + G.IND, s.id));
        else fios.push({de: s.id, para: 'c:cota', tipo: 'extracao', cls: 'agrupado'});
        y += 10;
      });
      const altura = Math.max(y - G.VG, 220), meio = altura / 2;
      nos.push({id: 'raiz', tipo: 'raiz', x: 0, y: meio - 105, w: 210, h: 210});
      const x0 = G.FX + G.FW + (secs ? G.IND : 0) + 190;
      let anterior = null;
      CENTROS.forEach((c, n) => {
        const id = 'c:' + c.k, cx = x0 + n * (G.CW + G.CG), cy = meio - G.CH / 2;
        nos.push({id, tipo: 'centro', x: cx, y: cy, w: G.CW, h: G.CH, c});
        if (anterior) fios.push({de: anterior, para: id, tipo: {motor: 'calculo', riscos: 'risco', decisao: 'recomendacao', gov: 'aprovacao'}[c.k]});
        if (st.centros.has(c.k)) {
          const linhas = centroDetalhe(c.k);
          nos.push({id: 'cs:' + c.k, tipo: 'sub', x: cx, y: cy + G.CH + 26, w: G.CW, h: 26 + linhas.length * 22, c, linhas});
          fios.push({de: id, para: 'cs:' + c.k, tipo: 'documento'});
        }
        anterior = id;
      });
      fios.forEach(f => { f.id = f.de + '>' + f.para; });
      return {nos, fios: fios.filter(f => f.de !== 'vazio'), secs};
    }

    /* ---------- Estado real de cada centro ---------- */
    function centroInfo(k) {
      const a2 = M.a, r = M.res, ps = a2.propostas, ativos = ps.filter(p => !p.excluida);
      if (k === 'cota') {
        const cota = ps.filter(p => p.cota && p.cota.estado === 'lida').length, erros = M.grupos.filter(g => g.idxs.every(i => ps[i].erro)).length;
        const faltam = ativos.reduce((s, p) => s + ['preco', 'frete', 'prazo'].filter(c => !String(p[c] || '').trim()).length, 0);
        const ev = ps.reduce((s, p) => s + Object.keys(p.evidencias || {}).filter(c => p.evidencias[c] !== 'nome do arquivo').length, 0);
        return {estado: !ps.length ? 'vazio' : erros ? 'falha' : faltam ? 'parcial' : 'ok',
          rot: !ps.length ? 'Sem documentos' : erros ? plural(erros, 'empresa sem leitura', 'empresas sem leitura') : faltam ? plural(faltam, 'campo sem valor', 'campos sem valor') : 'Leitura concluída',
          linhas: [plural(ps.length, 'documento', 'documentos'), `${cota} pela Cota · ${ps.length - cota} por regras`, plural(ev, 'evidência no texto', 'evidências no texto')]};
      }
      if (k === 'motor') return {estado: !ps.length ? 'vazio' : r.pendentes.length ? 'humano' : r.validas.length ? 'ok' : 'falha',
        rot: !ps.length ? 'Aguardando propostas' : r.pendentes.length ? 'Pede sua confirmação' : r.validas.length ? 'Cálculo feito' : 'Nenhuma elegível',
        linhas: [plural(r.validas.length, 'elegível', 'elegíveis'), plural(r.pendentes.length, 'pendente', 'pendentes'), plural(r.eliminadas.length, 'não elegível', 'não elegíveis')]};
      if (k === 'riscos') return {estado: !r.validas.length ? 'vazio' : r.rankingEconomico ? 'ok' : 'parcial',
        rot: r.rankingEconomico ? (r.hipotetico ? 'Premissas hipotéticas' : 'Premissas históricas') : r.validas.length ? 'Sem premissas de risco' : 'Aguardando elegíveis',
        linhas: r.rankingEconomico ? ['E = D + p × L', r.diferencaEsperada != null ? 'diferença ' + brl(r.diferencaEsperada) : 'uma elegível'] : ['ranking por custo direto', 'teste no “E se?”']};
      if (k === 'decisao') return {estado: r.recomendacao ? (r.provisoria ? 'parcial' : 'ok') : ps.length ? 'falha' : 'vazio',
        rot: r.recomendacao ? (r.provisoria ? 'Recomendação provisória' : 'Recomendação') : 'Sem recomendação',
        linhas: r.recomendacao ? [r.recomendacao.fornecedor, brl(r.recomendacao.E ?? r.recomendacao.D) + (r.criterio === 'economico' ? ' esperado' : ' direto')] : [r.pendentes.length ? 'resolva as pendências' : 'nenhuma proposta válida']};
      const decs = DB.listarDecisoes().filter(d => d.analiseId === a.id);
      return {estado: decs.length ? 'ok' : r.recomendacao && !r.provisoria ? 'humano' : 'vazio',
        rot: decs.length ? 'Decisão registrada' : r.recomendacao && !r.provisoria ? 'Aguarda aprovação humana' : 'Aguardando decisão',
        linhas: [r.alcada ? 'Alçada: ' + r.alcada.papel : 'alçada após a recomendação', decs.length ? 'registrada em ' + decs[decs.length - 1].data : 'nada é aprovado sozinho']};
    }
    function centroDetalhe(k) {
      const a2 = M.a, r = M.res;
      if (k === 'cota') return M.grupos.slice(0, 6).map(g => `${g.nome}: ${3 - g.pendencias.length}/3 campos`).concat(M.grupos.length > 6 ? ['+' + (M.grupos.length - 6) + ' empresas'] : []);
      if (k === 'motor') return ['RN01 D = P × Q + F', `RN02 prazo ≤ ${a2.requisicao.prazoMaximo || '?'} dias`, 'RN03 ranking por D', 'D04 ausência ≠ zero', 'Regras v' + R.VERSAO_REGRAS];
      if (k === 'riscos') return r.validas.length ? r.validas.slice(0, 5).map(v => { const k2 = (a2.riscos || {})[v.id]; return v.fornecedor + ': ' + (k2 ? 'p ' + k2.p + ' · L ' + k2.L : 'sem premissa'); }) : ['sem propostas elegíveis'];
      if (k === 'decisao') return (r.rankingEconomico || r.rankingBase).slice(0, 5).map((v, n) => `${n + 1}º ${v.fornecedor} · ${brl(v.E ?? v.D)}`).concat(r.eliminadas.length ? [plural(r.eliminadas.length, 'eliminada', 'eliminadas')] : []);
      return R.LIMITES_ALCADA.map(l => l.papel + ': ' + l.faixa);
    }

    /* ---------- HTML dos nós ---------- */
    function chipSit(g) {
      const s = SIT[g.situacao], t = g.situacao === 'rec' && M.res.provisoria ? 'Recomendação provisória' : s.t;
      return `<span class="nxc-sit s-${s.c}"><b aria-hidden="true">${s.i}</b>${t}</span>`;
    }
    function htmlNo(n) {
      if (n.tipo === 'raiz') {
        const r2 = M.a.requisicao;
        return `<button type="button" class="nxc-cartao" data-acao="sel" data-id="raiz"><span class="nxc-rot">Origem</span><img src="assets/img/logo-simbolo.png" alt="" width="38" height="38"><strong>${e(r2.codigo || 'Requisição')}</strong><span class="item">${e([r2.quantidade && r2.quantidade + ' ×', r2.item].filter(Boolean).join(' '))}</span><small>${plural(M.grupos.length, 'fornecedor', 'fornecedores')} · ${plural(M.a.propostas.length, 'doc', 'docs')}</small></button>`;
      }
      if (n.tipo === 'grupo') return `<button type="button" class="nxc-cartao" data-acao="secao" data-id="${e(n.id)}" aria-expanded="${n.s.aberto}"><b class="seta" aria-hidden="true">${n.s.aberto ? '▾' : '▸'}</b><strong>${e(n.s.rotulo)}</strong><span class="pontos" aria-hidden="true">${n.s.membros.slice(0, 14).map(g => `<i class="s-${SIT[g.situacao].c}"></i>`).join('')}</span></button>`;
      if (n.tipo === 'vazio') return `<div class="nxc-cartao"><strong>Nenhuma proposta ainda</strong><p>Cada empresa vira um galho assim que a proposta chega.</p><a class="btn btn-grad btn-sm" href="#/caixa">Importar do Gmail</a> <a class="btn btn-line btn-sm" href="${path}2">Colar texto</a></div>`;
      if (n.tipo === 'forn') {
        const g = n.g, p = g.p, v = g.v, ab = st.abertos.has(g.k);
        const extras = [g.idxs.length > 1 ? plural(g.idxs.length, 'documento', 'documentos') : '', g.ambigua ? '⚠ confirmar vigente' : '', g.riscoAlto ? '▲ risco alto' : '', M.mudou && M.mudou.has(g.k) ? 'Δ mudou no cenário' : ''].filter(Boolean);
        return `<button type="button" class="nxc-cartao" data-acao="sel" data-id="${e(n.id)}">${folha(p)}<span class="nxc-info"><strong class="nome">${e(g.nome)}</strong><em class="valor">${v.D == null ? 'Total em aberto' : brl(v.D)}</em>${chipSit(g)}<span class="extras">${extras.map(x => `<small>${e(x)}</small>`).join('')}</span><span class="nv3">${p.prazo ? e(p.prazo) + ' dias' : 'prazo ?'} · ${p.preco ? 'R$ ' + e(p.preco) + '/un.' : 'preço ?'} · ${String(p.frete || '') === '' ? 'frete ?' : 'frete R$ ' + e(p.frete)}</span></span></button>${g.idxs.length > 1 ? `<button type="button" class="nxc-exp" data-acao="docs" data-k="${e(g.k)}" aria-expanded="${ab}">${ab ? 'Recolher' : 'Abrir'} ${g.idxs.length} docs</button>` : ''}`;
      }
      if (n.tipo === 'doc') {
        const p = M.a.propostas[n.i], pp = papelDoc(n.g, n.i, M.a);
        return `<button type="button" class="nxc-cartao" data-acao="sel" data-id="${e(n.id)}" aria-label="${e(pp.t + ': ' + (p.arquivo || 'documento'))}">${folha(p)}<small class="papel p-${pp.c}">${pp.t}</small><small class="quando">${e(dataCurta(dataDoc(p)) || p.arquivo || '')}</small></button>`;
      }
      if (n.tipo === 'sub') return `<div class="nxc-cartao"><ul>${n.linhas.map(l => `<li>${e(l)}</li>`).join('')}</ul></div>`;
      const c = n.c, inf = centroInfo(c.k), ab = st.centros.has(c.k);
      return `<button type="button" class="nxc-cartao" data-acao="sel" data-id="${e(n.id)}"><span class="nxc-rot">${c.nome}</span>${c.k === 'cota' ? '<img src="assets/img/cota.webp" alt="" width="52" height="52">' : ICONE[c.k]}<strong>${c.sub}</strong><span class="nxc-est e-${inf.estado}"><b aria-hidden="true">${EST[inf.estado]}</b>${e(inf.rot)}</span><span class="linhas">${inf.linhas.map(l => `<small>${e(l)}</small>`).join('')}</span></button><button type="button" class="nxc-exp" data-acao="centro-exp" data-k="${c.k}" aria-expanded="${ab}" aria-label="${ab ? 'Recolher' : 'Expandir'} ${c.nome}">${ab ? '−' : '+'}</button>`;
    }

    /* ---------- Desenho e animação ---------- */
    function recalc() {
      const c = atual();
      M = modelo(c.a, c.res);
      if (st.cenario) {
        const pos0 = r => new Map((r.rankingEconomico || r.rankingBase).map((v, n) => [v.id, n]));
        const pb = pos0(base), ps = pos0(c.res);
        M.mudou = new Set(M.grupos.filter(g => g.idxs.some(i => {
          const v0 = base.propostas[i], v1 = c.res.propostas[i];
          return v0.situacao !== v1.situacao || String(v0.D) !== String(v1.D) || pb.get(v0.id) !== ps.get(v1.id);
        })).map(g => g.k));
      }
      Lay = layout();
      noPorId = new Map(Lay.nos.map(n => [n.id, n]));
    }
    function caminho(f) {
      const A1 = noPorId.get(f.de), B1 = noPorId.get(f.para);
      if (!A1 || !B1) return '';
      const pa = pos.get(f.de) || A1, pb = pos.get(f.para) || B1;
      if (f.tipo === 'documento') {
        const x1 = pa.x + A1.w / 2, y1 = pa.y + A1.h, x2 = pb.x + B1.w / 2, y2 = pb.y, dy = Math.max(12, (y2 - y1) / 2);
        return `M${x1} ${y1}C${x1} ${y1 + dy} ${x2} ${y2 - dy} ${x2} ${y2}`;
      }
      if (f.tipo === 'ramo') {
        const x1 = pa.x + 12, y1 = pa.y + A1.h, x2 = pb.x, y2 = pb.y + B1.h / 2;
        return `M${x1} ${y1}L${x1} ${y2 - 8}Q${x1} ${y2} ${x1 + 8} ${y2}L${x2} ${y2}`;
      }
      const x1 = pa.x + A1.w, y1 = pa.y + A1.h / 2, x2 = pb.x, y2 = pb.y + B1.h / 2, dx = Math.max(40, (x2 - x1) / 2);
      return `M${x1} ${y1}C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
    }
    let animId = 0;
    function mover(animar) {
      const ini = new Map(Lay.nos.map(n => [n.id, pos.get(n.id) || {x: n.x, y: n.y}]));
      const t0 = performance.now(), dur = animar && !reduzido() ? 340 : 0, id = ++animId;
      const passo = agora => {
        if (id !== animId) return;
        const t = dur ? Math.min(1, (agora - t0) / dur) : 1, s = 1 - Math.pow(1 - t, 3);
        Lay.nos.forEach(n => {
          const a0 = ini.get(n.id), x = a0.x + (n.x - a0.x) * s, y = a0.y + (n.y - a0.y) * s;
          pos.set(n.id, {x, y});
          const el = els.get(n.id);
          if (el) el.style.transform = `translate(${x}px,${y}px)`;
        });
        Lay.fios.forEach(f => { const p = paths.get(f.id); if (p) p.setAttribute('d', caminho(f)); });
        if (t < 1) requestAnimationFrame(passo); else minimapa();
      };
      if (!dur) return passo(t0);
      requestAnimationFrame(passo);
      /* Rede de segurança: se o navegador pausar a animação (aba em segundo plano), os nós vão direto ao lugar. */
      setTimeout(() => passo(t0 + dur + 1), dur + 80);
    }
    function desenhar(animar) {
      recalc();
      const vivos = new Set();
      Lay.nos.forEach(n => {
        vivos.add(n.id);
        let el = els.get(n.id);
        if (!el) {
          el = document.createElement('div');
          el.dataset.id = n.id;
          nosEl.appendChild(el);
          els.set(n.id, el);
          if (animar && !reduzido()) { el.classList.add('chegando'); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('chegando'))); }
        }
        const base0 = 'nxc-no t-' + n.tipo + (n.tipo === 'forn' ? ' s-' + SIT[n.g.situacao].c : '') + (n.tipo === 'centro' ? ' c-' + n.c.k : '');
        if (!el.classList.contains('chegando')) el.className = base0; else el.className = base0 + ' chegando';
        const html = htmlNo(n);
        if (el._html !== html) { el.innerHTML = html; el._html = html; }
        el.style.width = n.w + 'px';
        el.style.height = n.h + 'px';
      });
      els.forEach((el, id) => { if (!vivos.has(id)) { el.remove(); els.delete(id); pos.delete(id); } });
      if (animar) setTimeout(() => els.forEach(el => el.classList.remove('chegando')), 400);
      const b = limites();
      fiosEl.setAttribute('width', Math.ceil(b.x + b.w + 40));
      fiosEl.setAttribute('height', Math.ceil(b.y + b.h + 40));
      fiosEl.innerHTML = Lay.fios.map(f => `<path data-id="${e(f.id)}" class="nxc-fio f-${f.tipo} ${f.cls || ''}"/>`).join('');
      paths = new Map([...fiosEl.querySelectorAll('path')].map(p => [p.dataset.id, p]));
      mover(animar);
      destacar();
      marcarBusca();
      faixaCenario();
      listaTexto();
      trilha();
    }
    function limites() {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      Lay.nos.forEach(n => { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); });
      return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
    }

    /* ---------- Câmera ---------- */
    const zoomBtn = $('.nxc-zoom');
    function aplicarCam(anim) {
      mundo.style.transition = anim && !reduzido() ? 'transform .5s cubic-bezier(.2,.75,.25,1)' : 'none';
      mundo.style.transform = `translate(${st.cam.x}px,${st.cam.y}px) scale(${st.cam.k})`;
      palco.dataset.nivel = st.cam.k < .55 ? 1 : st.cam.k < 1.08 ? 2 : 3;
      zoomBtn.textContent = Math.round(st.cam.k * 100) + '%';
      minimapa();
    }
    function area() {
      const r = palco.getBoundingClientRect(), estreito = r.width < 760;
      const pw = !painel.hidden && !estreito ? painel.offsetWidth + 18 : 0;
      return {w: Math.max(200, r.width - pw), h: !painel.hidden && estreito ? r.height * .42 : r.height};
    }
    function enquadrar(anim = true) {
      const b = limites(), u = area();
      const k = clamp(Math.min((u.w - 70) / b.w, (u.h - 70) / b.h), .12, 1.05);
      st.cam = {k, x: (u.w - b.w * k) / 2 - b.x * k, y: (u.h - b.h * k) / 2 - b.y * k};
      aplicarCam(anim);
    }
    function focar(id, kMin, anim = true) {
      const n = noPorId.get(id);
      if (!n) return;
      const u = area(), k = clamp(Math.max(st.cam.k, kMin || 0), .12, 2.2);
      st.cam = {k, x: u.w / 2 - (n.x + n.w / 2) * k, y: u.h / 2 - (n.y + n.h / 2) * k};
      aplicarCam(anim);
    }
    function zoomEm(k2, px, py, anim) {
      k2 = clamp(k2, .12, 2.5);
      st.cam.x = px - (px - st.cam.x) * k2 / st.cam.k;
      st.cam.y = py - (py - st.cam.y) * k2 / st.cam.k;
      st.cam.k = k2;
      aplicarCam(anim);
    }
    const zoomCentro = f => { const u = area(); zoomEm(st.cam.k * f, u.w / 2, u.h / 2, true); };
    palco.addEventListener('wheel', ev => {
      if (ev.target.closest('.nxc-painel,.nxc-legenda,.nxc-tour')) return;
      ev.preventDefault();
      const r = palco.getBoundingClientRect();
      zoomEm(st.cam.k * Math.exp(-ev.deltaY * (ev.ctrlKey ? .01 : .0015)), ev.clientX - r.left, ev.clientY - r.top, false);
    }, {passive: false});
    const toques = new Map();
    let arrasto = null, moveu = false;
    palco.addEventListener('pointerdown', ev => {
      if (ev.target.closest('.nxc-painel,.nxc-ctrl,.nxc-legenda,.nxc-tour,.nxc-mini,.nxc-faixa')) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      toques.set(ev.pointerId, {x: ev.clientX, y: ev.clientY});
      if (toques.size === 1) { arrasto = {x: ev.clientX, y: ev.clientY, cx: st.cam.x, cy: st.cam.y}; moveu = false; }
    });
    palco.addEventListener('pointermove', ev => {
      if (!toques.has(ev.pointerId)) return;
      const ant = toques.get(ev.pointerId);
      toques.set(ev.pointerId, {x: ev.clientX, y: ev.clientY});
      if (toques.size === 2) {
        const [p1, p2] = [...toques.values()], r = palco.getBoundingClientRect();
        const outro = [...toques.entries()].find(([k]) => k !== ev.pointerId)[1];
        const d0 = Math.hypot(ant.x - outro.x, ant.y - outro.y), d1 = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (d0 > 0) zoomEm(st.cam.k * d1 / d0, (p1.x + p2.x) / 2 - r.left, (p1.y + p2.y) / 2 - r.top, false);
        moveu = true;
        return;
      }
      if (!arrasto) return;
      const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
      if (!moveu && Math.hypot(dx, dy) < 5) return;
      if (!moveu) { moveu = true; palco.setPointerCapture(ev.pointerId); palco.classList.add('arrastando'); }
      st.cam.x = arrasto.cx + dx;
      st.cam.y = arrasto.cy + dy;
      aplicarCam(false);
    });
    const soltar = ev => { toques.delete(ev.pointerId); if (!toques.size) { arrasto = null; palco.classList.remove('arrastando'); if (moveu) setTimeout(() => { moveu = false; }, 0); } };
    palco.addEventListener('pointerup', soltar);
    palco.addEventListener('pointercancel', soltar);
    palco.addEventListener('click', ev => { if (moveu) { ev.stopPropagation(); ev.preventDefault(); moveu = false; } }, true);
    palco.addEventListener('keydown', ev => {
      if (ev.target.closest('input,select,textarea,.nxc-painel')) return;
      const passo = 70, k = ev.key;
      if (k === 'ArrowLeft') st.cam.x += passo; else if (k === 'ArrowRight') st.cam.x -= passo;
      else if (k === 'ArrowUp') st.cam.y += passo; else if (k === 'ArrowDown') st.cam.y -= passo;
      else if (k === '+' || k === '=') return zoomCentro(1.25), ev.preventDefault();
      else if (k === '-' || k === '_') return zoomCentro(.8), ev.preventDefault();
      else if (k === '0') return enquadrar(), ev.preventDefault();
      else if (k === 'Escape') { if (!tourEl.hidden) return pararTour(); if (!painel.hidden) return fecharPainel(); return; }
      else return;
      ev.preventDefault();
      aplicarCam(true);
    });
    /* Foco por teclado (Tab) leva a câmera até o nó, sem selecionar. */
    nosEl.addEventListener('focusin', ev => {
      const no = ev.target.closest('.nxc-no');
      if (!no || ev.target.matches(':hover')) return;
      const n = noPorId.get(no.dataset.id), r = palco.getBoundingClientRect(), b = no.getBoundingClientRect();
      if (n && (b.left < r.left || b.right > r.right - (painel.hidden ? 0 : painel.offsetWidth) || b.top < r.top || b.bottom > r.bottom)) focar(n.id);
    });

    /* ---------- Minimapa ---------- */
    function minimapa() {
      if (!Lay || !st.cam || mini.offsetParent === null) return;
      const ctx = mini.getContext('2d'), W = mini.width, H = mini.height, b = limites();
      const s = Math.min((W - 10) / b.w, (H - 10) / b.h), ox = (W - b.w * s) / 2 - b.x * s, oy = (H - b.h * s) / 2 - b.y * s;
      mini._t = {s, ox, oy};
      ctx.clearRect(0, 0, W, H);
      const cor = {rec: '#00a37a', ok: '#1E78E8', pend: '#c98a00', elim: '#d34b5b', exc: '#97a3ba'};
      Lay.nos.forEach(n => {
        ctx.fillStyle = n.tipo === 'forn' ? cor[SIT[n.g.situacao].c] : n.tipo === 'centro' ? '#12C2B9' : n.tipo === 'raiz' ? '#3A55EE' : '#c6d6ee';
        ctx.fillRect(ox + n.x * s, oy + n.y * s, Math.max(2, n.w * s), Math.max(2, n.h * s));
      });
      const r = palco.getBoundingClientRect();
      ctx.strokeStyle = '#0B1638';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox + (-st.cam.x / st.cam.k) * s, oy + (-st.cam.y / st.cam.k) * s, r.width / st.cam.k * s, r.height / st.cam.k * s);
    }
    const irMini = ev => {
      const t = mini._t; if (!t) return;
      const rb = mini.getBoundingClientRect(), wx = (ev.clientX - rb.left - t.ox) / t.s, wy = (ev.clientY - rb.top - t.oy) / t.s, u = area();
      st.cam.x = u.w / 2 - wx * st.cam.k;
      st.cam.y = u.h / 2 - wy * st.cam.k;
      aplicarCam(ev.type === 'click');
    };
    mini.addEventListener('click', irMini);
    mini.addEventListener('pointermove', ev => { if (ev.buttons === 1) irMini(ev); });

    /* ---------- Seleção, destaque e trilha ---------- */
    const idDe = s => !s ? null : s.t === 'raiz' ? 'raiz' : s.t === 'forn' ? 'f:' + s.k : s.t === 'doc' ? 'd:' + s.i : s.t === 'centro' ? 'c:' + s.c : s.t === 'raiox' ? 'f:' + chaveDe(s.i) : s.t === 'comparar' ? 'f:' + chaveDe(s.i) : null;
    const chaveDe = i => { const g = M.grupoDe(i); return g ? g.k : ''; };
    function garantirVisivel(k, i) {
      let mudou = false;
      if (Lay.secs) { const s = Lay.secs.find(x => x.membros.some(g => g.k === k)); if (s && !s.aberto) { st.secAbertas.add(s.id); mudou = true; } }
      if (i != null && !st.abertos.has(k) && M.porK(k) && M.porK(k).idxs.length > 1) { st.abertos.add(k); mudou = true; }
      if (mudou) desenhar(true);
    }
    function selecionar(sel, o = {}) {
      if (sel.t === 'forn') garantirVisivel(sel.k);
      if (sel.t === 'doc') garantirVisivel(chaveDe(sel.i), sel.i);
      if (sel.t === 'raiox' || sel.t === 'comparar') garantirVisivel(chaveDe(sel.i));
      st.sel = sel;
      if (!o.semHist) { st.hist = st.hist.slice(0, st.hp + 1); st.hist.push(sel); if (st.hist.length > 60) st.hist.shift(); st.hp = st.hist.length - 1; }
      abrirPainel(sel);
      destacar();
      trilha();
      setasHist();
      const id = idDe(sel);
      if (o.cam !== false && id) focar(id, sel.t === 'centro' || sel.t === 'raiz' ? .7 : .85);
    }
    function setasHist() {
      $('[data-acao=voltar]').disabled = st.hp <= 0;
      $('[data-acao=avancar]').disabled = st.hp >= st.hist.length - 1;
    }
    function destacar() {
      const s = st.sel, on = new Set();
      const ligarForn = k => {
        const g = M.porK(k); if (!g) return;
        on.add('raiz'); on.add('f:' + k); on.add('c:cota'); on.add('c:motor');
        if (Lay.secs) { const sc = Lay.secs.find(x => x.membros.includes(g)); if (sc) on.add(sc.id); }
        g.idxs.forEach(i => on.add('d:' + i));
        if (g.recomendado) ['c:riscos', 'c:decisao', 'c:gov'].forEach(x => on.add(x));
      };
      if (s && ['forn', 'doc', 'raiox', 'comparar'].includes(s.t)) {
        ligarForn(s.t === 'forn' ? s.k : chaveDe(s.i));
        if (s.t === 'comparar') ligarForn(chaveDe(s.j));
        if (s.t === 'raiox') ['c:riscos', 'c:decisao'].forEach(x => on.add(x));
      } else if (s && s.t === 'centro') {
        const n = CENTROS.findIndex(c => c.k === s.c);
        CENTROS.slice(0, n + 1).forEach(c => { on.add('c:' + c.k); on.add('cs:' + c.k); });
        on.add('raiz');
        if (n >= 3) { const g = M.grupos.find(x => x.recomendado); if (g) ligarForn(g.k); }
        else M.grupos.forEach(g => { on.add('f:' + g.k); if (Lay.secs) Lay.secs.forEach(sc => on.add(sc.id)); });
      }
      palco.classList.toggle('focando', on.size > 0);
      const alvo = idDe(s);
      els.forEach((el, id) => { el.classList.toggle('aceso', on.has(id)); el.classList.toggle('sel', id === alvo); });
      paths.forEach((p, id) => { const [d, pa] = id.split('>'); p.classList.toggle('aceso', on.has(d) && on.has(pa)); });
    }
    function trilha() {
      const s = st.sel, partes = [`<button type="button" data-acao="geral">Nexus</button>`, `<button type="button" data-acao="sel" data-id="raiz">${e(M.a.requisicao.codigo || 'Requisição')}</button>`];
      const i = s && (s.t === 'doc' || s.t === 'raiox' || s.t === 'comparar') ? s.i : null, k = s && s.t === 'forn' ? s.k : i != null ? chaveDe(i) : null;
      if (k && Lay.secs) { const sc = Lay.secs.find(x => x.membros.some(g => g.k === k)); if (sc) partes.push(`<span>${e(sc.rotulo)}</span>`); }
      if (k) { const g = M.porK(k); if (g) partes.push(`<button type="button" data-acao="sel" data-id="f:${e(k)}">${e(g.nome)}</button>`); }
      if (s && s.t === 'doc') partes.push(`<span>${e(M.a.propostas[s.i].arquivo || 'documento')}</span>`);
      if (s && s.t === 'raiox') partes.push('<span>Raio-X</span>');
      if (s && s.t === 'comparar') partes.push('<span>Comparação</span>');
      if (s && s.t === 'centro') partes.push(`<span>${CENTROS.find(c => c.k === s.c).nome}</span>`);
      if (s && s.t === 'sim') partes.push('<span>E se?</span>');
      if (s && s.t === 'fronteira') partes.push('<span>Fronteira de decisão</span>');
      $('.nxc-trilha').innerHTML = partes.join('<i aria-hidden="true">›</i>');
    }

    /* ---------- Busca ---------- */
    function buscar(t) {
      st.busca = t;
      const n = norm(t);
      achados = n.length < 2 ? [] : M.grupos.filter(g => g.idxs.some(i => {
        const p = M.a.propostas[i], m = p.origemEmail || {};
        return norm([p.fornecedor, p.arquivo, p.texto, p.cnpj, p.preco, m.remetente, m.assunto].join(' ')).includes(n);
      }));
      achadoPos = -1;
      marcarBusca();
    }
    function marcarBusca() {
      const ks = new Set(achados.map(g => g.k)), ativo = norm(st.busca).length >= 2;
      palco.classList.toggle('buscando', ativo);
      els.forEach((el, id) => {
        const n = noPorId.get(id);
        el.classList.toggle('achado', ativo && !!n && ((n.tipo === 'forn' && ks.has(n.g.k)) || (n.tipo === 'grupo' && n.s.membros.some(g => ks.has(g.k)))));
      });
      $('.nxc-busca small').textContent = ativo ? (achados.length ? plural(achados.length, 'empresa', 'empresas') + ' · Enter vai até ' + (achados.length > 1 ? 'a próxima' : 'ela') : 'nada encontrado') : '';
    }
    const busca = $('.nxc-busca input');
    busca.addEventListener('input', () => buscar(busca.value));
    busca.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter' || !achados.length) return;
      ev.preventDefault();
      achadoPos = (achadoPos + 1) % achados.length;
      selecionar({t: 'forn', k: achados[achadoPos].k});
    });

    /* ---------- Painel lateral ---------- */
    function cabecalho(sobre, titulo) { return `<header><p class="sobre">${sobre}</p><h3>${titulo}</h3><button type="button" class="nxc-x" data-acao="fechar-painel" aria-label="Fechar painel">×</button></header>`; }
    function abrirPainel(sel) {
      const f = {raiz: painelRaiz, forn: () => painelForn(M.porK(sel.k)), doc: () => painelForn(M.grupoDe(sel.i), sel.i), centro: () => painelCentro(sel.c), raiox: () => painelRaioX(sel.i, sel.campo), sim: painelSim, fronteira: painelFronteira, comparar: () => painelComparar(sel.i, sel.j)}[sel.t];
      const html = f && f();
      if (!html) return fecharPainel();
      painel.innerHTML = html;
      painel.hidden = false;
      palco.classList.add('com-painel');
      painel.scrollTop = 0;
      if (sel.t === 'fronteira') ligarFronteira();
      minimapa();
    }
    function fecharPainel() {
      painel.hidden = true;
      palco.classList.remove('com-painel');
      st.sel = null;
      destacar();
      trilha();
      minimapa();
    }
    function painelRaiz() {
      const r2 = M.a.requisicao, cont = {};
      M.grupos.forEach(g => { cont[g.situacao] = (cont[g.situacao] || 0) + 1; });
      const datas = M.a.propostas.map(dataDoc).filter(Boolean).sort((x, y) => x - y);
      return cabecalho('Centro 1 · Origem', e(r2.codigo || 'Requisição')) + `
        <dl class="nxc-dl"><dt>Item</dt><dd>${e(r2.item || '—')}</dd><dt>Quantidade</dt><dd>${e(r2.quantidade || '—')}</dd><dt>Prazo máximo</dt><dd>${e(r2.prazoMaximo || '—')} dias</dd>
        ${r2.catmat ? `<dt>CATMAT</dt><dd>${e(r2.catmat)}</dd>` : ''}${(r2.requisitos || []).length ? `<dt>Requisitos</dt><dd>${r2.requisitos.map(x => e(x.nome)).join(', ')}</dd>` : ''}
        <dt>Fornecedores</dt><dd>${M.grupos.length} (${plural(M.a.propostas.length, 'documento', 'documentos')})</dd>
        ${datas.length ? `<dt>Recebidos</dt><dd>${e(dataCurta(datas[0]))}${datas.length > 1 ? ' a ' + e(dataCurta(datas[datas.length - 1])) : ''}</dd>` : ''}</dl>
        <ul class="nxc-contagem">${Object.entries(SIT).filter(([k]) => cont[k]).map(([k, s]) => `<li><span class="nxc-sit s-${s.c}"><b>${s.i}</b>${s.t}</span> ${cont[k]}</li>`).join('')}</ul>
        <p class="nxc-nota">Uma requisição tem um item. Cada empresa é um galho; revisões e anexos ficam dentro do galho da própria empresa.</p>
        <div class="nxc-botoes"><button type="button" class="btn btn-line btn-sm" data-acao="fluxo">Reproduzir fluxo</button><a class="btn btn-line btn-sm" href="${path}2">Revisar propostas</a></div>`;
    }
    function origemTxt(p, c) { const o = p.origem && p.origem[c]; return o ? `<small class="orig">${e(ORIGEM[o] || o)}</small>` : ''; }
    function evid(p, i, c) { const s = p.evidencias && p.evidencias[c]; return s && s !== 'nome do arquivo' ? `<button type="button" class="nxc-ev" data-acao="ler" data-i="${i}" data-campo="${c}" title="Ver no documento">“${e(s)}”</button>` : ''; }
    function resumoComercial(p) {
      const fr = String(p.frete || '');
      const partes = [p.quantidade ? p.quantidade + ' un.' : '', p.preco ? 'a R$ ' + p.preco + ' cada' : 'sem preço unitário identificado',
        fr === '' ? 'frete não informado' : R.parseDinheiro(fr) === 0n ? 'frete grátis' : 'frete R$ ' + fr,
        p.prazo ? 'entrega em ' + p.prazo + ' dias' : 'prazo não identificado'].filter(Boolean);
      return 'Oferece ' + partes.join(', ') + (p.pagamento ? '; pagamento ' + p.pagamento : '') + '.';
    }
    function painelForn(g, iSel) {
      if (!g) return '';
      const i = iSel ?? g.principal, p = M.a.propostas[i], v = M.res.propostas[i], m = p.origemEmail || {}, pp = papelDoc(g, i, M.a);
      const faltam = ['preco', 'frete', 'prazo'].filter(c => !String(p[c] || '').trim()).map(c => CAMPOS[c]);
      const cnpj = String(p.cnpj || '').replace(/\D/g, '');
      const outros = M.grupos.filter(x => x !== g && x.v.D != null);
      return cabecalho(`Fornecedor${g.idxs.length > 1 ? ' · ' + plural(g.idxs.length, 'documento', 'documentos') : ''}`, e(g.nome)) + `
        <div class="nxc-forn-topo">${folha(p, true)}<div>${chipSit(g)}<p class="nxc-total"><span>Custo total</span><button type="button" data-acao="raiox" data-i="${i}" title="Raio-X: de onde vem este valor">${v.D == null ? 'em aberto' : brl(v.D)}</button></p>
        ${g.idxs.length > 1 ? `<small class="papel p-${pp.c}">${pp.t}</small>` : ''}${M.mudou && M.mudou.has(g.k) ? '<small class="nxc-mudou">Δ mudou no cenário</small>' : ''}
        <button type="button" class="btn btn-grad btn-sm" data-acao="ler" data-i="${i}" id="nxc-ler">Ler documento completo</button></div></div>
        ${g.ambigua ? `<p class="nxc-alerta">⚠ ${g.divergente ? 'Documentos desta empresa trazem preços diferentes.' : 'Há mais de uma proposta ativa desta empresa.'} Confirme qual o motor deve usar.</p>` : ''}
        <p class="nxc-resumo">${e(resumoComercial(p))}</p>
        <dl class="nxc-dl">
          <dt>CNPJ</dt><dd>${cnpj ? e(cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')) + (cnpjOk(cnpj) ? ' <small class="ok">dígitos conferem</small>' : ' <small class="ruim">dígito inválido</small>') : 'não informado'}</dd>
          ${m.remetente ? `<dt>Remetente</dt><dd>${e(m.remetente)}</dd>` : ''}${m.assunto ? `<dt>Assunto</dt><dd>${e(m.assunto)}</dd>` : ''}
          <dt>Recebido</dt><dd>${e(dataCurta(dataDoc(p)) || 'sem data')} · ${e(p.arquivo || '')}</dd>
          <dt>Produto</dt><dd>${e(M.a.requisicao.item || '—')}</dd>
          ${Object.entries({quantidade: 'Quantidade', preco: 'Preço unitário', frete: 'Frete', prazo: 'Prazo (dias)', pagamento: 'Pagamento'}).map(([c, rot]) => `<dt>${rot}</dt><dd>${String(p[c] || '') === '' ? '<span class="falta">não informado</span>' : (c === 'preco' || c === 'frete' ? 'R$ ' : '') + e(p[c])} ${origemTxt(p, c)}${evid(p, i, c)}</dd>`).join('')}
          <dt>Situação</dt><dd>${e(SIT[v.situacao] ? SIT[v.situacao].t : v.situacao)}${(v.motivos || []).length ? '<ul class="motivos">' + v.motivos.map(x => `<li>${e(x)}</li>`).join('') + '</ul>' : ''}</dd>
          ${faltam.length ? `<dt>Ausentes</dt><dd class="falta">${faltam.join(', ')} — nada foi presumido</dd>` : ''}
        </dl>
        ${(p.avisos || []).length ? `<ul class="nxc-avisos">${p.avisos.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
        ${g.idxs.length > 1 ? `<h4>Documentos da empresa (ordem de chegada)</h4><ol class="nxc-docs">${g.idxs.map(j => { const q = M.a.propostas[j], pj = papelDoc(g, j, M.a); return `<li class="${j === i ? 'atual' : ''}"><button type="button" data-acao="sel" data-id="d:${j}">${e(q.arquivo || 'documento')}</button><small class="papel p-${pj.c}">${pj.t}</small><small>${e(dataCurta(dataDoc(q)))}</small><small>${q.preco ? 'R$ ' + e(q.preco) + '/un.' : 'sem preço'}</small>${!st.cenario && (g.ambigua || q.excluida) && temPreco(q) && g.vigente !== j ? `<button type="button" class="btn btn-line btn-sm" data-acao="vigente" data-i="${j}">Usar como vigente</button>` : ''}${!st.cenario && !q.excluida && !temPreco(q) && g.idxs.some(x => x !== j && temPreco(M.a.propostas[x])) ? `<button type="button" class="btn btn-line btn-sm" data-acao="complementar" data-i="${j}">Tratar como complementar</button>` : ''}</li>`; }).join('')}</ol>${diffDocs(g)}` : ''}
        <div class="nxc-botoes">
          <button type="button" class="btn btn-line btn-sm" data-acao="raiox" data-i="${i}">Raio-X do total</button>
          <button type="button" class="btn btn-line btn-sm" data-acao="cota" data-i="${i}">Perguntar à Cota</button>
          ${outros.length ? `<label class="nxc-comparar"><span class="sr">Comparar com</span><select data-comparar="${i}"><option value="">Comparar com…</option>${outros.map(x => `<option value="${x.principal}">${e(x.nome)}</option>`).join('')}</select></label>` : ''}
          <a class="btn btn-line btn-sm" href="${path}2#prop-${e(p.id)}">Abrir na análise</a>
        </div>`;
    }
    function diffDocs(g) {
      const cp = g.idxs.filter(j => temPreco(M.a.propostas[j]));
      if (cp.length < 2) return '';
      const x = M.a.propostas[cp[cp.length - 2]], y = M.a.propostas[cp[cp.length - 1]];
      const muda = ['preco', 'frete', 'prazo', 'quantidade', 'pagamento'].filter(c => String(x[c] || '') !== String(y[c] || ''));
      return `<p class="nxc-nota"><b>O que mudou entre as duas últimas propostas:</b> ${muda.length ? muda.map(c => `${CAMPOS[c] || c} ${e(x[c] || '—')} → ${e(y[c] || '—')}`).join('; ') : 'nenhum campo de preço, frete ou prazo'}.</p>`;
    }
    function painelCentro(k) {
      const r = M.res, a2 = M.a, c = CENTROS.find(x => x.k === k), inf = centroInfo(k);
      const topo = cabecalho(`Centro ${CENTROS.indexOf(c) + 2} · ${c.nome}`, c.sub) + `<p><span class="nxc-est e-${inf.estado}"><b>${EST[inf.estado]}</b>${e(inf.rot)}</span></p>`;
      const linhaG = g => `<button type="button" class="nxc-linha" data-acao="sel" data-id="f:${e(g.k)}">${chipSit(g)}<b>${e(g.nome)}</b><span>${brl(g.v.D)}</span></button>`;
      if (k === 'cota') {
        const ia = a2.propostas.some(p => p.cota && p.cota.estado === 'lida');
        return topo + `<p class="nxc-nota">${ia ? 'Parte dos documentos foi lida pela Cota com a IA local (no computador da empresa).' : 'IA local indisponível ou não usada: os documentos foram lidos pelo extrator por regras, sem rede.'} Cada valor aponta para o trecho literal de onde saiu; o que não está no texto fica em branco.</p>
          <table class="nxc-tab"><thead><tr><th>Empresa</th><th>Preço</th><th>Frete</th><th>Prazo</th></tr></thead><tbody>${M.grupos.map(g => `<tr><td><button type="button" data-acao="sel" data-id="f:${e(g.k)}">${e(g.nome)}</button></td>${['preco', 'frete', 'prazo'].map(cc => `<td>${String(g.p[cc] || '') === '' ? '<span class="falta" title="não informado">—</span>' : `<button type="button" data-acao="ler" data-i="${g.principal}" data-campo="${cc}" title="${e(ORIGEM[(g.p.origem || {})[cc]] || 'ver no documento')}">${e(g.p[cc])}</button>`}</td>`).join('')}</tr>`).join('')}</tbody></table>
          ${a2.propostas.some(p => (p.avisos || []).some(x => /instru/i.test(x))) ? '<p class="nxc-alerta">Algum documento contém frases que parecem ordens ao sistema. Elas foram tratadas como texto e ignoradas.</p>' : ''}
          <div class="nxc-botoes">${['Quais informações estão faltando?', 'Que informações devo solicitar antes de decidir?'].map(q => `<button type="button" class="btn btn-line btn-sm" data-acao="cota" data-q="${e(q)}">${e(q)}</button>`).join('')}</div>`;
      }
      if (k === 'motor') return topo + `<ul class="nxc-regras"><li><b>RN01</b> Custo total D = preço unitário × quantidade solicitada + frete</li><li><b>RN02</b> Elimina prazo acima de ${e(a2.requisicao.prazoMaximo || '?')} dias, item ou quantidade que não confere e requisito incompatível</li><li><b>RN03</b> Ranking por D; empate por prazo e nome</li><li><b>D04</b> Valor ausente nunca vira zero: a proposta fica pendente</li></ul>
        <table class="nxc-tab"><thead><tr><th>Empresa</th><th>Q × P + F</th><th>D</th></tr></thead><tbody>${M.grupos.map(g => `<tr><td><button type="button" data-acao="raiox" data-i="${g.principal}">${e(g.nome)}</button></td><td>${e(a2.requisicao.quantidade || '?')} × ${g.p.preco ? e(g.p.preco) : '?'} + ${String(g.p.frete || '') === '' ? '?' : e(g.p.frete)}</td><td>${brl(g.v.D)}</td></tr>`).join('')}</tbody></table><p class="nxc-nota">Regras v${R.VERSAO_REGRAS}. A IA não calcula: a conta é sempre do motor.</p>`;
      if (k === 'riscos') return topo + `<p class="nxc-nota">Custo esperado E = D + p × L. p (chance de atraso) e L (impacto) são premissas do comprador, nunca lidas do e-mail.</p>
        <table class="nxc-tab"><thead><tr><th>Elegível</th><th>p</th><th>L</th><th>Natureza</th></tr></thead><tbody>${r.validas.map(v => { const rk = (a2.riscos || {})[v.id]; return `<tr><td>${e(v.fornecedor)}</td><td>${rk ? e(rk.p) : '—'}</td><td>${rk ? e(rk.L) : '—'}</td><td>${rk ? e(rk.natureza || 'Hipótese') : 'sem premissa'}</td></tr>`; }).join('') || '<tr><td colspan="4">Nenhuma proposta elegível.</td></tr>'}</tbody></table>
        <div class="nxc-botoes"><button type="button" class="btn btn-grad btn-sm" data-acao="sim">E se? Simular cenário</button><button type="button" class="btn btn-line btn-sm" data-acao="fronteira">Fronteira de decisão</button><a class="btn btn-line btn-sm" href="${path}4">Premissas na análise</a></div>`;
      if (k === 'decisao') {
        const rank = r.rankingEconomico || r.rankingBase, rec = r.recomendacao;
        return topo + (rec ? `<p class="nxc-resumo"><b>Por que ${e(rec.fornecedor)}?</b> ${r.criterio === 'economico' ? `Menor custo esperado (RN05) entre ${plural(r.validas.length, 'elegível', 'elegíveis')}, com premissas ${r.hipotetico ? 'hipotéticas' : 'históricas'}.` : `Menor custo direto (RN03) entre ${plural(r.validas.length, 'elegível', 'elegíveis')}.`}${r.difereDoBase ? ' A ordem por custo direto seria outra: o risco mudou a recomendação.' : ''}${r.provisoria ? ' Provisória: há propostas pendentes que podem mudar o resultado.' : ''}</p>` : '<p class="nxc-alerta">Sem recomendação: nenhuma proposta elegível.</p>') + `
          <h4>Ranking</h4>${rank.map((v, n) => `<button type="button" class="nxc-linha" data-acao="raiox" data-i="${a2.propostas.findIndex(p => p.id === v.id)}"><b>${n + 1}º</b><span>${e(v.fornecedor)}</span><span>${brl(v.E ?? v.D)}</span></button>`).join('') || '<p>—</p>'}
          ${r.eliminadas.length ? `<h4>Eliminadas</h4>${r.eliminadas.map(v => `<button type="button" class="nxc-linha elim" data-acao="ler" data-i="${a2.propostas.findIndex(p => p.id === v.id)}" data-campo="prazo"><b>✕</b><span>${e(v.fornecedor)}</span><small>${e(v.motivos.join(' '))}</small></button>`).join('')}` : ''}
          ${r.pendentes.length ? `<h4>Pendentes</h4>${r.pendentes.map(v => `<button type="button" class="nxc-linha pend" data-acao="sel" data-id="f:${e(chaveForn(a2.propostas.find(p => p.id === v.id)))}"><b>!</b><span>${e(v.fornecedor)}</span><small>${e(v.motivos.slice(0, 2).join(' '))}</small></button>`).join('')}` : ''}
          ${estrategias()}
          <div class="nxc-botoes"><button type="button" class="btn btn-line btn-sm" data-acao="cota" data-q="Por que esse fornecedor foi recomendado?">Perguntar à Cota por quê</button>${r.validas.length > 1 ? `<button type="button" class="btn btn-line btn-sm" data-acao="comparar-top">Comparar 1º × 2º</button>` : ''}</div>`;
      }
      const decs = DB.listarDecisoes().filter(d => d.analiseId === a.id);
      return topo + `<p class="nxc-resumo">${r.alcada ? `Pelo custo direto da recomendação (${brl(r.recomendacao.D)}), a alçada indicada é <b>${e(r.alcada.papel)}</b> (${e(r.alcada.faixa)}).` : 'A alçada aparece quando houver recomendação.'} Indicação de papel não equivale a aprovação.</p>
        <ul class="nxc-regras">${R.LIMITES_ALCADA.map(l => `<li class="${r.alcada && r.alcada.papel === l.papel ? 'atual' : ''}"><b>${e(l.papel)}</b> ${e(l.faixa)}</li>`).join('')}</ul>
        <h4>Registro</h4>${decs.length ? decs.map(d => `<p class="nxc-nota"><b>${e(d.data)}</b> · ${e(d.decisao)}${d.responsavel ? ' · ' + e(d.responsavel) : ''}</p>`).join('') : '<p class="nxc-nota">Nenhuma decisão registrada para esta requisição. O Nexus não aprova nem envia pedidos.</p>'}
        <div class="nxc-botoes"><a class="btn btn-grad btn-sm" href="${path}5">Relatório e registro da decisão</a><a class="btn btn-line btn-sm" href="#/decisoes">Todas as decisões</a></div>`;
    }
    function estrategias() {
      const r = M.res;
      if (!r.validas.length) return '';
      const linhas = [['Menor preço inicial', r.rankingBase[0]]];
      if (r.rankingEconomico) {
        linhas.push(['Menor custo esperado', r.rankingEconomico[0]]);
        linhas.push(['Mais confiável (menor p)', r.rankingEconomico.slice().sort((x, y) => (x.risco.p < y.risco.p ? -1 : x.risco.p > y.risco.p ? 1 : 0) || (x.D < y.D ? -1 : 1))[0]]);
      }
      return `<h4>Estratégias</h4><table class="nxc-tab"><thead><tr><th>Critério</th><th>Escolha</th><th>Investimento</th><th>Esperado</th><th>Alçada</th></tr></thead><tbody>${linhas.map(([n, v]) => `<tr><td>${n}</td><td>${e(v.fornecedor)}</td><td>${brl(v.D)}</td><td>${v.E != null ? brl(v.E) : '—'}</td><td>${e((R.alcada(v.D) || {}).papel || '—')}</td></tr>`).join('')}</tbody></table>
        <p class="nxc-nota">${r.rankingEconomico ? '' : 'Com premissas de risco (p e L) aparecem também o menor custo esperado e o mais confiável. '}Dividir a compra entre fornecedores não é coberto pelas regras atuais (um item, um vencedor).</p>`;
    }
    function painelRaioX(i, campo) {
      const a2 = M.a, r = M.res, p = a2.propostas[i], v = r.propostas[i], rq = a2.requisicao, g = M.grupoDe(i);
      if (!p) return '';
      const q = R.parseInteiro(rq.quantidade), preco = R.parseDinheiro(p.preco), frete = R.parseDinheiro(p.frete), D = R.custoDireto(preco, q, frete);
      const rk = (r.rankingEconomico || []).find(x => x.id === p.id), rank = r.rankingEconomico || r.rankingBase, posR = rank.findIndex(x => x.id === p.id);
      const li = (c, rot, val, nota) => `<li class="${campo === c ? 'foco' : ''}"><span>${rot}</span><b>${val}</b>${origemTxt(p, c)}${evid(p, i, c)}${nota ? `<small>${nota}</small>` : ''}</li>`;
      return cabecalho('Raio-X · de onde vem o número', e(p.fornecedor || 'Proposta')) + `
        <ol class="nxc-cadeia">
          <li><span>Documento</span><b>${e(p.arquivo || 'texto')}</b><small>${e(dataCurta(dataDoc(p)) || '')}</small><button type="button" class="nxc-ev" data-acao="ler" data-i="${i}">abrir original</button></li>
          <li class="${campo === 'quantidade' ? 'foco' : ''}"><span>Quantidade</span><b>${q ?? '—'}</b><small>da requisição${p.quantidade && String(p.quantidade) !== String(rq.quantidade) ? ` (a empresa citou ${e(p.quantidade)})` : ''}</small></li>
          ${li('preco', 'Preço unitário', preco == null ? 'não informado' : brl(preco))}
          ${li('frete', 'Frete', frete == null ? 'não informado' : brl(frete), frete == null ? 'Ausência não vira zero (D04): o total fica em aberto.' : '')}
          <li class="formula"><span>RN01 · motor</span><b>${q ?? '?'} × ${brl(preco)} + ${brl(frete)} = ${brl(D)}</b></li>
          ${rk ? `<li><span>Premissas</span><b>p ${pctTxt(rk.risco.p)} · L ${brl(rk.risco.L)}</b><small>${e(rk.risco.natureza)} — fonte: ${e(rk.risco.fonte)}. Informado pelo comprador; não veio do documento.</small></li>
          <li class="formula"><span>RN04 · motor</span><b>${brl(rk.D)} + ${pctTxt(rk.risco.p)} × ${brl(rk.risco.L)} = ${brl(rk.E)}</b></li>` : ''}
          ${li('prazo', 'Prazo', p.prazo ? e(p.prazo) + ' dias' : 'não informado', `RN02: máximo ${e(rq.prazoMaximo || '?')} dias → ${p.prazo && rq.prazoMaximo ? (Number(p.prazo) <= Number(rq.prazoMaximo) ? 'atende' : 'não atende') : 'sem comparação'}`)}
          <li><span>Situação</span><b>${e(SIT[v.situacao] ? SIT[v.situacao].t : v.situacao)}</b>${(v.motivos || []).length ? `<small>${e(v.motivos.join(' '))}</small>` : ''}</li>
          <li><span>Resultado</span><b>${posR >= 0 ? `${posR + 1}º de ${rank.length} (${r.criterio === 'economico' ? 'custo esperado' : 'custo direto'})` : 'fora do ranking'}</b>${g && g.recomendado ? '<small>É a recomendação do motor.</small>' : ''}</li>
          <li><span>Aprovação</span><b>${D != null ? e((R.alcada(D) || {}).papel || '—') : '—'}</b><small>Alçada pelo custo direto; só uma pessoa aprova.</small></li>
        </ol>
        ${st.cenario ? '<p class="nxc-alerta">Valores do cenário hipotético em teste.</p>' : ''}
        <div class="nxc-botoes"><button type="button" class="btn btn-line btn-sm" data-acao="sel" data-id="f:${e(chaveDe(i))}">Resumo da empresa</button><button type="button" class="btn btn-line btn-sm" data-acao="cota" data-i="${i}" data-q="De onde veio esse valor?">Perguntar à Cota</button></div>`;
    }
    function painelComparar(i, j) {
      const a2 = M.a, r = M.res, P = [a2.propostas[i], a2.propostas[j]], V = [r.propostas[i], r.propostas[j]];
      if (!P[0] || !P[1]) return '';
      const E = V.map(v => ((r.rankingEconomico || []).find(x => x.id === v.id) || {}).E);
      const lin = (rot, f) => `<tr><th>${rot}</th><td>${f(0)}</td><td>${f(1)}</td></tr>`;
      const dif = V[0].D != null && V[1].D != null ? V[0].D - V[1].D : null;
      return cabecalho('Comparação contextual', `${e(P[0].fornecedor)} × ${e(P[1].fornecedor)}`) + `
        <table class="nxc-tab nxc-cmp"><thead><tr><th></th>${P.map((p, n) => `<th><button type="button" data-acao="raiox" data-i="${[i, j][n]}">${e(p.fornecedor)}</button></th>`).join('')}</tr></thead><tbody>
        ${lin('Documento', n => e(P[n].arquivo || '—'))}${lin('Preço un.', n => P[n].preco ? 'R$ ' + e(P[n].preco) : '—')}${lin('Frete', n => String(P[n].frete || '') === '' ? '—' : 'R$ ' + e(P[n].frete))}
        ${lin('Prazo', n => P[n].prazo ? e(P[n].prazo) + ' dias' : '—')}${lin('Custo total', n => brl(V[n].D))}${lin('Custo esperado', n => E[n] != null ? brl(E[n]) : '—')}
        ${lin('Situação', n => e(SIT[V[n].situacao].t))}${lin('Motivos', n => e((V[n].motivos || []).join(' ') || '—'))}${lin('Evidências', n => Object.keys(P[n].evidencias || {}).length)}
        </tbody></table>
        <p class="nxc-resumo">${dif == null ? 'Um dos totais está em aberto: não dá para comparar o custo.' : dif === 0n ? 'Mesmo custo total.' : `${e(P[dif < 0n ? 0 : 1].fornecedor)} custa ${brl(dif < 0n ? -dif : dif)} a menos no custo direto.`}</p>
        <div class="nxc-botoes"><button type="button" class="btn btn-line btn-sm" data-acao="ler" data-i="${i}">Documento de ${e(P[0].fornecedor)}</button><button type="button" class="btn btn-line btn-sm" data-acao="ler" data-i="${j}">Documento de ${e(P[1].fornecedor)}</button></div>`;
    }

    /* ---------- E se? (cenários isolados) ---------- */
    function painelSim() {
      const P = st.cenario ? st.cenario.params : {}, ativos = M.grupos.filter(g => g.idxs.some(i => !a.propostas[i].excluida) || (P.f && P.f[g.k] && P.f[g.k].fora));
      const vazio = v => v === '' || v == null;
      const L0 = !vazio(P.L) ? P.L : (Object.values(a.riscos || {})[0] || {}).L || '';
      const pDe = g => { const f = (P.f || {})[g.k]; if (f && f.p) return f.p; const rk = (a.riscos || {})[g.p.id]; const pm = rk ? R.parseProbabilidade(rk.p) : null; return pm == null ? '' : String(Number(pm) / 1e4).replace('.', ','); };
      const salvos = lerCenarios()[a.id] || [];
      return cabecalho('E se? · simulador de cenários', 'Teste hipóteses sem mexer nos dados') + `
        <p class="nxc-nota">Tudo roda numa cópia da análise e passa pelo mesmo motor. Documentos, propostas e decisões aprovadas não mudam.</p>
        <form class="nxc-sim">
          <fieldset><legend>Preços e frete</legend>
            <label>Variação de preço (%)<input class="input" name="pct" type="number" step="1" min="-90" max="500" value="${e(P.pct || '')}" placeholder="0"></label>
            <label>Aplicar em<select class="select" name="alvo"><option value="">todos</option>${ativos.map(g => `<option value="${e(g.k)}" ${P.alvo === g.k ? 'selected' : ''}>${e(g.nome)}</option>`).join('')}</select></label>
            <label>Acréscimo no frete (R$)<input class="input" name="frete" inputmode="decimal" value="${e(P.frete || '')}" placeholder="0,00"></label>
          </fieldset>
          <fieldset><legend>Requisição</legend>
            <label>Quantidade<input class="input" name="qtd" type="number" min="1" value="${e(P.qtd || a.requisicao.quantidade || '')}"></label>
            <label>Prazo máximo (dias)<input class="input" name="prazo" type="number" min="0" value="${e(!vazio(P.prazo) ? P.prazo : a.requisicao.prazoMaximo || '')}"></label>
            <label>Orçamento (R$)<input class="input" name="orc" inputmode="decimal" value="${e(P.orc || '')}" placeholder="sem limite"></label>
            <button type="button" class="btn btn-line btn-sm" data-acao="emergencia">Compra emergencial (prazo máx. 5 dias)</button>
          </fieldset>
          <fieldset><legend>Atraso e disponibilidade</legend>
            <label>Impacto de um atraso, L (R$)<input class="input" name="L" inputmode="decimal" value="${e(L0)}" placeholder="ex.: 20.000,00"></label>
            <table class="nxc-tab"><thead><tr><th>Empresa</th><th>Fora</th><th>Sem frete</th><th>p (%)</th></tr></thead><tbody>${ativos.map(g => { const f = (P.f || {})[g.k] || {}; return `<tr data-k="${e(g.k)}"><td>${e(g.nome)}</td><td><input type="checkbox" name="fora" aria-label="${e(g.nome)} indisponível" ${f.fora ? 'checked' : ''}></td><td><input type="checkbox" name="semFrete" aria-label="${e(g.nome)} sem frete informado" ${f.semFrete ? 'checked' : ''}></td><td><input class="input" name="p" inputmode="decimal" aria-label="Probabilidade de atraso de ${e(g.nome)} em %" value="${e(pDe(g))}"></td></tr>`; }).join('')}</tbody></table>
          </fieldset>
          <div class="nxc-botoes"><button class="btn btn-grad btn-sm">Aplicar cenário</button><button type="button" class="btn btn-line btn-sm" data-acao="restaurar" ${st.cenario ? '' : 'disabled'}>Restaurar original</button><button type="button" class="btn btn-line btn-sm" data-acao="salvar-cen" ${st.cenario ? '' : 'disabled'}>Salvar cenário</button></div>
          ${salvos.length ? `<p class="nxc-salvos">Salvos: ${salvos.map((c, n) => `<button type="button" class="chip chip-btn" data-acao="carregar-cen" data-n="${n}">${e(c.nome)}</button>`).join(' ')}</p>` : ''}
        </form>
        ${comparacaoCenario()}`;
    }
    function lerForm(form) {
      const fd = new FormData(form), P = {pct: fd.get('pct'), alvo: fd.get('alvo'), frete: fd.get('frete'), qtd: fd.get('qtd'), prazo: fd.get('prazo'), orc: fd.get('orc'), L: fd.get('L'), f: {}};
      form.querySelectorAll('tr[data-k]').forEach(tr => {
        const k = tr.dataset.k, g = M.porK(k), pIni = (() => { const rk = (a.riscos || {})[g.p.id]; const pm = rk ? R.parseProbabilidade(rk.p) : null; return pm == null ? '' : String(Number(pm) / 1e4).replace('.', ','); })();
        const pv = tr.querySelector('[name=p]').value.trim();
        P.f[k] = {fora: tr.querySelector('[name=fora]').checked, semFrete: tr.querySelector('[name=semFrete]').checked, p: pv !== pIni ? pv : ''};
      });
      if (String(P.qtd) === String(a.requisicao.quantidade)) P.qtd = '';
      if (String(P.prazo) === String(a.requisicao.prazoMaximo)) P.prazo = '';
      const L0 = (Object.values(a.riscos || {})[0] || {}).L;
      if (L0 && P.L === L0) P.L = '';
      return P;
    }
    function erroForm(P) {
      if (P.frete && R.parseDinheiro(P.frete) === null) return 'Acréscimo de frete inválido (use 150,00).';
      if (P.orc && R.parseDinheiro(P.orc) === null) return 'Orçamento inválido (use 15.000,00).';
      if (P.L && R.parseDinheiro(P.L) === null) return 'Impacto L inválido (use 20.000,00).';
      const pr = Object.values(P.f).find(f => f.p && (R.parseProbabilidade(f.p + '%') === null || R.parseProbabilidade(f.p + '%') > 1000000n));
      if (pr) return 'Probabilidade deve estar entre 0 e 100%.';
      return '';
    }
    function aplicarCenario(P) {
      st.cenario = rodarCenario(a, P);
      if (!st.cenario.mods.length) st.cenario = null;
      desenhar(true);
      selecionar({t: 'sim'}, {cam: false});
      const r0 = base.recomendacao, r1 = st.cenario && st.cenario.res.recomendacao;
      status(st.cenario ? `Cenário aplicado. Recomendação: ${r0 ? r0.fornecedor : 'nenhuma'} → ${r1 ? r1.fornecedor : 'nenhuma'}.` : 'Nenhum parâmetro alterado.');
    }
    function restaurar() { st.cenario = null; desenhar(true); if (st.sel && st.sel.t === 'sim') abrirPainel(st.sel); status('Condições iniciais restauradas.'); }
    function faixaCenario() {
      if (!st.cenario) { faixa.hidden = true; return; }
      const r0 = base.recomendacao, r1 = st.cenario.res.recomendacao;
      faixa.hidden = false;
      faixa.innerHTML = `<b>Cenário hipotético</b><span>${e(st.cenario.mods.join(' · '))}</span><span>Recomendação: ${e(r0 ? r0.fornecedor : 'nenhuma')} → <b>${e(r1 ? r1.fornecedor : 'nenhuma')}</b></span><button type="button" data-acao="sim">Comparar</button><button type="button" data-acao="restaurar">Restaurar</button>`;
    }
    function comparacaoCenario() {
      if (!st.cenario) return '';
      const r1 = st.cenario.res, pos0 = r => new Map((r.rankingEconomico || r.rankingBase).map((v, n) => [v.id, n + 1]));
      const pb = pos0(base), ps = pos0(r1);
      const linhas = M.grupos.map(g => { const i = g.principal, v0 = base.propostas[i], v1 = r1.propostas[i], E0 = ((base.rankingEconomico || []).find(x => x.id === v0.id) || {}).E, E1 = ((r1.rankingEconomico || []).find(x => x.id === v1.id) || {}).E;
        const mud = M.mudou.has(g.k);
        return `<tr class="${mud ? 'mudou' : ''}"><td>${e(g.nome)}</td><td>${pb.get(v0.id) || '—'} → ${ps.get(v1.id) || '—'}</td><td>${brl(v0.D)} → ${brl(v1.D)}</td><td>${E0 != null || E1 != null ? brl(E0) + ' → ' + brl(E1) : '—'}</td><td>${SIT[v0.situacao].i} → ${SIT[v1.situacao].i}</td></tr>`; }).join('');
      const rec0 = base.recomendacao, rec1 = r1.recomendacao;
      return `<h4>Original × cenário</h4><p class="nxc-resumo">Recomendação: <b>${e(rec0 ? rec0.fornecedor : 'nenhuma')}</b> → <b>${e(rec1 ? rec1.fornecedor : 'nenhuma')}</b>${rec1 && r1.alcada ? ` · alçada ${e(r1.alcada.papel)}` : ''}${rec1 && rec1.E != null ? ` · custo esperado ${brl(rec1.E)}` : rec1 ? ` · custo direto ${brl(rec1.D)}` : ''}.</p>
        <p class="nxc-nota">Alterado: ${e(st.cenario.mods.join('; '))}.${r1.riscoIncompleto.length && (st.cenario.params.L || Object.values(st.cenario.params.f || {}).some(f => f.p)) ? ' Premissas incompletas para ' + e(r1.riscoIncompleto.map(x => x.fornecedor).join(', ')) + ': ranking por custo direto.' : ''}</p>
        <table class="nxc-tab"><thead><tr><th>Empresa</th><th>Posição</th><th>Custo total</th><th>Esperado</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table>`;
    }

    /* ---------- Fronteira de decisão ---------- */
    function painelFronteira() {
      const vs = M.res.validas;
      if (vs.length < 2) return cabecalho('Fronteira de decisão', 'Precisa de duas propostas elegíveis') + '<p class="nxc-nota">Confirme pelo menos duas propostas válidas para ver em que condições uma passa a valer mais que a outra.</p>';
      const rb = M.res.rankingBase, pIni = v => { const rk = (M.a.riscos || {})[v.id]; const pm = rk ? R.parseProbabilidade(rk.p) : null; return pm == null ? '' : String(Number(pm) / 1e4).replace('.', ','); };
      const Lini = R.parseDinheiro(((M.a.riscos || {})[rb[0].id] || {}).L || '') ?? 2000000n;
      const op = sel => vs.map(v => `<option value="${e(v.id)}" ${v.id === sel ? 'selected' : ''}>${e(v.fornecedor)} · ${brl(v.D)}</option>`).join('');
      return cabecalho('Fronteira de decisão', 'Quando outra proposta passa a valer mais') + `
        <p class="nxc-nota">E = custo total + p × L. As retas cruzam no ponto de equilíbrio calculado pelo motor (RN04). p e L são hipóteses suas.</p>
        <form class="nxc-fr">
          <label>Proposta A<select class="select" name="a">${op(rb[0].id)}</select></label><label>p de A (%)<input class="input" name="pa" inputmode="decimal" value="${e(pIni(rb[0]))}" placeholder="ex.: 30"></label>
          <label>Proposta B<select class="select" name="b">${op(rb[1].id)}</select></label><label>p de B (%)<input class="input" name="pb" inputmode="decimal" value="${e(pIni(rb[1]))}" placeholder="ex.: 5"></label>
          <label class="larga">Impacto de um atraso, L: <output name="lv"></output><input type="range" name="L" min="0" max="${Number(Lini * 3n / 100n) || 60000}" step="100" value="${Number(Lini / 100n)}"></label>
        </form>
        <div class="nxc-fr-saida" aria-live="polite"></div>
        <div class="nxc-grafico-fr"></div>`;
    }
    function ligarFronteira() {
      const form = painel.querySelector('.nxc-fr');
      if (!form) return;
      const saida = painel.querySelector('.nxc-fr-saida'), graf = painel.querySelector('.nxc-grafico-fr'), q = R.parseInteiro(M.a.requisicao.quantidade);
      const calc = () => {
        const va = M.res.validas.find(v => v.id === form.a.value), vb = M.res.validas.find(v => v.id === form.b.value);
        const pa = R.parseProbabilidade(String(form.pa.value).replace('%', '') + '%'), pb = R.parseProbabilidade(String(form.pb.value).replace('%', '') + '%');
        const Lc = BigInt(Math.round(Number(form.L.value))) * 100n;
        form.lv.value = brl(Lc);
        if (va.id === vb.id) { saida.innerHTML = '<p class="nxc-alerta">Escolha duas propostas diferentes.</p>'; graf.innerHTML = ''; return; }
        if (pa === null || pb === null || pa > 1000000n || pb > 1000000n) { saida.innerHTML = '<p class="nxc-alerta">Informe p de A e de B entre 0 e 100% para traçar a fronteira.</p>'; graf.innerHTML = ''; return; }
        const Ls = R.pontoEquilibrio(va.D, pa, vb.D, pb), Ea = R.custoEsperado(va.D, pa, Lc), Eb = R.custoEsperado(vb.D, pb, Lc);
        const venc = Ea <= Eb ? va : vb, perd = venc === va ? vb : va, marg = Ea <= Eb ? Eb - Ea : Ea - Eb, pVenc = venc === va ? pa : pb;
        let txt;
        if (Ls === null) txt = pa === pb ? 'Mesma probabilidade: o impacto não muda a ordem; vence o menor custo total.' : `${e((va.D <= vb.D && pa <= pb) ? va.fornecedor : vb.fornecedor)} é mais barata e menos arriscada: vence para qualquer impacto.`;
        else { const menorP = pa < pb ? va : vb, outra = menorP === va ? vb : va; txt = `Ponto de equilíbrio: <b>L = ${brl(Ls)}</b>. Abaixo disso vence ${e(outra.fornecedor)}; acima, ${e(menorP.fornecedor)} (menor chance de atraso).`; }
        saida.innerHTML = `<p class="nxc-resumo">${txt}</p><ul class="nxc-regras">
          <li>Com L = ${brl(Lc)}: E(${e(va.fornecedor)}) = ${brl(Ea)} · E(${e(vb.fornecedor)}) = ${brl(Eb)} → vence <b>${e(venc.fornecedor)}</b>${marg ? ' por ' + brl(marg) : ' (empate; desempate por prazo e nome)'}.</li>
          ${marg && q ? `<li>Sensibilidade ao preço: ${e(venc.fornecedor)} segue à frente até o preço unitário subir ${brl(marg / BigInt(q))}.</li><li>Sensibilidade ao frete: ou até o frete subir ${brl(marg)}.</li>` : ''}
          ${marg && Lc > 0n ? `<li>Sensibilidade ao risco: a chance de atraso de ${e(venc.fornecedor)} pode subir ${pctTxt(marg * 1000000n / Lc)} (pontos) antes de perder.</li>` : ''}</ul>`;
        grafico(graf, [va, vb], [pa, pb], Ls, Lc, Number(form.L.max) * 100);
        void perd; void pVenc;
      };
      form.addEventListener('input', calc);
      calc();
    }
    function grafico(el, vs, ps, Ls, Lc, LmaxC) {
      const W = 520, H = 250, m = {l: 74, r: 104, t: 18, b: 40}, cores = ['#257de0', '#f47230'];
      const Lmax = Math.max(LmaxC, Ls != null ? Number(Ls) * 1.6 : 0, 100000);
      const E = (k, L) => Number(R.custoEsperado(vs[k].D, ps[k], BigInt(Math.round(L))));
      const ys = [E(0, 0), E(1, 0), E(0, Lmax), E(1, Lmax)], y0 = Math.min(...ys) * .96, y1 = Math.max(...ys) * 1.02;
      const X = L => m.l + (W - m.l - m.r) * L / Lmax, Y = v => H - m.b - (H - m.t - m.b) * (v - y0) / (y1 - y0 || 1);
      const reais = c => 'R$ ' + Math.round(c / 100).toLocaleString('pt-BR');
      const ticks = [0, .25, .5, .75, 1].map(t => Lmax * t);
      const yt = [0, .5, 1].map(t => y0 + (y1 - y0) * t);
      let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Custo esperado de ${e(vs[0].fornecedor)} e ${e(vs[1].fornecedor)} conforme o impacto do atraso">`;
      s += yt.map(v => `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="eixo" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${reais(v)}</text>`).join('');
      s += ticks.map(L => `<text class="eixo" x="${X(L)}" y="${H - m.b + 18}" text-anchor="middle">${reais(L)}</text>`).join('');
      s += `<text class="eixo" x="${(m.l + W - m.r) / 2}" y="${H - 4}" text-anchor="middle">impacto de um atraso (L)</text>`;
      if (Ls != null && Number(Ls) <= Lmax) s += `<line class="equi" x1="${X(Number(Ls))}" x2="${X(Number(Ls))}" y1="${m.t}" y2="${H - m.b}"/><circle class="marca" cx="${X(Number(Ls))}" cy="${Y(E(0, Number(Ls)))}" r="4"/><text class="rot-equi" x="${X(Number(Ls)) + 6}" y="${m.t + 10}">equilíbrio ${brl(Ls)}</text>`;
      s += `<line class="atual" x1="${X(Number(Lc))}" x2="${X(Number(Lc))}" y1="${m.t}" y2="${H - m.b}"/>`;
      vs.forEach((v, k) => {
        s += `<path class="linha" stroke="${cores[k]}" d="M${X(0)} ${Y(E(k, 0))}L${X(Lmax)} ${Y(E(k, Lmax))}"/>`;
        s += `<text class="rot-fim" x="${X(Lmax) + 6}" y="${Y(E(k, Lmax)) + 4 + (k ? 8 : -8) * (Math.abs(Y(E(0, Lmax)) - Y(E(1, Lmax))) < 16 ? 1 : 0)}">${e(v.fornecedor.slice(0, 14))}</text>`;
      });
      s += `<rect class="alvo" x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}"/></svg>`;
      el.innerHTML = `<div class="nxc-leg">${vs.map((v, k) => `<span><i style="background:${cores[k]}"></i>${e(v.fornecedor)} (p ${pctTxt(ps[k])})</span>`).join('')}</div><div class="nxc-svg">${s}<div class="dica" hidden></div></div>
        <details><summary>Ver em tabela</summary><table class="nxc-tab"><thead><tr><th>L</th>${vs.map(v => `<th>E ${e(v.fornecedor)}</th>`).join('')}</tr></thead><tbody>${ticks.map(L => `<tr><td>${reais(L)}</td>${vs.map((v, k) => `<td>${brl(R.custoEsperado(v.D, ps[k], BigInt(Math.round(L))))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
      const svg = el.querySelector('svg'), dica = el.querySelector('.dica');
      svg.addEventListener('pointermove', ev => {
        const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width;
        if (x < m.l || x > W - m.r) { dica.hidden = true; return; }
        const L = (x - m.l) / (W - m.l - m.r) * Lmax;
        dica.hidden = false;
        dica.textContent = `L ${reais(L)} · ` + vs.map((v, k) => `${v.fornecedor}: ${brl(R.custoEsperado(v.D, ps[k], BigInt(Math.round(L))))}`).join(' · ');
        dica.style.left = Math.min(r.width - 200, ev.clientX - r.left + 10) + 'px';
      });
      svg.addEventListener('pointerleave', () => { dica.hidden = true; });
    }

    /* ---------- Leitor do documento (nível 4 e 5) ---------- */
    async function original(p, area) {
      area.textContent = 'Buscando o anexo no Gmail (somente leitura)…';
      try {
        const res = await fetch('/api/gmail/original?id=' + encodeURIComponent(p.origemEmail.id), {cache: 'no-store'});
        const type = res.headers.get('content-type') || '';
        if (!res.ok || !/^(application\/pdf|text\/plain)/.test(type)) throw Error();
        if (type.startsWith('text/')) area.textContent = await res.text();
        else {
          const url = URL.createObjectURL(await res.blob());
          if (!leitor.open) return URL.revokeObjectURL(url);
          area.innerHTML = '<a download="proposta.pdf" href="' + url + '">Baixar PDF</a><iframe title="Proposta original em PDF" sandbox src="' + url + '"></iframe>';
          leitor.addEventListener('close', () => URL.revokeObjectURL(url), {once: true});
        }
      } catch { area.textContent = 'Anexo indisponível. Confira a conexão com o Gmail ou use o texto importado acima.'; }
    }
    function abrirLeitor(i, campo) {
      const p = M.a.propostas[i];
      if (!p) return;
      const m = p.origemEmail || {}, texto = String(p.texto || 'Sem texto disponível.');
      const mid = /^[a-f0-9]{6,32}(:\d+)?$/.test(m.id || '') ? m.id.split(':')[0] : null;
      const campos = Object.keys(CAMPOS).filter(c => p.evidencias && p.evidencias[c] && p.evidencias[c] !== 'nome do arquivo');
      leitor.innerHTML = `<header><div><p class="sobre">Documento original · ${e(tipoDoc(p))}</p><h3>${e(p.fornecedor || 'Proposta')}</h3></div><button type="button" class="btn btn-line btn-sm" data-acao="fechar-leitor" autofocus>Voltar à árvore</button></header>
        <dl class="nxc-meta">${[['De', m.remetente], ['Para', m.para], ['Assunto', m.assunto], ['Data', dataDoc(p) ? dataDoc(p).toLocaleString('pt-BR') : ''], ['Arquivo', p.arquivo]].filter(x => x[1]).map(x => `<dt>${x[0]}</dt><dd>${e(x[1])}</dd>`).join('')}</dl>
        ${campos.length ? `<div class="nxc-trechos"><span>Trechos usados pela Cota:</span>${campos.map(c => `<button type="button" data-acao="trecho" data-campo="${c}">${CAMPOS[c]}</button>`).join('')}</div>` : '<p class="nxc-nota">Nenhum trecho foi ligado a campos neste documento.</p>'}
        <div class="nxc-ev-pop" hidden></div>
        ${(p.avisos || []).length ? `<ul class="nxc-avisos">${p.avisos.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
        <pre class="nxc-doc" tabindex="0"></pre>
        <p class="nxc-nota">Exibido como texto puro: nenhum script, imagem externa, rastreador ou link do documento é carregado, e frases que parecem ordens ao sistema são só texto.</p>
        ${mid && m.id.includes(':') ? '<button type="button" class="btn btn-line btn-sm" data-acao="original">Abrir anexo original (Gmail, somente leitura)</button><div class="nxc-orig"></div>' : ''}
        ${mid ? `<a target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/u/0/#all/${mid}">Abrir e-mail no Gmail ↗</a>` : ''}`;
      montarTexto(leitor.querySelector('.nxc-doc'), texto, p.evidencias);
      leitor.dataset.i = i;
      if (!leitor.open) leitor.showModal();
      if (campo) mostrarTrecho(campo);
    }
    function mostrarTrecho(campo) {
      const i = +leitor.dataset.i, p = M.a.propostas[i], v = M.res.propostas[i], rq = M.a.requisicao;
      leitor.querySelectorAll('mark.ativo').forEach(x => x.classList.remove('ativo'));
      const mk = leitor.querySelector(`mark[data-campo="${campo}"]`), pop = leitor.querySelector('.nxc-ev-pop');
      if (mk) { mk.classList.add('ativo'); mk.scrollIntoView({block: 'center', behavior: reduzido() ? 'auto' : 'smooth'}); }
      const efeito = {
        preco: `entra no custo total: ${rq.quantidade || '?'} × ${brl(R.parseDinheiro(p.preco))} + ${brl(R.parseDinheiro(p.frete))} = ${brl(v.D)}`,
        frete: `entra no custo total: ${rq.quantidade || '?'} × ${brl(R.parseDinheiro(p.preco))} + ${brl(R.parseDinheiro(p.frete))} = ${brl(v.D)}`,
        prazo: `comparado ao máximo de ${rq.prazoMaximo || '?'} dias: ${p.prazo && rq.prazoMaximo ? (Number(p.prazo) <= Number(rq.prazoMaximo) ? 'atende' : 'não atende — elimina a proposta (RN02)') : 'sem comparação'}`,
        quantidade: `comparada à solicitada (${rq.quantidade || '?'}): ${String(p.quantidade) === String(rq.quantidade) ? 'confere' : 'difere — pede confirmação'}`,
        cnpj: `identifica a empresa (${cnpjOk(p.cnpj) ? 'dígitos conferem' : 'dígito não confere'})`,
        pagamento: 'informativo: não muda o ranking',
        fornecedor: 'identifica a empresa e agrupa os documentos dela'
      }[campo];
      pop.hidden = false;
      pop.innerHTML = `<b>${CAMPOS[campo]}</b> = ${e(p[campo] || '—')} <small>(${e(ORIGEM[(p.origem || {})[campo]] || 'origem não registrada')})</small><br>→ ${e(efeito)}<br><button type="button" class="btn btn-line btn-sm" data-acao="caminho" data-i="${i}" data-campo="${campo}">Ver o caminho na árvore</button>`;
    }
    leitor.addEventListener('click', ev => { const mk = ev.target.closest('mark[data-campo]'); if (mk) mostrarTrecho(mk.dataset.campo); });
    leitor.addEventListener('keydown', ev => { const mk = ev.target.closest('mark[data-campo]'); if (mk && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); mostrarTrecho(mk.dataset.campo); } });
    leitor.addEventListener('close', () => { const el = els.get(idDe(st.sel)); const b = el && el.querySelector('button'); if (b) b.focus({preventScroll: true}); });

    /* ---------- Fluxo real e apresentação ---------- */
    let fluxoTimer = null;
    function status(t) { $('.nxc-status').textContent = t; if (window.PRApp.toast && t) A.toast(t); }
    function pararFluxo() { clearInterval(fluxoTimer); fluxoTimer = null; palco.classList.remove('em-fluxo'); els.forEach(el => el.classList.remove('fluxo', 'fluxo-elim')); paths.forEach(p => p.classList.remove('fluxo')); }
    function reproduzir() {
      pararFluxo();
      const r = M.res, info = k => centroInfo(k), fornIds = Lay.nos.filter(n => n.tipo === 'forn' || n.tipo === 'grupo').map(n => n.id);
      const etapas = [
        {ids: ['raiz'], txt: `1. Requisição ${M.a.requisicao.codigo || ''}`},
        {ids: fornIds, txt: `2. Chegada: ${plural(M.a.propostas.length, 'documento', 'documentos')} de ${plural(M.grupos.length, 'empresa', 'empresas')}`},
        {ids: ['c:cota'], txt: '3. Leitura: ' + info('cota').rot},
        {ids: ['c:motor'], txt: '4. Motor: ' + info('motor').rot, elim: true},
        {ids: ['c:riscos'], txt: '5. Riscos: ' + info('riscos').rot},
        {ids: ['c:decisao'].concat(r.recomendacao ? ['f:' + chaveForn(M.a.propostas.find(p => p.id === r.recomendacao.id))] : []), txt: '6. Decisão: ' + info('decisao').rot},
        {ids: ['c:gov'], txt: '7. Governança: ' + info('gov').rot}
      ];
      const parada = M.a.propostas.length ? CENTROS.findIndex(c => ['vazio', 'falha'].includes(info(c.k).estado)) : 0;
      const lim = parada < 0 ? etapas.length : Math.min(etapas.length, parada + 3);
      if (reduzido()) { status(etapas.slice(0, lim).map(x => x.txt).join(' · ')); return; }
      palco.classList.add('em-fluxo');
      enquadrar();
      let n = 0;
      const acesos = new Set();
      const passo = () => {
        if (n >= lim) {
          status(lim < etapas.length ? `Parou em “${CENTROS[parada].nome}”: ${info(CENTROS[parada].k).rot}.` : 'Fluxo completo. A decisão final é sua.');
          clearInterval(fluxoTimer); setTimeout(pararFluxo, 1600); return;
        }
        const et = etapas[n++];
        et.ids.forEach(id => { acesos.add(id); const el = els.get(id); if (el) el.classList.add('fluxo'); });
        if (et.elim) Lay.nos.forEach(x => { if (x.tipo === 'forn' && x.g.situacao === 'eliminada') els.get(x.id).classList.add('fluxo-elim'); });
        paths.forEach((p, id) => { const [d, pa] = id.split('>'); if ((acesos.has(d) || d.startsWith('s:')) && acesos.has(pa)) p.classList.add('fluxo'); });
        $('.nxc-status').textContent = et.txt;
        faixaFluxo(et.txt);
      };
      passo();
      fluxoTimer = setInterval(passo, 650);
    }
    function faixaFluxo(t) { if (st.cenario) return; faixa.hidden = false; faixa.innerHTML = `<b>Fluxo</b><span>${e(t)}</span><button type="button" data-acao="parar-fluxo">Parar</button>`; clearTimeout(faixa._t); faixa._t = setTimeout(() => { if (!fluxoTimer) faixaCenario(); }, 2400); }

    let tourN = -1;
    const alvoG = () => M.grupos.find(g => g.recomendado) || M.grupos.find(g => g.v.situacao === 'valida') || M.grupos[0];
    const TOUR = [
      ['A requisição', 'Tudo começa no pedido: item, quantidade e prazo máximo.', () => selecionar({t: 'raiz'})],
      ['Fornecedores e documentos', 'Cada empresa é um galho com a miniatura do próprio documento. Revisões ficam no mesmo galho.', () => { fecharPainel(); enquadrar(); }],
      ['Um fornecedor', 'O resumo usa só o que está no documento. O que falta aparece como pendência, nunca como zero.', () => selecionar({t: 'forn', k: alvoG().k})],
      ['O documento original', 'Texto puro e seguro. As marcas mostram os trechos que a Cota usou.', () => abrirLeitor(alvoG().principal)],
      ['A leitura da Cota', 'Cada valor está ligado ao trecho literal de onde saiu.', () => { if (!leitor.open) abrirLeitor(alvoG().principal); const mk = leitor.querySelector('mark[data-campo]'); if (mk) mostrarTrecho(mk.dataset.campo); }],
      ['Do documento ao motor', 'O motor faz a conta: quantidade × preço + frete. A IA não calcula.', () => { if (leitor.open) leitor.close(); selecionar({t: 'raiox', i: alvoG().principal, campo: 'preco'}); }],
      ['Comparação e restrições', 'Ranking das elegíveis, eliminadas com o motivo e pendências.', () => selecionar({t: 'centro', c: 'decisao'})],
      ['Riscos', 'p e L são premissas do comprador. Com elas o motor calcula o custo esperado.', () => selecionar({t: 'centro', c: 'riscos'})],
      ['E se a recomendada ficar indisponível?', 'Cenário numa cópia: a árvore se atualiza e nada é gravado.', () => { const g = M.grupos.find(x => x.recomendado); if (g) aplicarCenario({f: {[g.k]: {fora: true}}}); else selecionar({t: 'sim'}); }],
      ['Decisão inicial × nova', 'Compare a recomendação original com a do cenário.', () => selecionar({t: 'sim'})],
      ['Alçada e aprovação humana', 'O Nexus indica a alçada. Só uma pessoa aprova.', () => { restaurar(); selecionar({t: 'centro', c: 'gov'}); }],
      ['Relatório', 'O relatório completo e o registro da decisão ficam na análise.', () => selecionar({t: 'centro', c: 'gov'})]
    ];
    function passoTour(n) {
      tourN = clamp(n, 0, TOUR.length - 1);
      const [t, d, f] = TOUR[tourN];
      f();
      const html = `<b>${tourN + 1}/${TOUR.length}</b><div><strong>${e(t)}</strong><p>${e(d)}</p></div><button type="button" data-acao="tour-ant" ${tourN ? '' : 'disabled'}>Anterior</button>${tourN < TOUR.length - 1 ? '<button type="button" data-acao="tour-prox" class="destaque">Próximo</button>' : `<a class="btn btn-grad btn-sm" href="${path}5">Abrir relatório</a>`}<button type="button" data-acao="tour-sair">Sair</button>`;
      tourEl.hidden = false;
      tourEl.innerHTML = html;
      /* Com o documento aberto (janela modal), a barra da apresentação aparece dentro dele. */
      leitor.querySelector('.nxc-tour')?.remove();
      if (leitor.open) { const t2 = document.createElement('div'); t2.className = 'nxc-tour no-leitor'; t2.innerHTML = html; leitor.appendChild(t2); }
      (leitor.open ? leitor : tourEl).querySelector('.nxc-tour .destaque, .nxc-tour a, .destaque, a')?.focus({preventScroll: true});
    }
    function pararTour() { tourN = -1; tourEl.hidden = true; leitor.querySelector('.nxc-tour')?.remove(); }

    /* ---------- Ações (delegação) ---------- */
    root.addEventListener('click', ev => {
      const b = ev.target.closest('[data-acao]');
      if (!b || !root.contains(b)) return;
      const ac = b.dataset.acao, i = b.dataset.i != null ? +b.dataset.i : null;
      if (fluxoTimer && ac !== 'parar-fluxo') pararFluxo();
      switch (ac) {
        case 'sel': {
          const id = b.dataset.id;
          if (ev.shiftKey && id.startsWith('f:') && st.sel && st.sel.t === 'forn' && st.sel.k !== id.slice(2)) {
            const g1 = M.porK(st.sel.k), g2 = M.porK(id.slice(2));
            if (g1 && g2) return selecionar({t: 'comparar', i: g1.principal, j: g2.principal});
          }
          if (id === 'raiz') selecionar({t: 'raiz'});
          else if (id.startsWith('f:')) selecionar({t: 'forn', k: id.slice(2)});
          else if (id.startsWith('d:')) selecionar({t: 'doc', i: +id.slice(2)});
          else if (id.startsWith('c:')) selecionar({t: 'centro', c: id.slice(2)});
          break;
        }
        case 'secao': { const id = b.dataset.id; if (st.secAbertas.has(id)) st.secAbertas.delete(id); else st.secAbertas.add(id); desenhar(true); focar(id); break; }
        case 'docs': { const k = b.dataset.k; if (st.abertos.has(k)) st.abertos.delete(k); else st.abertos.add(k); desenhar(true); focar('f:' + k); break; }
        case 'centro-exp': { const k = b.dataset.k; if (st.centros.has(k)) st.centros.delete(k); else st.centros.add(k); desenhar(true); break; }
        case 'fechar-painel': fecharPainel(); break;
        case 'ler': abrirLeitor(i, b.dataset.campo); break;
        case 'fechar-leitor': leitor.close(); break;
        case 'trecho': mostrarTrecho(b.dataset.campo); break;
        case 'caminho': leitor.close(); selecionar({t: 'raiox', i, campo: b.dataset.campo}); break;
        case 'original': original(M.a.propostas[+leitor.dataset.i], leitor.querySelector('.nxc-orig')); break;
        case 'raiox': selecionar({t: 'raiox', i, campo: b.dataset.campo}); break;
        case 'comparar-top': { const rk = M.res.rankingEconomico || M.res.rankingBase, ix = id => M.a.propostas.findIndex(p => p.id === id); selecionar({t: 'comparar', i: ix(rk[0].id), j: ix(rk[1].id)}); break; }
        case 'cota': {
          const p = i != null ? M.a.propostas[i] : null;
          A.perguntarNexus(M.a.requisicao.codigo, p ? p.fornecedor : null, a.id, p ? p.id : null, b.dataset.q);
          break;
        }
        case 'vigente': {
          const g = M.grupoDe(i), p = a.propostas[i];
          if (!confirm(`Usar “${p.arquivo || 'este documento'}” como a proposta vigente de ${p.fornecedor}? As outras propostas com preço desta empresa ficam guardadas como substituídas (continuam no histórico).`)) break;
          g.idxs.forEach(j => { const q = a.propostas[j]; if (j === i) { q.excluida = false; delete q.motivoExclusao; } else if (!q.excluida && temPreco(q)) { q.excluida = true; q.motivoExclusao = `Substituída por “${p.arquivo || 'outra proposta'}” (escolha do comprador no Nexus).`; } });
          DB.salvarAnalise(a);
          if (opts.aoSalvar) opts.aoSalvar();
          break;
        }
        case 'complementar': {
          const p = a.propostas[i];
          if (!confirm(`Tratar “${p.arquivo || 'este documento'}” como complementar? Ele fica no histórico da empresa, mas sai do cálculo (não tem preço).`)) break;
          p.excluida = true;
          p.motivoExclusao = 'Documento complementar: sem proposta de preço, não entra no cálculo (escolha do comprador no Nexus).';
          DB.salvarAnalise(a);
          if (opts.aoSalvar) opts.aoSalvar();
          break;
        }
        case 'sim': selecionar({t: 'sim'}, {cam: false}); break;
        case 'fronteira': selecionar({t: 'fronteira'}, {cam: false}); break;
        case 'emergencia': { const f = painel.querySelector('.nxc-sim'); f.prazo.value = '5'; f.requestSubmit(); break; }
        case 'restaurar': restaurar(); break;
        case 'salvar-cen': {
          const nome = prompt('Nome do cenário:', st.cenario.mods[0] || 'Cenário');
          if (!nome) break;
          const todos = lerCenarios(); (todos[a.id] = todos[a.id] || []).push({nome: nome.slice(0, 60), params: st.cenario.params, criadoEm: new Date().toISOString()});
          localStorage.setItem(CHAVE_CEN, JSON.stringify(todos));
          abrirPainel({t: 'sim'}); status('Cenário salvo (só os parâmetros; os dados originais não mudam).');
          break;
        }
        case 'carregar-cen': { const c = (lerCenarios()[a.id] || [])[+b.dataset.n]; if (c) aplicarCenario(c.params); break; }
        case 'fluxo': reproduzir(); break;
        case 'parar-fluxo': pararFluxo(); faixaCenario(); break;
        case 'tour': if (opts.telaCheia && !document.fullscreenElement) opts.telaCheia(); setTimeout(() => { root.scrollIntoView({block: 'start'}); enquadrar(false); passoTour(0); }, 160); break;
        case 'tour-prox': passoTour(tourN + 1); break;
        case 'tour-ant': passoTour(tourN - 1); break;
        case 'tour-sair': pararTour(); break;
        case 'voltar': if (st.hp > 0) { st.hp--; selecionar(st.hist[st.hp], {semHist: true}); } break;
        case 'avancar': if (st.hp < st.hist.length - 1) { st.hp++; selecionar(st.hist[st.hp], {semHist: true}); } break;
        case 'menos': zoomCentro(.8); break;
        case 'mais': zoomCentro(1.25); break;
        case 'cem': { const u = area(); zoomEm(1, u.w / 2, u.h / 2, true); break; }
        case 'enquadrar': enquadrar(); break;
        case 'geral': pararTour(); if (leitor.open) leitor.close(); fecharPainel(); enquadrar(); break;
        case 'cheia': if (opts.telaCheia) opts.telaCheia(); break;
        case 'legenda': { const lg = $('.nxc-legenda'); lg.hidden = !lg.hidden; b.setAttribute('aria-expanded', String(!lg.hidden)); break; }
      }
    });
    root.addEventListener('submit', ev => {
      const f = ev.target.closest('.nxc-sim');
      if (!f) return;
      ev.preventDefault();
      const P = lerForm(f), erro = erroForm(P);
      if (erro) { A.toast(erro); return; }
      aplicarCenario(P);
    });
    root.addEventListener('change', ev => {
      const s = ev.target.closest('[data-comparar]');
      if (s && s.value !== '') selecionar({t: 'comparar', i: +s.dataset.comparar, j: +s.value});
    });
    $('.nxc-agr select').addEventListener('change', ev => { st.modo = ev.target.value; st.secAbertas = null; desenhar(true); requestAnimationFrame(() => enquadrar()); });
    if (window.ResizeObserver) new ResizeObserver(() => minimapa()).observe(palco);

    /* ---------- Alternativa em texto ---------- */
    function listaTexto() {
      $('.nxc-lista div').innerHTML = M.grupos.length ? `<table class="table"><thead><tr><th>Empresa</th><th>Documentos</th><th>Custo total</th><th>Situação</th><th>Motivos</th></tr></thead><tbody>${M.grupos.map(g => `<tr><td>${e(g.nome)}</td><td>${g.idxs.length}</td><td>${brl(g.v.D)}</td><td>${SIT[g.situacao].i} ${e(SIT[g.situacao].t)}</td><td>${e((g.v.motivos || []).join(' ') || '—')}</td></tr>`).join('')}</tbody></table>` : '<p>Nenhuma proposta.</p>';
    }

    /* ---------- Início: restaura o ponto em que a pessoa estava ---------- */
    desenhar(false);
    if (st.cam) aplicarCam(false); else enquadrar(false);
    if (st.busca) buscar(st.busca);
    if (st.sel) { abrirPainel(st.sel); destacar(); trilha(); }
    setasHist();
    const api = {
      abrirProposta(pid, campo) {
        const i = a.propostas.findIndex(p => p.id === pid);
        if (i < 0) return false;
        selecionar({t: 'forn', k: chaveForn(a.propostas[i])});
        abrirLeitor(i, campo && CAMPOS[campo] ? campo : null);
        return true;
      },
      _estado: st
    };
    return api;
  }

  window.PRNexusCanvas = {montar, rodarCenario, modelo, chaveForn};
})();
