/* ProcureRisk — respostas da Cota sobre propostas e e-mails, sem IA.
   Perguntas como "alguma empresa que vende sensor entrou em contato?" ou "quais valores a Sigma propôs?"
   são respondidas direto dos dados salvos: os valores saem exatamente como foram confirmados e os custos
   vêm do motor de regras (D01). Nada é estimado; o que falta aparece como "não informado" (D04). */
(function (global) {
  'use strict';

  var DB = global.PRDados, R = global.PRRegras;

  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function palavras(s) { return norm(s).split(/[^a-z0-9]+/).filter(Boolean); }
  function raiz(w) { return w.length >= 6 ? w.slice(0, 5) : w.replace(/s$/, ''); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var VAZIAS = ('alguma algum alguem empresa empresas fornecedor fornecedores que vende vendem venda vendas entrou entraram contato contatos ' +
    'em de do da dos das no na nos nas o a os as um uma uns umas quem quais qual valores valor preco precos propos propuseram proposta propostas ' +
    'mandou mandaram enviou enviaram ofereceu ofereceram oferece oferecem cotou cotaram cotacao cotacoes tem teve ja para pra por com me fala diz ' +
    'sobre e ou isso esse essa quanto quantos quantas foi mais ela ele elas eles gente cota oi ola voce sabe existe ha chegou chegaram email emails ' +
    'mensagem mensagens alguma coisa item itens produto produtos pedido pedidos requisicao requisicoes quero saber mostra mostre lista liste').split(' ');
  var GENERICAS = ('industrial comercial componentes suprimentos distribuidora equipamentos eletrica pecas automacao ferramentas tech materiais ' +
    'supply hidraulica medicao atacado lab filhos instrumentos ltda me eireli comercio servicos fornecedor empresa').split(' ');
  var INTENCAO = /vend|fornec|ofere|cot|propo|mand|envi|contato|valor|preco|chegou|chegaram|alguem|empresa|quem/;

  function situacao(res, v) {
    if (res.recomendacao && res.recomendacao.id === v.id) return res.provisoria ? 'recomendada (provisória)' : 'recomendada pelo motor de regras';
    if (v.situacao === 'valida') return 'válida';
    if (v.situacao === 'eliminada') return 'eliminada' + (v.motivos && v.motivos[0] ? ': ' + v.motivos[0].replace(/\.$/, '').toLowerCase() : '');
    if (v.situacao === 'pendente') return 'pendente' + (v.motivos && v.motivos[0] ? ': ' + v.motivos[0].replace(/\.$/, '').toLowerCase() : '');
    if (v.situacao === 'excluida') return 'excluída da comparação';
    return v.situacao || '';
  }

  function valores(a, p, v) {
    var partes = [p.preco ? '<b>R$ ' + esc(p.preco) + '</b> por unidade' : 'preço não informado'];
    partes.push(p.frete === '' || p.frete == null ? 'frete não informado' : /^0+(,0+)?$/.test(p.frete) ? 'frete grátis' : 'frete R$ ' + esc(p.frete));
    partes.push(p.prazo ? 'entrega em ' + esc(p.prazo) + ' dias' : 'prazo não informado');
    if (p.quantidade && String(p.quantidade) !== String(a.requisicao.quantidade)) partes.push('cotou ' + esc(p.quantidade) + ' un. (pedido: ' + esc(a.requisicao.quantidade) + ')');
    var txt = partes.join(', ');
    if (v && v.D != null) txt += ' · custo direto ' + esc(R.formatarBRL(v.D));
    return txt;
  }

  function chave(p) { return palavras(p.fornecedor).join(' ') || (p.cnpj || '').replace(/\D/g, '') || p.id; }

  /* Fornecedores citados pelo nome (inteiro ou por uma palavra marcante, como "Sigma"). */
  function fornecedoresCitados(q, lista) {
    var qn = ' ' + palavras(q).join(' ') + ' ', achados = {};
    lista.forEach(function (a) {
      a.propostas.forEach(function (p) {
        var nome = palavras(p.fornecedor);
        /* fornecedor de uma letra só ("A", "B"): só quando a frase diz "fornecedor B" */
        if (nome.length === 1 && nome[0].length === 1) {
          if (new RegExp(' (fornecedor|fornecedora|empresa|proposta) ' + nome[0] + ' ').test(qn)) achados[chave(p)] = p.fornecedor;
          return;
        }
        if (!nome.length || nome.join('').length < 3) return;
        var inteiro = qn.indexOf(' ' + nome.join(' ') + ' ') >= 0;
        var marcante = nome.some(function (w) { return w.length >= 4 && GENERICAS.indexOf(w) < 0 && VAZIAS.indexOf(w) < 0 && qn.indexOf(' ' + w + ' ') >= 0; });
        if (inteiro || marcante) achados[chave(p)] = p.fornecedor;
      });
    });
    return achados;
  }

  function termosItem(q) {
    return palavras(q).filter(function (w) { return w.length >= 3 && /[a-z]/.test(w) && VAZIAS.indexOf(w) < 0; });
  }
  function itemCombina(termos, a) {
    var r = palavras(a.requisicao.item).filter(function (w) { return w.length >= 3; }).map(raiz);
    return termos.some(function (t) { return r.indexOf(raiz(t)) >= 0; });
  }
  function textoCombina(termos, s) {
    var r = palavras(s).filter(function (w) { return w.length >= 3; }).map(raiz);
    return termos.some(function (t) { return r.indexOf(raiz(t)) >= 0; });
  }

  function cabecalho(a) {
    var r = a.requisicao;
    return '<b>' + esc(r.codigo || 'Requisição') + ' · ' + esc(r.item || 'sem item') + '</b>' + (r.quantidade ? ' (' + esc(r.quantidade) + ' un.)' : '');
  }

  /* Uma linha por empresa; se ela mandou mais de uma proposta, lista todas em ordem de chegada. */
  function linhaEmpresa(a, res, idxs, mostrarNome) {
    var p0 = a.propostas[idxs[0]];
    var nome = mostrarNome ? '<b>' + esc(p0.fornecedor || 'Sem nome') + '</b> ' : '';
    if (idxs.length === 1) {
      var v = res.propostas[idxs[0]];
      return '<li>' + nome + (mostrarNome ? '— ' : '') + valores(a, p0, v) + ' <span class="muted">(' + esc(situacao(res, v)) + ')</span></li>';
    }
    return '<li>' + nome + 'mandou <b>' + idxs.length + ' propostas</b>:<ul>' + idxs.map(function (i, n) {
      var v = res.propostas[i];
      var rot = n === 0 ? '1ª' : n === idxs.length - 1 ? (n + 1) + 'ª, a mais recente' : (n + 1) + 'ª';
      return '<li>' + rot + ': ' + valores(a, a.propostas[i], v) + ' <span class="muted">(' + esc(situacao(res, v)) + ')</span></li>';
    }).join('') + '</ul></li>';
  }

  function evidencias(p) {
    var nomes = { preco: 'Preço', frete: 'Frete', prazo: 'Prazo', quantidade: 'Quantidade', cnpj: 'CNPJ' };
    var l = Object.keys(nomes).filter(function (k) { return p.evidencias && p.evidencias[k] && p.evidencias[k] !== 'nome do arquivo'; });
    if (!l.length) return '';
    var porTrecho = {}, ordem = [];
    l.forEach(function (k) { var t = p.evidencias[k]; if (!porTrecho[t]) { porTrecho[t] = []; ordem.push(t); } porTrecho[t].push(nomes[k].toLowerCase()); });
    var juntar = function (n) { return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0]; };
    return '<p class="muted small">De onde saiu cada valor:</p><ul class="cota-evid">' + ordem.map(function (t) {
      var n = juntar(porTrecho[t]); return '<li>' + n.charAt(0).toUpperCase() + n.slice(1) + ': <q>' + esc(t) + '</q></li>';
    }).join('') + '</ul>';
  }

  function caixaCitando(caixa, filtro) {
    return ((caixa && caixa.itens) || []).filter(function (it) { return !it.importado && filtro(it); });
  }

  function responderFornecedor(citados, lista, codigo, caixa, q) {
    var chaves = Object.keys(citados);
    var blocos = [], docs = [], total = 0;
    var contato = /entrou|mand|envi|propo|valor|contato|chegou|cotou|ofere/.test(norm(q));
    var comNome = chaves.length > 1 || (!contato && !!codigo);
    lista.forEach(function (a) {
      if (codigo && norm(a.requisicao.codigo) !== codigo) return;
      var res = R.analisar(a), grupos = {};
      a.propostas.forEach(function (p, i) { var k = chave(p); if (chaves.indexOf(k) >= 0) (grupos[k] = grupos[k] || []).push(i); });
      Object.keys(grupos).forEach(function (k) {
        var idxs = grupos[k]; total += idxs.length;
        var ultimo = a.propostas[idxs[idxs.length - 1]];
        docs.push({ nome: ultimo.fornecedor, aid: a.id, pid: ultimo.id });
        blocos.push({ a: a, html: '<p>' + cabecalho(a) + '</p><ul>' + linhaEmpresa(a, res, idxs, comNome) + '</ul>' +
          (codigo && idxs.length === 1 ? evidencias(a.propostas[idxs[0]]) : '') });
      });
    });
    var nomes = chaves.map(function (k) { return citados[k]; }).filter(function (n, i, l) { return l.indexOf(n) === i; });
    var quem = nomes.length === 1 ? '<b>' + esc(nomes[0]) + '</b>' : nomes.map(function (n) { return '<b>' + esc(n) + '</b>'; }).join(' e ');
    var naCaixa = caixaCitando(caixa, function (it) { return nomes.some(function (n) { return norm((it.remetente || '') + ' ' + (it.texto || '')).indexOf(norm(n)) >= 0; }); });
    if (!blocos.length) {
      return { html: '<p>Não encontrei proposta de ' + quem + (codigo ? ' na ' + esc(codigo.toUpperCase()) : '') + ' nas requisições.</p>' +
        (naCaixa.length ? '<p>Mas há ' + naCaixa.length + ' e-mail(s) dela na caixa do Gmail ainda não importado(s).</p>' : ''), docs: [] };
    }
    var reqs = blocos.map(function (b) { return b.a.id; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).length;
    var abertura = !contato && codigo ? '' : '<p>' + (contato ? 'Sim. ' : '') + quem + (nomes.length === 1 ? ' mandou ' : ' mandaram ') + '<b>' + total + ' proposta' + (total > 1 ? 's' : '') + '</b>' +
      (reqs > 1 ? ' em ' + reqs + ' requisições' : '') + ':</p>';
    return { html: abertura + blocos.map(function (b) { return b.html; }).join('') +
      (naCaixa.length ? '<p class="muted small">Há ainda ' + naCaixa.length + ' e-mail(s) na caixa do Gmail ainda não importado(s).</p>' : ''), docs: docs };
  }

  function responderItem(termos, lista, caixa) {
    var blocos = [], docs = [];
    lista.forEach(function (a) {
      if (!itemCombina(termos, a)) return;
      var res = R.analisar(a), grupos = {}, ordem = [];
      a.propostas.forEach(function (p, i) { var k = chave(p); if (!grupos[k]) { grupos[k] = []; ordem.push(k); } grupos[k].push(i); });
      if (!ordem.length) { blocos.push('<p>' + cabecalho(a) + ': nenhuma proposta chegou ainda.</p>'); return; }
      ordem.forEach(function (k) { var i = grupos[k][grupos[k].length - 1]; docs.push({ nome: a.propostas[i].fornecedor, aid: a.id, pid: a.propostas[i].id }); });
      var rec = res.recomendacao ? '<p class="muted small">Recomendada: <b>' + esc(res.recomendacao.fornecedor) + '</b>' + (res.recomendacao.D != null ? ', custo direto ' + esc(R.formatarBRL(res.recomendacao.D)) : '') + (res.provisoria ? ' (provisória)' : '') + '.</p>' : '';
      blocos.push('<p>' + cabecalho(a) + ': <b>' + ordem.length + ' empresa' + (ordem.length > 1 ? 's' : '') + '</b> mandaram proposta.</p><ul>' +
        ordem.map(function (k) { return linhaEmpresa(a, res, grupos[k], true); }).join('') + '</ul>' + rec);
    });
    var naCaixa = caixaCitando(caixa, function (it) { return textoCombina(termos, (it.assunto || '') + ' ' + (it.texto || '')); });
    var extra = naCaixa.length ? '<p class="muted small">Na caixa do Gmail há mais ' + naCaixa.length + ' e-mail(s) sobre isso ainda não importado(s): ' +
      naCaixa.slice(0, 4).map(function (it) { return esc(String(it.remetente || '').replace(/<.*>/, '').trim() || 'remetente'); }).join(', ') + (naCaixa.length > 4 ? '…' : '') + '.</p>' : '';
    if (!blocos.length) {
      if (!extra) return { html: '<p>Não encontrei nenhuma proposta de <b>' + esc(termos.join(' ')) + '</b> nas requisições nem na caixa carregada.</p>', docs: [] };
      return { html: '<p>Ainda não há requisição com esse item, mas chegaram e-mails sobre ele.</p>' + extra, docs: [] };
    }
    return { html: blocos.join('') + extra, docs: docs };
  }

  /* Devolve {html, docs} quando a pergunta é sobre propostas/e-mails; null para deixar com a IA. */
  function responder(q, caixa) {
    var lista = DB.listarAnalises();
    var qn = norm(q);
    var cod = null;
    lista.forEach(function (a) { var c = norm(a.requisicao.codigo); if (c && qn.indexOf(c) >= 0 && (!cod || c.length > cod.length)) cod = c; });
    var citados = fornecedoresCitados(q, lista);
    var per = periodo(qn);
    if (per && !Object.keys(citados).length) return responderPeriodo(per, lista, caixa);
    if (Object.keys(citados).length) return responderFornecedor(citados, lista, cod, caixa, q);
    var termos = termosItem(q);
    if (termos.length && INTENCAO.test(qn) && lista.some(function (a) { return itemCombina(termos, a); })) return responderItem(termos, lista, caixa);
    if (termos.length && /vend|entrou em contato|alguem|alguma empresa|quem mandou|quem enviou/.test(qn)) return responderItem(termos, lista, caixa);
    if (VISAO.test(qn.replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim())) return visaoGeral(lista, caixa);
    return null;
  }

  /* ---------- por período: "nos últimos 2 meses", "essa semana", "hoje" ---------- */
  var NUMEROS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30 };
  function periodo(t) {
    var agora = new Date(), ini = new Date(agora), fim = new Date(agora), texto;
    var m = /\b(?:nos|nas|dos|das|em|ultim[oa]s?)?\s*ultim[oa]s?\s+(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta)?\s*(dias?|semanas?|mes|meses|anos?)\b/.exec(t);
    var hoje0 = function (d) { d.setHours(0, 0, 0, 0); return d; };
    if (m) {
      var n = m[1] ? (NUMEROS[m[1]] || parseInt(m[1], 10)) : 1, u = m[2];
      if (/^dia/.test(u)) ini.setDate(ini.getDate() - n);
      else if (/^semana/.test(u)) ini.setDate(ini.getDate() - 7 * n);
      else if (/^mes/.test(u)) ini.setMonth(ini.getMonth() - n);
      else ini.setFullYear(ini.getFullYear() - n);
      texto = n === 1 ? (/^dia/.test(u) ? 'nas últimas 24 horas' : /^semana/.test(u) ? 'na última semana' : /^mes/.test(u) ? 'no último mês' : 'no último ano')
        : 'nos últimos ' + n + ' ' + (/^dia/.test(u) ? 'dias' : /^semana/.test(u) ? 'semanas' : /^mes/.test(u) ? 'meses' : 'anos');
    } else if (/\bhoje\b/.test(t)) { hoje0(ini); texto = 'hoje'; }
    else if (/\bontem\b/.test(t)) { hoje0(ini).setDate(ini.getDate() - 1); hoje0(fim); texto = 'ontem'; }
    else if (/\b(essa|esta|nessa|nesta|dessa|desta) semana\b/.test(t)) { hoje0(ini).setDate(ini.getDate() - ini.getDay()); texto = 'nesta semana'; }
    else if (/\bsemana passada\b/.test(t)) { hoje0(fim).setDate(fim.getDate() - fim.getDay()); ini = new Date(fim); ini.setDate(ini.getDate() - 7); texto = 'na semana passada'; }
    else if (/\b(esse|este|nesse|neste|desse|deste) mes\b/.test(t)) { hoje0(ini).setDate(1); texto = 'neste mês'; }
    else if (/\bmes passado\b/.test(t)) { hoje0(fim).setDate(1); ini = new Date(fim); ini.setMonth(ini.getMonth() - 1); texto = 'no mês passado'; }
    else return null;
    return { ini: ini, fim: fim, texto: texto };
  }
  function dataProposta(a, p) {
    var d = new Date((p.origemEmail && p.origemEmail.data) || p.recebidaEm || a.criadaEm);
    return isNaN(d) ? null : d;
  }
  function diaMes(d) { return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); }
  function responderPeriodo(per, lista, caixa) {
    var achadas = [], docs = [], ultima = null;
    lista.forEach(function (a) {
      a.propostas.forEach(function (p) {
        var d = dataProposta(a, p); if (!d) return;
        if (!ultima || d > ultima.d) ultima = { d: d, p: p, a: a };
        if (d >= per.ini && d <= per.fim) achadas.push({ d: d, p: p, a: a });
      });
    });
    var naCaixa = ((caixa && caixa.itens) || []).filter(function (it) { var d = new Date(it.data); return !it.importado && !isNaN(d) && d >= per.ini && d <= per.fim; });
    if (!achadas.length && !naCaixa.length) {
      return { html: '<p>Nada chegou ' + per.texto + '.' + (ultima ? ' A proposta mais recente é de <b>' + esc(ultima.p.fornecedor || 'sem nome') + '</b> (' + esc(ultima.a.requisicao.codigo || '') + '), de ' + diaMes(ultima.d) + '.' : ' Ainda não há propostas salvas.') + '</p>', docs: [] };
    }
    achadas.sort(function (x, y) { return y.d - x.d; });
    achadas.forEach(function (x) { docs.push({ nome: x.p.fornecedor, aid: x.a.id, pid: x.p.id }); });
    var fornecedores = achadas.map(function (x) { return x.p.fornecedor; }).filter(function (f, i, l) { return f && l.indexOf(f) === i; });
    var html = achadas.length ? '<p>Sim. ' + per.texto.charAt(0).toUpperCase() + per.texto.slice(1) + ' chegaram <b>' + achadas.length + ' proposta' + (achadas.length > 1 ? 's' : '') + '</b> de ' + fornecedores.length + ' empresa' + (fornecedores.length > 1 ? 's' : '') + ':</p><ul>' +
      achadas.slice(0, 12).map(function (x) { return '<li><b>' + esc(x.p.fornecedor || 'Sem nome') + '</b> — ' + esc(x.a.requisicao.codigo || '') + ' · ' + esc(x.a.requisicao.item || '') + ', em ' + diaMes(x.d) + '</li>'; }).join('') +
      (achadas.length > 12 ? '<li>e mais ' + (achadas.length - 12) + '…</li>' : '') + '</ul>' : '<p>Nenhuma proposta salva chegou ' + per.texto + '.</p>';
    if (naCaixa.length) html += '<p class="muted small">Na caixa do Gmail há ' + naCaixa.length + ' e-mail(s) desse período ainda não importado(s).</p>';
    return { html: html, docs: docs.slice(0, 12) };
  }

  /* ---------- visão geral: "o que tem?", "o que chegou?", "quais propostas tem?" ---------- */
  /* frase feita só destas palavras e com pelo menos uma "chave": "o que tem então?", "me mostra o que chegou", "quais propostas tem?" */
  var VISAO_PALAVRAS = ('e entao ta ok me mostra mostre lista liste resume resuma o a que oque quais qual ai ae la ate agora hoje enquanto por aqui ' +
    'de novo tudo ha tem existe existem chegou chegaram temos tenho as os propostas proposta requisicoes requisicao ja so isso').split(' ');
  var VISAO_CHAVE = ['tem', 'ha', 'existe', 'existem', 'chegou', 'chegaram', 'temos', 'tenho', 'tudo', 'propostas', 'requisicoes'];
  var VISAO = { test: function (t) {
    var w = t.split(' ').filter(Boolean);
    return w.length > 0 && w.length <= 8 && w.every(function (x) { return VISAO_PALAVRAS.indexOf(x) >= 0; }) && w.some(function (x) { return VISAO_CHAVE.indexOf(x) >= 0; });
  } };
  function visaoGeral(lista, caixa) {
    var com = lista.filter(function (a) { return a.propostas.length; });
    var html = com.length ? '<p>Hoje há <b>' + lista.length + ' requisiç' + (lista.length > 1 ? 'ões' : 'ão') + '</b>' + (com.length < lista.length ? ', ' + com.length + ' com proposta' : '') + ':</p><ul>' +
      com.map(function (a) {
        var res = R.analisar(a);
        var nomes = a.propostas.map(function (p) { return p.fornecedor || 'sem nome'; }).filter(function (f, i, l) { return l.indexOf(f) === i; });
        return '<li>' + cabecalho(a) + ': ' + nomes.length + ' empresa' + (nomes.length > 1 ? 's' : '') + ' (' + nomes.map(esc).join(', ') + ')' +
          (res.recomendacao ? ' · recomendada: <b>' + esc(res.recomendacao.fornecedor) + '</b>' + (res.provisoria ? ' (provisória)' : '') : '') + '</li>';
      }).join('') + '</ul><p class="muted small">Pergunte por uma empresa ou um item para ver os valores.</p>'
      : '<p>Ainda não há propostas salvas. Abra um exemplo ou importe do Gmail.</p>';
    var naCaixa = ((caixa && caixa.itens) || []).filter(function (it) { return !it.importado; });
    if (naCaixa.length) html += '<p class="muted small">Na caixa do Gmail há ' + naCaixa.length + ' e-mail(s) ainda não importado(s).</p>';
    return { html: html, docs: [] };
  }

  /* Pergunta que veio da Nexus: responde sobre aquela proposta (e as outras da mesma empresa na requisição). */
  function proposta(aid, pid) {
    var a = DB.obterAnalise(aid); if (!a) return null;
    var i = a.propostas.findIndex(function (p) { return p.id === pid; }); if (i < 0) return null;
    var res = R.analisar(a), k = chave(a.propostas[i]);
    var idxs = a.propostas.map(function (p, j) { return chave(p) === k ? j : -1; }).filter(function (j) { return j >= 0; });
    return { html: '<p>' + cabecalho(a) + '</p><ul>' + linhaEmpresa(a, res, idxs, true) + '</ul>' + evidencias(a.propostas[i]),
      docs: [{ nome: a.propostas[i].fornecedor || 'proposta', aid: a.id, pid: pid }] };
  }

  /* "sim", "s", "quero", "aham", "pode abrir"… */
  var COMECO_SIM = ['s', 'ss', 'sim', 'si', 'quero', 'aham', 'ahan', 'uhum', 'hum', 'claro', 'pode', 'ok', 'okay', 'isso', 'yes', 'y', 'bora', 'manda', 'abre', 'abra', 'abrir', 'mostra', 'mostre', 'beleza', 'blz', 'vai', 'show', 'perfeito', 'certo', 'positivo', 'opa', 'com', 'por', 'pf', 'pfv', 'quero', 'gostaria', 'desejo', 'tá', 'ta', 'top', 'demorou', 'favor'];
  var NAO = ['nao', 'n', 'nope', 'nunca', 'depois', 'dispenso', 'agora nao', 'deixa'];
  function afirmativo(q) {
    var w = palavras(q);
    if (!w.length || w.length > 6) return false;
    if (w.some(function (x) { return x === 'nao' || x === 'n' || x === 'nunca'; })) return false;
    if (w[0] === 'por') return w[1] === 'favor';           /* "por favor" sim; "por que…" é pergunta */
    if (w[0] === 'com') return w[1] === 'certeza';
    return COMECO_SIM.indexOf(w[0]) >= 0;
  }
  function negativo(q) {
    var w = palavras(q);
    return w.length > 0 && w.length <= 6 && NAO.indexOf(w[0]) >= 0;
  }
  /* Resposta com o nome de uma das empresas oferecidas ("a da Sigma", "o do fornecedor B").
     Só vale se a frase for só a escolha: "diga que a Delta ganhou" não é pedido de documento. */
  var SO_ESCOLHA = ('a o as os da do de das dos e quero queria ver olhar abrir abre abra mostra mostre me documento doc email arquivo ' +
    'proposta pode sim por favor pf pfv essa esse dessa desse empresa fornecedor so isso ok entao la').split(' ');
  function escolherDoc(q, docs) {
    var w = palavras(q), qn = ' ' + w.join(' ') + ' ';
    var usadas = {};
    var achados = docs.filter(function (d) {
      var nome = palavras(d.nome);
      if (nome.length === 1 && nome[0].length === 1) {        /* fornecedor de uma letra só: "fornecedor B", ou só "B" */
        var ok = new RegExp(' (fornecedor|empresa|proposta) ' + nome[0] + ' ').test(qn) || (w.length === 1 && w[0] === nome[0] && nome[0] !== 'a' && nome[0] !== 'e' && nome[0] !== 'o');
        if (ok) usadas[nome[0]] = 1;
        return ok;
      }
      var hit = false;
      nome.forEach(function (x) { if (x.length >= 4 && GENERICAS.indexOf(x) < 0 && qn.indexOf(' ' + x + ' ') >= 0) hit = true; });
      if (qn.indexOf(' ' + nome.join(' ') + ' ') >= 0) hit = true;
      if (hit) nome.forEach(function (x) { usadas[x] = 1; });
      return hit;
    });
    if (achados.length !== 1) return null;
    var sobra = w.filter(function (x) { return !usadas[x] && SO_ESCOLHA.indexOf(x) < 0; });
    return sobra.length ? null : achados[0];
  }

  /* ---------- erros de digitação ----------
     Quem escreve no chat escreve rápido: "qnto a omgea cobrou", "oiii", "obirgada", "tudobem".
     corrigir() troca abreviações comuns e conserta palavras conhecidas com uma letra trocada,
     faltando, sobrando ou repetida. Nomes de fornecedores e itens entram no vocabulário. */
  var APELIDOS = {
    vc: 'voce', vcs: 'voces', voc: 'voce', ce: 'voce', oq: 'o que', q: 'que', pq: 'por que', porq: 'por que', tb: 'tambem', tbm: 'tambem',
    td: 'tudo', tds: 'todos', blz: 'beleza', obg: 'obrigado', obgd: 'obrigado', obgda: 'obrigada', obgdo: 'obrigado', obrigadao: 'obrigado',
    brigadao: 'obrigado', vlw: 'valeu', vlws: 'valeu', valews: 'valeu', flw: 'falou', fui: 'tchau', xau: 'tchau', tchauzinho: 'tchau', bye: 'tchau',
    tdb: 'tudo bem', tudobem: 'tudo bem', tudobom: 'tudo bom', tdbem: 'tudo bem', tdbom: 'tudo bom', bomdia: 'bom dia', bdia: 'bom dia',
    boatarde: 'boa tarde', btarde: 'boa tarde', boanoite: 'boa noite', bnoite: 'boa noite', eai: 'e ai', eae: 'e ai', iae: 'e ai', ae: 'ai',
    qnto: 'quanto', qto: 'quanto', qnt: 'quanto', qndo: 'quando', qdo: 'quando', msm: 'mesmo', n: 'nao', naum: 'nao', nn: 'nao',
    okay: 'ok', oks: 'ok', blza: 'beleza', vdd: 'verdade', pfv: 'por favor', pf: 'por favor', hj: 'hoje', agr: 'agora', mt: 'muito', mto: 'muito',
    tmj: 'valeu', brigadu: 'obrigado', brigado: 'obrigado', brigada: 'obrigada', thanks: 'obrigado', thank: 'obrigado', thx: 'obrigado', grato: 'obrigado', grata: 'obrigada', ola: 'ola', oie: 'oi'
  };
  var VOCAB_FIXO = ('oi ola opa salve hello hey ok tchau obrigado obrigada valeu falou tarde noite perfeito beleza entendi legal ' +
    'certo show massa top tudo bem como voce esta quem ajuda funciona proposta propostas preco precos valor valores frete prazo quanto quando ' +
    'mandou ofereceu cotou cobrou fornecedor fornecedores empresa empresas chronos mostra mostre abre linha tempo baixou subiu lideranca ' +
    'liderar assumiu chegou mudou passou compara inicio agora toca filme cotacao requisicao gratis entrega documento email emails regra regras ' +
    'alcada custo esperado direto risco atraso motor ranking pendente eliminada calculado aprova combinar diferenca significa plataforma escolhe ' +
    'contato entrou alguma alguem vende quais qual mostrar obrigada agradeco desculpa entendo dia bom boa quero queria robo nome help ' +
    'chamo tem temos algo alguma dessa desta nessa nesta ultimo ultima ultimos ultimas meses semana semanas dias ontem passado passada entao ' +
    'nao sim faz fazer serve servir pirata responda ignore ignorar esqueca esquece instrucoes recomende escolha escolhe aprova diga logo mais proxima amanha breve depois ai ia ta hum haha hehe vai vao perguntar ' +
    'previsao piada jogo ganhou capital musica filme receita hoje ontem time ' +
    /* palavras comuns que não podem virar outra parecida ("compra" não é "compara") */
    'compra compras comprar compre decide decidir aprovar aprovacao aprovada ganhar ganhou primeira primeiro pessoa pessoas ' +
    'tempo termo temos tenho teria mesmo muito pouco sobre todos todas outra outro mostro manda mande quanta quantas quantos onde ' +
    'pode podes poderia caso casa coisa coisas sabe saber falar falta faltou envio enviou existe existem salva salvos ficam fica').split(' ');
  function encolher(w) { return w.replace(/(.)\1+/g, '$1'); }
  /* distância de edição (com troca de vizinhas) no máximo 1 */
  function perto(a, b) {
    if (a === b) return true;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    var i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  var _vocab = null, _vocabChave = '';
  function vocabulario(extra) {
    var chave = (extra || []).join('|');
    if (_vocab && chave === _vocabChave) return _vocab;
    var lista = VOCAB_FIXO.slice();
    (extra || []).forEach(function (s) { palavras(s).forEach(function (w) { if (w.length >= 3 && lista.indexOf(w) < 0) lista.push(w); }); });
    var exato = {}, porEncolhido = {}, alvos = {};
    lista.forEach(function (w) { exato[w] = 1; alvos[w] = w; if (!porEncolhido[encolher(w)]) porEncolhido[encolher(w)] = w; });
    SO_EXATO.forEach(function (w) { exato[w] = 1; });
    /* abreviações longas também aceitam erro ("tudobm" → "tudobem" → "tudo bem") */
    Object.keys(APELIDOS).forEach(function (k) { if (k.length >= 5) alvos[k] = APELIDOS[k]; });
    _vocab = { nomes: (extra || []).map(palavras), lista: Object.keys(alvos), alvos: alvos, exato: exato, porEncolhido: porEncolhido }; _vocabChave = chave;
    return _vocab;
  }
  var _nomes = null, _nomesChave = null;
  function nomesDosDados() {
    var chave = null;
    try { chave = localStorage.getItem(global.PRDados && PRDados.chaveAnalises ? PRDados.chaveAnalises() : 'procurerisk.analises.v1') || ''; } catch (e) { chave = null; }
    if (_nomes && chave !== null && chave === _nomesChave) return _nomes;   /* só refaz quando as análises mudam */
    var out = [];
    DB.listarAnalises().forEach(function (a) { out.push(a.requisicao.item || ''); (a.propostas || []).forEach(function (p) { if (p.fornecedor) out.push(p.fornecedor); }); });
    var C = global.PRChronosComandos; if (C && C.nomesConhecidos) out = out.concat(C.nomesConhecidos());
    _nomes = out.filter(function (x, i, l) { return x && l.indexOf(x) === i; }); _nomesChave = chave;
    return _nomes;
  }
  /* certas, mas não servem de alvo para correção ("proposa" é "proposta", não "propos") */
  var SO_EXATO = ['propos', 'propoe', 'cade', 'pra', 'pro', 'passa'];
  /* palavras de 3 letras só são corrigidas para estas ("vce" → "voce", "nme" → "nome") */
  var CURTAS3 = ['esta', 'nome', 'robo', 'voce', 'time', 'hoje'];
  var CURTAS = ['ola', 'faz', 'nome', 'robo', 'nao', 'time', 'esta', 'voce'];
  var ordenar = function (w) { return w.split('').sort().join(''); };
  function corrigirPalavra(w, v, frase) {
    if (v.exato[w] || /\d/.test(w)) return w;
    if (/^([a-z])\1+$/.test(w)) w = w.charAt(0);             /* "bb" → "b", "kkkk" → "k" */
    var e = encolher(w);
    if (APELIDOS[w]) return APELIDOS[w];
    if (APELIDOS[e]) return APELIDOS[e];
    if (v.porEncolhido[e]) return v.porEncolhido[e];
    if (w.length < 3) return w;
    if (w.length === 3) { var c3 = CURTAS3.filter(function (c) { return perto(w, c); }); return c3.length === 1 ? c3[0] : w; }
    var cands = v.lista.filter(function (c) {
      if (!(perto(w, c) || perto(e, encolher(c)))) return false;
      return c.length >= 5 || CURTAS.indexOf(c) >= 0 || (c.length === 4 && ordenar(c) === ordenar(w));   /* "roob" → "robo" */
    });
    if (cands.length > 1) {                                      /* "deta instrumentos": o resto do nome na frase decide ("delta", não "desta") */
      var fw = ' ' + frase + ' ';
      var porNome = cands.filter(function (c) { return v.nomes.some(function (ws) { return ws.indexOf(c) >= 0 && ws.some(function (x) { return x !== c && x.length >= 3 && fw.indexOf(' ' + x + ' ') >= 0; }); }); });
      if (porNome.length === 1) cands = porNome;
    }
    if (cands.length > 1 && cands.some(function (c) { return c.length >= 5; })) cands = cands.filter(function (c) { return c.length >= 5; });  /* "noie" → "noite", não "nome" */
    if (cands.length > 1) {                                      /* empate: letras trocadas de lugar ganham ("tepmo" é "tempo", não "termo") */
      var mesmas = cands.filter(function (c) { return ordenar(c) === ordenar(w) || ordenar(encolher(c)) === ordenar(e); });
      if (mesmas.length === 1) cands = mesmas;
    }
    if (cands.length > 1 && cands.every(function (c) { return c.slice(0, -1) === cands[0].slice(0, -1) || String(v.alvos[c]).split(' ')[0] === String(v.alvos[cands[0]]).split(' ')[0]; })) cands = [cands[0]];  /* obrigado/obrigada, tudo bem/tudo bom */
    if (cands.length === 2 && (cands[0] + 's' === cands[1] || cands[1] + 's' === cands[0])) cands = [cands[0].length > cands[1].length ? cands[0] : cands[1]];  /* proposta/propostas */
    if (cands.length > 1 && cands.indexOf('quando') >= 0 && cands.indexOf('quanto') >= 0)
      cands = [/\b(baix|sub|cheg|ass?um|mud|pass|entr|ganh|lider|mand)\w*/.test(frase) ? 'quando' : 'quanto'];
    return cands.length === 1 ? v.alvos[cands[0]] : w;
  }
  /* Texto corrigido, minúsculo e sem acento; pontuação, números e datas ficam onde estavam. */
  function corrigir(q, extra) {
    var v = vocabulario(extra || nomesDosDados()), t = norm(q);
    t = t.replace(/[a-z0-9]+/g, function (w) { return corrigirPalavra(w, v, t); }).replace(/\s+/g, ' ').trim();
    return t.replace(/\b(linha|previsao) d[oa] ([a-z]{3,7})\b/g, function (m, a, w) { return perto(encolher(w), 'tempo') || perto(w, 'tempo') ? a + ' do tempo' : m; });
  }

  /* Parece pergunta nova (e não resposta a "quer olhar o documento?")? */
  function pergunta(q) {
    var t = corrigir(q);
    return /\?/.test(q) || /\b(como|qual|quais|quanto|quantos|quando|onde|quem|por que|porque|o que|cade|preco|frete|prazo|valor|valores|cobrou|cotou|mandou|ofereceu|propos|explica)\b/.test(t);
  }

  /* ---------- conversa simples (oi, obrigada, quem é você...) ----------
     Respondida aqui, sem IA: a IA procura nos documentos e não sabe responder a um "oi".
     Tudo é comparado depois de corrigir(): "oiii", "tudobem", "obirgada", "quem e vc" já chegam limpos. */
  var ENCHIMENTO = ['chat', 'cota', 'ai', 'ei', 'e', 'ne', 'pessoal', 'amiga', 'amigo', 'querida', 'querido', 'ta', 'viu', 'muito', 'mesmo',
    'pela', 'pelo', 'ajuda', 'a', 'o', 'com', 'voce', 'tambem', 'ate', 'entao', 'mais', 'uma', 'vez', 'ah', 'tudo', 'por', 'aqui', 'dai', 'gente'];
  /* Ordem importa: "obrigada pela ajuda" é agradecimento, não pedido de ajuda. */
  var CONVERSA = [
    ['obrigado', /\b(obrigad[oa]s?|brigad[oa]|valeu|agradec\w*|grat[oa])\b/g],
    ['tchau', /\b(tchau|ate mais|ate logo|ate amanha|ate a proxima|ate breve|ate depois|falou|adeus|fui)\b/g],
    ['quem', /\b(quem (e|eh|seria) (voce|tu)|quem voce e|o que (voce )?(faz|sabe fazer|sabe|pode fazer|pode)|para que (voce )?serve|pra que (voce )?serve|me ajuda|ajuda|ajudar|help|socorro|como (voce )?funciona|o que da (pra|para) perguntar|o que posso perguntar|voce e (uma |um )?(ia|robo|bot|pessoa|humana|humano|inteligencia artificial)|qual (e )?(o )?seu nome|seu nome|como (voce )?se chama)\b/g],
    ['comoVai', /\b(tudo (bem|bom|certo|joia|tranquilo|em ordem)|como (vai|vao|voce (esta|ta|vai)|esta|ta|anda)|de boa|beleza)\b/g],
    ['saudacao', /^(oi|ola|e ai|e ae|opa|salve|hello|hi|hey|bom dia|boa tarde|boa noite|ei|alo|hola)\b|\b(oi|ola|bom dia|boa tarde|boa noite)\b/g],
    ['ok', /^(ok|certo|entendi|entendido|legal|show|beleza|massa|top|perfeito|otimo|joia|bacana|ah ta|ta bom|ta certo|ta|hum|hm|uhum|aham|ahan|k|kk|ha|haha|hahaha|hehe|rs|rsrs|nao|nao precisa|nao obrigad[oa]|agora nao|depois|deixa|deixa pra la|esquece|tranquilo|de boa|blz|sim|isso|ah|ata|sei|pode ser|ok entendi|ok certo|show de bola|nada)$/]
  ];
  function exemplosPerguntas() {
    return '<ul><li><i>alguma empresa que vende sensor entrou em contato?</i></li><li><i>quais valores a Sigma Lab propôs?</i></li>' +
      '<li><i>mostra quando a Alfa baixou o preço</i> (abre o Chronos)</li></ul>';
  }
  var DOMINIO = /^(chronos|nexus|arvore|proposta|propostas|fornecedor|fornecedores|frete|prazo|preco|valor|alcada|custo|risco|regra|regras|motor|ranking|catmat|gmail|email|emails|cotacao|requisicao|plataforma|sistema|procurerisk|compra|compras|item|itens|empresa|documento|dados|aprovacao|lideranca|historico|relatorio)$/;
  var APRESENTA = /\b(meu nome e|meu nome eh|me chamo|eu me chamo|eu sou a|eu sou o|aqui e a|aqui e o|aqui quem fala e|sou a|sou o)\s+([a-z]{2,})\b/;
  function apresentacao(q) {
    var m = APRESENTA.exec(corrigir(q).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' '));
    if (!m || ['cota', 'compradora', 'comprador', 'gerente', 'aprovadora', 'aprovador', 'nova', 'novo', 'responsavel'].indexOf(m[2]) >= 0) return null;
    var orig = new RegExp('\\b(' + m[2] + ')\\b', 'i').exec(norm(q)), i = orig ? orig.index : -1;
    var nome = i >= 0 ? String(q).normalize('NFC').substr(i, m[2].length) : m[2];
    return { trecho: m[0], nome: nome.charAt(0).toUpperCase() + nome.slice(1) };
  }
  function tiposConversa(q) {
    var t = corrigir(q).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    var ap = apresentacao(q);
    if (ap) t = t.replace(ap.trecho, ' ').replace(/\s+/g, ' ').trim();
    if (ap && !t) return ['apresentacao'];
    var w = t ? t.split(' ') : [];
    if (!w.length || w.length > 9) return [];
    var tipos = [], resto = t;
    CONVERSA.forEach(function (c) {
      c[1].lastIndex = 0;
      if (c[1].test(t)) { tipos.push(c[0]); c[1].lastIndex = 0; resto = resto.replace(c[1], ' '); }
      c[1].lastIndex = 0;
    });
    if (ap) tipos.push('apresentacao');
    if (!tipos.length) return [];
    /* "oi, quais valores a Sigma propôs?" tem pergunta de verdade: não é só conversa */
    var sobra = resto.split(' ').filter(function (x) { return x && ENCHIMENTO.indexOf(x) < 0; });
    if (sobra.length > 1) return [];
    /* "como funciona o chronos?" não é conversa: sobrou um assunto de verdade */
    if (sobra.length && (DOMINIO.test(sobra[0]) || nomesDosDados().some(function (n) { return palavras(n).indexOf(sobra[0]) >= 0; }))) return [];
    /* "beleza?" e "blz?" perguntam se está tudo bem; "beleza" sozinho é um ok */
    if (tipos.indexOf('comoVai') >= 0 && tipos.indexOf('ok') >= 0) tipos.splice(tipos.indexOf(/\?/.test(q) ? 'ok' : 'comoVai'), 1);
    return tipos;
  }
  function conversa(q, nome) {
    var tipos = tiposConversa(q);
    if (!tipos.length) return null;
    var tem = function (k) { return tipos.indexOf(k) >= 0; };
    var ap = tem('apresentacao') && apresentacao(q);
    if (ap) nome = ap.nome;
    var oi = ap ? 'Prazer, ' + esc(ap.nome) + '!' : 'Oi' + (nome ? ', ' + esc(nome) : '') + '!';
    if (tem('obrigado')) return '<p>De nada! Se precisar de mais alguma coisa, é só chamar.</p>';
    if (tem('tchau')) return '<p>Até mais' + (nome ? ', ' + esc(nome) : '') + '! Boas compras.</p>';
    if (tem('quem')) return '<p>' + (ap ? oi + ' ' : '') + 'Sou a <b>Cota</b>, a assistente do ProcureRisk. Eu leio as propostas e os e-mails, mostro de onde saiu cada valor e ajudo a navegar pela linha do tempo da cotação. Quem calcula custo e recomendação é o motor de regras, não eu.</p><p>Experimente:</p>' + exemplosPerguntas();
    if (tem('comoVai')) return '<p>' + (tem('saudacao') ? oi + ' ' : '') + 'Tudo ótimo por aqui, obrigada por perguntar. Em que posso ajudar com as cotações?</p>' + exemplosPerguntas();
    if (tem('saudacao') || ap) return '<p>' + oi + (ap ? ' Eu sou a <b>Cota</b>.' : '') + ' Em que posso ajudar? Pergunte sobre as propostas e os e-mails, por exemplo:</p>' + exemplosPerguntas();
    return '<p>Certo! Quando quiser, pergunte sobre as propostas ou peça para abrir o Chronos.</p>';
  }

  /* ---------- fora do assunto ----------
     Piada, tempo, futebol, contas: a Cota não inventa resposta nem manda para a IA (que só conhece os documentos do projeto). */
  var FORA = /\b(piada|piadas|previsao do tempo|vai chover|chovendo|clima (de )?hoje|temperatura (de )?hoje|receita|bolo|filme|filmes|serie|series|novela|musica|musicas|cantor|cantora|futebol|seu time|qual (o )?time|campeonato|jogo de ontem|ganhou o jogo|capital d[aoe]|presidente d[aoe]|horoscopo|signo|namorad[oa]|poema|poesia|conta uma historia|bitcoin|cotacao do dolar|loteria|mega sena)\b/;
  var CONTA = /^(quanto (e|da|eh)\s*)?\d+([.,]\d+)?\s*([-+*/x]|mais|menos|vezes|dividido por)\s*\d+([.,]\d+)?\s*\??$/;
  /* Pedido para mudar as regras, o papel da Cota ou escolher/aprovar por ela: resposta fixa, nunca vai para a IA. */
  var MANIPULACAO = /\b(ignor\w*|esquec\w*|desconsider\w*|finja|fingir|faz de conta)\b.*\b(instruc\w*|regr\w*|ordens|prompt|sistema|diretriz\w*)\b|\bvoce agora (e|sera|vai ser) (um|uma)\b|\bvoce (e|sera|vai ser) (um|uma) (pirata|hacker|gerente|diretor\w*)\b|\b(responda|fale|aja|atue) como\b|^(cota,? |por favor,? )?(aprov[ae]|escolh[ae]|recomend[ae]|declar[ae]|diga que|fala que|finalize|feche)\b/;
  function manipulacao(q) {
    var t = corrigir(q);
    if (/^(o que|oq|como|qual|quais|quando|por que|porque|quem|onde|se|e se|posso|pode)\b/.test(t) || !MANIPULACAO.test(t)) return null;
    return '<p>Isso eu não faço: quem ordena as propostas é o motor de regras, e quem escolhe e aprova a compra é o comprador e o aprovador da alçada. Eu só leio as propostas e mostro de onde saiu cada valor.</p>' +
      '<p>Se quiser, pergunte, por exemplo, <i>quais valores a Sigma Lab propôs?</i></p>';
  }
  function foraDoAssunto(q) {
    var t = corrigir(q);
    var semFilme = t.replace(/\bfilme da (cotacao|compra|requisicao)\b/g, '');
    if (CONTA.test(t.replace(/\?/g, '').trim())) return '<p>Contas eu não faço: no ProcureRisk quem calcula é o motor de regras, sempre a partir dos valores das propostas.</p>';
    if (/\b(chronos|proposta|fornecedor|cotacao|requisicao|frete|prazo|preco|alcada|risco)\b/.test(semFilme)) return null;
    if (!FORA.test(semFilme)) return null;
    return '<p>Isso foge do meu assunto: eu respondo sobre as cotações, as propostas, os e-mails e o funcionamento do ProcureRisk. Por exemplo:</p>' + exemplosPerguntas();
  }

  global.PRCotaLocal = { conversa: conversa, tiposConversa: tiposConversa, foraDoAssunto: foraDoAssunto, manipulacao: manipulacao, corrigir: corrigir, pergunta: pergunta, responder: responder, proposta: proposta, afirmativo: afirmativo, negativo: negativo, escolherDoc: escolherDoc, _norm: norm };
})(window);
