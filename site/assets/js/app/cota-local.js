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
    if (Object.keys(citados).length) return responderFornecedor(citados, lista, cod, caixa, q);
    var termos = termosItem(q);
    if (termos.length && INTENCAO.test(qn) && lista.some(function (a) { return itemCombina(termos, a); })) return responderItem(termos, lista, caixa);
    if (termos.length && /vend|entrou em contato|alguem|alguma empresa|quem mandou|quem enviou/.test(qn)) return responderItem(termos, lista, caixa);
    return null;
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

  /* Perguntas de "por quê" sobre uma requisição. A Cota consulta o motor (R.analisar) e explica com o
     resultado estruturado; cada resposta traz links que levam ao fornecedor, ao documento ou ao trecho
     na árvore do Nexus (#/nexus/ANALISE/PROPOSTA/campo). Nada é calculado fora do motor. */
  var NOME_CAMPO = { preco: 'preço unitário', frete: 'frete', prazo: 'prazo', quantidade: 'quantidade', cnpj: 'CNPJ', pagamento: 'pagamento', fornecedor: 'fornecedor' };
  function linkNexus(a, p, campo, txt) {
    return '<a href="#/nexus/' + encodeURIComponent(a.id) + '/' + encodeURIComponent(p.id) + (campo ? '/' + campo : '') + '">' + esc(txt) + '</a>';
  }
  function explicar(q, ctx) {
    var qn = ' ' + palavras(q).join(' ') + ' ';
    var a = ctx && ctx.aid ? DB.obterAnalise(ctx.aid) : null;
    if (!a) {
      var m = /\b(req)[-\s]?(\d{1,6})\b/i.exec(q);
      if (m) a = DB.listarAnalises().filter(function (x) { return norm(x.requisicao.codigo) === norm('req-' + m[2]); })[0] || null;
    }
    if (!a) return null;
    var quer = {
      rec: /por ?que|motivo|justific|explica/.test(qn) && /recomend|escolh|vencedor|ganh|indicad/.test(qn),
      elim: /elimin|descart|reprov| mais barat/.test(qn),
      falta: /falt|pendent|ausent|solicitar|pedir antes|antes de decidir|incomplet/.test(qn),
      vig: /vigente|valendo|qual proposta (vale|usar|esta|devo)/.test(qn),
      mudou: /mudou|diferenc|mudanc/.test(qn),
      origem: /de onde|comprova|origem|veio|trecho|evidenc/.test(qn),
      risco: /atras| e se |vantajos|equilibr|parametro|influenc|sensib|condic/.test(qn)
    };
    if (!Object.keys(quer).some(function (k) { return quer[k]; })) return null;
    var res = R.analisar(a), props = a.propostas, brl = R.formatarBRL, partes = [];
    var porId = function (id) { return props.filter(function (p) { return p.id === id; })[0]; };
    var alvo = ctx && ctx.pid ? porId(ctx.pid) : null;
    var rec = res.recomendacao, recP = rec ? porId(rec.id) : null;
    var rank = res.rankingEconomico || res.rankingBase;
    var valorRank = function (v) { return brl(v.E != null ? v.E : v.D); };
    var docs = [];
    var doc = function (p) { if (p && !docs.some(function (d) { return d.pid === p.id; })) docs.push({ nome: p.fornecedor || 'proposta', aid: a.id, pid: p.id }); };

    if (quer.rec) {
      if (!rec) partes.push('<p>Ainda não há recomendação na ' + esc(a.requisicao.codigo || 'requisição') + ': ' + (res.pendentes.length ? res.pendentes.length + ' proposta(s) pendente(s) e nenhuma válida.' : 'nenhuma proposta válida.') + '</p>');
      else {
        doc(recP);
        var h = '<p><b>' + linkNexus(a, recP, null, rec.fornecedor) + '</b> foi recomendada pelo motor porque tem o menor ' + (res.criterio === 'economico' ? 'custo esperado (custo total + chance de atraso × impacto)' : 'custo total (preço × quantidade + frete)') + ' entre as ' + res.validas.length + ' elegíveis.</p><ul>' +
          rank.slice(0, 3).map(function (v, n) { return '<li>' + (n + 1) + 'º ' + linkNexus(a, porId(v.id), null, v.fornecedor) + ' · ' + esc(valorRank(v)) + '</li>'; }).join('') + '</ul>';
        if (res.criterio === 'economico') h += '<p>As chances de atraso (p) e o impacto (L) são ' + (res.hipotetico ? 'hipóteses informadas pelo comprador' : 'dados históricos') + ', não valores lidos dos e-mails.</p>';
        if (res.difereDoBase) h += '<p>Só pelo custo total, a primeira seria ' + esc(res.rankingBase[0].fornecedor) + ' (' + esc(brl(res.rankingBase[0].D)) + '). O risco de atraso inverteu a ordem.</p>';
        if (res.provisoria) h += '<p>A recomendação é <b>provisória</b>: ainda há ' + res.pendentes.length + ' proposta(s) pendente(s).</p>';
        partes.push(h);
      }
    }
    if (quer.elim) {
      var comD = res.propostas.filter(function (v) { return v.D != null && v.situacao !== 'excluida'; }).sort(function (x, y) { return x.D < y.D ? -1 : x.D > y.D ? 1 : 0; });
      var barata = comD[0];
      var h2 = '';
      if (/ mais barat/.test(qn) && barata) {
        var pb = porId(barata.id);
        h2 += '<p>A proposta de menor custo total é a de ' + linkNexus(a, pb, null, barata.fornecedor) + ' (' + esc(brl(barata.D)) + '). ' +
          (rec && rec.id === barata.id ? 'Ela é a recomendada.' : 'Situação: ' + esc(situacao(res, barata)) + '.') + '</p>';
        doc(pb);
      }
      if (res.eliminadas.length) h2 += '<p>Eliminadas pelo motor:</p><ul>' + res.eliminadas.map(function (v) {
        var p = porId(v.id), campo = /prazo/i.test(v.motivos.join(' ')) ? 'prazo' : /quantidade/i.test(v.motivos.join(' ')) ? 'quantidade' : null;
        doc(p);
        return '<li>' + linkNexus(a, p, campo, v.fornecedor) + ': ' + esc(v.motivos.join(' ')) + (campo ? ' (clique para ver o trecho do ' + NOME_CAMPO[campo] + ')' : '') + '</li>';
      }).join('') + '</ul>';
      else if (!h2) h2 = '<p>Nenhuma proposta foi eliminada nesta requisição.</p>';
      partes.push(h2);
    }
    if (quer.falta) {
      var lista = res.pendentes.map(function (v) {
        var p = porId(v.id), sem = ['preco', 'frete', 'prazo'].filter(function (c) { return !String(p[c] || '').trim(); });
        return '<li>' + linkNexus(a, p, null, v.fornecedor) + ': ' + (sem.length ? 'pedir ' + sem.map(function (c) { return NOME_CAMPO[c]; }).join(', ') + '. ' : '') + esc(v.motivos.filter(function (x) { return !/não informado|não encontrado|ausente/i.test(x); }).slice(0, 2).join(' ')) + '</li>';
      });
      partes.push(lista.length ? '<p>Antes de decidir, falta resolver:</p><ul>' + lista.join('') + '</ul><p>Nada foi presumido: valor ausente nunca vira zero.</p>' : '<p>Nenhuma informação pendente: todas as propostas ativas estão completas e confirmadas.</p>');
    }
    if (quer.vig || quer.mudou) {
      var grupos = {};
      props.forEach(function (p) { var k = chave(p); (grupos[k] = grupos[k] || []).push(p); });
      var ks = alvo ? [chave(alvo)] : Object.keys(grupos).filter(function (k) { return grupos[k].length > 1; });
      if (!ks.length) partes.push('<p>Cada empresa mandou um documento só nesta requisição.</p>');
      ks.forEach(function (k) {
        var g = grupos[k], ativos = g.filter(function (p) { return !p.excluida && R.parseDinheiro(p.preco) !== null; });
        var h3 = '<p><b>' + esc(g[0].fornecedor) + '</b> — ' + g.length + ' documento(s):</p><ul>' + g.map(function (p) {
          return '<li>' + linkNexus(a, p, null, p.arquivo || 'documento') + ': ' + (p.excluida ? esc(p.motivoExclusao || 'fora do cálculo') : p.preco ? 'R$ ' + esc(p.preco) + '/un., ativa' : 'sem preço') + '</li>';
        }).join('') + '</ul>';
        h3 += ativos.length === 1 ? '<p>O motor usa ' + esc(ativos[0].arquivo || 'a proposta ativa') + '.</p>' : ativos.length > 1 ? '<p><b>Atenção:</b> há ' + ativos.length + ' propostas ativas com preço. Confirme a vigente no Nexus (“Usar como vigente”).</p>' : '<p>Nenhuma proposta com preço está ativa.</p>';
        if (quer.mudou) {
          var cp = g.filter(function (p) { return R.parseDinheiro(p.preco) !== null; });
          if (cp.length >= 2) {
            var x = cp[cp.length - 2], y = cp[cp.length - 1];
            var mud = ['preco', 'frete', 'prazo', 'quantidade', 'pagamento'].filter(function (c) { return String(x[c] || '') !== String(y[c] || ''); });
            h3 += '<p>Entre ' + esc(x.arquivo) + ' e ' + esc(y.arquivo) + ': ' + (mud.length ? mud.map(function (c) { return NOME_CAMPO[c] + ' ' + esc(x[c] || '—') + ' → ' + esc(y[c] || '—'); }).join('; ') : 'preço, frete e prazo iguais') + '.</p>';
          }
        }
        doc(ativos[ativos.length - 1] || g[g.length - 1]);
        partes.push(h3);
      });
    }
    if (quer.origem) {
      var p0 = alvo || recP;
      if (p0) {
        doc(p0);
        var ev = Object.keys(NOME_CAMPO).filter(function (c) { return p0.evidencias && p0.evidencias[c] && p0.evidencias[c] !== 'nome do arquivo'; });
        var v0 = res.propostas[props.indexOf(p0)];
        partes.push('<p>Na proposta de <b>' + esc(p0.fornecedor) + '</b> (' + esc(p0.arquivo || 'texto') + '), cada valor veio deste trecho:</p><ul class="cota-evid">' +
          (ev.length ? ev.map(function (c) { return '<li>' + esc(NOME_CAMPO[c]) + ' ' + esc(p0[c]) + ': ' + linkNexus(a, p0, c, '“' + p0.evidencias[c] + '”') + ' <small>(' + esc({ cota: 'lido pela Cota', extrator: 'leitura por regras', manual: 'digitado' }[(p0.origem || {})[c]] || 'origem não registrada') + ')</small></li>'; }).join('') : '<li>Nenhum trecho ligado a campos.</li>') + '</ul>' +
          (v0 && v0.D != null ? '<p>Custo total pelo motor: ' + esc(a.requisicao.quantidade) + ' × R$ ' + esc(p0.preco) + ' + frete R$ ' + esc(p0.frete) + ' = <b>' + esc(brl(v0.D)) + '</b>.</p>' : '<p>O custo total está em aberto: falta ' + ['preco', 'frete'].filter(function (c) { return !String(p0[c] || '').trim(); }).map(function (c) { return NOME_CAMPO[c]; }).join(' e ') + '.</p>'));
      }
    }
    if (quer.risco) {
      var econ = res.rankingEconomico;
      if (!econ || econ.length < 2) partes.push('<p>Para dizer o que acontece com atrasos, o motor precisa das premissas p (chance de atraso) e L (impacto) de todas as elegíveis. Teste no <a href="#/nexus/' + encodeURIComponent(a.id) + '">“E se?” do Nexus</a> ou informe no passo Risco.</p>');
      else {
        var v1 = econ[0], v2 = econ[1], Ls = R.pontoEquilibrio(v1.D, v1.risco.p, v2.D, v2.risco.p), marg = v2.E - v1.E, qn2 = R.parseInteiro(a.requisicao.quantidade);
        doc(porId(v1.id));
        var h4 = '<p>Hoje vence ' + linkNexus(a, porId(v1.id), null, v1.fornecedor) + ' (esperado ' + esc(brl(v1.E)) + '), seguida de ' + linkNexus(a, porId(v2.id), null, v2.fornecedor) + ' (' + esc(brl(v2.E)) + ').</p><ul>';
        if (Ls !== null) h4 += '<li>Ponto de equilíbrio: com impacto de atraso de <b>' + esc(brl(Ls)) + '</b> as duas empatam' + (v1.risco.p < v2.risco.p ? '; abaixo disso ' + esc(v2.fornecedor) + ' passa à frente.' : '; acima disso ' + esc(v2.fornecedor) + ' passa à frente.') + '</li>';
        if (marg > 0n && qn2) h4 += '<li>' + esc(v2.fornecedor) + ' passaria à frente se ' + esc(v1.fornecedor) + ' subisse o preço unitário em mais de ' + esc(brl(marg / BigInt(qn2))) + ' (ou o frete em mais de ' + esc(brl(marg)) + ').</li>';
        h4 += '<li>Se ' + esc(v1.fornecedor) + ' atrasar, o custo dela sobe o impacto L (' + esc(brl(v1.risco.L)) + '): ' + esc(brl(v1.D + v1.risco.L)) + ' no total.</li></ul><p>Quem pesa mais aqui: ' + (v1.D <= v2.D ? 'preço e risco a favor de ' + esc(v1.fornecedor) : 'a diferença de risco (p ' + esc(R.formatarProb(v1.risco.p)) + ' × ' + esc(R.formatarProb(v2.risco.p)) + '), que compensa o preço maior') + '. Veja a <a href="#/nexus/' + encodeURIComponent(a.id) + '">fronteira de decisão no Nexus</a>.</p>';
        partes.push(h4);
      }
    }
    if (!partes.length) return null;
    if (!docs.length && alvo) doc(alvo);
    return { html: partes.join(''), docs: docs.slice(0, 4) };
  }

  /* "sim", "s", "quero", "aham", "pode abrir"… */
  var COMECO_SIM = ['s', 'ss', 'sim', 'si', 'quero', 'aham', 'ahan', 'uhum', 'hum', 'claro', 'pode', 'ok', 'okay', 'isso', 'yes', 'y', 'bora', 'manda', 'abre', 'abra', 'abrir', 'mostra', 'mostre', 'beleza', 'blz', 'vai', 'show', 'perfeito', 'certo', 'positivo', 'opa', 'com', 'por', 'pf', 'pfv', 'quero', 'gostaria', 'desejo', 'tá', 'ta', 'top', 'demorou', 'favor'];
  var NAO = ['nao', 'n', 'nope', 'nunca', 'depois', 'dispenso', 'agora nao', 'deixa'];
  function afirmativo(q) {
    var w = palavras(q);
    if (!w.length || w.length > 6) return false;
    if (w.some(function (x) { return x === 'nao' || x === 'n' || x === 'nunca'; })) return false;
    return COMECO_SIM.indexOf(w[0]) >= 0;
  }
  function negativo(q) {
    var w = palavras(q);
    return w.length > 0 && w.length <= 6 && NAO.indexOf(w[0]) >= 0;
  }
  /* Resposta com o nome de uma das empresas oferecidas ("a da Sigma"). */
  function escolherDoc(q, docs) {
    var qn = ' ' + palavras(q).join(' ') + ' ';
    var achados = docs.filter(function (d) {
      return palavras(d.nome).some(function (w) { return w.length >= 4 && GENERICAS.indexOf(w) < 0 && qn.indexOf(' ' + w + ' ') >= 0; }) ||
        qn.indexOf(' ' + palavras(d.nome).join(' ') + ' ') >= 0;
    });
    return achados.length === 1 ? achados[0] : null;
  }

  global.PRCotaLocal = { responder: responder, proposta: proposta, explicar: explicar, afirmativo: afirmativo, negativo: negativo, escolherDoc: escolherDoc, _norm: norm };
})(window);
