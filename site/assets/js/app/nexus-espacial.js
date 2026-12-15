/* ProcureRisk Nexus — Chronos Espacial (specs/003-fundacao-temporal-chronos).
   Reconstrução da cotação no tempo, evento a evento, em 3D (WebGL) com alternativa em texto.
   Os estados vêm da fundação temporal (tempo.js) e os resultados do motor de regras (regras.js).
   Esta tela só mostra; não salva nada e não muda nenhuma análise. Substituiu o Chronos 3D da SPEC-002. */
(() => {
  const A = window.PRApp, DB = window.PRDados, R = window.PRRegras, T = window.PRTempo, e = A.esc;
  const SIT = { valida: 'Válida', pendente: 'Pendente', eliminada: 'Eliminada', excluida: 'Excluída' };
  const VEL = [0.5, 1, 2, 5, 10];
  const FILTROS = [['', 'Todos os eventos'], ['proposta', 'Propostas'], ['preco', 'Preços'], ['campo', 'Campos'], ['revisao', 'Revisões'], ['risco', 'Riscos e exclusões'], ['decisao', 'Decisões'], ['requisicao', 'Requisição']];
  const ORIGEM = { registrado: 'Registrado no momento em que aconteceu', reconstruido: 'Reconstruído de fontes reais (data do e-mail, documento recebido ou registro salvo)', demonstracao: 'Demonstração com dados fictícios' };
  const FONTE = { email: 'E-mail recebido', arquivo: 'Arquivo importado', manual: 'Digitado pelo comprador', revisao: 'Revisão na plataforma', registro: 'Registro salvo' };
  const ICONE = {
    inicio: 'M6 5v14M18 6l-9 6 9 6z', relAnt: 'M11 6l-7 6 7 6zM20 6l-7 6 7 6z', ant: 'M15 6l-6 6 6 6', voltar: 'M19 6l-8 6 8 6zM11 6l-8 6 8 6z',
    tocar: 'M8 5l11 7-11 7z', pausar: 'M8 5h3v14H8zM13 5h3v14h-3z', prox: 'M9 6l6 6-6 6', relProx: 'M4 6l7 6-7 6zM13 6l7 6-7 6z', presente: 'M18 5v14M6 6l9 6-9 6z'
  };
  const svg = d => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="${d}" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  const brl = c => c == null ? '—' : R.formatarBRL(typeof c === 'bigint' ? c : BigInt(c));
  const quando = iso => { if (!iso) return 'não informada'; const d = new Date(iso); return isNaN(d) ? 'não informada' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
  const reduzir = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cat = ev => (T.TIPOS[ev.tipo] || [ev.tipo, 'campo'])[1];
  const rotuloTipo = ev => (T.TIPOS[ev.tipo] || [ev.tipo])[0];
  const valorTexto = (campo, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (campo === 'preco' || campo === 'frete') { const c = R.parseDinheiro(v); return c === null ? String(v) : brl(c); }
    if (campo === 'prazo') return v + ' dias';
    if (typeof v === 'boolean') return v ? 'sim' : 'não';
    if (typeof v === 'object') return Object.keys(v).length ? Object.entries(v).map(([k, x]) => k + ': ' + (typeof x === 'object' ? JSON.stringify(x) : x)).join('; ') : '—';
    return String(v);
  };

  const revisaoTexto = d => {
    const k = Object.keys(d || {});
    const sim = k.filter(c => d[c] === true || (c === 'requisitos' && Object.values(d[c] || {}).every(v => v === 'ok') && Object.keys(d[c] || {}).length));
    const outros = k.filter(c => sim.indexOf(c) < 0);
    return [sim.length ? sim.map(c => T.NOME_CAMPO[c] || c).join(', ') + ' ✓' : '', outros.map(c => (T.NOME_CAMPO[c] || c) + ': ' + valorTexto(c, d[c])).join('; ')].filter(Boolean).join(' · ');
  };
  let sessao = null;   // estado da tela aberta (uma por vez)
  const ESCALA = 700, LIMITE = 150;   // mesma escala de altura da cena (chronos-cena.js)
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /* Régua de preço: valores em R$ para alturas redondas, em centavos inteiros (D = Dref × (700 + y) / 700). */
  function marcasRegua(Dref, ys) {
    if (Dref == null || Dref <= 0) return [];
    const lo = Math.max(-LIMITE, Math.min(0, ...ys) - 25), hi = Math.min(LIMITE, Math.max(0, ...ys) + 25);
    const out = [];
    for (let y = -LIMITE; y <= LIMITE; y += 50) {
      if (y < lo || y > hi) continue;
      const c = (BigInt(Math.round(Dref)) * BigInt(ESCALA + y) * 2n + BigInt(ESCALA)) / BigInt(2 * ESCALA);
      out.push({ y, rotulo: brl(c) });   // o zero (1º custo conhecido) tem o tracinho maior
    }
    return out;
  }
  const alturaDe = (D, Dref) => D == null || Dref == null || Dref <= 0 ? 0 : Math.max(-LIMITE, Math.min(LIMITE, (Number(D) - Dref) / Dref * ESCALA));
  /* Mediana em centavos inteiros (par: média dos dois do meio, meio centavo arredonda para cima). */
  function medianaCentavos(lista) {
    const v = lista.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), m = Math.floor(v.length / 2);
    if (!v.length) return null;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m] + 1n) / 2n;
  }

  function carregar(src) {
    return new Promise((ok, falha) => {
      if (document.querySelector(`script[data-c3="${src}"]`)) return ok();
      const s = document.createElement('script'); s.src = src; s.dataset.c3 = src; s.onload = ok; s.onerror = () => falha(new Error(src));
      document.head.appendChild(s);
    });
  }
  async function motor3D() {
    if (!window.THREE) await carregar('assets/js/vendor/three/three.min.js?v=158');
    if (!window.PRChronosCena) await carregar('assets/js/app/chronos-cena.js?v=4');
  }

  /* ---------- dados da linha do tempo ---------- */
  function montarUma(a, demo) {
    const evs = demo ? demo.eventos : T.eventosDe(a);
    const quadros = T.linhaDoTempo(evs);
    return { tipo: demo ? 'demo' : 'uma', a: demo ? demo.analise : a, evs, quadros, N: evs.length };
  }
  function montarGlobal() {
    const lista = DB.listarAnalises().slice().sort((x, y) => (x.criadaEm || '').localeCompare(y.criadaEm || ''));
    const partes = lista.map(a => { const evs = T.eventosDe(a); return { a, evs, quadros: T.linhaDoTempo(evs) }; });
    const todos = [];
    partes.forEach((p, ai) => p.evs.forEach((ev, i) => todos.push({ ev, ai, k: i + 1 })));
    todos.sort((x, y) => (x.ev.dataConhecimento || '').localeCompare(y.ev.dataConhecimento || '') || x.ai - y.ai || x.k - y.k);
    return { tipo: 'global', partes, todos, evs: todos.map(t => t.ev), N: todos.length };
  }
  /* Em cada posição global, quantos eventos de cada análise já são conhecidos. */
  function ksGlobal(L, k) { const ks = L.partes.map(() => 0); for (let i = 0; i < k; i++) ks[L.todos[i].ai] = L.todos[i].k; return ks; }
  function quadroDe(L, k) { return L.tipo === 'global' ? null : L.quadros[k]; }

  function Dref(quadros, k) {
    for (let i = 0; i <= k; i++) {
      const ds = quadros[i].res.propostas.filter(p => p.D != null).map(p => Number(p.D));
      if (ds.length) return Math.min(...ds);
    }
    return null;
  }
  function folhasAte(evs, k, raizId) {
    const m = new Map();
    for (let i = 0; i < k; i++) {
      const ev = evs[i], alvo = ev.alvo === 'proposta' || ev.alvo === 'risco' ? ev.propostaId : raizId;
      if (!m.has(alvo)) m.set(alvo, []);
      m.get(alvo).push(cat(ev));
    }
    return m;
  }
  function grupoDe(a, evs, quadros, k, chaveRaiz) {
    const q = quadros[k], folhas = folhasAte(evs, k, chaveRaiz);
    const filhos = q.res.propostas.map(p => ({
      id: p.id, rotulo: p.fornecedor, sit: p.situacao, lider: q.lider === p.id, D: p.D == null ? null : Number(p.D),
      sub: (p.D == null ? 'custo em aberto' : brl(p.D)) + ' · ' + (SIT[p.situacao] || p.situacao) + (q.lider === p.id ? ' · líder' : ''),
      subCena: p.D == null ? 'custo em aberto' : brl(p.D),
      folhas: folhas.get(p.id) || []
    }));
    const lider = q.lider ? q.res.recomendacao.fornecedor : null;
    return { id: chaveRaiz, rotulo: a.requisicao.codigo || 'Requisição', sub: a.requisicao.item || '', lider: lider,
      filhos, folhas: folhas.get(chaveRaiz) || [], Dref: Dref(quadros, k), total: filhos.length };
  }
  function comReguaERef(g, ref) {
    const ys = g.filhos.filter(f => f.D != null).map(f => alturaDe(f.D, g.Dref));
    if (ref && g.Dref) { g.referencia = { D: Number(ref.D), rotulo: ref.rotulo, sub: ref.sub }; ys.push(alturaDe(ref.D, g.Dref)); }
    g.regua = marcasRegua(g.Dref, ys);
    return g;
  }
  function modelo(L, k) {
    if (L.tipo !== 'global') {
      const g = comReguaERef(grupoDe(L.a, L.evs, L.quadros, k, 'raiz:' + L.a.id), L.ref);
      return { global: false, raiz: { id: 'raiz:' + L.a.id, rotulo: g.rotulo, sub: g.sub }, grupos: [g] };
    }
    const ks = ksGlobal(L, k), grupos = [];
    let total = 0;
    L.partes.forEach((p, ai) => { if (ks[ai] > 0) { const g = grupoDe(p.a, p.evs, p.quadros, ks[ai], 'grupo:' + p.a.id); total += g.total; grupos.push(g); } });
    const colapsar = total > 400;
    grupos.forEach(g => { g.colapsado = colapsar || g.total > 40; g.sub = (g.colapsado ? g.total + ' propostas · ' : '') + (g.lider ? 'líder: ' + g.lider : g.sub); });
    return { global: true, raiz: { id: 'raiz:todas', rotulo: 'Todas as requisições', sub: grupos.length + ' requisições' }, grupos };
  }

  /* ---------- tela ---------- */
  function tela(param) {
    if (sessao) sessao.fechar();
    const H = window.PRNexusHist;
    const todas = DB.listarAnalises();
    let L, escopo = param || '';
    if (escopo === 'demo') L = montarUma(null, T.demonstracao());
    else if (escopo === 'todas') L = montarGlobal();
    else {
      /* sem escolha: a análise aberta ou, senão, a mais recente que já tem propostas (tem o que contar) */
      const a = (escopo && DB.obterAnalise(escopo)) || (A.estado.analise && DB.obterAnalise(A.estado.analise.id)) || todas.find(b => (b.propostas || []).length) || todas[0];
      if (!a) {
        A.view.innerHTML = `<section class="nx c3">${H.barra('espacial')}<section class="panel"><div class="empty"><h3>Ainda não há requisições neste navegador</h3>
          <p>Crie uma requisição ou abra um exemplo no início. Para conhecer a visualização, abra a demonstração com dados fictícios.</p>
          <a class="btn btn-grad btn-sm" href="#/nexus/espacial/demo">Abrir demonstração (dados fictícios)</a></div></section></section>`;
        H.ligar(A.view); return;
      }
      escopo = a.id; L = montarUma(a);
    }
    const demo = L.tipo === 'demo';
    const titulo = L.tipo === 'global' ? 'Todas as requisições' : (L.a.requisicao.codigo || 'Requisição') + (L.a.requisicao.item ? ' · ' + L.a.requisicao.item : '');
    const opcoes = [['todas', 'Todas as requisições (Chronos global)']].concat(todas.map(b => [b.id, (b.requisicao.codigo || b.id) + ' · ' + (b.requisicao.item || 'sem item')])).concat([['demo', 'Demonstração (dados fictícios)']]);
    const reconstr = L.evs.some(x => x.origem === 'reconstruido');
    const exemplo = L.tipo === 'uma' && (L.a.exemplo || L.a.simulada) ? (L.a.exemplo ? 'Exemplo' : 'Simulação') : null;
    const comFicticios = L.tipo === 'global' && L.partes.some(p => p.a.exemplo || p.a.simulada);

    A.view.innerHTML = `<section class="nx c3${demo ? ' c3-demo' : ''}">${H.barra('espacial')}
      <div class="c3-quadro">
        <div class="c3-palco" tabindex="0" role="application" aria-label="Cena 3D da cotação. Arraste para girar, Shift ou botão direito para mover, roda para aproximar; setas e + ou − também funcionam. Clique num nó para ver os detalhes.">
          <div class="c3-hud c3-topo">
            <div class="c3-titulo"><span class="c3-marca">CHRONOS</span><h2>${e(titulo)}</h2>
              ${demo ? '<span class="c3-selo c3-selo-demo">Demonstração · dados fictícios</span>' : exemplo ? `<span class="c3-selo c3-selo-demo">${exemplo} · dados fictícios</span>` : comFicticios ? '<span class="c3-selo c3-selo-demo">Inclui dados fictícios (exemplos ou simulação)</span>' : `<span class="c3-selo">Dados deste navegador${reconstr ? ' · parte reconstruída' : ''}</span>`}
              <p class="c3-resumo"></p></div>
            <label class="sr-only" for="c3-escopo">Escopo</label>
            <select id="c3-escopo" class="c3-select">${opcoes.map(([v, t]) => `<option value="${e(v)}"${v === escopo ? ' selected' : ''}>${e(t)}</option>`).join('')}</select>
          </div>
          <div class="c3-hud c3-camera" role="group" aria-label="Câmera">
            <button type="button" data-cam="tudo">Ver tudo</button><button type="button" data-cam="frente">Frente</button><button type="button" data-cam="cima">Cima</button>
            <button type="button" data-cam="menos" aria-label="Afastar">−</button><button type="button" data-cam="mais" aria-label="Aproximar">+</button>
            <button type="button" data-cam="girar" aria-pressed="false"${reduzir() ? ' disabled title="Movimento reduzido no sistema"' : ''}>Girar</button>
            <button type="button" data-cam="texto" aria-pressed="false">Versão em texto</button>
          </div>
          <ul class="c3-hud c3-legenda" aria-label="Legenda" title="Altura: custo direto (régua em R$; o tracinho maior é o 1º custo conhecido). Distância do centro: ordem de chegada. Bolinhas pequenas: eventos.">
            <li><i class="valida"></i>Válida</li><li><i class="pendente"></i>Pendente</li><li><i class="eliminada"></i>Eliminada</li><li><i class="excluida"></i>Excluída</li><li><i class="anel"></i>Líder</li><li><i class="ref"></i>Referência</li>
            <li class="sr-only">Altura: custo direto. Distância do centro: ordem de chegada. Bolinhas pequenas: eventos.</li>
          </ul>
          <div class="c3-2d" hidden></div>
          <div class="c3-aviso" hidden></div>
        </div>
        <aside class="c3-painel" aria-live="polite" aria-label="Detalhes"></aside>
      </div>
      <div class="c3-tempo" role="group" aria-label="Linha do tempo">
        <div class="c3-transporte">
          <button type="button" data-t="inicio" aria-label="Início do período" title="Início do período">${svg(ICONE.inicio)}</button>
          <button type="button" data-t="relAnt" aria-label="Evento relevante anterior" title="Evento relevante anterior">${svg(ICONE.relAnt)}</button>
          <button type="button" data-t="ant" aria-label="Evento anterior" title="Evento anterior">${svg(ICONE.ant)}</button>
          <button type="button" data-t="voltar" aria-label="Reproduzir para trás" title="Reproduzir para trás">${svg(ICONE.voltar)}</button>
          <button type="button" data-t="tocar" class="c3-tocar" aria-label="Reproduzir" title="Reproduzir">${svg(ICONE.tocar)}</button>
          <button type="button" data-t="prox" aria-label="Próximo evento" title="Próximo evento">${svg(ICONE.prox)}</button>
          <button type="button" data-t="relProx" aria-label="Próximo evento relevante" title="Próximo evento relevante">${svg(ICONE.relProx)}</button>
          <button type="button" data-t="presente" aria-label="Voltar ao presente" title="Voltar ao presente">${svg(ICONE.presente)}</button>
          <label class="c3-vel"><span class="sr-only">Velocidade</span><select id="c3-vel">${VEL.map(v => `<option value="${v}"${v === 1 ? ' selected' : ''}>${String(v).replace('.', ',')}×</option>`).join('')}</select></label>
        </div>
        <div class="c3-trilha-box">
          <svg class="c3-trilha" role="slider" tabindex="0" aria-label="Momento na linha do tempo" aria-valuemin="0" aria-valuemax="${L.N}" aria-valuenow="${L.N}"></svg>
          <output class="c3-leitura" aria-live="polite"></output>
        </div>
        <div class="c3-opcoes">
          <form class="c3-cmd" autocomplete="off"><label class="sr-only" for="c3-cmd">Pedir à Cota</label>
            <input id="c3-cmd" class="c3-input" maxlength="200" placeholder="Pedir à Cota: “quando a ${e(exemploNome(L))} mudou o preço?”" title="Exemplos: mostra quando a ${e(exemploNome(L))} mudou o preço · vai para 08/11 · toca · pausa · compara · volta ao presente">
            <button type="submit">Ir</button></form>
          <span class="c3-comp"><button type="button" data-t="marcarA" title="Marcar este momento como A">A</button><button type="button" data-t="marcarB" title="Marcar este momento como B">B</button><button type="button" data-t="comparar" disabled>Comparar</button></span>
          <details class="c3-menu"><summary>Exportar</summary><div><button type="button" data-x="png">Imagem (PNG)</button><button type="button" data-x="relatorio">Relatório para imprimir</button><button type="button" data-x="json">Dados (JSON)</button></div></details>
          <details class="c3-menu"><summary>Mais opções</summary><div>
            <label><input type="checkbox" id="c3-pular" checked> Pular períodos vazios</label>
            <label>Ir para <input type="datetime-local" id="c3-ir" class="c3-input"></label>
            <label>Período <input type="date" id="c3-de" class="c3-input" aria-label="Período: de"> a <input type="date" id="c3-ate" class="c3-input" aria-label="Período: até"></label></div></details>
          <output class="c3-cmd-resp" aria-live="polite"></output>
        </div>
      </div>
      <details class="c3-diario-box"><summary title="Cada linha tem a data em que a plataforma ficou sabendo. O resultado de cada momento usa só o que já era conhecido nele.">Registro de eventos <small>(${L.N})</small></summary>
        <div class="c3-diario-topo"><label>Mostrar <select id="c3-filtro" class="select">${FILTROS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label></div>
        <ol class="c3-diario">${L.evs.map((ev, i) => `<li data-n="${i + 1}" data-cat="${cat(ev)}"><button type="button"><time>${e(quando(ev.dataConhecimento))}${ev.dataIncerta ? '<abbr title="Hora exata desconhecida: registrado até esta data">*</abbr>' : ''}</time><b>${e(rotuloTipo(ev))}</b><span>${e(frase(ev))}</span></button></li>`).join('')}</ol>
      </details>
      ${L.tipo === 'global' || demo ? '' : `<p class="c3-links"><a href="#/nexus/${encodeURIComponent(L.a.id)}">Árvore da requisição</a><a href="#/analise/${encodeURIComponent(L.a.id)}/3">Comparação</a><a href="#/analise/${encodeURIComponent(L.a.id)}/5">Relatório</a></p>`}
    </section>`;
    H.ligar(A.view);
    sessao = iniciar(L, escopo);
  }

  function exemploNome(L) {
    const ev = L.evs.find(x => x.fornecedor);
    return ev ? ev.fornecedor.split(' ')[0] : 'Alfa';
  }

  function frase(ev) {
    const quem = ev.fornecedor ? ev.fornecedor + ': ' : '';
    switch (ev.tipo) {
      case 'requisicao_criada': return (ev.depois && ev.depois.item ? ev.depois.item : 'requisição') + (ev.depois && ev.depois.quantidade ? ', ' + ev.depois.quantidade + ' un.' : '');
      case 'proposta_recebida': return quem + [ev.depois && ev.depois.preco ? valorTexto('preco', ev.depois.preco) + ' cada' : 'preço não informado', ev.depois && ev.depois.prazo ? ev.depois.prazo + ' dias' : null].filter(Boolean).join(', ');
      case 'preco_alterado': case 'campo_alterado': case 'campo_preenchido': case 'requisicao_alterada':
        return quem + (T.NOME_CAMPO[ev.campo] || ev.campo) + ': ' + valorTexto(ev.campo, ev.antes) + ' → ' + valorTexto(ev.campo, ev.depois);
      case 'proposta_revisada': return quem + (ev.campo === 'revisao' ? revisaoTexto(ev.depois) : (T.NOME_CAMPO[ev.campo] || ev.campo) + ' → ' + valorTexto(ev.campo, ev.depois));
      case 'risco_informado': case 'risco_alterado': return quem + 'p = ' + (ev.depois && ev.depois.p || '—') + ', L = ' + (ev.depois && ev.depois.L ? valorTexto('preco', ev.depois.L) : '—');
      case 'proposta_excluida': return quem + (ev.nota || 'excluída da comparação');
      default: return quem.replace(/: $/, '');
    }
  }

  /* ---------- interação ---------- */
  function iniciar(L, escopo) {
    const root = A.view.querySelector('.c3'), $ = s => root.querySelector(s);
    const palco = $('.c3-palco'), painel = $('.c3-painel'), trilha = $('.c3-trilha'), leitura = $('.c3-leitura'), diario = $('.c3-diario');
    const s = { k: L.N, pos: L.N, tocando: 0, vel: 1, pular: true, de: null, ate: null, A: null, B: null, painel: { modo: 'momento' }, cena: null, texto: false, raf: 0, ultimo: 0 };
    const tempos = L.evs.map(ev => Date.parse(ev.dataConhecimento) || 0);
    const relevantes = new Set();
    if (L.tipo !== 'global') L.quadros.forEach(q => { if (T.relevante(q)) relevantes.add(q.k); });
    else L.evs.forEach((ev, i) => { if ((T.TIPOS[ev.tipo] || [])[2]) relevantes.add(i + 1); });

    /* faixa visível (período) e eixo */
    function faixa() {
      let k0 = 0, k1 = L.N;
      if (s.de) { const t = Date.parse(s.de + 'T00:00:00'); k0 = tempos.filter(x => x < t).length; }
      if (s.ate) { const t = Date.parse(s.ate + 'T23:59:59'); k1 = tempos.filter(x => x <= t).length; }
      return [k0, Math.max(k0, k1)];
    }
    function eixo() {
      const [k0, k1] = faixa();
      if (s.pular || L.N < 2) return { k0, k1, v0: k0, v1: Math.max(k1, k0 + 1), v: i => i };
      const t0 = k0 > 0 ? tempos[k0 - 1] : (tempos[k0] || 0) - 3600e3, t1 = tempos[Math.max(0, k1 - 1)] || t0 + 1;
      return { k0, k1, v0: t0, v1: Math.max(t1, t0 + 1), v: i => i <= 0 ? t0 : tempos[i - 1] };
    }
    function kDe(pos) {
      const ex = eixo();
      if (s.pular || L.N < 2) return Math.max(ex.k0, Math.min(ex.k1, Math.floor(pos + 1e-6)));
      let k = ex.k0; while (k < ex.k1 && tempos[k] <= pos) k++;
      return k;
    }

    /* ---------- desenhar trilha ---------- */
    function desenharTrilha() {
      const ex = eixo(), w = trilha.clientWidth || 600, h = 46, pad = 10;
      const x = v => pad + (v - ex.v0) / (ex.v1 - ex.v0) * (w - 2 * pad);
      let marcas = '';
      for (let i = Math.max(1, ex.k0 + 1); i <= ex.k1; i++) {
        const ev = L.evs[i - 1], rel = relevantes.has(i), xx = x(ex.v(i)).toFixed(1);
        marcas += `<line class="c3-m c3-c-${cat(ev)}${rel ? ' rel' : ''}${i > s.k ? ' futuro' : ''}" x1="${xx}" x2="${xx}" y1="${rel ? 8 : 16}" y2="34" data-n="${i}"><title>${e(quando(ev.dataConhecimento) + ' · ' + rotuloTipo(ev) + (ev.fornecedor ? ' · ' + ev.fornecedor : ''))}</title></line>`;
      }
      const ph = x(Math.max(ex.v0, Math.min(ex.v1, s.pos))).toFixed(1);
      const marca = (k, t) => k === null || k < ex.k0 || k > ex.k1 ? '' : `<g class="c3-ab"><line x1="${x(ex.v(k)).toFixed(1)}" x2="${x(ex.v(k)).toFixed(1)}" y1="2" y2="40"/><text x="${(x(ex.v(k)) + 3).toFixed(1)}" y="10">${t}</text></g>`;
      const passado = `<rect class="c3-passado" x="${pad}" y="20" width="${Math.max(0, ph - pad)}" height="4" rx="2"/>`;
      trilha.setAttribute('viewBox', `0 0 ${w} ${h}`);
      trilha.innerHTML = `<rect class="c3-base" x="${pad}" y="20" width="${w - 2 * pad}" height="4" rx="2"/>${passado}${marcas}${marca(s.A, 'A')}${marca(s.B, 'B')}<g class="c3-cabeca"><line x1="${ph}" x2="${ph}" y1="2" y2="44"/><circle cx="${ph}" cy="22" r="6"/></g>`;
      trilha.setAttribute('aria-valuenow', String(s.k));
      trilha.setAttribute('aria-valuetext', textoMomento());
    }
    function resumoAgora() {
      if (L.tipo !== 'global') return T.resumo(L.quadros, s.k);
      const ks = ksGlobal(L, s.k), comRec = L.partes.filter((p, ai) => ks[ai] && p.quadros[ks[ai]].lider).length, existem = ks.filter(Boolean).length;
      return existem + (existem === 1 ? ' requisição' : ' requisições') + ' neste momento; ' + comRec + ' com recomendação.';
    }
    function textoMomento() {
      if (!s.k) return 'Antes do primeiro evento';
      const ev = L.evs[s.k - 1];
      return 'Conhecido até ' + quando(ev.dataConhecimento) + (ev.dataIncerta ? ' (hora exata desconhecida)' : '') + ' · evento ' + s.k + ' de ' + L.N;
    }

    /* ---------- cena ---------- */
    let modeloAtual = null;
    function atualizarCena(pulsar, de) {
      modeloAtual = modelo(L, s.k);
      if (s.texto || !s.cena) return texto2D();
      const pulsos = [];
      if (pulsar && de < s.k) for (let i = Math.max(de, s.k - 6); i < s.k; i++) {
        const ev = L.evs[i];
        const alvo = ev.alvo === 'proposta' || ev.alvo === 'risco' ? ev.propostaId : (L.tipo === 'global' ? 'grupo:' + ev.analiseId : 'raiz:' + L.a.id);
        pulsos.push({ alvo, cat: cat(ev), fonte: ev.fonte && ev.fonte.tipo === 'email' ? 'email' : 'comprador' });
      }
      s.cena.atualizar(modeloAtual, pulsos);
    }
    function texto2D() {
      const box = $('.c3-2d');
      if (!modeloAtual) return;
      box.innerHTML = `<div class="c3-2d-in"><h3>${e(modeloAtual.raiz.rotulo)} <small>${e(textoMomento())}</small></h3>` + modeloAtual.grupos.map(g => `
        <section><h4>${e(g.rotulo)} <small>${e(g.sub || '')}</small></h4>${g.colapsado ? `<p class="small">${g.total} propostas agrupadas.</p>` : `<ul>${g.filhos.map(f => `<li class="${e(f.sit)}${f.lider ? ' lider' : ''}"><button type="button" data-forn="${e(f.id)}">${e(f.rotulo)}</button> <span>${e(f.sub)}</span> <small>${f.folhas.length} ${f.folhas.length === 1 ? 'evento' : 'eventos'}</small></li>`).join('') || '<li>Nenhuma proposta conhecida neste momento.</li>'}</ul>`}</section>`).join('') + '</div>';
    }

    /* ---------- painel ---------- */
    function linhaDL(t, v) { return v === null || v === undefined || v === '' ? '' : `<div><dt>${t}</dt><dd>${v}</dd></div>`; }
    function painelMomento() {
      if (L.tipo === 'global') {
        const ks = ksGlobal(L, s.k);
        const linhas = L.partes.map((p, ai) => ks[ai] ? [p, p.quadros[ks[ai]]] : null).filter(Boolean);
        return `<header><h3>Momento</h3><p>${e(textoMomento())}</p></header>
          <p class="small">${linhas.length} de ${L.partes.length} requisições já existiam neste momento.</p>
          <table class="c3-tab"><thead><tr><th>Requisição</th><th>Líder no momento</th><th>Custo direto</th></tr></thead><tbody>
          ${linhas.map(([p, q]) => `<tr><td><a href="#/nexus/espacial/${encodeURIComponent(p.a.id)}">${e(p.a.requisicao.codigo || p.a.id)}</a></td><td>${q.lider ? e(q.res.recomendacao.fornecedor) : '<span class="muted">sem recomendação</span>'}</td><td class="num">${q.lider ? brl(q.res.recomendacao.D) : '—'}</td></tr>`).join('')}</tbody></table>`;
      }
      const q = L.quadros[s.k], res = q.res;
      const cont = T.SIT.map(k => [k, res.propostas.filter(p => p.situacao === k).length]).filter(x => x[1]);
      const rank = (res.rankingEconomico || res.rankingBase).slice(0, 5);
      return `<p class="c3-resumo-painel">${e(resumoAgora())}</p>
        <p class="c3-cont">${cont.map(([k, n]) => `<span class="c3-chip ${k}">${n} ${SIT[k].toLowerCase()}${n > 1 ? 's' : ''}</span>`).join('') || '<span class="muted small">Nenhuma proposta conhecida.</span>'}</p>
        ${rank.length ? `<table class="c3-tab"><thead><tr><th>#</th><th>Fornecedor</th><th>${res.rankingEconomico ? 'Custo esperado' : 'Custo direto'}</th></tr></thead><tbody>${rank.map((p, i) => `<tr${p.id === q.lider ? ' class="lider"' : ''}><td>${i + 1}</td><td><button type="button" data-forn="${e(p.id)}">${e(p.fornecedor)}</button></td><td class="num">${brl(res.rankingEconomico ? p.E : p.D)}</td></tr>`).join('')}</tbody></table>` : ''}
        ${painelRef(q)}
        ${q.evento ? `<button type="button" class="c3-link" data-ev="${s.k}">O que mudou aqui →</button>` : ''}`;
    }
    /* Referência pública: só informa. Nunca entra no ranking nem na recomendação (constituição). */
    function painelRef(q) {
      if (L.ref) {
        const lid = q.lider ? q.res.recomendacao : null, dif = lid ? lid.D - L.ref.D : null;
        const det = 'Mediana ' + brl(L.ref.mediana) + ' × ' + L.ref.qtd + ' un. (' + L.ref.fonte + '; sem frete). Referência, não regra: não muda o ranking.';
        return `<p class="c3-refbox" title="${e(det)}"><i aria-hidden="true"></i><span>Referência pública <strong>${brl(L.ref.D)}</strong><small>não é regra</small></span>
          ${dif !== null ? `<em>líder ${dif === 0n ? 'igual' : brl(dif < 0n ? -dif : dif) + (dif > 0n ? ' acima' : ' abaixo')}</em>` : ''}</p>`;
      }
      return L.refNota ? `<p class="small muted c3-refnota">${e(L.refNota)}</p>` : '';
    }
    function demoAviso() { return ''; }   // o selo "dados fictícios" fica sempre visível no topo da cena
    function painelEvento(n) {
      const ev = L.evs[n - 1]; if (!ev) return painelMomento();
      const q = L.tipo === 'global' ? null : L.quadros[n];
      const dif = ev.campo ? T.diferencaValor(ev.campo, ev.antes, ev.depois) : null;
      let corpo = '';
      if (ev.tipo === 'proposta_recebida' && ev.depois) {
        corpo += `<dl class="c3-dl">${['preco', 'frete', 'prazo', 'quantidade', 'pagamento'].map(c => linhaDL(e(T.NOME_CAMPO[c]), e(valorTexto(c, ev.depois[c])))).join('')}</dl>`;
        if (ev.valoresDe === 'documento') corpo += '<p class="small">Valores lidos do documento recebido, antes de qualquer revisão.</p>';
        if (ev.valoresDe === 'registro') corpo += '<p class="small">Sem documento de origem: valores conforme o registro salvo.</p>';
      } else if (ev.campo === 'revisao') {
        corpo += `<dl class="c3-dl">${Object.keys(ev.depois || {}).map(c => linhaDL(e(T.NOME_CAMPO[c] || c), e(valorTexto(c, (ev.antes || {})[c])) + ' → <strong>' + e(valorTexto(c, ev.depois[c])) + '</strong>')).join('')}</dl>`;
      } else if (ev.campo) {
        corpo += `<div class="c3-antesdepois"><div><span>Antes</span><strong>${e(valorTexto(ev.campo, ev.antes))}</strong></div><i aria-hidden="true">→</i><div><span>Depois</span><strong>${e(valorTexto(ev.campo, ev.depois))}</strong></div></div>`;
        if (dif && dif.sinal) corpo += `<p class="c3-dif ${dif.sinal === '+' ? 'sobe' : 'desce'}">Diferença: ${dif.sinal}${e(dif.texto)}${dif.pct ? ' (' + e(dif.pct) + ')' : ''}</p>`;
      } else if (ev.alvo === 'risco' && ev.depois) {
        corpo += `<dl class="c3-dl">${linhaDL('Probabilidade de atraso (p)', e(ev.depois.p || '—'))}${linhaDL('Perda se atrasar (L)', e(valorTexto('preco', ev.depois.L)))}${linhaDL('Natureza', e(ev.depois.natureza || ''))}</dl>`;
      }
      const evid = ev.evidencia;
      const evidHtml = !evid ? '' : typeof evid === 'string' ? `<blockquote>${e(evid)}</blockquote>` :
        Object.keys(evid).length ? Object.entries(evid).map(([k, v]) => `<blockquote><b>${e(T.NOME_CAMPO[k] || k)}:</b> ${e(v)}</blockquote>`).join('') : '';
      const f = ev.fonte || {};
      const fonte = [FONTE[f.tipo] || f.tipo, f.assunto && '“' + f.assunto + '”', f.arquivo].filter(Boolean).join(' · ');
      const imp = q ? q.impacto : [];
      const impHtml = imp.length ? `<ul class="c3-imp">${imp.map(i => i.tipo === 'lider_mudou'
        ? `<li class="lider">Recomendação: ${e(i.deNome || 'nenhuma')} → <strong>${e(i.paraNome || 'nenhuma')}</strong></li>`
        : `<li class="${e(i.para)}">${e(i.nome)}: ${e(SIT[i.de] || i.de)} → <strong>${e(SIT[i.para] || i.para)}</strong>${i.motivos.length && i.para !== 'valida' ? `<small>${e(i.motivos[0])}</small>` : ''}</li>`).join('')}</ul>` : '<p class="small muted">Não mudou a recomendação nem a situação das propostas.</p>';
      return `<header><button type="button" class="c3-fechar" aria-label="Fechar detalhes">×</button><span class="c3-tag c3-c-${cat(ev)}">${e(rotuloTipo(ev))}</span><h3>${e(ev.fornecedor || (ev.alvo === 'requisicao' ? 'Requisição' : 'Análise'))}</h3><p>Evento ${n} de ${L.N}</p></header>
        ${demoAviso()}${corpo}
        <dl class="c3-dl">
          ${linhaDL('Data do fato', e(quando(ev.dataEfetiva)))}
          ${linhaDL('Conhecido em', e(quando(ev.dataConhecimento)) + (ev.dataIncerta ? ' <small>(registrado até esta data; hora exata desconhecida)</small>' : ''))}
          ${linhaDL('Documento', e(fonte))}
          ${linhaDL('Autor', e(ev.autor || ''))}
          ${linhaDL('Versão das regras', e(ev.versaoRegras || ''))}
          ${linhaDL('Origem', e(ORIGEM[ev.origem] || ev.origem))}
        </dl>
        ${evidHtml ? `<h4>Trecho de evidência</h4>${evidHtml}` : ''}
        ${ev.nota ? `<p class="small">${e(ev.nota)}</p>` : ''}${ev.conteudoAproximado ? `<p class="small muted">${e(ev.conteudoAproximado)}</p>` : ''}
        ${L.tipo === 'global' ? '' : `<h4>Impacto</h4>${impHtml}`}
        ${n !== s.k ? `<button type="button" class="c3-link" data-ir="${n}">Ir para este momento →</button>` : ''}`;
    }
    function painelFornecedor(id) {
      if (L.tipo === 'global') {
        if (id.startsWith('grupo:')) { const aid = id.slice(6); return `<header><button type="button" class="c3-fechar" aria-label="Fechar detalhes">×</button><h3>Requisição</h3></header><p><a class="c3-link" href="#/nexus/espacial/${encodeURIComponent(aid)}">Abrir o Chronos desta requisição →</a></p>`; }
      }
      const q = quadroDe(L, s.k); if (!q) return painelMomento();
      const p = q.res.propostas.find(x => x.id === id);
      if (!p) return id.startsWith('raiz:') ? painelMomento() : `<header><button type="button" class="c3-fechar" aria-label="Fechar detalhes">×</button><h3>Ainda não conhecida</h3></header><p class="small">Esta proposta ainda não tinha chegado neste momento.</p>`;
      const pos = q.res.rankingBase.findIndex(x => x.id === id);
      const evsP = L.evs.slice(0, s.k).map((ev, i) => [ev, i + 1]).filter(([ev]) => ev.propostaId === id);
      return `<header><button type="button" class="c3-fechar" aria-label="Fechar detalhes">×</button><span class="c3-tag c3-sit-${e(p.situacao)}">${e(SIT[p.situacao])}</span><h3>${e(p.fornecedor)}</h3><p>${e(textoMomento())}</p></header>
        ${demoAviso()}
        <dl class="c3-dl">${linhaDL('Custo direto', brl(p.D))}${linhaDL('Posição no ranking-base', pos >= 0 ? (pos + 1) + 'º' : '—')}${linhaDL('Líder', q.lider === id ? 'sim' : 'não')}</dl>
        ${p.motivos.length ? `<h4>${p.situacao === 'eliminada' ? 'Por que foi eliminada' : 'O que falta'}</h4><ul class="c3-mot">${p.motivos.map(m => `<li>${e(m)}</li>`).join('')}</ul>` : ''}
        <h4>Eventos conhecidos até aqui (${evsP.length})</h4><ol class="c3-mini">${evsP.map(([ev, n]) => `<li><button type="button" data-ev="${n}"><time>${e(quando(ev.dataConhecimento))}</time> ${e(rotuloTipo(ev))}</button></li>`).join('')}</ol>`;
    }
    function painelComparar() {
      if (s.A === null || s.B === null) return painelMomento();
      const [ka, kb] = [Math.min(s.A, s.B), Math.max(s.A, s.B)];
      const rot = k => k ? quando(L.evs[k - 1].dataConhecimento) + ' (evento ' + k + ')' : 'antes do primeiro evento';
      if (L.tipo === 'global') return `<header><button type="button" class="c3-fechar" aria-label="Fechar detalhes">×</button><h3>Comparar momentos</h3></header><p class="small">A comparação detalhada é feita dentro de uma requisição. Escolha uma no seletor acima.</p>`;
      const c = T.comparar(L.quadros[ka], L.quadros[kb]);
      const muda = c.mudancas.map(m => `<li><strong>${e(m.nome)}</strong><ul>
        ${m.campos.map(x => `<li>${e(x.nome)}: ${e(valorTexto(x.campo, x.antes))} → ${e(valorTexto(x.campo, x.depois))}${x.dif && x.dif.sinal ? ` <span class="c3-dif ${x.dif.sinal === '+' ? 'sobe' : 'desce'}">${x.dif.sinal}${e(x.dif.texto)}${x.dif.pct ? ' · ' + e(x.dif.pct) : ''}</span>` : ''}</li>`).join('')}
        ${m.situacao ? `<li>Situação: ${e(SIT[m.situacao.antes])} → ${e(SIT[m.situacao.depois])}</li>` : ''}
        ${m.posicao ? `<li>Posição: ${m.posicao.antes ? m.posicao.antes + 'º' : 'fora'} → ${m.posicao.depois ? m.posicao.depois + 'º' : 'fora'}</li>` : ''}
        ${m.D ? `<li>Custo direto: ${brl(m.D.antes)} → ${brl(m.D.depois)}</li>` : ''}</ul></li>`).join('');
      return `<header><button type="button" class="c3-fechar" aria-label="Fechar detalhes">×</button><h3>A × B</h3><p>A: ${e(rot(ka))}<br>B: ${e(rot(kb))}</p></header>${demoAviso()}
        <div class="c3-rec"><span>Recomendação</span><strong>${e(c.lider.aNome || 'nenhuma')} → ${e(c.lider.bNome || 'nenhuma')}</strong></div>
        ${c.adicionadas.length ? `<h4>Chegaram</h4><p>${c.adicionadas.map(x => e(x.nome)).join(', ')}</p>` : ''}
        ${c.removidas.length ? `<h4>Saíram</h4><p>${c.removidas.map(x => e(x.nome)).join(', ')}</p>` : ''}
        ${muda ? `<h4>Mudanças</h4><ul class="c3-muda">${muda}</ul>` : ''}
        ${c.riscos.length ? `<h4>Premissas de risco</h4><ul>${c.riscos.map(x => `<li>${e(x.nome)}: ${x.antes ? 'p ' + e(x.antes.p || '—') : 'sem premissa'} → ${x.depois ? 'p ' + e(x.depois.p || '—') + ', L ' + e(valorTexto('preco', x.depois.L)) : 'sem premissa'}</li>`).join('')}</ul>` : ''}
        ${c.requisicao.length ? `<h4>Requisição</h4><ul>${c.requisicao.map(x => `<li>${e(x.nome)}: ${e(valorTexto(x.campo, x.antes))} → ${e(valorTexto(x.campo, x.depois))}</li>`).join('')}</ul>` : ''}
        ${!c.adicionadas.length && !c.removidas.length && !muda && !c.riscos.length && !c.requisicao.length ? '<p class="small muted">Nada mudou entre os dois momentos.</p>' : ''}`;
    }
    function desenharPainel() {
      const m = s.painel.modo;
      painel.innerHTML = m === 'evento' ? painelEvento(s.painel.n) : m === 'forn' ? painelFornecedor(s.painel.id) : m === 'comparar' ? painelComparar() : painelMomento();
    }

    /* ---------- ir para um momento ---------- */
    function ir(k, opts) {
      opts = opts || {};
      const ex = eixo();
      k = Math.max(ex.k0, Math.min(ex.k1, k));
      const de = s.k;
      s.k = k;
      if (!opts.manterPos) s.pos = ex.v(k);
      if (k !== de || opts.forcar) {
        atualizarCena(!opts.semPulso && k > de, de);
        diario.querySelectorAll('li').forEach(li => { const n = +li.dataset.n; li.classList.toggle('atual', n === k); li.classList.toggle('futuro', n > k); });
        const atual = diario.querySelector('li.atual');
        if (atual && opts.rolar !== false && diario.closest('details').open) { const box = diario; const top = atual.offsetTop - box.offsetTop; if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 30) box.scrollTop = top - 40; }
        if (s.painel.modo === 'momento' || s.painel.modo === 'forn') desenharPainel();
      }
      leitura.textContent = textoMomento();
      const r = resumoAgora(), curto = r.split(/(?<=\.)\s/)[0];
      const el = $('.c3-resumo'); el.textContent = curto; el.title = r;
      desenharTrilha();
    }

    /* ---------- reprodução ---------- */
    function taxa() {
      const ex = eixo();
      const total = ex.v1 - ex.v0;
      return s.pular ? Math.max(0.6, (ex.k1 - ex.k0) / 30) * s.vel : (total / 24) * s.vel;   // unidades do eixo por segundo
    }
    function tocar(dir) {
      if (s.tocando === dir) return parar();
      const ex = eixo();
      if (dir > 0 && s.k >= ex.k1) ir(ex.k0, { semPulso: true });
      if (dir < 0 && s.k <= ex.k0) ir(ex.k1, { semPulso: true });
      s.tocando = dir; s.ultimo = performance.now();
      if (s.cena && !reduzir() && !s.girouManual) s.cena.girar(true);
      botoes();
      s.raf = requestAnimationFrame(quadro);
    }
    function parar() { s.tocando = 0; cancelAnimationFrame(s.raf); if (s.cena && !s.girouManual) s.cena.girar(false); botoes(); }
    function quadro(agora) {
      if (!s.tocando || !root.isConnected) return;
      const dt = Math.min(0.25, (agora - s.ultimo) / 1000); s.ultimo = agora;
      const ex = eixo();
      s.pos = Math.max(ex.v0, Math.min(ex.v1, s.pos + s.tocando * taxa() * dt));
      const k = kDe(s.pos);
      ir(k, { manterPos: true, rolar: true });
      if ((s.tocando > 0 && s.pos >= ex.v1) || (s.tocando < 0 && s.pos <= ex.v0)) return parar();
      s.raf = requestAnimationFrame(quadro);
    }
    function botoes() {
      const b = $('[data-t=tocar]');
      b.innerHTML = svg(s.tocando > 0 ? ICONE.pausar : ICONE.tocar);
      b.setAttribute('aria-label', s.tocando > 0 ? 'Pausar' : 'Reproduzir'); b.title = b.getAttribute('aria-label');
      $('[data-t=voltar]').classList.toggle('ativo', s.tocando < 0);
      $('[data-t=comparar]').disabled = s.A === null || s.B === null;
    }
    function relevante(dir) {
      const ex = eixo();
      for (let k = s.k + dir; k >= ex.k0 && k <= ex.k1; k += dir) if (relevantes.has(k)) return ir(k);
      ir(dir > 0 ? ex.k1 : ex.k0);
    }

    /* ---------- ligações ---------- */
    root.addEventListener('click', ev => {
      const t = ev.target.closest('[data-t],[data-cam],[data-ev],[data-ir],[data-forn],[data-x],.c3-fechar,.c3-diario li button');
      if (!t) return;
      if (t.dataset.x) { exportar(t.dataset.x); return; }
      if (t.matches('.c3-fechar')) { s.painel = { modo: 'momento' }; if (s.cena) s.cena.selecionar(null); return desenharPainel(); }
      if (t.dataset.ev) { s.painel = { modo: 'evento', n: +t.dataset.ev }; return desenharPainel(); }
      if (t.dataset.ir) { parar(); ir(+t.dataset.ir); s.painel = { modo: 'evento', n: +t.dataset.ir }; return desenharPainel(); }
      if (t.dataset.forn) { s.painel = { modo: 'forn', id: t.dataset.forn }; if (s.cena) s.cena.selecionar(t.dataset.forn); return desenharPainel(); }
      if (t.closest('.c3-diario li')) { const n = +t.closest('li').dataset.n; s.painel = { modo: 'evento', n }; return desenharPainel(); }
      const c = t.dataset.cam;
      if (c) {
        if (c === 'texto') { s.texto = !s.texto; t.setAttribute('aria-pressed', String(s.texto)); modoTexto(); return; }
        if (!s.cena) return;
        if (c === 'tudo') s.cena.verTudo(); else if (c === 'frente' || c === 'cima') s.cena.vista(c);
        else if (c === 'mais') s.cena.zoom(0.82); else if (c === 'menos') s.cena.zoom(1.22);
        else if (c === 'girar') { const on = t.getAttribute('aria-pressed') !== 'true'; s.girouManual = on; t.setAttribute('aria-pressed', String(s.cena.girar(on))); }
        return;
      }
      const ex = eixo();
      switch (t.dataset.t) {
        case 'inicio': parar(); ir(ex.k0); break;
        case 'presente': parar(); s.de = s.ate = null; $('#c3-de').value = $('#c3-ate').value = ''; ir(L.N); break;
        case 'ant': parar(); ir(s.k - 1); break;
        case 'prox': parar(); ir(s.k + 1); break;
        case 'relAnt': parar(); relevante(-1); break;
        case 'relProx': parar(); relevante(1); break;
        case 'tocar': tocar(1); break;
        case 'voltar': tocar(-1); break;
        case 'marcarA': s.A = s.k; desenharTrilha(); botoes(); break;
        case 'marcarB': s.B = s.k; desenharTrilha(); botoes(); break;
        case 'comparar': s.painel = { modo: 'comparar' }; desenharPainel(); break;
      }
    });
    $('#c3-escopo').onchange = ev => A.ir('#/nexus/espacial/' + encodeURIComponent(ev.target.value));
    $('#c3-vel').onchange = ev => { s.vel = parseFloat(ev.target.value) || 1; };
    $('#c3-pular').onchange = ev => { s.pular = ev.target.checked; s.pos = eixo().v(s.k); desenharTrilha(); };
    $('#c3-ir').onchange = ev => {
      if (!ev.target.value) return;
      const t = new Date(ev.target.value).toISOString();
      parar(); ir(T.estadoEm(L.evs, t).k);
    };
    const periodo = () => { s.de = $('#c3-de').value || null; s.ate = $('#c3-ate').value || null; const ex = eixo(); parar(); ir(Math.max(ex.k0, Math.min(ex.k1, s.k)), { forcar: true }); };
    $('#c3-de').onchange = periodo; $('#c3-ate').onchange = periodo;
    $('#c3-filtro').onchange = ev => { const f = ev.target.value; diario.querySelectorAll('li').forEach(li => { li.hidden = !!f && li.dataset.cat !== f; }); };

    /* ---------- exportar (PNG, relatório para imprimir, JSON) ---------- */
    const tituloTela = () => L.tipo === 'global' ? 'Todas as requisições' : (L.a.requisicao.codigo || 'Requisição') + (L.a.requisicao.item ? ' · ' + L.a.requisicao.item : '');
    const ficticio = () => L.tipo === 'demo' || (L.tipo === 'uma' && !!(L.a.exemplo || L.a.simulada)) || (L.tipo === 'global' && L.partes.some(p => p.a.exemplo || p.a.simulada));
    function baixar(nome, url) { const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); }
    const nomeArquivo = ext => 'chronos-' + semAcento(L.tipo === 'global' ? 'todas' : (L.a.requisicao.codigo || 'requisicao')).replace(/[^a-z0-9]+/g, '-') + '-evento-' + s.k + '.' + ext;
    function dadosJSON() {
      return { geradoEm: new Date().toISOString(), requisicao: tituloTela(), escopo, ficticio: ficticio(), momento: { evento: s.k, total: L.N, texto: textoMomento() },
        resumo: resumoAgora(), versaoRegras: R.VERSAO_REGRAS, referenciaPublica: L.ref ? { valor: L.ref.D.toString(), mediana: L.ref.mediana.toString(), quantidade: L.ref.qtd, fonte: L.ref.fonte, unidade: 'centavos', nota: 'referência, não regra' } : null,
        eventos: L.evs.slice(0, s.k) };
    }
    function relatorioHTML() {
      const q = quadroDe(L, s.k), res = q && q.res, rank = res ? (res.rankingEconomico || res.rankingBase) : [];
      const evs = L.evs.slice(0, s.k);
      const comp = L.tipo !== 'global' && s.A !== null && s.B !== null ? T.comparar(L.quadros[Math.min(s.A, s.B)], L.quadros[Math.max(s.A, s.B)]) : null;
      return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${e('Chronos · ' + tituloTela())}</title>
        <style>body{font:14px/1.45 system-ui,sans-serif;color:#111;margin:28px;max-width:900px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px;border-bottom:1px solid #ccc}
        table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #e3e3e3;padding:4px 6px;text-align:left;vertical-align:top}.num{text-align:right;white-space:nowrap}.selo{display:inline-block;border:1px solid #b55;color:#b55;padding:1px 6px;border-radius:4px;font-size:12px}
        .muted{color:#666}@media print{body{margin:10mm}}</style></head><body>
        <h1>Chronos · ${e(tituloTela())}</h1>
        <p class="muted">${e(textoMomento())} · gerado em ${e(new Date().toLocaleString('pt-BR'))} · regras ${e(R.VERSAO_REGRAS)}</p>
        ${ficticio() ? '<p><span class="selo">Dados fictícios</span></p>' : ''}
        <h2>Resumo</h2><p>${e(resumoAgora())}</p>
        ${rank.length ? `<h2>Ranking neste momento</h2><table><thead><tr><th>#</th><th>Fornecedor</th><th class="num">${res.rankingEconomico ? 'Custo esperado' : 'Custo direto'}</th></tr></thead><tbody>${rank.map((p, i) => `<tr><td>${i + 1}</td><td>${e(p.fornecedor)}</td><td class="num">${brl(res.rankingEconomico ? p.E : p.D)}</td></tr>`).join('')}</tbody></table>` : ''}
        ${L.ref ? `<h2>Referência pública (referência, não regra)</h2><p>${brl(L.ref.D)} = mediana ${brl(L.ref.mediana)} × ${e(String(L.ref.qtd))} un. (${e(L.ref.fonte)}; sem frete)</p>` : ''}
        ${comp ? `<h2>A × B</h2><p>Recomendação: ${e(comp.lider.aNome || 'nenhuma')} → ${e(comp.lider.bNome || 'nenhuma')}</p><ul>${comp.adicionadas.map(x => `<li>Chegou: ${e(x.nome)}</li>`).join('')}${comp.removidas.map(x => `<li>Saiu: ${e(x.nome)}</li>`).join('')}${comp.mudancas.map(m => `<li>${e(m.nome)}: ${m.campos.map(c => e(c.nome + ' ' + valorTexto(c.campo, c.antes) + ' → ' + valorTexto(c.campo, c.depois))).join('; ') || 'situação ou posição mudou'}</li>`).join('')}</ul>` : ''}
        <h2>Eventos até este momento (${evs.length})</h2><table><thead><tr><th>Conhecido em</th><th>Evento</th><th>Detalhe</th><th>Origem</th></tr></thead><tbody>
        ${evs.map(ev => `<tr><td>${e(quando(ev.dataConhecimento))}${ev.dataIncerta ? '*' : ''}</td><td>${e(rotuloTipo(ev))}</td><td>${e(frase(ev))}</td><td>${e(ev.origem || '')}</td></tr>`).join('')}</tbody></table>
        <p class="muted">* hora exata desconhecida. O resultado de cada momento usa só o que já era conhecido nele. A IA não calcula nada neste relatório.</p></body></html>`;
    }
    function exportar(tipo) {
      if (tipo === 'json') { const url = URL.createObjectURL(new Blob([JSON.stringify(dadosJSON(), null, 2)], { type: 'application/json' })); baixar(nomeArquivo('json'), url); setTimeout(() => URL.revokeObjectURL(url), 2000); return true; }
      if (tipo === 'png') {
        if (!s.cena || s.texto) { avisoCmd('O PNG sai da cena 3D: desligue a versão em texto.'); return false; }
        baixar(nomeArquivo('png'), s.cena.capturar([tituloTela() + (ficticio() ? ' · dados fictícios' : ''), textoMomento(), resumoAgora()]));
        return true;
      }
      if (tipo === 'relatorio') {
        const html = relatorioHTML(), w = window.open('', '_blank');
        if (w) { w.document.open(); w.document.write(html); w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch (x) { /* janela fechada */ } }, 400); }
        else { const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); baixar(nomeArquivo('html'), url); setTimeout(() => URL.revokeObjectURL(url), 2000); }
        return true;
      }
      return false;
    }

    /* ---------- comandos da Cota (só navegação) ---------- */
    const C = window.PRChronosComandos;
    const nomesL = () => [...new Set(L.evs.map(ev => ev.fornecedor).filter(Boolean))];
    const anoL = () => { const u = L.evs[L.N - 1]; return u ? new Date(u.dataConhecimento).getFullYear() : undefined; };
    function avisoCmd(t) { $('.c3-cmd-resp').textContent = t; }
    function buscar(cmd) {
      const alvo = semAcento(cmd.fornecedor);
      const mesmo = ev => semAcento(ev.fornecedor) === alvo;
      if (cmd.tipo === 'lider') {
        if (L.tipo === 'global') return [];
        return L.quadros.filter(q => q.k && q.lider && q.lider !== L.quadros[q.k - 1].lider && semAcento(q.res.recomendacao.fornecedor) === alvo).map(q => q.k);
      }
      return L.evs.map((ev, i) => [ev, i + 1]).filter(([ev]) => {
        if (!mesmo(ev)) return false;
        if (cmd.tipo === 'preco_alterado') {
          if (ev.tipo !== 'preco_alterado') return false;
          if (!cmd.sentido) return true;
          const d = T.diferencaValor('preco', ev.antes, ev.depois);
          return d && (cmd.sentido < 0 ? d.dif < 0n : d.dif > 0n);
        }
        if (cmd.tipo === 'campo') return (ev.tipo === 'campo_alterado' || ev.tipo === 'campo_preenchido') && ev.campo === cmd.campo;
        if (cmd.tipo === 'risco') return ev.tipo === 'risco_informado' || ev.tipo === 'risco_alterado';
        return ev.tipo === cmd.tipo;
      }).map(([, n]) => n);
    }
    function executar(cmd) {
      if (!cmd) return 'Não entendi. Exemplos: "mostra quando a ' + exemploNome(L) + ' mudou o preço", "vai para 08/11", "toca", "pausa", "compara".';
      switch (cmd.acao) {
        case 'buscar': {
          const achados = buscar(cmd);
          if (!achados.length) return 'Não encontrei o momento em que ' + cmd.frase + ' nesta linha do tempo.';
          const n = achados[0];
          parar(); ir(n); s.painel = { modo: 'evento', n }; desenharPainel();
          return 'Evento ' + n + ' de ' + L.N + ': ' + cmd.frase + ' (' + quando(L.evs[n - 1].dataConhecimento) + ').' + (achados.length > 1 ? ' Aconteceu ' + achados.length + ' vezes; mostrando a primeira.' : '');
        }
        case 'irPara': { parar(); ir(T.estadoEm(L.evs, cmd.quando).k); return textoMomento() + '.'; }
        case 'comparar': {
          let a, b;
          if (cmd.de && cmd.ate) { a = T.estadoEm(L.evs, cmd.de).k; b = T.estadoEm(L.evs, cmd.ate).k; }
          else if (s.A !== null && s.B !== null) { a = s.A; b = s.B; }
          else { a = 0; b = s.k || L.N; }
          api.comparar(a, b);
          return 'Comparando o evento ' + Math.min(a, b) + ' com o evento ' + Math.max(a, b) + '.';
        }
        case 'presente': api.presente(); return 'De volta ao presente: ' + textoMomento() + '.';
        case 'tocar': api.tocar(); return 'Reproduzindo.';
        case 'pausar': api.pausar(); return 'Pausado em: ' + textoMomento() + '.';
        case 'velocidade': return api.velocidade(cmd.v) ? 'Velocidade ' + String(cmd.v).replace('.', ',') + '×.' : 'Velocidades possíveis: 0,5×, 1×, 2×, 5× e 10×.';
        case 'relevante': cmd.dir > 0 ? api.proximoRelevante() : api.anteriorRelevante(); return textoMomento() + '.';
        case 'passo': parar(); ir(s.k + cmd.dir); return textoMomento() + '.';
        case 'evento': api.evento(cmd.n); return textoMomento() + '.';
        case 'abrir': return 'O Chronos já está aberto. ' + resumoAgora();
      }
      return 'Não entendi.';
    }
    function comando(texto) {
      const cmd = C ? C.interpretar(texto, { naTela: true, nomes: nomesL(), ano: anoL() }) : null;
      const msg = executar(cmd);
      avisoCmd(msg);
      return msg;
    }
    $('.c3-cmd').addEventListener('submit', ev => { ev.preventDefault(); const i = $('#c3-cmd'); comando(i.value); });

    /* ---------- referência pública (Compras.gov.br pelo servidor local; na demonstração, fictícia) ---------- */
    function carregarReferencia() {
      if (L.tipo === 'global') return;
      const qtd = R.parseInteiro(L.a.requisicao.quantidade);
      if (L.tipo === 'demo') {
        L.ref = { D: 38500n * BigInt(qtd), mediana: 38500n, qtd, n: 12, fonte: 'valor fictício da demonstração', rotulo: 'Referência fictícia ' + brl(38500n * BigInt(qtd)), sub: 'não é regra' };
        return;
      }
      const catmat = String(L.a.requisicao.catmat || '').replace(/\D/g, '');
      if (!catmat) { L.refNota = 'Sem código CATMAT na requisição: sem referência de preço público.'; return; }
      if (!qtd) { L.refNota = 'Sem quantidade na requisição: sem referência de preço público.'; return; }
      if (!window.PRFontes) return;
      L.refNota = 'Buscando preço público de referência…';
      window.PRFontes.consultarPrecos(catmat).then(r => {
        const cents = (r.compras || []).map(c => typeof c.preco === 'number' && c.preco > 0 ? BigInt(Math.round(c.preco * 100)) : null).filter(c => c !== null);
        const med = medianaCentavos(cents);
        if (med === null) { L.refNota = 'Nenhuma compra pública com preço para o CATMAT ' + catmat + '.'; }
        else {
          L.ref = { D: med * BigInt(qtd), mediana: med, qtd, n: cents.length, fonte: 'mediana de ' + cents.length + ' compras públicas, CATMAT ' + catmat,
            rotulo: 'Referência pública ' + brl(med * BigInt(qtd)), sub: 'mediana × ' + qtd + ' un. · não é regra' };
          L.refNota = null;
        }
      }).catch(err => { L.refNota = 'Referência de preço público indisponível agora' + (err && err.semServidor ? ' (abra pelo servidor local).' : '.'); })
        .then(() => { if (!root.isConnected) return; atualizarCena(false, s.k); if (s.painel.modo === 'momento') desenharPainel(); });
    }
    carregarReferencia();

    /* trilha: clicar, arrastar e teclado */
    function posDoMouse(ev) {
      const r = trilha.getBoundingClientRect(), ex = eixo(), pad = 10 * r.width / (trilha.viewBox.baseVal.width || r.width);
      const f = Math.max(0, Math.min(1, (ev.clientX - r.left - pad) / (r.width - 2 * pad)));
      return ex.v0 + f * (ex.v1 - ex.v0);
    }
    let arrastando = false;
    trilha.addEventListener('pointerdown', ev => { arrastando = true; trilha.setPointerCapture(ev.pointerId); parar(); s.pos = posDoMouse(ev); ir(s.pular ? Math.round(s.pos) : kDe(s.pos), { semPulso: true }); });
    trilha.addEventListener('pointermove', ev => { if (!arrastando) return; s.pos = posDoMouse(ev); ir(s.pular ? Math.round(s.pos) : kDe(s.pos), { semPulso: true, manterPos: !s.pular }); });
    trilha.addEventListener('pointerup', () => { arrastando = false; s.pos = eixo().v(s.k); desenharTrilha(); });
    trilha.addEventListener('keydown', ev => {
      const m = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[ev.key];
      if (m) { ev.preventDefault(); parar(); ir(s.k + m); }
      else if (ev.key === 'Home') { ev.preventDefault(); parar(); ir(eixo().k0); }
      else if (ev.key === 'End') { ev.preventDefault(); parar(); ir(eixo().k1); }
      else if (ev.key === ' ') { ev.preventDefault(); tocar(1); }
    });
    window.addEventListener('resize', desenharTrilha);

    function modoTexto() {
      const box = $('.c3-2d'), cv = palco.querySelector('.c3-canvas'), rot = palco.querySelector('.c3-rotulos');
      box.hidden = !s.texto && !!s.cena;
      if (cv) cv.hidden = s.texto; if (rot) rot.hidden = s.texto;
      palco.classList.toggle('c3-modo-texto', s.texto || !s.cena);
      if (s.texto || !s.cena) texto2D(); else { s.cena.redimensionar(); atualizarCena(false, s.k); }
    }

    /* cena 3D sob demanda (Three.js só é baixado aqui) */
    const comWebGL = () => window.PRChronosCena ? window.PRChronosCena.suportaWebGL() : true;
    motor3D().then(() => {
      if (!root.isConnected) return;
      if (!comWebGL()) { const av = $('.c3-aviso'); av.hidden = false; av.textContent = 'Este navegador não oferece WebGL. Mostrando a versão em texto.'; s.texto = true; modoTexto(); return; }
      s.cena = window.PRChronosCena.criar(palco, { reduzir: reduzir(), aoClicar: id => {
        if (!id) return;
        if (id.startsWith('raiz:')) { s.painel = { modo: 'momento' }; s.cena.selecionar(null); }
        else { s.painel = { modo: 'forn', id }; s.cena.selecionar(id); }
        desenharPainel();
      } });
      atualizarCena(false, s.k);
      modoTexto();
    }).catch(() => { const av = $('.c3-aviso'); av.hidden = false; av.textContent = 'Não foi possível carregar o motor 3D. Mostrando a versão em texto.'; s.texto = true; modoTexto(); });

    /* comandos estruturados para a Cota (spec §4.8): só navegação, nunca altera dados */
    const api = {
      irPara: iso => { const t = new Date(iso); if (isNaN(t)) return false; parar(); ir(T.estadoEm(L.evs, t.toISOString()).k); return s.k; },
      evento: n => { parar(); ir(+n); return s.k; },
      tocar: () => { if (s.tocando <= 0) tocar(1); return true; }, pausar: () => { parar(); return true; },
      velocidade: v => { if (VEL.indexOf(+v) < 0) return false; s.vel = +v; $('#c3-vel').value = String(v); return true; },
      proximoRelevante: () => { parar(); relevante(1); return s.k; }, anteriorRelevante: () => { parar(); relevante(-1); return s.k; },
      presente: () => { parar(); ir(L.N); return s.k; },
      comparar: (a, b) => { s.A = Math.max(0, Math.min(L.N, +a)); s.B = Math.max(0, Math.min(L.N, +b)); s.painel = { modo: 'comparar' }; botoes(); desenharTrilha(); desenharPainel(); return true; },
      estado: () => ({ k: s.k, total: L.N, tocando: s.tocando, momento: textoMomento(), escopo, resumo: resumoAgora(), painel: s.painel.modo,
        referencia: L.ref ? { D: L.ref.D.toString(), mediana: L.ref.mediana.toString(), qtd: L.ref.qtd } : null, refNota: L.refNota || null,
        cena: s.cena ? s.cena.estatisticas() : null }),
      comando, exportar, dadosJSON: () => dadosJSON(), relatorioHTML: () => relatorioHTML(),
      regua: () => (s.cena ? s.cena._regua() : null)
    };
    window.PRChronos = api;

    const sair = () => { if (root.isConnected) return; fechar(); };
    function fechar() {
      parar();
      window.removeEventListener('hashchange', aoHash); window.removeEventListener('resize', desenharTrilha);
      if (s.cena) { s.cena.destruir(); s.cena = null; }
      if (window.PRChronos === api) delete window.PRChronos;
      if (sessao && sessao.fechar === fechar) sessao = null;
    }
    const aoHash = () => setTimeout(sair, 0);
    window.addEventListener('hashchange', aoHash);

    ir(L.N, { forcar: true, semPulso: true });
    desenharPainel();
    /* comando deixado pela Cota antes de abrir o Chronos */
    const pendente = C && C.retirar();
    if (pendente) avisoCmd(executar(pendente));
    return { fechar };
  }

  window.PRNexusEspacial = { tela };
})();
