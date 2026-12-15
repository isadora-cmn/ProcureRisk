/* ProcureRisk — Cota, o agente de propostas.
   Toda proposta nova com texto (Gmail, PDF, arquivo ou texto colado) entra numa fila. A Cota lê o e-mail
   com a IA local (POST /api/ia/ler), um por vez, e devolve cada campo com o trecho literal de onde saiu.
   - Campo digitado ou proposta já confirmada pelo comprador: a Cota não mexe.
   - Quando a leitura da Cota difere da leitura por regras, a diferença fica registrada no cartão.
   - Sem a IA local, fica a leitura por regras e o cartão avisa.
   A Cota só lê: quem calcula custo, ranking e alçada continua sendo o motor de regras (D01). */
(function () {
  'use strict';

  var A = window.PRApp, DB = window.PRDados;
  var CAMPOS = ['fornecedor', 'preco', 'frete', 'prazo', 'quantidade', 'cnpj', 'pagamento'];
  var ROTULO = { fornecedor: 'fornecedor', preco: 'preço unitário', frete: 'frete', prazo: 'prazo', quantidade: 'quantidade', cnpj: 'CNPJ', pagamento: 'pagamento' };
  var CHAVE_LOG = 'procurerisk:cota-atividade';
  var fila = [], ocupada = false, offline = false;

  function log() { try { return JSON.parse(localStorage.getItem(CHAVE_LOG) || '[]'); } catch (e) { return []; } }
  function registrar(item) {
    var l = log(); l.unshift(item);
    try { localStorage.setItem(CHAVE_LOG, JSON.stringify(l.slice(0, 200))); } catch (e) { /* sem espaço: segue sem histórico */ }
  }

  // Lê também quando a leitura por regras falhou (tabela, inglês, número por extenso): é onde a Cota mais ajuda.
  function precisaLer(p) { return p.texto && p.texto.trim() && !p.cota && !p.confirmada && !p.excluida; }

  /* Põe na fila as propostas ainda não lidas da análise. */
  function agendar(a) {
    if (!a || offline) return;
    var novas = 0;
    a.propostas.forEach(function (p) {
      if (precisaLer(p) && !fila.some(function (f) { return f.p === p.id; })) {
        p.cota = { estado: 'fila' };
        fila.push({ a: a.id, p: p.id });
        novas++;
      }
    });
    if (!novas) return;
    DB.salvarAnalise(a);
    redesenhar(a.id);
    proxima();
  }

  function aberta(id) { var h = (location.hash || '').split('/'); return h[1] === 'analise' && h[2] === id; }
  function redesenhar(id) {
    if (aberta(id) || /^#\/(inicio|cota|assistente)?$/.test(location.hash || '#/inicio')) A.rerender();
  }

  function proxima() {
    if (ocupada || !fila.length) return;
    var item = fila.shift();
    var a = DB.obterAnalise(item.a);
    var p = a && a.propostas.filter(function (x) { return x.id === item.p; })[0];
    if (!p || !p.texto || p.confirmada) return proxima();
    ocupada = true;
    p.cota = { estado: 'lendo', inicio: Date.now() };
    DB.salvarAnalise(a); redesenhar(a.id);
    fetch('/api/ia/ler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto: p.texto, arquivo: p.arquivo }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var a2 = DB.obterAnalise(item.a); var p2 = a2 && a2.propostas.filter(function (x) { return x.id === item.p; })[0];
        if (!p2) return;
        if (!d.ok) {
          if (d.offline) { offline = true; fila.forEach(function (f) { marcarOffline(f); }); fila = []; }
          p2.cota = { estado: d.offline ? 'offline' : 'erro', motivo: d.erro || 'A Cota não conseguiu ler.' };
        } else {
          aplicar(p2, d);
          registrar({ hora: new Date().toISOString(), analise: a2.requisicao.codigo || a2.id, analiseId: a2.id, fornecedor: p2.fornecedor,
            segundos: d.segundos || null, mudancas: p2.cota.mudancas.length, preenchidos: p2.cota.preenchidos, pendencias: p2.cota.faltam.length, demo: !!d.demo });
        }
        DB.salvarAnalise(a2); redesenhar(a2.id);
      })
      .catch(function () {
        var a2 = DB.obterAnalise(item.a); var p2 = a2 && a2.propostas.filter(function (x) { return x.id === item.p; })[0];
        if (p2) { p2.cota = { estado: 'offline', motivo: 'Sem resposta do servidor local.' }; DB.salvarAnalise(a2); redesenhar(a2.id); }
        offline = true; fila.forEach(marcarOffline); fila = [];
      })
      .then(function () { ocupada = false; proxima(); });
  }

  function marcarOffline(f) {
    var a = DB.obterAnalise(f.a); var p = a && a.propostas.filter(function (x) { return x.id === f.p; })[0];
    if (p && p.cota && p.cota.estado === 'fila') { p.cota = { estado: 'offline', motivo: 'A IA local não está ligada.' }; DB.salvarAnalise(a); }
  }

  /* Junta a leitura da Cota à proposta. Nunca sobrescreve o que o comprador digitou. */
  function aplicar(p, d) {
    var mudancas = [], preenchidos = 0, faltam = [];
    CAMPOS.forEach(function (k) {
      var c = (d.campos || {})[k] || {};
      var novo = c.valor === null || c.valor === undefined ? '' : String(c.valor);
      if (novo) preenchidos++;
      else if (k === 'preco' || k === 'frete' || k === 'prazo') faltam.push(ROTULO[k]);
      if (p.origem[k] === 'manual') return;
      var antes = p[k] === null || p[k] === undefined ? '' : String(p[k]);
      if (k === 'fornecedor' && (!novo || (c.evidencia === 'nome do arquivo' && antes))) return;  // sem nome melhor no texto, mantém o que havia
      if (antes !== novo) mudancas.push({ campo: k, rotulo: ROTULO[k], antes: antes, depois: novo, evidencia: c.evidencia || '' });
      p[k] = novo;
      if (novo && c.evidencia) { p.evidencias[k] = c.evidencia; p.origem[k] = 'cota'; }
      else { delete p.evidencias[k]; delete p.origem[k]; }
    });
    p.avisos = (d.avisos || []).slice(0, 8);
    if (['preco', 'frete', 'prazo'].some(function (k) { return p[k]; })) p.erro = null;  // a Cota leu o que as regras não conseguiram
    p.cota = { estado: 'lida', hora: new Date().toISOString(), segundos: d.segundos || null, mudancas: mudancas, preenchidos: preenchidos, faltam: faltam, demo: !!d.demo };
  }

  /* Volta um campo para a leitura por regras (o comprador decide quem está certo). */
  A.acoes['cota-desfazer'] = function (b) {
    var h = (location.hash || '').split('/'), a = DB.obterAnalise(h[2]);
    var p = a && a.propostas.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
    if (!p || !p.cota || !p.cota.mudancas) return;
    var m = p.cota.mudancas.filter(function (x) { return x.campo === b.getAttribute('data-campo'); })[0];
    if (!m) return;
    p[m.campo] = m.antes; p.origem[m.campo] = 'manual'; delete p.evidencias[m.campo];
    p.cota.mudancas = p.cota.mudancas.filter(function (x) { return x !== m; });
    DB.salvarAnalise(a); A.rerender(); A.toast('Mantida a leitura por regras para ' + m.rotulo + '.');
  };
  A.acoes['cota-reler'] = function (b) {
    var h = (location.hash || '').split('/'), a = DB.obterAnalise(h[2]);
    var p = a && a.propostas.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
    if (!p) return;
    offline = false; p.cota = null; agendar(a);
  };

  /* Selo e quadro de diferenças mostrados no cartão da proposta (passo 2). */
  function selo(p) {
    var c = p.cota;
    if (!p.texto) return '';
    if (!c) return '<span class="chip chip-info">Leitura por regras</span>';
    if (c.estado === 'fila') return '<span class="chip chip-cota">Na fila da Cota</span>';
    if (c.estado === 'lendo') return '<span class="chip chip-cota lendo"><i></i>Cota lendo…</span>';
    if (c.estado === 'lida') return '<span class="chip chip-cota ok">Lida pela Cota' + (c.segundos ? ' · ' + String(c.segundos).replace('.', ',') + ' s' : '') + '</span>';
    return '<span class="chip chip-pend" title="' + A.esc(c.motivo || '') + '">Cota indisponível</span>';
  }
  function quadro(p) {
    var c = p.cota, esc = A.esc;
    if (!c) return '';
    if (c.estado === 'offline' || c.estado === 'erro')
      return '<div class="cota-quadro off"><img src="assets/img/cota.webp" alt=""><div><strong>A Cota não leu esta proposta.</strong> ' + esc(c.motivo || '') + ' Os campos abaixo vieram da leitura por regras.' +
        (window.PR_DEMO ? '' : ' <button class="link" type="button" data-act="cota-reler" data-id="' + esc(p.id) + '">Tentar de novo</button>') + '</div></div>';
    if (c.estado !== 'lida') return '';
    var h = '<div class="cota-quadro"><img src="assets/img/cota.webp" alt=""><div><strong>A Cota leu o e-mail' + (c.demo ? ' (leitura gravada da demonstração)' : '') + '.</strong> ';
    h += c.faltam.length ? 'Não está escrito no e-mail: ' + esc(c.faltam.join(', ')) + '. Nada foi presumido; peça ao fornecedor.' : 'Encontrou preço, frete e prazo, cada um com o trecho de origem.';
    if (c.mudancas.length) {
      h += '<ul class="cota-mudancas">' + c.mudancas.map(function (m) {
        return '<li><b>' + esc(m.rotulo) + ':</b> ' + (m.antes ? '<s>' + esc(m.antes) + '</s> → ' : '') + (m.depois ? '<b>' + esc(m.depois) + '</b>' : '<i>não informado no e-mail</i>') +
          (m.evidencia ? ' <span class="muted">“' + esc(m.evidencia) + '”</span>' : '') +
          (m.antes ? ' <button class="link" type="button" data-act="cota-desfazer" data-id="' + esc(p.id) + '" data-campo="' + esc(m.campo) + '">usar a leitura por regras</button>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    return h + '</div></div>';
  }

  window.PRAgente = { agendar: agendar, selo: selo, quadro: quadro, log: log, fila: function () { return fila.length + (ocupada ? 1 : 0); }, offline: function () { return offline; } };
})();
