/* ProcureRisk — modo demonstração.
   Fora deste computador (por exemplo, no Vercel) não há servidor Python: sem login, sem Gmail e sem a IA local.
   Nesse caso a plataforma abre como "Visitante", com os exemplos e o motor de regras funcionando, e a Cota
   mostra leituras que ela mesma fez dos e-mails de exemplo (gravadas em assets/demo/cota-leituras.json). */
(function () {
  'use strict';
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var forcado = /[?&]demo=1\b/.test(location.search);
  window.PR_DEMO = !local || forcado;
  if (!window.PR_DEMO) return;
  document.documentElement.classList.add('modo-demo');

  /* Sem servidor, as rotas /api/ não existem: responde na hora, sem esperar a rede. */
  var original = window.fetch ? window.fetch.bind(window) : null;
  function resposta(dados, status) {
    return Promise.resolve(new Response(JSON.stringify(dados), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
  }
  window.fetch = function (url, op) {
    var u = typeof url === 'string' ? url : (url && url.url) || '';
    var host = (u.match(/^https?:\/\/([^/]+)/) || [])[1];
    if (host && host !== location.host) return original(url, op);   // APIs públicas (ex.: BrasilAPI) seguem normais
    var caminho = u.replace(/^https?:\/\/[^/]+/, '');
    if (caminho.charAt(0) !== '/') caminho = '/' + caminho;   // a plataforma também chama 'api/...' (relativo)
    if (caminho.indexOf('/api/') !== 0) return original(url, op);
    var q = {};
    (caminho.split('?')[1] || '').split('&').forEach(function (par) { var kv = par.split('='); if (kv[0]) q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); });
    if (caminho.indexOf('/api/status') === 0) return resposta({ ok: true, demo: true });
    if (caminho.indexOf('/api/auth/eu') === 0) return resposta({ usuario: { login: 'visitante', nome: 'Visitante', papel: 'demo', papel_nome: 'Demonstração', ativo: true }, primeiro_acesso: false, demo: true });
    if (caminho.indexOf('/api/gmail/status') === 0) return resposta({ conectado: false, demo: true, erro: 'Na demonstração online o Gmail fica desligado.' });
    if (caminho.indexOf('/api/gmail/') === 0) return resposta({ conectado: false, demo: true, erro: 'Na demonstração online o Gmail fica desligado. No computador, a plataforma lê a sua caixa de entrada.' });
    if (caminho.indexOf('/api/ia/status') === 0) return resposta({ disponivel: false, demo: true, motivo: 'Na demonstração online a Cota não pensa ao vivo: ela roda na placa de vídeo do computador.' });
    if (caminho.indexOf('/api/ia/ler') === 0) return demoLer(op);
    /* Dados públicos do banco: cópia em assets/demo/banco (python -m cotacao.demo_banco). */
    if (caminho.indexOf('/api/precos') === 0 || caminho.indexOf('/api/catalogo') === 0) {
      var cod = /^\d{1,10}$/.test(q.codigo || '') ? q.codigo : '';
      var tipo = caminho.indexOf('/api/precos') === 0 ? 'precos' : 'catalogo';
      return copia(tipo + '-' + cod + '.json').then(function (d) {
        if (d) return resposta(d);
        if (tipo === 'catalogo') return resposta({ resultado: [] });
        return copia('indice.json').then(function (ind) {
          var lista = ((ind && ind.precos) || []).map(function (x) { return x.catmat; }).join(' e ');
          return resposta({ resultado: [], totalRegistros: 0, origem: 'banco',
            fonte: 'Na demonstração online há só os preços que o robô coletou' + (lista ? ' (códigos ' + lista + ')' : '') + '. No computador, a plataforma consulta qualquer código' });
        });
      });
    }
    if (caminho.indexOf('/api/fornecedores') === 0)
      return copia('fornecedores.json').then(function (d) { return d ? resposta(d) : resposta({ erro: 'Fornecedores indisponíveis na demonstração.', semBanco: true }, 503); });
    if (caminho.indexOf('/api/emails') === 0) {
      var m = q.modo === 'reais' ? 'reais' : 'simulados';
      var c = String(q.codigo || '').trim().toUpperCase();
      var arq = m === 'reais' ? 'emails-reais.json' : (/^[A-Z0-9_-]{1,60}$/.test(c) ? 'emails-simulados-' + c + '.json' : 'emails-simulados.json');
      return copia(arq).then(function (d) { return d || copia('emails-simulados.json'); })
        .then(function (d) { return d ? resposta(d) : resposta({ erro: 'E-mails indisponíveis na demonstração.' }, 503); });
    }
    return resposta({ erro: 'Indisponível na demonstração online.', demo: true }, 503);
  };

  var copias = {};
  function copia(nome) {
    if (!copias[nome]) copias[nome] = original('assets/demo/banco/' + nome, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return copias[nome];
  }

  /* Faixa no topo da plataforma lembrando que é a demonstração. */
  document.addEventListener('DOMContentLoaded', function () {
    if (!document.getElementById('view')) return;
    var f = document.createElement('div');
    f.className = 'faixa-demo'; f.setAttribute('role', 'note');
    f.innerHTML = '<b>Demonstração online.</b> Abra um exemplo no Início. Simulados e Reais nunca se misturam; os reais vêm de uma cópia pública do banco. O que você fizer fica só neste navegador; login, Gmail e a IA ao vivo rodam no computador da empresa.';
    document.body.insertBefore(f, document.body.firstChild);
  });

  /* Leituras gravadas da Cota para os e-mails de exemplo (mesmo texto → mesma leitura). */
  var leituras = null;
  function carregar() {
    if (!leituras) leituras = original('assets/demo/cota-leituras.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    return leituras;
  }
  function chave(t) {  // FNV-1a de 32 bits sobre o texto normalizado: igual ao usado para gravar
    var s = String(t || '').replace(/\r\n/g, '\n').trim(), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  window.PR_DEMO_CHAVE = chave;
  function demoLer(op) {
    var corpo = {};
    try { corpo = JSON.parse((op && op.body) || '{}'); } catch (e) { corpo = {}; }
    return carregar().then(function (mapa) {
      var l = mapa[chave(corpo.texto)];
      if (!l) return resposta({ ok: false, demo: true, erro: 'Na demonstração online a Cota só tem as leituras dos e-mails de exemplo. No computador ela lê qualquer proposta.' });
      return new Promise(function (ok) { setTimeout(function () { ok(); }, 900 + Math.random() * 900); })  // simula o tempo de leitura
        .then(function () { return resposta(Object.assign({ ok: true, demo: true }, l)); });
    });
  }
})();
