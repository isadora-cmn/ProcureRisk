/* ProcureRisk — análises no banco (tabela analises, cotacao/analises_banco.py).
   O navegador continua sendo a gaveta de trabalho: rápido e funciona sem servidor. Quando a plataforma
   está aberta pelo servidor local, com login e banco, cada análise salva também vai para o banco, e as
   análises que a outra pessoa salvou chegam aqui. Sem servidor ou sem banco, nada muda.
   Simulados e Reais nunca se misturam: cada modo lê e grava só a sua parte.
   Nada se perde sem aviso: o que ainda não chegou ao banco fica marcado, é reenviado quando o banco
   voltar e nunca é trocado pela versão de lá sem avisar. Apagada numa ponta, some na outra e não volta.
   Encaixa no salvar que já existe (como o Chronos em tempo.js): quem chama não muda. */
(function (global) {
  'use strict';

  var DB = global.PRDados;
  if (!DB || DB.__sincronia) return;

  var CHAVE_VERSOES = 'procurerisk.analises.banco.v1';     // { modo: { id: { versao, atualizadaEm } } }
  var CHAVE_A_ENVIAR = 'procurerisk.analises.enviar.v1';   // { modo: { id: atualizadaEm da mudança } }
  var CHAVE_A_APAGAR = 'procurerisk.analises.apagar.v1';   // { modo: { id: true } }
  var ESPERA_MS = 1200, A_CADA_MS = 60000;
  var pendentes = {}, enviando = {};
  var situacao = { ligado: null };

  /* ---------- listas guardadas à parte, fora da análise ---------- */
  function lerJSON(chave, padrao) { try { var v = localStorage.getItem(chave); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } }
  function gravarJSON(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { /* sem espaço: tenta de novo depois */ } }
  function lerMarca(chave, modo, id) { return (lerJSON(chave, {})[modo] || {})[id] || null; }
  function guardarMarca(chave, modo, id, valor) {
    var v = lerJSON(chave, {});
    v[modo] = v[modo] || {};
    if (valor) v[modo][id] = valor; else delete v[modo][id];
    gravarJSON(chave, v);
  }
  function idsMarcados(chave, modo) { return Object.keys(lerJSON(chave, {})[modo] || {}); }
  function versaoDe(modo, id) { return lerMarca(CHAVE_VERSOES, modo, id); }
  function guardarVersao(modo, id, d) { guardarMarca(CHAVE_VERSOES, modo, id, d ? { versao: d.versao, atualizadaEm: d.atualizadaEm } : null); }

  /* ---------- situação: null = ainda não sabe; true = no banco; false = só neste navegador ---------- */
  function ligar(ok) { situacao.ligado = ok; }
  function avisar(texto) { if (global.PRApp && global.PRApp.toast) global.PRApp.toast(texto); }
  function redesenhar() {
    var foco = document.activeElement, tag = foco && foco.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;   // não atrapalha quem está digitando
    if (global.PRApp && global.PRApp.rerender) global.PRApp.rerender();
  }
  function tirarDaqui(chave, modo, id) {
    var mapa = lerJSON(chave, {});
    delete mapa[id];
    gravarJSON(chave, mapa);
    guardarVersao(modo, id, null);
    guardarMarca(CHAVE_A_ENVIAR, modo, id, null);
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

  function pedir(url, corpo) {
    var op = corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : { cache: 'no-store' };
    return fetch(url, op).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { st: r.status, d: d }; }); });
  }

  /* ---------- enviar: cada análise salva vai para o banco (espera parar de digitar) ---------- */
  function agendar(id, modo, chave) {
    clearTimeout(pendentes[id]);
    pendentes[id] = setTimeout(function () { delete pendentes[id]; enviar(id, modo, chave); }, ESPERA_MS);
  }
  function enviar(id, modo, chave) {
    if (situacao.ligado === false) return;   // fica marcada e vai quando o banco voltar
    if (enviando[id]) return agendar(id, modo, chave);   // espera a gravação anterior, que traz a versão nova
    var a = lerJSON(chave, {})[id];
    if (!a) { guardarMarca(CHAVE_A_ENVIAR, modo, id, null); return; }
    var v = versaoDe(modo, id), corpo = { modo: modo, documento: a }, mudanca = a.atualizadaEm || '';
    if (v) corpo.versao = v.versao;
    enviando[id] = true;
    pedir('api/analises', corpo)
      .then(function (x) {
        if (x.st === 200 && x.d.analise) {
          guardarVersao(modo, id, x.d.analise);
          if (lerMarca(CHAVE_A_ENVIAR, modo, id) === mudanca) guardarMarca(CHAVE_A_ENVIAR, modo, id, null);   // se mudou de novo, vai na próxima
          ligar(true);
          if (!lerJSON(chave, {})[id]) { guardarMarca(CHAVE_A_APAGAR, modo, id, true); apagarNoBanco(modo, id); }   // apagada enquanto ia
          return;
        }
        if (x.st === 409 && x.d.atual && x.d.atual.apagada) {
          tirarDaqui(chave, modo, id);
          avisar('Esta análise foi apagada no outro computador. Ela saiu daqui também.');
          redesenhar();
          return;
        }
        if (x.st === 409 && x.d.atual && x.d.atual.documento) {
          var mapa = lerJSON(chave, {});
          mapa[id] = mesclar(mapa[id], x.d.atual);
          gravarJSON(chave, mapa);
          guardarVersao(modo, id, x.d.atual);
          guardarMarca(CHAVE_A_ENVIAR, modo, id, null);
          avisar('Esta análise mudou no outro computador ao mesmo tempo. A tela mostra a versão mais nova: refaça a sua última mudança, se precisar.');
          redesenhar();
          return;
        }
        if (x.st === 400) {
          guardarMarca(CHAVE_A_ENVIAR, modo, id, null);
          avisar('O banco recusou esta análise: ' + (x.d.erro || 'formato inválido') + ' Ela continua salva neste navegador.');
          return;
        }
        ligar(false);
      })
      .catch(function () { ligar(false); })
      .then(function () { enviando[id] = false; });
  }

  function apagarNoBanco(modo, id) {
    pedir('api/analises/excluir', { modo: modo, id: id })
      .then(function (x) {
        if (x.st === 200) { guardarMarca(CHAVE_A_APAGAR, modo, id, null); guardarVersao(modo, id, null); } else ligar(false);
      })
      .catch(function () { ligar(false); });
  }

  /* O que ficou marcado enquanto o banco estava fora vai agora. */
  function mandarOQueFicou(modo, chave) {
    idsMarcados(CHAVE_A_APAGAR, modo).forEach(function (id) { apagarNoBanco(modo, id); });
    idsMarcados(CHAVE_A_ENVIAR, modo).forEach(function (id) { if (!pendentes[id] && !enviando[id]) enviar(id, modo, chave); });
  }

  /* ---------- baixar: o que a outra pessoa salvou ou apagou chega aqui ---------- */
  function baixar() {
    var modo = DB.modo(), chave = DB.chaveAnalises();
    return pedir('api/analises?modo=' + encodeURIComponent(modo))
      .then(function (x) {
        if (x.st !== 200 || !Array.isArray(x.d.analises)) { ligar(false); return false; }
        ligar(true);
        if (modo !== DB.modo()) return false;   // trocou de modo enquanto baixava
        var mapa = lerJSON(chave, {}), mudou = false, apagadasAqui = 0, noBanco = {};
        var aEnviar = lerJSON(CHAVE_A_ENVIAR, {})[modo] || {}, aApagar = lerJSON(CHAVE_A_APAGAR, {})[modo] || {};
        x.d.analises.forEach(function (rem) {
          noBanco[rem.id] = true;
          if (pendentes[rem.id] || enviando[rem.id] || aEnviar[rem.id] || aApagar[rem.id]) return;   // a mudança daqui manda
          var v = versaoDe(modo, rem.id);
          if (mapa[rem.id] && v && rem.versao <= v.versao) return;   // já está igual
          mapa[rem.id] = mesclar(mapa[rem.id], rem);
          guardarVersao(modo, rem.id, rem);
          mudou = true;
        });
        (x.d.apagadas || []).forEach(function (id) {
          if (aEnviar[id] || pendentes[id] || enviando[id]) return;   // ao enviar, o banco avisa que foi apagada
          if (mapa[id]) { delete mapa[id]; apagadasAqui++; mudou = true; }
          guardarVersao(modo, id, null);
          guardarMarca(CHAVE_A_APAGAR, modo, id, null);
        });
        // Estava no banco e sumiu sem marca (outro banco no .env): fica aqui e volta ao banco na próxima gravação.
        idsMarcados(CHAVE_VERSOES, modo).forEach(function (id) { if (!noBanco[id]) guardarVersao(modo, id, null); });
        if (mudou) { gravarJSON(chave, mapa); redesenhar(); }
        if (apagadasAqui) avisar(apagadasAqui === 1 ? '1 análise foi apagada no outro computador e saiu daqui também.' : apagadasAqui + ' análises foram apagadas no outro computador e saíram daqui também.');
        mandarOQueFicou(modo, chave);
        return mudou;
      })
      .catch(function () { ligar(false); return false; });
  }

  /* ---------- encaixe no salvar, no apagar e na troca de modo ---------- */
  var salvarAntes = DB.salvarAnalise, excluirAntes = DB.excluirAnalise, definirModoAntes = DB.definirModo;
  DB.salvarAnalise = function (a) {
    var r = salvarAntes.apply(this, arguments);
    try {
      var salva = r || a;
      if (salva && salva.id) {
        guardarMarca(CHAVE_A_ENVIAR, DB.modo(), salva.id, salva.atualizadaEm || new Date().toISOString());
        agendar(salva.id, DB.modo(), DB.chaveAnalises());
      }
    } catch (e) { /* o banco nunca impede salvar */ }
    return r;
  };
  DB.excluirAnalise = function (id) {
    var modo = DB.modo(), r = excluirAntes.apply(this, arguments);
    try {
      clearTimeout(pendentes[id]); delete pendentes[id];
      guardarMarca(CHAVE_A_ENVIAR, modo, id, null);
      if (versaoDe(modo, id)) {   // só o que já estava no banco precisa ser apagado lá
        guardarMarca(CHAVE_A_APAGAR, modo, id, true);
        if (situacao.ligado !== false) apagarNoBanco(modo, id);
      }
    } catch (e) { /* o banco nunca impede apagar */ }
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
