/* ProcureRisk — análises no banco (tabela analises, cotacao/analises_banco.py).
   O navegador continua sendo a gaveta de trabalho: rápido e funciona sem servidor. Quando a plataforma
   está aberta pelo servidor local, com login e banco, cada análise salva também vai para o banco, e as
   análises que a outra pessoa salvou chegam aqui. Sem servidor ou sem banco, nada muda.
   Simulados e Reais nunca se misturam: cada modo lê e grava só a sua parte.
   Encaixa no salvar que já existe (como o Chronos em tempo.js): quem chama não muda. */
(function (global) {
  'use strict';

  var DB = global.PRDados;
  if (!DB || DB.__sincronia) return;

  var CHAVE_VERSOES = 'procurerisk.analises.banco.v1';   // { modo: { id: { versao, atualizadaEm } } }
  var ESPERA_MS = 1200, A_CADA_MS = 60000;
  var pendentes = {}, enviando = {};
  var situacao = { ligado: null };

  /* ---------- versão que cada análise tem no banco (guardada à parte, fora da análise) ---------- */
  function lerJSON(chave, padrao) { try { var v = localStorage.getItem(chave); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } }
  function gravarJSON(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { /* sem espaço: tenta de novo depois */ } }
  function versaoDe(modo, id) { var v = lerJSON(CHAVE_VERSOES, {}); return (v[modo] || {})[id] || null; }
  function guardarVersao(modo, id, dados) {
    var v = lerJSON(CHAVE_VERSOES, {});
    v[modo] = v[modo] || {};
    if (dados) v[modo][id] = { versao: dados.versao, atualizadaEm: dados.atualizadaEm }; else delete v[modo][id];
    gravarJSON(CHAVE_VERSOES, v);
  }

  /* ---------- situação: null = ainda não sabe; true = no banco; false = só neste navegador ---------- */
  function ligar(ok) { situacao.ligado = ok; }
  function avisar(texto) { if (global.PRApp && global.PRApp.toast) global.PRApp.toast(texto); }
  function redesenhar() {
    var foco = document.activeElement, tag = foco && foco.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;   // não atrapalha quem está digitando
    if (global.PRApp && global.PRApp.rerender) global.PRApp.rerender();
  }

  /* A análise que veio do banco, sem perder o que só existe aqui: o texto das propostas do Gmail
     (o banco não guarda) e o texto sem os pontos que esconderam CPF, telefone e e-mail. */
  function mesclar(local, remota) {
    var doc = JSON.parse(JSON.stringify(remota.documento || {}));
    var textos = {};
    ((local && local.propostas) || []).forEach(function (p) { if (p && p.id && p.texto) textos[p.id] = p.texto; });
    if (Array.isArray(doc.propostas)) {
      doc.propostas = doc.propostas.map(function (p) {
        var meu = p && textos[p.id];
        if (!meu) return p;
        if (p.textoSoNoNavegador || (typeof p.texto === 'string' && p.texto.length === meu.length)) return Object.assign({}, p, { texto: meu });
        return p;
      });
    }
    return doc;
  }

  /* ---------- enviar: cada análise salva vai para o banco (espera parar de digitar) ---------- */
  function agendar(id, modo, chave) {
    clearTimeout(pendentes[id]);
    pendentes[id] = setTimeout(function () { delete pendentes[id]; enviar(id, modo, chave); }, ESPERA_MS);
  }
  function enviar(id, modo, chave) {
    if (situacao.ligado === false) return;
    if (enviando[id]) return agendar(id, modo, chave);   // espera a gravação anterior, que traz a versão nova
    var a = lerJSON(chave, {})[id];
    if (!a) return;
    var v = versaoDe(modo, id), corpo = { modo: modo, documento: a };
    if (v) corpo.versao = v.versao;
    enviando[id] = true;
    fetch('api/analises', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { st: r.status, d: d }; }); })
      .then(function (x) {
        if (x.st === 200 && x.d.analise) { guardarVersao(modo, id, x.d.analise); ligar(true); return; }
        if (x.st === 409 && x.d.atual && x.d.atual.documento) {
          var mapa = lerJSON(chave, {});
          mapa[id] = mesclar(mapa[id], x.d.atual);
          gravarJSON(chave, mapa);
          guardarVersao(modo, id, x.d.atual);
          avisar('Esta análise mudou no outro computador ao mesmo tempo. A tela mostra a versão mais nova: refaça a sua última mudança, se precisar.');
          redesenhar();
          return;
        }
        if (x.st === 409) { guardarVersao(modo, id, null); return; }   // apagada no banco: a próxima gravação cria de novo
        if (x.st === 400) { avisar('O banco recusou esta análise: ' + (x.d.erro || 'formato inválido') + ' Ela continua salva neste navegador.'); return; }
        ligar(false);
      })
      .catch(function () { ligar(false); })
      .then(function () { enviando[id] = false; });
  }

  /* ---------- baixar: o que a outra pessoa salvou chega aqui ---------- */
  function baixar() {
    var modo = DB.modo(), chave = DB.chaveAnalises();
    return fetch('api/analises?modo=' + encodeURIComponent(modo), { cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { st: r.status, d: d }; }); })
      .then(function (x) {
        if (x.st !== 200 || !Array.isArray(x.d.analises)) { ligar(false); return false; }
        ligar(true);
        if (modo !== DB.modo()) return false;   // trocou de modo enquanto baixava
        var mapa = lerJSON(chave, {}), mudou = false, noBanco = {};
        x.d.analises.forEach(function (rem) {
          noBanco[rem.id] = true;
          if (pendentes[rem.id] || enviando[rem.id]) return;   // tem mudança daqui a caminho
          var v = versaoDe(modo, rem.id);
          if (mapa[rem.id] && v && rem.versao <= v.versao) return;   // já está igual
          mapa[rem.id] = mesclar(mapa[rem.id], rem);
          guardarVersao(modo, rem.id, rem);
          mudou = true;
        });
        // Estava no banco e sumiu (apagada lá, ou outro banco no .env): fica aqui e volta ao banco na próxima gravação.
        Object.keys(lerJSON(CHAVE_VERSOES, {})[modo] || {}).forEach(function (id) { if (!noBanco[id]) guardarVersao(modo, id, null); });
        if (mudou) { gravarJSON(chave, mapa); redesenhar(); }
        return mudou;
      })
      .catch(function () { ligar(false); return false; });
  }

  /* ---------- encaixe no salvar, no apagar e na troca de modo ---------- */
  var salvarAntes = DB.salvarAnalise, excluirAntes = DB.excluirAnalise, definirModoAntes = DB.definirModo;
  DB.salvarAnalise = function (a) {
    var r = salvarAntes.apply(this, arguments);
    try { if (a && a.id) agendar(a.id, DB.modo(), DB.chaveAnalises()); } catch (e) { /* o banco nunca impede salvar */ }
    return r;
  };
  DB.excluirAnalise = function (id) {
    var modo = DB.modo(), r = excluirAntes.apply(this, arguments);
    clearTimeout(pendentes[id]); delete pendentes[id];
    if (situacao.ligado !== false && versaoDe(modo, id)) {
      fetch('api/analises/excluir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ modo: modo, id: id }) })
        .then(function (resp) { if (resp.ok) guardarVersao(modo, id, null); })
        .catch(function () { /* fica para a próxima */ });
    }
    return r;
  };
  DB.definirModo = function () {
    var r = definirModoAntes.apply(this, arguments);
    setTimeout(baixar, 0);
    return r;
  };
  DB.sincronizarAgora = baixar;
  DB.situacaoBanco = function () { return { ligado: situacao.ligado }; };
  DB.__sincronia = true;

  /* Pela página aberta direto do arquivo (file://) ou na demonstração online, não há servidor. */
  if (!/^https?:$/.test(location.protocol)) { ligar(false); return; }
  setTimeout(baixar, 800);
  setInterval(function () { if (document.visibilityState === 'visible') baixar(); }, A_CADA_MS);
  global.addEventListener('focus', function () { baixar(); });
})(window);
