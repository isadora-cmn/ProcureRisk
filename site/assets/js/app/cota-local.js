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

  /* ---------- conversa simples (oi, obrigada, quem é você...) ----------
     Respondida aqui, sem IA: a IA procura nos documentos e não sabe responder a um "oi". */
  var ENCHIMENTO = ['chat', 'cota', 'ai', 'ae', 'ei', 'hey', 'e', 'tudo', 'bem', 'blz', 'beleza', 'ne', 'pessoal', 'amiga', 'amigo', 'querida'];
  var CONVERSA = [
    ['saudacao', /^(oi+|ola+|eai|eae|e ai|e ae|opa|salve|hello|hi|hey|bom dia|boa tarde|boa noite|oi oi)\b/],
    ['comoVai', /\b(tudo bem|tudo bom|como vai|como voce esta|como vc esta|como ce ta|beleza)\b/],
    ['obrigado', /\b(obrigad[oa]|obg|brigad[oa]|valeu|vlw|agradec\w*)\b/],
    ['tchau', /\b(tchau|ate mais|ate logo|falou|flw|bye)\b/],
    ['quem', /\b(quem (e|eh) voce|quem e vc|quem voce e|o que (voce|vc) (faz|sabe|pode)|para que (voce|vc) serve|pra que (voce|vc) serve|ajuda|help|como (voce|vc) funciona|o que da pra perguntar)\b/]
  ];
  function exemplosPerguntas() {
    return '<ul><li><i>alguma empresa que vende sensor entrou em contato?</i></li><li><i>quais valores a Sigma Lab propôs?</i></li>' +
      '<li><i>mostra quando a Alfa baixou o preço</i> (abre o Chronos)</li></ul>';
  }
  function conversa(q, nome) {
    var w = palavras(q);
    if (!w.length || w.length > 8) return null;
    var qn = w.join(' ');
    var tipos = CONVERSA.filter(function (c) { return c[1].test(qn); }).map(function (c) { return c[0]; });
    if (!tipos.length) return null;
    /* "oi, quais valores a Sigma propôs?" tem pergunta de verdade: não é só conversa */
    var resto = w.filter(function (x) { return ENCHIMENTO.indexOf(x) < 0 && !CONVERSA.some(function (c) { return c[1].test(x); }); });
    if (tipos.indexOf('quem') < 0 && resto.length > 2) return null;
    var oi = 'Oi' + (nome ? ', ' + esc(nome) : '') + '!';
    if (tipos.indexOf('quem') >= 0) return '<p>Sou a <b>Cota</b>, a assistente do ProcureRisk. Eu leio as propostas e os e-mails, mostro de onde saiu cada valor e ajudo a navegar pela linha do tempo da cotação. Quem calcula custo e recomendação é o motor de regras, não eu.</p><p>Experimente:</p>' + exemplosPerguntas();
    if (tipos.indexOf('obrigado') >= 0) return '<p>De nada! Se precisar de mais alguma coisa, é só chamar.</p>';
    if (tipos.indexOf('tchau') >= 0) return '<p>Até mais' + (nome ? ', ' + esc(nome) : '') + '! Boas compras.</p>';
    if (tipos.indexOf('comoVai') >= 0) return '<p>' + (tipos.indexOf('saudacao') >= 0 ? oi + ' ' : '') + 'Tudo ótimo por aqui, obrigada por perguntar. Em que posso ajudar com as cotações?</p>' + exemplosPerguntas();
    return '<p>' + oi + ' Em que posso ajudar? Pergunte sobre as propostas e os e-mails, por exemplo:</p>' + exemplosPerguntas();
  }

  global.PRCotaLocal = { conversa: conversa, responder: responder, proposta: proposta, afirmativo: afirmativo, negativo: negativo, escolherDoc: escolherDoc, _norm: norm };
})(window);
