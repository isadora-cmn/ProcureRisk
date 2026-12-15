/* ProcureRisk — motor de regras determinístico (PRD v2.0, RN01–RN08).
   Sem rede e sem IA: mesma entrada confirmada => mesmo resultado (RNF01).
   Dinheiro em centavos com BigInt; arredondamento HALF_UP (RNF02). */
(function (global) {
  'use strict';

  var VERSAO_REGRAS = '2.0';
  var ESCALA_P = 1000000n; // probabilidade em milionésimos

  var LIMITES_ALCADA = [
    { ate: 500000n, papel: 'Comprador', faixa: 'até R$ 5.000,00' },
    { ate: 2000000n, papel: 'Gerente', faixa: 'de R$ 5.000,01 a R$ 20.000,00' },
    { ate: null, papel: 'Diretoria', faixa: 'acima de R$ 20.000,00' }
  ];

  /* ---------- Conversões ---------- */

  // "1.234,56" | "99,00" | "99.5" | "R$ 10" -> centavos (BigInt) ou null
  function parseDinheiro(texto) {
    if (texto === null || texto === undefined) return null;
    var t = String(texto).replace(/R\$/gi, '').replace(/\s+/g, '').trim();
    if (t === '') return null;
    if (t.indexOf(',') >= 0) {
      if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return null;
      t = t.replace(/\./g, '').replace(',', '.');
    } else if (!/^\d+(\.\d{1,2})?$/.test(t)) {
      return null;
    }
    var partes = t.split('.');
    var reais = BigInt(partes[0]);
    var cent = partes[1] ? BigInt((partes[1] + '0').slice(0, 2)) : 0n;
    return reais * 100n + cent;
  }

  // "0,30" | "0.3" | "30%" -> milionésimos (BigInt) ou null
  function parseProbabilidade(texto) {
    if (texto === null || texto === undefined) return null;
    var t = String(texto).replace(/\s+/g, '').replace(',', '.');
    var pct = false;
    if (t.slice(-1) === '%') { pct = true; t = t.slice(0, -1); }
    if (!/^\d+(\.\d{1,6})?$/.test(t)) return null;
    var partes = t.split('.');
    var v = BigInt(partes[0]) * ESCALA_P + BigInt(((partes[1] || '') + '000000').slice(0, 6));
    if (pct) v = dividirHalfUp(v, 100n);
    return v;
  }

  function parseInteiro(texto) {
    if (texto === null || texto === undefined) return null;
    var t = String(texto).trim();
    if (!/^\d+$/.test(t)) return null;
    return Number(t);
  }

  function dividirHalfUp(num, den) { // num >= 0, den > 0
    return (2n * num + den) / (2n * den);
  }

  function formatarBRL(centavos) {
    if (centavos === null || centavos === undefined) return '—';
    var c = BigInt(centavos);
    var neg = c < 0n; if (neg) c = -c;
    var reais = (c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var cent = (c % 100n).toString().padStart(2, '0');
    return (neg ? '-' : '') + 'R$ ' + reais + ',' + cent;
  }

  function formatarProb(micro) {
    if (micro === null || micro === undefined) return '—';
    var v = Number(micro) / 1e6;
    return v.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  }

  function normalizarNome(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  /* ---------- Requisição ---------- */

  function validarRequisicao(r) {
    var erros = {};
    if (!r || !String(r.item || '').trim()) erros.item = 'Informe o item solicitado.';
    var q = parseInteiro(r && r.quantidade);
    if (q === null || q <= 0) erros.quantidade = 'Quantidade deve ser um número inteiro maior que zero.';
    var p = parseInteiro(r && r.prazoMaximo);
    if (p === null) erros.prazoMaximo = 'Prazo máximo deve ser um número inteiro de 0 ou mais dias.';
    return { ok: Object.keys(erros).length === 0, erros: erros, quantidade: q, prazoMaximo: p };
  }

  /* ---------- RN01: custo direto ---------- */

  function custoDireto(precoCent, quantidade, freteCent) {
    if (precoCent === null || freteCent === null || quantidade === null) return null;
    return BigInt(precoCent) * BigInt(quantidade) + BigInt(freteCent);
  }

  /* ---------- RN02: situação da proposta ---------- */

  function avaliarProposta(prop, req) {
    var q = parseInteiro(req.quantidade);
    var max = parseInteiro(req.prazoMaximo);
    var preco = parseDinheiro(prop.preco);
    var frete = parseDinheiro(prop.frete);
    var prazo = parseInteiro(prop.prazo);
    var motivos = [];

    if (prop.excluida) {
      return { situacao: 'excluida', motivos: [prop.motivoExclusao || 'Excluída explicitamente pelo comprador.'], preco: preco, frete: frete, prazo: prazo, D: custoDireto(preco, q, frete) };
    }
    if (prazo !== null && max !== null && prazo > max) {
      motivos.push('Prazo de ' + prazo + ' dias acima do máximo de ' + max + '.');
    }
    if (prop.itemConfere === false) motivos.push('Item não corresponde ao solicitado.');
    if (prop.quantidadeConfere === false) motivos.push('Quantidade não corresponde à solicitada.');
    (req.requisitos || []).forEach(function (rq) {
      var st = (prop.requisitos || {})[rq.id];
      if (st === 'incompativel') motivos.push('Incompatível com o requisito "' + rq.nome + '".');
    });
    var D = custoDireto(preco, q, frete);
    if (motivos.length) return { situacao: 'eliminada', motivos: motivos, preco: preco, frete: frete, prazo: prazo, D: D };

    if (preco === null || preco <= 0n) motivos.push('Preço unitário ausente ou inválido.');
    if (frete === null) motivos.push('Frete não informado (ausência não significa zero).');
    if (prazo === null) motivos.push('Prazo de entrega não informado.');
    if (prop.itemConfere !== true) motivos.push('Confirme se o item corresponde ao solicitado.');
    if (prop.quantidadeConfere !== true) motivos.push('Confirme se a quantidade corresponde à solicitada.');
    (req.requisitos || []).forEach(function (rq) {
      var st = (prop.requisitos || {})[rq.id];
      if (st !== 'ok') motivos.push('Confirme o requisito "' + rq.nome + '".');
    });
    if (!prop.confirmada) motivos.push('Dados ainda não confirmados pelo comprador.');
    if (motivos.length) return { situacao: 'pendente', motivos: motivos, preco: preco, frete: frete, prazo: prazo, D: D };

    return { situacao: 'valida', motivos: [], preco: preco, frete: frete, prazo: prazo, D: D };
  }

  /* ---------- RN03 / RN05: ordenação ---------- */

  function cmpBig(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function cmpBase(a, b) {
    return cmpBig(a.D, b.D) || (a.prazo - b.prazo) ||
      normalizarNome(a.fornecedor).localeCompare(normalizarNome(b.fornecedor)) ||
      String(a.id).localeCompare(String(b.id));
  }
  function cmpEconomico(a, b) { return cmpBig(a.E, b.E) || cmpBase(a, b); }

  /* ---------- RN04: risco ---------- */

  function avaliarRisco(r) {
    if (!r) return { ok: false, erros: ['Premissas não informadas.'] };
    var erros = [];
    var p = parseProbabilidade(r.p);
    var L = parseDinheiro(r.L);
    if (p === null || p > ESCALA_P) erros.push('p deve estar entre 0 e 1.');
    if (L === null) erros.push('L deve ser um valor em reais de 0 ou mais.');
    if (!String(r.fonte || '').trim()) erros.push('Informe a fonte da premissa.');
    return { ok: erros.length === 0, erros: erros, p: p, L: L, natureza: r.natureza || 'Hipótese', fonte: String(r.fonte || '').trim() };
  }

  function custoEsperado(D, pMicro, Lcent) {
    return D + dividirHalfUp(pMicro * Lcent, ESCALA_P);
  }

  /* Fronteira de decisão: impacto L (centavos) em que E_a = E_b, ou seja
     Da + pa·L = Db + pb·L  =>  L = (Db − Da) / (pa − pb). null quando as retas
     são paralelas (pa = pb) ou o cruzamento cai em L negativo. HALF_UP. */
  function pontoEquilibrio(Da, pa, Db, pb) {
    if (Da === null || Db === null || pa === null || pb === null) return null;
    var num = (BigInt(Db) - BigInt(Da)) * ESCALA_P, den = BigInt(pa) - BigInt(pb);
    if (den === 0n) return null;
    if (num === 0n) return 0n;
    if ((num < 0n) !== (den < 0n)) return null;
    if (num < 0n) { num = -num; den = -den; }
    return dividirHalfUp(num, den);
  }

  /* ---------- RN07: alçada ---------- */

  function alcada(Dcent) {
    if (Dcent === null || Dcent === undefined) return null;
    for (var i = 0; i < LIMITES_ALCADA.length; i++) {
      var l = LIMITES_ALCADA[i];
      if (l.ate === null || BigInt(Dcent) <= l.ate) return { papel: l.papel, faixa: l.faixa };
    }
    return null;
  }

  /* ---------- Análise completa ---------- */

  function analisar(analise) {
    var req = analise.requisicao || {};
    var props = (analise.propostas || []).map(function (p) {
      var av = avaliarProposta(p, req);
      return Object.assign({ id: p.id, fornecedor: p.fornecedor || 'Sem nome' }, av);
    });
    var validas = props.filter(function (p) { return p.situacao === 'valida'; });
    var eliminadas = props.filter(function (p) { return p.situacao === 'eliminada'; });
    var pendentes = props.filter(function (p) { return p.situacao === 'pendente'; });
    var excluidas = props.filter(function (p) { return p.situacao === 'excluida'; });

    var rankingBase = validas.slice().sort(cmpBase);

    // RN05: ranking econômico só com premissas completas para todas as válidas
    var riscos = analise.riscos || {};
    var faltando = [];
    var economico = null;
    if (rankingBase.length) {
      var comRisco = rankingBase.map(function (p) {
        var rv = avaliarRisco(riscos[p.id]);
        if (!rv.ok) faltando.push({ id: p.id, fornecedor: p.fornecedor, erros: rv.erros });
        return Object.assign({}, p, { risco: rv, E: rv.ok ? custoEsperado(p.D, rv.p, rv.L) : null });
      });
      if (!faltando.length) economico = comRisco.slice().sort(cmpEconomico);
    }

    var rec = null, criterio = null;
    if (economico && economico.length) { rec = economico[0]; criterio = 'economico'; }
    else if (rankingBase.length) { rec = rankingBase[0]; criterio = 'base'; }

    var diferenca = null;
    if (economico && economico.length > 1) diferenca = economico[1].E - economico[0].E;

    var hipotetico = !!(economico && economico.some(function (p) { return p.risco.natureza !== 'Histórico'; }));

    return {
      versaoRegras: VERSAO_REGRAS,
      propostas: props,
      validas: validas, eliminadas: eliminadas, pendentes: pendentes, excluidas: excluidas,
      rankingBase: rankingBase,
      rankingEconomico: economico,
      riscoIncompleto: faltando,
      recomendacao: rec,
      criterio: criterio,
      difereDoBase: !!(rec && rankingBase.length && rec.id !== rankingBase[0].id),
      diferencaEsperada: diferenca,
      provisoria: !!rec && pendentes.length > 0,
      hipotetico: hipotetico,
      alcada: rec ? alcada(rec.D) : null,
      semRecomendacao: !rec
    };
  }

  global.PRRegras = {
    VERSAO_REGRAS: VERSAO_REGRAS,
    LIMITES_ALCADA: LIMITES_ALCADA,
    parseDinheiro: parseDinheiro,
    parseProbabilidade: parseProbabilidade,
    parseInteiro: parseInteiro,
    formatarBRL: formatarBRL,
    formatarProb: formatarProb,
    normalizarNome: normalizarNome,
    validarRequisicao: validarRequisicao,
    custoDireto: custoDireto,
    avaliarProposta: avaliarProposta,
    avaliarRisco: avaliarRisco,
    custoEsperado: custoEsperado,
    pontoEquilibrio: pontoEquilibrio,
    alcada: alcada,
    analisar: analisar
  };
})(window);
