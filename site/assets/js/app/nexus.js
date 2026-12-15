/* Nexus uses the same persisted analysis and eligibility rules as the wizard.
   A árvore navegável fica em nexus-canvas.js; aqui só escolhemos a requisição. */
(() => {
  const A = window.PRApp, DB = window.PRDados;

  A.telas.nexus = route => {
    const H = window.PRNexusHist, partes = location.hash.split('/');
    if (partes[2] === 'tema') return H.tema(decodeURIComponent(partes[3] || ''), decodeURIComponent(partes[4] || ''));
    if (partes[2] === 'fornecedores') return H.fornecedores(decodeURIComponent(partes[3] || ''), decodeURIComponent(partes[4] || ''));
    /* Só as requisições do período escolhido aparecem na lista (a aberta continua acessível). */
    const lim = H.limites(), todas = DB.listarAnalises();
    const noPeriodo = todas.filter(b => H.noPeriodo(new Date(b.criadaEm), lim));
    const a = route.id ? DB.obterAnalise(route.id) : DB.obterAnalise(A.estado.analise?.id) || noPeriodo[0];
    const list = a && !noPeriodo.some(b => b.id === a.id) ? [a].concat(noPeriodo.filter(b => b.id !== a.id)) : noPeriodo;
    A.topo('Árvore documental','ProcureRisk Nexus');
    if (!a) {
      A.view.innerHTML = '<section class="nx">' + H.barra('req') + '<div class="panel empty"><h2>Nenhuma requisição ' + A.esc(H.rotuloPeriodo()) + '</h2><p>Aumente o período, monte uma árvore por tema, importe propostas ou abra a demonstração com 13 fornecedores fictícios.</p><a class="btn btn-grad" href="#/nova">Nova requisição</a> <button class="btn btn-line" type="button" data-act="exemplo" data-ex="nexus">Demonstração do Nexus</button> <a class="btn btn-line" href="#/nexus/tema">Árvore por tema</a></div></section>';
      H.ligar(A.view);
      return;
    }
    A.estado.analise = a;
    const e = A.esc, req = a.requisicao, path = '#/analise/'+encodeURIComponent(a.id)+'/';
    const title = e(req.codigo || 'Cotação'), item = e([req.quantidade && req.quantidade+' ×',req.item].filter(Boolean).join(' '));
    A.view.innerHTML = `<section class="nx">${H.barra('req', `<span class="muted small">${list.length} requisiç${list.length===1?'ão':'ões'} no período</span>`)}
      <header><img width="54" src="assets/img/logo-simbolo.png" alt=""><div><h2>${title}</h2>${item}</div>
      <select class="select" ${list.length<=1?"hidden":""} aria-label="Requisição">${list.map(b=>`<option value="${e(b.id)}" ${b.id===a.id?'selected':''}>${e(b.requisicao.codigo || b.id)} · ${e(b.requisicao.item)}</option>`).join('')}</select>
      <button class="btn btn-line btn-sm" type="button" data-act="exemplo" data-ex="nexus" title="Carrega 13 fornecedores fictícios lidos pelo extrator">Demonstração</button></header>
      <div class="nxc-host"></div>
      <nav class="nx-links"><a href="${path}2">Propostas</a><a href="${path}3">Comparação</a><a href="${path}4">Risco</a><a href="#/assistente">Cota</a><a href="${path}5">Relatório</a></nav>
      ${H.blocoRequisicao(a)}</section>`;
    H.ligar(A.view);
    const nx = A.view.querySelector('.nx');
    nx.querySelector('header select').onchange = ev => A.ir('#/nexus/'+encodeURIComponent(ev.target.value));
    const canvas = window.PRNexusCanvas.montar(nx.querySelector('.nxc-host'), a, {telaCheia: H.telaCheia, aoSalvar: () => A.rerender()});
    /* #/nexus/ANALISE/PROPOSTA[/campo]: a Cota mandou abrir o documento (e o trecho) desta proposta. */
    const alvo = decodeURIComponent(partes[3] || ''), campo = decodeURIComponent(partes[4] || '');
    if (alvo && canvas.abrirProposta(alvo, campo)) history.replaceState(null, '', '#/nexus/' + encodeURIComponent(a.id));
  };
})();
