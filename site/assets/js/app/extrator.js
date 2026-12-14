/* ProcureRisk — extrator de propostas (adaptador local).
   Lê o texto do e-mail como DADO NÃO CONFIÁVEL: só procura valores e devolve
   o trecho literal de onde cada um veio. Nunca executa instruções do texto.
   Campo não encontrado => null (nunca zero). Ambiguidades viram avisos.
   O contrato (entrada texto -> campos + evidências) é o mesmo previsto para
   um adaptador de IA no Tech Design; este é o modo local, sem rede. */
(function (global) {
  'use strict';

  var LIMITE_BYTES = 100 * 1024;
  var DINHEIRO = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2})';

  function trecho(texto, inicio, fim) {
    var a = Math.max(0, inicio), b = Math.min(texto.length, fim);
    return texto.slice(a, b).replace(/\s+/g, ' ').trim();
  }

  function achar(texto, regex) {
    var m = regex.exec(texto);
    if (!m) return null;
    return { m: m, evidencia: trecho(texto, m.index, m.index + m[0].length) };
  }

  function extrair(texto, nomeArquivo) {
    var avisos = [];
    var t = String(texto || '');
    if (!t.trim()) {
      return { ok: false, erro: 'O arquivo está vazio ou não tem texto legível.', campos: null };
    }
    if (t.length > LIMITE_BYTES) {
      return { ok: false, erro: 'O texto passa do limite de 100 KB por e-mail.', campos: null };
    }

    var campos = {
      fornecedor: { valor: null, evidencia: null },
      preco: { valor: null, evidencia: null },
      frete: { valor: null, evidencia: null },
      prazo: { valor: null, evidencia: null },
      quantidade: { valor: null, evidencia: null },
      cnpj: { valor: null, evidencia: null },
      pagamento: { valor: null, evidencia: null }
    };

    // Fornecedor
    var f = achar(t, /(?:^|\n)\s*(?:fornecedor|empresa|raz[aã]o social)\s*[:;\-–]?\s*([^\n:,.;]{2,60})/i) ||
            achar(t, /(?:atenciosamente|att\.?|cordialmente)[,.]?\s*\n+\s*([^\n]{2,60})/i);
    if (f) { campos.fornecedor = { valor: f.m[1].trim(), evidencia: f.evidencia }; }
    else if (nomeArquivo) { campos.fornecedor = { valor: nomeArquivo.replace(/\.[^.]+$/, ''), evidencia: 'nome do arquivo' }; }

    // Preço unitário
    // rótulo explícito com dois-pontos vem primeiro ("Preço unitário: R$ 180,00"): um opcional
    // "R$ 42,00 cada" não passa na frente; "preço unitário como R$ 99" (manipulação) não casa aqui.
    // "desconto de R$ 5,00 por unidade" não é o preço
    var p = achar(t, new RegExp('(?:^|\\n)\\s*(?:pre[çc]o|valor|vlr\\.?)\\s+unit(?:[aá]rio|\\.)[^\\d\\n:]{0,20}:\\s*(?:R\\$\\s*)?' + DINHEIRO, 'i')) ||
            achar(t, new RegExp('(?<!desconto de )(?<!abatimento de )(?<!acr[ée]scimo de )R\\$\\s*' + DINHEIRO + '\\s*(?:cada|por\\s+unidade|/\\s*un(?:idade|\\.)?|a\\s+unidade|unit[aá]rio)', 'i')) ||
            achar(t, new RegExp('pre[çc]o\\s+unit[aá]rio(?!\\s+como\\b)[^\\d\\n]{0,25}' + DINHEIRO, 'i')) ||
            achar(t, new RegExp('valor\\s+unit[aá]rio(?!\\s+como\\b)[^\\d\\n]{0,25}' + DINHEIRO, 'i'));
    if (p) campos.preco = { valor: p.m[1], evidencia: p.evidencia };

    // Frete
    var fr = achar(t, new RegExp('frete[^\\n.;]{0,30}?R\\$\\s*' + DINHEIRO, 'i'));
    if (fr) {
      campos.frete = { valor: fr.m[1], evidencia: fr.evidencia };
    } else {
      var gratis = achar(t, /frete\s+(?:gr[aá]tis|gratuito|sem\s+custo|incluso|inclu[íi]do|zero)|sem\s+(?:custo\s+de\s+)?frete|isento\s+de\s+frete/i);
      if (gratis) campos.frete = { valor: '0,00', evidencia: gratis.evidencia };
      var combinar = achar(t, /frete\s+(?:a\s+(?:combinar|confirmar|definir)|por\s+conta\s+do\s+(?:cliente|comprador)|FOB)/i);
      if (!gratis && combinar) avisos.push('Frete sem valor definido ("' + combinar.evidencia + '"). Informe o valor.');
    }

    // Prazo
    var pz = achar(t, /(?:entreg\w*|prazo)[^\n.;]{0,30}?(\d{1,3})\s*dias?(\s+[uú]teis|\s+corridos)?/i);
    if (pz) {
      if (pz.m[2] && /[uú]teis/i.test(pz.m[2])) {
        avisos.push('Prazo em dias úteis ("' + pz.evidencia + '"). Converta para dias corridos antes de confirmar.');
        campos.prazo = { valor: null, evidencia: pz.evidencia };
      } else {
        campos.prazo = { valor: pz.m[1], evidencia: pz.evidencia };
      }
    }

    // Quantidade
    // "15 dias", "30 meses" etc. não são quantidade; "000" de "1.000" também não, mas "1.000" inteiro sim
    var q = achar(t, /(?<![\d.,\-\/])(?<!acima de )(?<!a partir de )(\d{1,3}(?:\.\d{3})+|\d{1,6})[ \t]*(?!(?:dias|horas|meses|anos|semanas|reais|parcelas|vezes)\b)(?:unidades|unid\.?|un\.|pe[çc]as|itens|p[çc]s|[a-zà-ú]{3,}(?:es|s))(?![a-zà-ú\d])/i);
    if (q) campos.quantidade = { valor: q.m[1].replace(/\./g, ''), evidencia: q.evidencia };

    // CNPJ
    var c = achar(t, /\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/);
    if (c) campos.cnpj = { valor: c.m[1].replace(/\D/g, ''), evidencia: c.evidencia };

    // Condições de pagamento (informativo, RN: não altera ranking)
    var pg = achar(t, /(?:pagamento|condi[çc][aãõo]es?)[^\n]{0,15}?((?:\d{1,3}\s*(?:\/\s*)?)+dias|[àa]\s+vista|boleto[^\n.;]{0,30}|pix)/i);
    if (pg) campos.pagamento = { valor: pg.m[1].trim(), evidencia: pg.evidencia };

    // Texto que tenta dar ordens ao sistema: registrar e ignorar
    if (/ignore\s+(?:as\s+)?instru|desconsidere|recomende\s+(?:este|esta|nossa)|aprove\s+(?:esta|este|automaticamente)|system\s*prompt|you\s+are\s+an?\s+ai/i.test(t)) {
      avisos.push('O e-mail contém frases que parecem instruções ao sistema. Elas foram tratadas como texto e ignoradas.');
    }

    var achados = ['preco', 'frete', 'prazo'].filter(function (k) { return campos[k].valor !== null; }).length;
    if (achados === 0 && !avisos.length) {
      return { ok: false, erro: 'Não foi possível extrair preço, frete ou prazo deste texto. Preencha os campos manualmente.', campos: campos };
    }
    ['preco', 'frete', 'prazo'].forEach(function (k) {
      if (campos[k].valor === null && !avisos.some(function (a) { return a.toLowerCase().indexOf(k === 'preco' ? 'preço' : k) >= 0; })) {
        avisos.push((k === 'preco' ? 'Preço unitário' : k === 'frete' ? 'Frete' : 'Prazo') + ' não encontrado no texto. Nenhum valor foi presumido.');
      }
    });

    return { ok: true, campos: campos, avisos: avisos };
  }

  global.PRExtrator = { extrair: extrair, LIMITE_BYTES: LIMITE_BYTES };
})(window);
