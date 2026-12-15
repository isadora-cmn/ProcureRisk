/* ProcureRisk — fundação temporal (specs/003-fundacao-temporal-chronos).
   Registro de eventos só de acréscimo, reconstrução de estados e comparação de momentos.

   Regras (constituição e spec §4.3/§4.7):
   - Nunca inventa estado anterior. O que não foi registrado é reconstruído apenas a partir de fontes reais
     (data do e-mail, texto do documento recebido, registro salvo) e fica marcado como "reconstruído".
   - Sem informação do futuro: o estado num momento t usa só eventos com data de conhecimento <= t.
     Quando a hora exata não é conhecida, o evento fica no último momento em que com certeza já era
     conhecido (dataIncerta), nunca antes.
   - Datas separadas: dataEfetiva (quando o fato aconteceu, ex.: e-mail recebido) e dataConhecimento
     (quando o sistema ficou sabendo).
   - Contas de dinheiro em centavos inteiros (BigInt), como em regras.js. A IA não calcula nada aqui.
   - Tudo fica neste navegador (localStorage). Nada é enviado. */
(function (global) {
  'use strict';

  var DB = global.PRDados, R = global.PRRegras, X = global.PRExtrator;
  var CHAVE = 'procurerisk.eventos.v1';
  var CAMPOS = ['fornecedor', 'preco', 'frete', 'prazo', 'quantidade', 'cnpj', 'pagamento'];
  var REVISAO = ['itemConfere', 'quantidadeConfere', 'requisitos', 'confirmada', 'excluida'];
  var CAMPOS_REQ = ['codigo', 'item', 'quantidade', 'prazoMaximo', 'catmat', 'requisitos'];
  var DINHEIRO = { preco: 1, frete: 1 };

  /* Rótulo, categoria (cor na linha do tempo) e se é um marco relevante. */
  var TIPOS = {
    requisicao_criada: ['Requisição aberta', 'requisicao', true],
    requisicao_alterada: ['Requisição alterada', 'requisicao', false],
    proposta_recebida: ['Proposta recebida', 'proposta', true],
    proposta_removida: ['Proposta removida', 'proposta', true],
    campo_preenchido: ['Campo preenchido', 'campo', false],
    preco_alterado: ['Preço alterado', 'preco', true],
    campo_alterado: ['Campo alterado', 'campo', false],
    proposta_revisada: ['Revisão do comprador', 'revisao', false],
    proposta_excluida: ['Proposta excluída', 'risco', true],
    proposta_reincluida: ['Proposta reincluída', 'proposta', true],
    risco_informado: ['Premissa de risco informada', 'risco', true],
    risco_alterado: ['Premissa de risco alterada', 'risco', true],
    decisao_registrada: ['Decisão registrada', 'decisao', true],
    estado_conhecido: ['Estado registrado', 'requisicao', false]
  };
  var NOME_CAMPO = { fornecedor: 'fornecedor', preco: 'preço unitário', frete: 'frete', prazo: 'prazo', quantidade: 'quantidade', cnpj: 'CNPJ', pagamento: 'pagamento',
    itemConfere: 'item confere', quantidadeConfere: 'quantidade confere', requisitos: 'requisitos', confirmada: 'confirmação', excluida: 'exclusão',
    codigo: 'código', item: 'item', prazoMaximo: 'prazo máximo', catmat: 'CATMAT', status: 'situação', revisao: 'revisão' };

  /* ---------- utilidades puras ---------- */
  function clonar(v) { return v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)); }
  function canon(v) {
    if (v === undefined || v === null || v === '') return null;
    if (Array.isArray(v)) return v.map(canon);
    if (typeof v === 'object') { var o = {}; Object.keys(v).sort().forEach(function (k) { o[k] = canon(v[k]); }); return o; }
    return v;
  }
  function igual(a, b) { return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }
  function vazio(v) { return v === undefined || v === null || v === '' || (typeof v === 'object' && !Object.keys(v).length); }
  function escolher(o, campos) { var r = {}; o = o || {}; campos.forEach(function (k) { r[k] = clonar(o[k] === undefined ? null : o[k]); }); return r; }
  function isoOuNulo(d) { if (!d) return null; var t = new Date(d); return isNaN(t) ? null : t.toISOString(); }
  function maior(a, b) { if (!a) return b; if (!b) return a; return a > b ? a : b; }

  function estadoProposta(p) {
    var e = escolher(p, ['id', 'arquivo'].concat(CAMPOS, REVISAO));
    e.confirmada = !!p.confirmada; e.excluida = !!p.excluida;
    e.requisitos = clonar(p.requisitos) || {};
    return e;
  }
  function estadoAnalise(a) {
    return { id: a.id, criadaEm: a.criadaEm, requisicao: escolher(a.requisicao, CAMPOS_REQ),
      propostas: (a.propostas || []).map(estadoProposta), riscos: clonar(a.riscos) || {}, status: a.status || null };
  }
  function fonteDe(p) {
    if (!p) return { tipo: 'registro' };
    if (p.origemEmail) return { tipo: 'email', arquivo: p.arquivo || null, emailId: p.origemEmail.id || null, assunto: p.origemEmail.assunto || '' };
    if (p.arquivo === 'entrada manual') return { tipo: 'manual' };
    return { tipo: 'arquivo', arquivo: p.arquivo || null };
  }
  /* Data em que a proposta chegou: a do e-mail ou, nos exemplos fictícios, a data marcada no exemplo (recebidaEm). */
  function dataRecebimento(p) { return !p ? null : p.origemEmail ? isoOuNulo(p.origemEmail.data) : isoOuNulo(p.recebidaEm); }

  /* ---------- diferença entre dois estados salvos -> eventos (função pura) ---------- */
  function diferencas(antes, depois, quando, ctx) {
    ctx = ctx || {};
    var evs = [];
    var base = { analiseId: depois.id, dataConhecimento: quando, dataEfetiva: null, dataIncerta: !!ctx.dataIncerta,
      autor: ctx.autor || 'usuário local', versaoRegras: R ? R.VERSAO_REGRAS : null, origem: ctx.origem || 'registrado' };
    function ev(o) { evs.push(Object.assign({}, base, o)); }
    var reqAntes;
    if (!antes) {
      ev({ tipo: 'requisicao_criada', alvo: 'requisicao', depois: escolher(depois.requisicao, CAMPOS_REQ),
        dataEfetiva: isoOuNulo(depois.criadaEm), dataConhecimento: isoOuNulo(depois.criadaEm) || quando, dataIncerta: false,
        fonte: { tipo: 'registro' } });
      antes = { requisicao: depois.requisicao, propostas: [], riscos: {}, status: null };
    }
    reqAntes = antes.requisicao || {};
    CAMPOS_REQ.forEach(function (c) {
      var x = (depois.requisicao || {})[c], y = reqAntes[c];
      if (!igual(x, y)) ev({ tipo: 'requisicao_alterada', alvo: 'requisicao', campo: c, antes: clonar(y), depois: clonar(x), fonte: { tipo: 'revisao' } });
    });

    var mapaAntes = {};
    (antes.propostas || []).forEach(function (q) { mapaAntes[q.id] = q; });
    var nomes = {};
    (depois.propostas || []).forEach(function (p) {
      nomes[p.id] = p.fornecedor;
      var q = mapaAntes[p.id];
      if (!q) {
        var rec = dataRecebimento(p);
        /* Só na demonstração e nos exemplos fictícios a data de chegada também é a data de conhecimento
           (a história é simulada). Com dados reais, a plataforma ficou sabendo quando salvou. */
        var o = { tipo: 'proposta_recebida', alvo: 'proposta', propostaId: p.id, fornecedor: p.fornecedor || null,
          depois: estadoProposta(p), dataEfetiva: rec, fonte: fonteDe(p), evidencia: clonar(p.evidencias) };
        if (rec && base.origem === 'demonstracao' && rec <= quando) o.dataConhecimento = rec;
        ev(o);
        return;
      }
      CAMPOS.forEach(function (c) {
        if (igual(q[c], p[c])) return;
        var tipo = vazio(q[c]) ? 'campo_preenchido' : (c === 'preco' ? 'preco_alterado' : 'campo_alterado');
        var doDocumento = p.origem && p.origem[c] && p.origem[c] !== 'manual';
        ev({ tipo: tipo, alvo: 'proposta', propostaId: p.id, fornecedor: p.fornecedor || null, campo: c,
          antes: clonar(q[c]), depois: clonar(p[c]), fonte: doDocumento ? fonteDe(p) : { tipo: 'revisao' },
          evidencia: p.evidencias && p.evidencias[c] ? String(p.evidencias[c]) : null });
      });
      /* Uma revisão do comprador (item, quantidade, requisitos, confirmação) salva junto vira um único evento. */
      var revA = {}, revD = {}, nRev = 0;
      REVISAO.forEach(function (c) {
        var a1 = c === 'confirmada' || c === 'excluida' ? !!q[c] : q[c], d1 = c === 'confirmada' || c === 'excluida' ? !!p[c] : p[c];
        if (c === 'requisitos') { a1 = q[c] || {}; d1 = p[c] || {}; }
        if (igual(a1, d1)) return;
        if (c === 'excluida') {
          ev({ tipo: d1 ? 'proposta_excluida' : 'proposta_reincluida', alvo: 'proposta', propostaId: p.id, fornecedor: p.fornecedor || null, campo: c,
            antes: a1, depois: d1, fonte: { tipo: 'revisao' }, nota: d1 && p.motivoExclusao ? String(p.motivoExclusao) : null });
          return;
        }
        revA[c] = clonar(a1); revD[c] = clonar(d1); nRev++;
      });
      if (nRev) ev({ tipo: 'proposta_revisada', alvo: 'proposta', propostaId: p.id, fornecedor: p.fornecedor || null, campo: 'revisao',
        antes: revA, depois: revD, fonte: { tipo: 'revisao' } });
    });
    (antes.propostas || []).forEach(function (q) {
      if (!(depois.propostas || []).some(function (p) { return p.id === q.id; }))
        ev({ tipo: 'proposta_removida', alvo: 'proposta', propostaId: q.id, fornecedor: q.fornecedor || null, antes: estadoProposta(q), depois: null, fonte: { tipo: 'revisao' } });
    });

    var ra = antes.riscos || {}, rd = depois.riscos || {};
    Object.keys(Object.assign({}, ra, rd)).forEach(function (k) {
      if (igual(ra[k], rd[k])) return;
      ev({ tipo: vazio(ra[k]) ? 'risco_informado' : 'risco_alterado', alvo: 'risco', propostaId: k, fornecedor: nomes[k] || null,
        antes: clonar(ra[k]), depois: clonar(rd[k]), fonte: { tipo: 'revisao' },
        evidencia: rd[k] && rd[k].fonte ? 'Fonte da premissa: ' + rd[k].fonte + (rd[k].natureza ? ' (' + rd[k].natureza + ')' : '') : null });
    });
    if ((depois.status || null) !== (antes.status || null) && depois.status === 'concluida')
      ev({ tipo: 'decisao_registrada', alvo: 'analise', campo: 'status', antes: clonar(antes.status), depois: 'concluida', fonte: { tipo: 'revisao' } });
    return evs;
  }

  /* ---------- registro (localStorage, só acréscimo) ---------- */
  /* Registro ilegível devolve null: ninguém sobrescreve o que não conseguiu ler. */
  function lerLogBruto() { try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { return null; } }
  function lerLog() { return lerLogBruto() || {}; }
  function gravarLog(l) { try { localStorage.setItem(CHAVE, JSON.stringify(l)); return true; } catch (e) { return false; } }
  function registrados(id) { return (lerLog()[id] || []).slice(); }

  function registrarMudanca(antes, depois) {
    if (!depois || !depois.id) return [];
    var log = lerLogBruto();
    if (!log) return [];
    var lista = log[depois.id] || [];
    var novos = [];
    var ea = antes ? estadoAnalise(antes) : null;
    if (antes && !lista.length) {
      /* Primeiro registro de uma análise antiga: guarda o estado anterior tal como estava salvo,
         com a data em que foi salvo (atualizadaEm). Não é inventado: é o próprio registro. */
      novos.push({ tipo: 'estado_conhecido', alvo: 'analise', analiseId: depois.id, estado: ea,
        dataConhecimento: isoOuNulo(antes.atualizadaEm) || isoOuNulo(antes.criadaEm), dataEfetiva: null, dataIncerta: false,
        autor: 'registro salvo', versaoRegras: R ? R.VERSAO_REGRAS : null, origem: 'registrado', fonte: { tipo: 'registro' } });
    }
    var quando = isoOuNulo(depois.atualizadaEm) || new Date().toISOString();
    var autor = global.PRApp && global.PRApp.usuario && global.PRApp.usuario.nome ? String(global.PRApp.usuario.nome) : 'usuário local';
    novos = novos.concat(diferencas(antes, depois, quando, { autor: autor, origem: depois.exemplo || depois.simulada ? 'demonstracao' : 'registrado' }));  // objetos completos: e-mail, evidências e origem dos campos
    if (!novos.length) return [];
    var seq = lista.length ? lista[lista.length - 1].seq + 1 : 1;
    novos.forEach(function (e) { e.seq = seq; e.id = depois.id + '#' + seq; seq++; });
    log[depois.id] = lista.concat(novos);
    gravarLog(log);
    agendarSincronia();
    return novos;
  }

  /* ---------- cópia no PostgreSQL (SPEC-004, melhoria 4) ----------
     Só quando a plataforma está aberta pelo servidor local. Sem servidor, sem login ou sem banco,
     nada acontece e o registro local continua valendo. Cada análise guarda até qual seq já foi enviada. */
  var CHAVE_SYNC = 'procurerisk.eventos.sync.v1', timerSync = 0, sincronizando = false;
  function podeSincronizar() {
    return !!(global.fetch && global.location && /^https?:$/.test(global.location.protocol) && !global.PR_DEMO);
  }
  function agendarSincronia(ms) {
    if (!podeSincronizar()) return;
    clearTimeout(timerSync);
    timerSync = setTimeout(sincronizar, ms === undefined ? 1500 : ms);
  }
  function sincronizar() {
    if (sincronizando || !podeSincronizar()) return Promise.resolve(0);
    var log = lerLogBruto(); if (!log) return Promise.resolve(0);
    var marcas; try { marcas = JSON.parse(localStorage.getItem(CHAVE_SYNC)) || {}; } catch (e) { marcas = {}; }
    var lote = [];
    Object.keys(log).forEach(function (id) {
      (log[id] || []).forEach(function (e) { if (e.seq > (marcas[id] || 0) && lote.length < 50) lote.push(e); });
    });
    if (!lote.length) return Promise.resolve(0);
    sincronizando = true;
    return fetch('api/eventos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventos: lote }) })
      .then(function (r) {
        if (!r.ok) return 0;
        lote.forEach(function (e) { marcas[e.analiseId] = Math.max(marcas[e.analiseId] || 0, e.seq); });
        try { localStorage.setItem(CHAVE_SYNC, JSON.stringify(marcas)); } catch (e) { /* sem espaço: tenta de novo depois */ }
        sincronizando = false;
        agendarSincronia(200);   // ainda pode haver mais eventos na fila
        return lote.length;
      })
      .catch(function () { return 0; })
      .then(function (n) { sincronizando = false; return n; });
  }
  agendarSincronia(4000);

  /* Liga o registro ao salvamento existente sem mudar quem chama (acréscimo puro). */
  if (DB && !DB.__tempo) {
    var salvarOriginal = DB.salvarAnalise, excluirOriginal = DB.excluirAnalise;
    DB.salvarAnalise = function (a) {
      var antes = null;
      try { antes = DB.obterAnalise(a.id); } catch (e) { antes = null; }
      var r = salvarOriginal.apply(this, arguments);
      try { registrarMudanca(antes, r || a); } catch (e) { /* o registro nunca impede salvar */ }
      return r;
    };
    DB.excluirAnalise = function (id) {
      var r = excluirOriginal.apply(this, arguments);
      var log = lerLogBruto(); if (log && log[id]) { delete log[id]; gravarLog(log); }
      return r;
    };
    DB.__tempo = true;
  }

  /* ---------- reconstrução do que veio antes do registro ---------- */
  function extraidoDoDocumento(texto, arquivo) {
    if (!X || !texto) return null;
    var ex = X.extrair(texto, arquivo);
    if (!ex || !ex.campos) return null;
    var e = {}, evid = {};
    CAMPOS.forEach(function (k) {
      var c = ex.campos[k];
      e[k] = c && c.valor !== null && c.valor !== undefined ? String(c.valor) : null;
      if (c && c.evidencia) evid[k] = c.evidencia;
    });
    return { valores: e, evidencias: evid };
  }

  function reconstruir(a0, t0, atual) {
    var porId = {};
    ((atual && atual.propostas) || []).forEach(function (p) { porId[p.id] = p; });
    var evs = [], ctx = { origem: 'reconstruido' };
    var criada = diferencas(null, { id: a0.id, criadaEm: a0.criadaEm, requisicao: a0.requisicao, propostas: [], riscos: {}, status: null }, t0, ctx);
    criada.forEach(function (e) { e.conteudoAproximado = 'Dados da requisição conforme o registro mais antigo disponível (' + t0 + ').'; });
    evs = evs.concat(criada);

    var iniciais = a0.propostas.map(function (p) {
      var cheia = porId[p.id] || p;
      var ext = extraidoDoDocumento(cheia.texto, cheia.arquivo);
      var ini = estadoProposta(p);
      if (ext) {
        CAMPOS.forEach(function (k) { ini[k] = ext.valores[k]; });
        if (!ini.fornecedor) ini.fornecedor = p.fornecedor;
        ini.itemConfere = null; ini.quantidadeConfere = null; ini.requisitos = {}; ini.confirmada = false; ini.excluida = false;
      }
      var rec = dataRecebimento(cheia);
      var conhecida = rec ? maior(rec, isoOuNulo(a0.criadaEm)) : t0;
      evs.push({ tipo: 'proposta_recebida', alvo: 'proposta', analiseId: a0.id, propostaId: p.id, fornecedor: ini.fornecedor || p.fornecedor || null,
        depois: ini, dataEfetiva: rec, dataConhecimento: conhecida, dataIncerta: !rec, fonte: fonteDe(cheia),
        evidencia: ext ? ext.evidencias : clonar(cheia.evidencias), autor: 'reconstrução', versaoRegras: R ? R.VERSAO_REGRAS : null,
        origem: 'reconstruido', valoresDe: ext ? 'documento' : 'registro' });
      return ini;
    });
    /* O que mudou entre o documento recebido e o registro salvo foi revisão humana até t0. */
    var revis = diferencas({ id: a0.id, requisicao: a0.requisicao, propostas: iniciais, riscos: {}, status: null }, a0, t0,
      { origem: 'reconstruido', dataIncerta: true, autor: 'reconstrução' });
    return evs.concat(revis);
  }

  function ordenar(evs) {
    return evs.map(function (e, i) { return [e, i]; }).sort(function (x, y) {
      var a = x[0].dataConhecimento || '', b = y[0].dataConhecimento || '';
      return a < b ? -1 : a > b ? 1 : x[1] - y[1];
    }).map(function (x) { return x[0]; });
  }

  function eventosDe(a) {
    var lista = registrados(a.id), evs;
    if (lista.length && lista[0].tipo === 'requisicao_criada') evs = lista.slice();
    else {
      var primeiro = lista.length && lista[0].tipo === 'estado_conhecido' ? lista[0] : null;
      var a0 = primeiro ? primeiro.estado : estadoAnalise(a);
      var t0 = primeiro ? primeiro.dataConhecimento : (isoOuNulo(a.atualizadaEm) || isoOuNulo(a.criadaEm));
      evs = reconstruir(a0, t0, a).concat(primeiro ? lista.slice(1) : lista);
    }
    evs = ordenar(evs.filter(function (e) { return e.tipo !== 'estado_conhecido'; }));
    evs.forEach(function (e, i) { e.n = i + 1; if (!e.id) e.id = a.id + '~' + (i + 1); });
    return evs;
  }

  /* ---------- reconstrução de estado e quadros (snapshots) ---------- */
  function vazioEstado(id) { return { id: id, criadaEm: null, requisicao: {}, propostas: [], riscos: {}, status: null }; }
  function aplicar(est, ev) {
    switch (ev.tipo) {
      case 'requisicao_criada': est.requisicao = clonar(ev.depois) || {}; est.criadaEm = ev.dataEfetiva; break;
      case 'requisicao_alterada': est.requisicao[ev.campo] = clonar(ev.depois); break;
      case 'proposta_recebida': {
        var p = clonar(ev.depois) || {}; p.id = ev.propostaId;
        est.propostas = est.propostas.filter(function (q) { return q.id !== p.id; }).concat([p]); break;
      }
      case 'proposta_removida': est.propostas = est.propostas.filter(function (q) { return q.id !== ev.propostaId; }); break;
      case 'risco_informado': case 'risco_alterado':
        if (ev.depois === null) delete est.riscos[ev.propostaId]; else est.riscos[ev.propostaId] = clonar(ev.depois); break;
      case 'decisao_registrada': est.status = ev.depois; break;
      case 'estado_conhecido': { var s = clonar(ev.estado); Object.keys(s).forEach(function (k) { est[k] = s[k]; }); break; }
      default: {
        var alvo = est.propostas.filter(function (q) { return q.id === ev.propostaId; })[0];
        if (alvo && ev.campo === 'revisao') Object.keys(ev.depois || {}).forEach(function (c) { alvo[c] = clonar(ev.depois[c]); });
        else if (alvo && ev.campo) alvo[ev.campo] = clonar(ev.depois);
      }
    }
    return est;
  }
  function comoAnalise(est) {
    return { id: est.id, requisicao: Object.assign({ requisitos: [] }, est.requisicao, { requisitos: est.requisicao.requisitos || [] }),
      propostas: est.propostas.map(function (p) { return Object.assign({ evidencias: {}, requisitos: {} }, p, { requisitos: p.requisitos || {} }); }),
      riscos: est.riscos };
  }
  function estadoAte(evs, k) {
    var est = vazioEstado(evs.length ? evs[0].analiseId : null);
    for (var i = 0; i < k && i < evs.length; i++) aplicar(est, evs[i]);
    return est;
  }
  /* Estado conhecido num instante t (ISO). Só entram eventos com dataConhecimento <= t. */
  function estadoEm(evs, t) {
    var k = 0;
    while (k < evs.length && evs[k].dataConhecimento && evs[k].dataConhecimento <= t) k++;
    return { k: k, estado: estadoAte(evs, k) };
  }

  var SIT = ['valida', 'pendente', 'eliminada', 'excluida'];
  /* Quadro k = estado depois dos k primeiros eventos, com o resultado do motor de regras. */
  function linhaDoTempo(evs) {
    var est = vazioEstado(evs.length ? evs[0].analiseId : null);
    var quadros = [], anterior = null;
    for (var k = 0; k <= evs.length; k++) {
      if (k > 0) aplicar(est, evs[k - 1]);
      var res = R.analisar(comoAnalise(est));
      var lider = res.recomendacao ? res.recomendacao.id : null;
      var q = { k: k, evento: k ? evs[k - 1] : null, t: k ? evs[k - 1].dataConhecimento : null, estado: clonar(est), res: res, lider: lider, impacto: [] };
      if (anterior) q.impacto = impacto(anterior, q);
      quadros.push(q); anterior = q;
    }
    return quadros;
  }
  function nomeEm(q, id) { var p = q.res.propostas.filter(function (x) { return x.id === id; })[0]; return p ? p.fornecedor : id; }
  function impacto(a, b) {
    var out = [];
    if (a.lider !== b.lider) out.push({ tipo: 'lider_mudou', de: a.lider, para: b.lider, deNome: a.lider ? nomeEm(a, a.lider) : null, paraNome: b.lider ? nomeEm(b, b.lider) : null,
      criterio: b.res.criterio });
    var sa = {}; a.res.propostas.forEach(function (p) { sa[p.id] = p.situacao; });
    b.res.propostas.forEach(function (p) {
      if (sa[p.id] && sa[p.id] !== p.situacao) out.push({ tipo: 'situacao', id: p.id, nome: p.fornecedor, de: sa[p.id], para: p.situacao, motivos: p.motivos.slice() });
    });
    return out;
  }
  function relevante(q) {
    if (!q || !q.evento) return false;
    var t = TIPOS[q.evento.tipo];
    return !!(t && t[2]) || q.impacto.some(function (i) { return i.tipo === 'lider_mudou' || (i.tipo === 'situacao' && (i.para === 'eliminada' || i.para === 'valida')); });
  }

  /* ---------- valores: diferença absoluta e percentual em inteiros ---------- */
  function diferencaValor(campo, antes, depois) {
    if (DINHEIRO[campo]) {
      var a = R.parseDinheiro(antes), d = R.parseDinheiro(depois);
      if (a === null || d === null) return null;
      var dif = d - a;
      return { antes: a, depois: d, dif: dif, texto: R.formatarBRL(dif < 0n ? -dif : dif), sinal: dif > 0n ? '+' : dif < 0n ? '−' : '', pct: pctDecimos(a, dif) };
    }
    if (campo === 'prazo') {
      var x = R.parseInteiro(antes), y = R.parseInteiro(depois);
      if (x === null || y === null) return null;
      var dd = BigInt(y - x);
      return { antes: x, depois: y, dif: dd, texto: Math.abs(y - x) + (Math.abs(y - x) === 1 ? ' dia' : ' dias'), sinal: y > x ? '+' : y < x ? '−' : '', pct: pctDecimos(BigInt(x), dd) };
    }
    return null;
  }
  /* Percentual com uma casa, arredondado meio para cima em módulo, só com inteiros. */
  function pctDecimos(base, dif) {
    if (base === 0n) return null;
    var neg = (dif < 0n) !== (base < 0n), num = (dif < 0n ? -dif : dif) * 1000n, den = base < 0n ? -base : base;
    var q = num / den, r = num % den;
    if (r * 2n >= den) q += 1n;
    var s = (q / 10n).toString() + ',' + (q % 10n).toString();
    return (q === 0n ? '' : neg ? '−' : '+') + s + '%';
  }

  /* ---------- comparar dois momentos (§4.4) ---------- */
  function comparar(qa, qb) {
    var pa = {}, pb = {};
    qa.estado.propostas.forEach(function (p) { pa[p.id] = p; });
    qb.estado.propostas.forEach(function (p) { pb[p.id] = p; });
    var ra = {}, rb = {};
    qa.res.propostas.forEach(function (p) { ra[p.id] = p; });
    qb.res.propostas.forEach(function (p) { rb[p.id] = p; });
    var posA = {}, posB = {};
    qa.res.rankingBase.forEach(function (p, i) { posA[p.id] = i + 1; });
    qb.res.rankingBase.forEach(function (p, i) { posB[p.id] = i + 1; });
    var out = { adicionadas: [], removidas: [], mudancas: [], lider: { a: qa.lider, b: qb.lider, aNome: qa.lider ? nomeEm(qa, qa.lider) : null, bNome: qb.lider ? nomeEm(qb, qb.lider) : null },
      riscos: [], requisicao: [] };
    Object.keys(pb).forEach(function (id) { if (!pa[id]) out.adicionadas.push({ id: id, nome: pb[id].fornecedor }); });
    Object.keys(pa).forEach(function (id) { if (!pb[id]) out.removidas.push({ id: id, nome: pa[id].fornecedor }); });
    Object.keys(pb).forEach(function (id) {
      if (!pa[id]) return;
      var campos = [];
      CAMPOS.forEach(function (c) { if (!igual(pa[id][c], pb[id][c])) campos.push({ campo: c, nome: NOME_CAMPO[c], antes: pa[id][c], depois: pb[id][c], dif: diferencaValor(c, pa[id][c], pb[id][c]) }); });
      var sit = ra[id] && rb[id] && ra[id].situacao !== rb[id].situacao ? { antes: ra[id].situacao, depois: rb[id].situacao } : null;
      var pos = (posA[id] || null) !== (posB[id] || null) ? { antes: posA[id] || null, depois: posB[id] || null } : null;
      var D = ra[id] && rb[id] && ra[id].D !== rb[id].D ? { antes: ra[id].D, depois: rb[id].D } : null;
      if (campos.length || sit || pos || D) out.mudancas.push({ id: id, nome: pb[id].fornecedor, campos: campos, situacao: sit, posicao: pos, D: D });
    });
    var ka = qa.estado.riscos || {}, kb = qb.estado.riscos || {};
    Object.keys(Object.assign({}, ka, kb)).forEach(function (id) { if (!igual(ka[id], kb[id])) out.riscos.push({ id: id, nome: (pb[id] || pa[id] || {}).fornecedor || id, antes: ka[id] || null, depois: kb[id] || null }); });
    CAMPOS_REQ.forEach(function (c) { if (!igual(qa.estado.requisicao[c], qb.estado.requisicao[c])) out.requisicao.push({ campo: c, nome: NOME_CAMPO[c], antes: qa.estado.requisicao[c], depois: qb.estado.requisicao[c] }); });
    return out;
  }

  /* ---------- visão global (§4.6) ---------- */
  function eventosGlobais(lista) {
    var todos = [];
    (lista || DB.listarAnalises()).forEach(function (a) { eventosDe(a).forEach(function (e) { todos.push(e); }); });
    var g = ordenar(todos);
    g.forEach(function (e, i) { e.g = i + 1; });
    return g;
  }

  /* ---------- demonstração (fictícia, nunca salva, nunca misturada) ---------- */
  function demonstracao() {
    var id = 'DEMO-CHRONOS';
    var dia = function (d, h) { return new Date(Date.UTC(2026, 10, 2 + d, h, 0, 0)).toISOString(); };
    var prop = function (pid, nome, preco, frete, prazo, dataEmail) {
      return { id: pid, arquivo: nome.toLowerCase().replace(/\s+/g, '-') + '.eml', fornecedor: nome, preco: preco, frete: frete, prazo: prazo, quantidade: '50', cnpj: '', pagamento: '',
        itemConfere: null, quantidadeConfere: null, requisitos: {}, confirmada: false, excluida: false,
        origemEmail: { id: 'demo-' + pid, data: dataEmail, assunto: 'Proposta (fictícia) ' + nome }, evidencias: {} };
    };
    var revisar = function (p) { p.itemConfere = true; p.quantidadeConfere = true; p.confirmada = true; };
    var est = { id: id, criadaEm: dia(0, 12), atualizadaEm: dia(0, 12), requisicao: { codigo: 'REQ-DEMO', item: 'Sensor de vazão (fictício)', quantidade: '50', prazoMaximo: '15', catmat: '', requisitos: [] },
      propostas: [], riscos: {}, status: null };
    var passos = [];
    var achar = function (pid) { return est.propostas.filter(function (p) { return p.id === pid; })[0]; };
    var em = function (t, fn) { var antes = JSON.parse(JSON.stringify(est)); fn(); est.atualizadaEm = t; passos.push([antes, JSON.parse(JSON.stringify(est)), t]); };
    em(dia(1, 13), function () { est.propostas.push(prop('PA', 'Alfa Medição', '410,00', '120,00', '12', dia(1, 12))); });
    em(dia(2, 11), function () { est.propostas.push(prop('PB', 'Beta Instrumentos', '389,00', '', '10', dia(2, 10))); });
    em(dia(2, 15), function () { revisar(achar('PA')); });
    em(dia(3, 12), function () { est.propostas.push(prop('PC', 'Gama Sensores', '372,00', '0,00', '18', dia(3, 11))); });
    em(dia(3, 16), function () { revisar(achar('PC')); });
    em(dia(4, 10), function () { achar('PB').frete = '150,00'; achar('PB').evidencias.frete = 'Frete: R$ 150,00 (resposta ao pedido de esclarecimento)'; });
    em(dia(4, 11), function () { revisar(achar('PB')); });
    em(dia(5, 14), function () { est.propostas.push(prop('PD', 'Delta Automação', '395,00', '80,00', '9', dia(5, 13))); });
    em(dia(5, 17), function () { revisar(achar('PD')); });
    em(dia(6, 10), function () { achar('PA').preco = '379,00'; achar('PA').evidencias.preco = 'Revisamos o preço unitário para R$ 379,00 cada.'; });
    em(dia(7, 9), function () {
      est.riscos.PA = { p: '0,20', L: '5.000,00', fonte: 'Hipótese de demonstração', natureza: 'Hipótese' };
      est.riscos.PB = { p: '0,05', L: '5.000,00', fonte: 'Hipótese de demonstração', natureza: 'Hipótese' };
      est.riscos.PD = { p: '0,02', L: '5.000,00', fonte: 'Hipótese de demonstração', natureza: 'Hipótese' };
    });
    em(dia(8, 15), function () { est.propostas.push(prop('PE', 'Épsilon Industrial', '360,00', '100,00', '11', dia(8, 14))); });
    em(dia(8, 17), function () { revisar(achar('PE')); });
    em(dia(9, 10), function () { est.riscos.PE = { p: '0,30', L: '5.000,00', fonte: 'Hipótese de demonstração', natureza: 'Hipótese' }; });
    em(dia(10, 9), function () { achar('PD').excluida = true; achar('PD').motivoExclusao = 'Validade da proposta venceu (demonstração).'; });
    em(dia(11, 16), function () { est.status = 'concluida'; });

    var evs = diferencas(null, passos[0][0], dia(0, 12), { origem: 'demonstracao', autor: 'demonstração' });
    passos.forEach(function (s) { evs = evs.concat(diferencas(s[0], s[1], s[2], { origem: 'demonstracao', autor: 'demonstração' })); });
    evs.forEach(function (e, i) { e.seq = i + 1; e.n = i + 1; e.id = id + '#' + (i + 1); e.demonstracao = true; });
    return { analise: est, eventos: evs };
  }

  /* ---------- resumo em uma frase (determinístico: só lê os quadros, nada é inventado) ---------- */
  function diaHora(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var z = function (n) { return (n < 10 ? '0' : '') + n; };
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' às ' + z(d.getHours()) + 'h' + (d.getMinutes() ? z(d.getMinutes()) : '');
  }
  function causa(ev) {
    var f = ev.fornecedor || 'uma proposta';
    switch (ev.tipo) {
      case 'proposta_recebida': return 'chegou a proposta de ' + f;
      case 'preco_alterado': return f + ' mudou o preço';
      case 'campo_alterado': case 'campo_preenchido': return 'o ' + (NOME_CAMPO[ev.campo] || ev.campo) + ' de ' + f + ' foi atualizado';
      case 'proposta_revisada': return 'o comprador revisou a proposta de ' + f;
      case 'proposta_excluida': return f + ' foi excluída da comparação';
      case 'proposta_reincluida': return f + ' voltou para a comparação';
      case 'proposta_removida': return 'a proposta de ' + f + ' foi removida';
      case 'risco_informado': case 'risco_alterado': return 'entrou a premissa de risco de ' + f;
      case 'requisicao_alterada': return 'a requisição mudou (' + (NOME_CAMPO[ev.campo] || ev.campo) + ')';
      default: return (TIPOS[ev.tipo] || [ev.tipo])[0].toLowerCase();
    }
  }
  function resumo(quadros, k) {
    if (!quadros || !quadros.length) return '';
    if (k === undefined || k === null) k = quadros.length - 1;
    var q = quadros[Math.max(0, Math.min(quadros.length - 1, k))], res = q.res;
    if (!q.k) return 'Antes do primeiro evento: nada conhecido ainda.';
    var n = res.propostas.length;
    if (!n) return 'Requisição aberta; nenhuma proposta recebida até este momento.';
    var mudou = 0, desde = null;
    for (var i = 1; i <= q.k; i++) {
      if (quadros[i].lider === quadros[i - 1].lider) continue;
      if (quadros[i - 1].lider && quadros[i].lider) mudou++;
      if (quadros[i].lider) desde = quadros[i];
    }
    if (!q.lider) {
      var partes = [];
      if (res.pendentes.length) partes.push(res.pendentes.length + (res.pendentes.length > 1 ? ' pendentes' : ' pendente'));
      if (res.eliminadas.length) partes.push(res.eliminadas.length + (res.eliminadas.length > 1 ? ' eliminadas' : ' eliminada'));
      if (res.excluidas.length) partes.push(res.excluidas.length + (res.excluidas.length > 1 ? ' excluídas' : ' excluída'));
      return 'Sem recomendação: ' + n + (n > 1 ? ' propostas conhecidas' : ' proposta conhecida') + ' e nenhuma válida ainda' + (partes.length ? ' (' + partes.join(', ') + ')' : '') + '.';
    }
    var eco = res.criterio === 'economico', rank = eco ? res.rankingEconomico : res.rankingBase;
    var val = function (p) { return eco ? p.E : p.D; };
    var lider = rank[0], seg = rank[1];
    var txt = lider.fornecedor + ' lidera pelo ' + (eco ? 'menor custo esperado' : 'menor custo direto') + ' (' + R.formatarBRL(val(lider)) + ')';
    if (seg) {
      var dif = val(seg) - val(lider);
      txt += dif > 0n ? ', ' + R.formatarBRL(dif) + ' à frente de ' + seg.fornecedor : ', empatada com ' + seg.fornecedor;
    }
    txt += '.';
    if (desde && desde.evento) txt += ' Assumiu a liderança em ' + diaHora(desde.evento.dataConhecimento) + ', quando ' + causa(desde.evento);
    txt += mudou ? (desde ? '; ' : ' ') + 'a recomendação mudou ' + mudou + (mudou > 1 ? ' vezes.' : ' vez.') : (desde ? '.' : '');
    if (res.provisoria) txt += ' Provisória: ainda há propostas pendentes.';
    return txt;
  }

  global.PRTempo = {
    CHAVE: CHAVE, TIPOS: TIPOS, NOME_CAMPO: NOME_CAMPO, SIT: SIT,
    diferencas: diferencas, registrarMudanca: registrarMudanca, registrados: registrados,
    eventosDe: eventosDe, eventosGlobais: eventosGlobais, estadoAte: estadoAte, estadoEm: estadoEm,
    linhaDoTempo: linhaDoTempo, relevante: relevante, comparar: comparar, diferencaValor: diferencaValor,
    estadoAnalise: estadoAnalise, demonstracao: demonstracao, resumo: resumo, causa: causa, sincronizar: sincronizar
  };
})(window);
