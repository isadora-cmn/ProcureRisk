/* Chronos 3D (specs/002-chronos-3d): a cotação reconstruída no tempo, numa espiral 3D feita com CSS.
   Em cada momento k só entram as k primeiras propostas, e quem decide é o motor (PRRegras.analisar). */
(() => {
  const A = window.PRApp, DB = window.PRDados, R = window.PRRegras;
  const e = A.esc, brl = n => n == null ? '—' : R.formatarBRL(n);
  const SIT = { valida: 'Válida', eliminada: 'Eliminada', pendente: 'Pendente', excluida: 'Excluída' };
  const OURO = 137.508; // ângulo de ouro: os galhos não se cobrem
  const VISTAS = { inicial: [-34, -9], frente: [0, 0], cima: [0, -72] };
  const parado = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pararAnim = () => {};

  /* ---------- Linha do tempo (só leitura: nada é gravado) ---------- */
  function linhaDoTempo(a) {
    const ordem = a.propostas.map((p, i) => ({ p, i, t: Date.parse(p.origemEmail && p.origemEmail.data) }))
      .sort((x, y) => (isNaN(x.t) ? Infinity : x.t) - (isNaN(y.t) ? Infinity : y.t) || x.i - y.i);
    const comData = ordem.some(o => !isNaN(o.t));
    const momentos = [];
    for (let k = 0; k <= ordem.length; k++) {
      const res = R.analisar(Object.assign({}, a, { propostas: ordem.slice(0, k).map(o => o.p) }));
      const rec = res.recomendacao, ant = momentos[k - 1];
      momentos.push({ k, res, lider: rec ? rec.id : null, liderNome: rec ? rec.fornecedor : null,
        mudou: !!(k && rec && (!ant || ant.lider !== rec.id)), chegou: k ? ordem[k - 1] : null });
    }
    return { ordem, comData, momentos };
  }

  function quando(o, comData) {
    if (!o) return 'Início';
    if (!isNaN(o.t)) return new Date(o.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return comData ? 'sem data' : o.i + 1 + 'ª importada';
  }

  function frase(m, comData) {
    const r = m.res, crit = r.criterio === 'economico' ? 'por custo esperado' : 'por custo direto';
    if (!m.k) return 'Requisição aberta. Nenhuma proposta ainda.';
    const av = r.propostas[r.propostas.length - 1];
    let h = `<b>${e(av.fornecedor)}</b> chegou (${e(SIT[av.situacao] || av.situacao)}${av.D != null ? ', ' + brl(av.D) : ''}). `;
    if (!m.liderNome) return h + 'Ainda sem recomendação.';
    h += m.mudou && m.k > 1 ? `<b>${e(m.liderNome)}</b> passou a liderar ${crit}.` : m.mudou ? `<b>${e(m.liderNome)}</b> começa liderando ${crit}.` : `<b>${e(m.liderNome)}</b> continua liderando.`;
    return h + (r.provisoria ? ' <span class="chr-prov">Provisória: há pendência.</span>' : '');
  }

  /* ---------- Tela ---------- */
  function tela(id) {
    pararAnim();
    const H = window.PRNexusHist, todas = DB.listarAnalises();
    const a = (id && DB.obterAnalise(id)) || DB.obterAnalise(A.estado.analise && A.estado.analise.id) || todas[0];
    A.topo('Chronos 3D', 'ProcureRisk Nexus');
    if (!a) {
      A.view.innerHTML = `<section class="nx">${H.barra('chronos')}<div class="panel empty"><h2>Nenhuma requisição para reconstruir</h2><p>Abra um exemplo no Início ou importe propostas.</p><a class="btn btn-grad" href="#/inicio">Ir ao Início</a></div></section>`;
      H.ligar(A.view);
      return;
    }
    A.estado.analise = a;
    const L = linhaDoTempo(a), n = L.ordem.length;
    const passo = Math.max(58, Math.min(175, 1000 / Math.max(n, 1))), raio = n > 12 ? 300 : 250;
    const resFinal = L.momentos[n].res, req = a.requisicao;

    const galhos = L.ordem.map((o, j) => {
      const i = j + 1, ang = i * OURO, rad = ang * Math.PI / 180;
      const x = Math.cos(rad) * raio, z = Math.sin(rad) * raio, y = -i * passo;
      const v = resFinal.propostas[j];
      return `<div class="chr-galho" data-i="${o.i}" data-k="${i}" data-forn="${e(o.p.fornecedor || '')}" data-sit="${e(v.situacao)}" style="--x:${x.toFixed(1)}px;--y:${y}px;--z:${z.toFixed(1)}px;--ang:${(-ang).toFixed(1)}deg">
        <span class="chr-ramo" aria-hidden="true"></span><span class="chr-ramo chr-ramo-v" aria-hidden="true"></span>
        <button type="button" class="chr-cartao"><span class="chr-ordem">${i}</span><span class="chr-nome">${e(v.fornecedor)}</span>
          <span class="chr-valor">${brl(v.D)}</span><span class="chr-sit">${e(SIT[v.situacao] || v.situacao)}</span><span class="chr-coroa" aria-hidden="true">★ líder</span></button></div>`;
    }).join('');
    const marcas = L.momentos.slice(1).map(m => `<span class="chr-marca" style="--y:${-m.k * passo}px"><i>${e(quando(m.chegou, L.comData))}</i></span>`).join('');

    A.view.innerHTML = `<section class="nx chr">${H.barra('chronos')}
      <header class="chr-topo"><div><h2>${e(req.codigo || 'Cotação')} <small>${e([req.quantidade && req.quantidade + ' ×', req.item].filter(Boolean).join(' '))}</small></h2>
        <p class="muted small">Cada galho é uma proposta, na ordem em que chegou${L.comData ? ' (data do e-mail)' : ' (sem data nos e-mails: ordem de importação)'}. Em cada momento a recomendação é recalculada só com o que já tinha chegado.</p></div>
        <select class="select" aria-label="Requisição" ${todas.length <= 1 ? 'hidden' : ''}>${todas.map(b => `<option value="${e(b.id)}"${b.id === a.id ? ' selected' : ''}>${e(b.requisicao.codigo || b.id)} · ${e(b.requisicao.item)}</option>`).join('')}</select></header>
      <div class="chr-grade">
        <div class="chr-palco" tabindex="0" role="application" aria-label="Cena 3D da cotação. Arraste ou use as setas para girar, + e − para aproximar.">
          <div class="chr-mundo" style="--sobe:${(n * passo) / 2 + 40}px;--r:${raio}px">
            <div class="chr-chao" style="--chao:${raio * 2 + 260}px" aria-hidden="true"></div>
            <div class="chr-tronco" style="--alt:${n * passo + 30}px" aria-hidden="true"><span></span><span></span></div>
            ${marcas}
            <div class="chr-raiz"><span>${e(req.codigo || 'Cotação')}</span><small>${e(req.item || '')}</small></div>
            ${galhos}
          </div>
          <div class="chr-camera" role="group" aria-label="Câmera">
            <button type="button" class="btn btn-line btn-sm" data-vista="inicial">Inicial</button><button type="button" class="btn btn-line btn-sm" data-vista="frente">Frente</button><button type="button" class="btn btn-line btn-sm" data-vista="cima">Cima</button>
            <button type="button" class="btn btn-line btn-sm" data-zoom="-1" aria-label="Afastar">−</button><button type="button" class="btn btn-line btn-sm" data-zoom="1" aria-label="Aproximar">+</button>
            <button type="button" class="btn btn-line btn-sm" id="chr-girar" aria-pressed="false"${parado() ? ' disabled' : ''}>Girar</button></div>
          <ul class="chr-legenda" aria-label="Legenda"><li class="valida">Válida</li><li class="pendente">Pendente</li><li class="eliminada">Eliminada</li><li class="excluida">Excluída</li><li class="lider">★ Líder no momento</li></ul>
        </div>
        <aside class="chr-info" aria-live="polite"></aside>
      </div>
      <div class="chr-tempo">
        <button type="button" class="btn btn-grad btn-sm" id="chr-play">▶ Reproduzir</button>
        <label for="chr-tempo" class="sr-only">Momento</label>
        <input type="range" id="chr-tempo" min="0" max="${n}" step="1" value="${n}">
        <output for="chr-tempo" id="chr-rotulo"></output>
      </div>
      <details class="chr-diario-box" open><summary>Diário da cotação (versão em texto)</summary>
        <ol class="chr-diario">${L.momentos.map(m => `<li data-k="${m.k}"${m.mudou && m.k > 1 ? ' class="mudou"' : ''}><button type="button"><time>${e(quando(m.chegou, L.comData))}</time><span>${frase(m, L.comData)}</span></button></li>`).join('')}</ol></details>
      <p class="chr-links"><a href="#/nexus/${encodeURIComponent(a.id)}">Árvore da requisição</a><a href="#/analise/${encodeURIComponent(a.id)}/3">Comparação</a><a href="#/analise/${encodeURIComponent(a.id)}/5">Relatório</a></p>
    </section>`;
    H.ligar(A.view);
    ligar(a, L, passo);
  }

  /* ---------- Interação ---------- */
  function ligar(a, L, passo) {
    const root = A.view.querySelector('.chr'), $ = s => root.querySelector(s);
    const palco = $('.chr-palco'), mundo = $('.chr-mundo'), info = $('.chr-info'), faixa = $('#chr-tempo');
    const n = L.ordem.length, cam = { yaw: VISTAS.inicial[0], tilt: VISTAS.inicial[1], zoom: 1 };
    let k = n, sel = null, giro = 0, toque = 0;
    $('.chr-topo select').onchange = ev => A.ir('#/nexus/chronos/' + encodeURIComponent(ev.target.value));

    function ajustar() {
      const raio = parseFloat(mundo.style.getPropertyValue('--r')) || 250;
      cam.zoom = Math.max(.3, Math.min(1, (palco.clientHeight || 520) / (n * passo + 600), (palco.clientWidth || 800) / (2 * raio + 230)));
    }
    function camera() {
      cam.tilt = Math.max(-80, Math.min(10, cam.tilt));
      cam.zoom = Math.max(.3, Math.min(2.2, cam.zoom));
      mundo.style.setProperty('--yaw', cam.yaw.toFixed(1) + 'deg');
      mundo.style.setProperty('--tilt', cam.tilt.toFixed(1) + 'deg');
      mundo.style.setProperty('--zoom', cam.zoom.toFixed(3));
    }
    function momento(novo) {
      k = Math.max(0, Math.min(n, novo));
      faixa.value = k;
      const m = L.momentos[k];
      root.querySelectorAll('.chr-galho').forEach(g => {
        const gk = +g.dataset.k, v = m.res.propostas[gk - 1];
        g.classList.toggle('futuro', gk > k);
        g.classList.toggle('lider', !!v && m.lider === v.id);
        g.classList.toggle('novo', gk === k);
        if (v) g.dataset.sit = v.situacao;
        g.querySelector('.chr-cartao').tabIndex = gk > k ? -1 : 0;
      });
      root.querySelectorAll('.chr-marca').forEach((mk, j) => mk.classList.toggle('futuro', j + 1 > k));
      root.querySelectorAll('.chr-diario li').forEach(li => li.toggleAttribute('aria-current', +li.dataset.k === k));
      $('#chr-rotulo').textContent = `Momento ${k} de ${n} · ${quando(m.chegou, L.comData)}`;
      if (sel != null && !L.ordem.slice(0, k).some(o => o.i === sel)) sel = null;
      painel();
    }
    function painel() {
      const m = L.momentos[k], r = m.res;
      let h = `<p class="sobre">Momento ${k} de ${n}</p><p class="chr-frase">${frase(m, L.comData)}</p>`;
      if (m.liderNome) {
        const rec = r.recomendacao;
        h += `<dl><dt>Recomendada</dt><dd>${e(m.liderNome)}${r.provisoria ? ' (provisória)' : ''}</dd><dt>Critério</dt><dd>${r.criterio === 'economico' ? 'Custo esperado' : 'Custo direto'}</dd>
          <dt>Custo direto</dt><dd>${brl(rec.D)}</dd>${rec.E != null ? `<dt>Custo esperado</dt><dd>${brl(rec.E)}</dd>` : ''}<dt>Alçada</dt><dd>${e(r.alcada ? r.alcada.papel : '—')}</dd></dl>`;
      }
      h += `<p class="muted small">${r.validas.length} válida(s) · ${r.pendentes.length} pendente(s) · ${r.eliminadas.length} eliminada(s)</p>`;
      if (sel != null) {
        const j = L.ordem.findIndex(o => o.i === sel), v = r.propostas[j], p = a.propostas[sel];
        if (v) h += `<div class="chr-sel"><h3>${e(v.fornecedor)}</h3><dl><dt>Situação</dt><dd>${e(SIT[v.situacao] || v.situacao)}</dd><dt>Custo direto</dt><dd>${brl(v.D)}</dd>
          <dt>Preço unitário</dt><dd>${brl(v.preco)}</dd><dt>Frete</dt><dd>${v.frete == null ? 'Não informado' : brl(v.frete)}</dd><dt>Prazo</dt><dd>${v.prazo == null ? 'Não informado' : v.prazo + ' dias'}</dd></dl>
          ${v.motivos.length ? `<ul class="chr-motivos">${v.motivos.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
          <p class="muted small">Chegada: ${e(quando(L.ordem[j], L.comData))}${p.arquivo ? ' · ' + e(p.arquivo) : ''}</p>
          <a class="btn btn-line btn-sm" href="#/analise/${encodeURIComponent(a.id)}/2">Ver proposta</a></div>`;
      } else h += '<p class="muted small">Clique num galho para ver os detalhes da proposta.</p>';
      info.innerHTML = h;
    }

    /* Câmera: arrastar, roda, toque, teclado e vistas prontas */
    let arr = null;
    palco.addEventListener('pointerdown', ev => {
      if (ev.target.closest('button, select, a')) return;
      arr = { x: ev.clientX, y: ev.clientY, yaw: cam.yaw, tilt: cam.tilt }; parar(); palco.setPointerCapture(ev.pointerId); palco.classList.add('arrastando');
    });
    palco.addEventListener('pointermove', ev => { if (!arr) return; cam.yaw = arr.yaw + (ev.clientX - arr.x) * .4; cam.tilt = arr.tilt - (ev.clientY - arr.y) * .3; camera(); });
    const solta = () => { arr = null; palco.classList.remove('arrastando'); };
    palco.addEventListener('pointerup', solta); palco.addEventListener('pointercancel', solta);
    palco.addEventListener('wheel', ev => { ev.preventDefault(); cam.zoom *= ev.deltaY < 0 ? 1.1 : 1 / 1.1; camera(); }, { passive: false });
    palco.addEventListener('keydown', ev => {
      const t = { ArrowLeft: () => cam.yaw -= 8, ArrowRight: () => cam.yaw += 8, ArrowUp: () => cam.tilt -= 6, ArrowDown: () => cam.tilt += 6, '+': () => cam.zoom *= 1.1, '=': () => cam.zoom *= 1.1, '-': () => cam.zoom /= 1.1 }[ev.key];
      if (!t || ev.target.closest('select')) return;
      ev.preventDefault(); parar(); t(); camera();
    });
    root.querySelectorAll('[data-vista]').forEach(b => b.onclick = () => { parar(); [cam.yaw, cam.tilt] = VISTAS[b.dataset.vista]; if (b.dataset.vista === 'inicial') ajustar(); camera(); });
    root.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => { cam.zoom *= +b.dataset.zoom > 0 ? 1.15 : 1 / 1.15; camera(); });

    function parar() { if (giro) { cancelAnimationFrame(giro); giro = 0; } const b = $('#chr-girar'); if (b) b.setAttribute('aria-pressed', 'false'); }
    $('#chr-girar').onclick = ev => {
      if (giro) return parar();
      ev.currentTarget.setAttribute('aria-pressed', 'true');
      const volta = () => { if (!root.isConnected) return parar(); cam.yaw += .18; camera(); giro = requestAnimationFrame(volta); };
      giro = requestAnimationFrame(volta);
    };

    /* Tempo: faixa, play, diário e clique nos galhos */
    faixa.oninput = () => { pararPlay(); momento(+faixa.value); };
    function pararPlay() { if (toque) { clearInterval(toque); toque = 0; $('#chr-play').textContent = '▶ Reproduzir'; } }
    $('#chr-play').onclick = () => {
      if (toque) return pararPlay();
      if (k >= n) momento(0);
      $('#chr-play').textContent = '❚❚ Pausar';
      toque = setInterval(() => { if (!root.isConnected || k >= n) return pararPlay(); momento(k + 1); }, parado() ? 600 : 1100);
    };
    pararAnim = () => { pararPlay(); parar(); };
    root.querySelectorAll('.chr-diario li button').forEach(b => b.onclick = () => { pararPlay(); momento(+b.parentNode.dataset.k); palco.focus({ preventScroll: true }); });
    root.querySelectorAll('.chr-galho .chr-cartao').forEach(b => b.onclick = () => { sel = +b.closest('.chr-galho').dataset.i; root.querySelectorAll('.chr-galho').forEach(g => g.classList.toggle('sel', +g.dataset.i === sel)); painel(); });

    if (!CSS.supports('transform-style', 'preserve-3d')) root.classList.add('sem-3d');
    let mexeu = false;
    ['pointerdown', 'wheel', 'keydown'].forEach(t => palco.addEventListener(t, () => { mexeu = true; }));
    new ResizeObserver(() => { if (!mexeu && root.isConnected) { ajustar(); camera(); } }).observe(palco);
    ajustar(); camera(); momento(n);
  }

  window.PRNexusChronos = { tela, linhaDoTempo };
})();
