/* Nexus uses the same persisted analysis and eligibility rules as the wizard. */
(() => {
  const A = window.PRApp, DB = window.PRDados, R = window.PRRegras;
  const e = A.esc, money = n => n == null ? 'Em revisão' : R.formatarBRL(n);
  const name = result => result.recomendacao?.fornecedor || 'Sem recomendação';
  const ORIGEM = {extrator:'leitura por regras', cota:'lida pela Cota', manual:'digitado'};
  const groupKey = p => p.cnpj?.replace(/\D/g,'') || p.fornecedor?.trim().toLowerCase() || p.id;
  const icon = '<svg width="48" height="48" viewBox="0 0 40 40" fill="none" stroke="#829cc9" stroke-width="2"><path d="M20 2 36 11V29L20 38 4 29V11Z M4 11 20 20 36 11 M20 20V38"/></svg>';

  async function original(p, area) {
    area.textContent = 'Buscando o anexo no Gmail…';
    try {
      const res = await fetch('/api/gmail/original?id=' + encodeURIComponent(p.origemEmail.id), {cache:'no-store'});
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !/^(application\/pdf|text\/plain)/.test(type)) throw Error();
      if (type.startsWith('text/')) {
        area.textContent = await res.text();
        area.scrollIntoView({block:"nearest"});
      } else {
        const url = URL.createObjectURL(await res.blob());
        if (!area.isConnected || !area.closest('dialog').open) return URL.revokeObjectURL(url);
        area.innerHTML = '<a download="proposta.pdf" href="'+url+'">Baixar PDF</a><iframe title="Proposta original" src="'+url+'"></iframe>';
        area.scrollIntoView({block:"nearest"});
        area.closest('dialog').addEventListener('close', () => URL.revokeObjectURL(url), {once:true});
      }
    } catch {
      area.textContent = 'Anexo indisponível. Confira a conexão com o Gmail ou consulte o texto importado.';
    }
  }

  A.telas.nexus = route => {
    const H = window.PRNexusHist, partes = location.hash.split('/');
    if (partes[2] === 'tema') return H.tema(decodeURIComponent(partes[3] || ''), decodeURIComponent(partes[4] || ''));
    if (partes[2] === 'chronos') return window.PRNexusEspacial.tela(decodeURIComponent(partes[3] || ''));  // endereço antigo do Chronos 3D
    if (partes[2] === 'espacial') return window.PRNexusEspacial.tela(decodeURIComponent(partes[3] || ''));
    if (partes[2] === 'fornecedores') return H.fornecedores(decodeURIComponent(partes[3] || ''), decodeURIComponent(partes[4] || ''));
    /* Só as requisições do período escolhido aparecem na lista (a aberta continua acessível). */
    const lim = H.limites(), todas = DB.listarAnalises();
    const noPeriodo = todas.filter(b => H.noPeriodo(new Date(b.criadaEm), lim));
    const a = route.id ? DB.obterAnalise(route.id) : DB.obterAnalise(A.estado.analise?.id) || noPeriodo[0];
    const list = a && !noPeriodo.some(b => b.id === a.id) ? [a].concat(noPeriodo.filter(b => b.id !== a.id)) : noPeriodo;
    A.topo('Árvore documental','ProcureRisk Nexus');
    if (!a) {
      A.view.innerHTML = '<section class="nx">' + H.barra('req') + '<div class="panel empty"><h2>Nenhuma requisição ' + A.esc(H.rotuloPeriodo()) + '</h2><p>Aumente o período, monte uma árvore por tema ou importe propostas.</p><a class="btn btn-grad" href="#/nova">Nova requisição</a> <a class="btn btn-line" href="#/nexus/tema">Árvore por tema</a></div></section>';
      H.ligar(A.view);
      return;
    }
    A.estado.analise = a;
    const req = a.requisicao, base = R.analisar(a), path = '#/analise/'+encodeURIComponent(a.id)+'/';
    let result = base, zoom = 1;
    const groups = new Map();
    a.propostas.forEach((p,i) => {
      const k = groupKey(p);
      if (!groups.has(k)) groups.set(k,[]);
      groups.get(k).push(i);
    });
    const title = e(req.codigo || 'Cotação'), item = e([req.quantidade && req.quantidade+' ×',req.item].filter(Boolean).join(' '));
    A.view.innerHTML = `<section class="nx">${H.barra('req', `<span class="muted small">${list.length} requisiç${list.length===1?'ão':'ões'} no período</span>`)}
      <header><img width="54" src="assets/img/logo-simbolo.png" alt=""><div><h2>${title}</h2>${item}</div>
      <select class="select" ${list.length<=1?"hidden":""} aria-label="Requisição">${list.map(b=>`<option value="${e(b.id)}" ${b.id===a.id?'selected':''}>${e(b.requisicao.codigo || b.id)} · ${e(b.requisicao.item)}</option>`).join('')}</select>
      <button class="btn btn-line" id="tree">Árvore</button><button class="btn btn-line" id="summary">Resumo</button></header>
      <div class="viewport"><div class="branches"></div></div>
      <footer><button aria-label="Reduzir">−</button><button>100%</button><button aria-label="Ampliar">+</button>
      <button>Simular risco</button><button>Tela cheia</button>
      <a href="${path}2">Propostas</a><a href="${path}3">Comparação</a><a href="#/assistente">Cota</a><a href="${path}5">Relatório</a></footer>
      ${H.blocoRequisicao(a)}
      <dialog></dialog></section>`;
    H.ligar(A.view);
    const nx = A.view.querySelector('.nx'), find = s => nx.querySelector(s);
    const dialog = find('dialog'), branches = find('.branches');
    find('header select').onchange = ev => A.ir('#/nexus/'+encodeURIComponent(ev.target.value));
    function show(html) {
      if (dialog.open) dialog.close();
      dialog.innerHTML = '<button class="btn btn-line" autofocus>Fechar</button>'+html;
      dialog.firstChild.onclick = () => dialog.close();
      dialog.showModal();
      dialog.scrollTop = 0;
    }
    function status(v) {
      if (result.recomendacao?.id === v.id) return result.provisoria ? 'Provisória' : 'Recomendado';
      return {valida:'Válida',eliminada:'Eliminada',pendente:'Para revisar',excluida:'Excluída'}[v.situacao];
    }
    function details(i) {
      const p = a.propostas[i], v = result.propostas[i], mail = p.origemEmail || {};
      const mid = /^[a-f0-9]{6,32}(:\d+)?$/.test(mail.id) && mail.id.split(':')[0];
      const docs = groups.get(groupKey(p));
      show(`<h2>${e(p.fornecedor || 'Proposta')}</h2>
        <p>${e([mail.remetente,mail.data,mail.assunto].filter(Boolean).join(' · ') || req.item)}</p>
        <div>${docs.map(j=>`<button class="btn btn-line" data-doc="${j}" ${i===j?'disabled':''}>${e(a.propostas[j].arquivo || 'Documento '+(j+1))}</button>`).join('')}</div>
        <h3>${status(v)} · ${money(v.D)}</h3>
        <p>${e((v.motivos || []).join(' · '))}</p>
        <p>Preço unitário × ${e(req.quantidade)} + frete · Limite de ${e(req.prazoMaximo)} dias</p>
        ${Object.entries({preco:'Preço un. (R$)',frete:'Frete (R$)',prazo:'Prazo (dias)',quantidade:'Quantidade',pagamento:'Pagamento',cnpj:'CNPJ'}).map(([k,label])=>`<p><strong>${label}</strong> · ${e(p[k] || '—')} <small>${e(ORIGEM[p.origem?.[k]] || p.origem?.[k] || '')}</small>
        ${p.evidencias?.[k]?`<button class="evidence" data-key="${k}">“${e(p.evidencias[k])}”</button>`:''}</p>`).join('')}
        ${mid?`<a target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/u/0/#all/${mid}">Abrir e-mail no Gmail ↗</a>`:''}
        <button class="btn btn-line" id="ask">Perguntar à Cota</button> <button class="btn btn-grad" id="read">${mid && mail.id.includes(':')?'Ler documento completo':'Ler texto importado'}</button>
        <details><summary>Texto importado e evidências</summary><pre></pre></details><div class="original"></div>`);
      dialog.querySelectorAll('[data-doc]').forEach(b=>b.onclick=()=>details(+b.dataset.doc));
      const pre = find('pre'), text = p.texto || 'Sem texto disponível.';
      pre.textContent = text;
      find('#ask').onclick = () => { dialog.close(); A.perguntarNexus(req.codigo,p.fornecedor,a.id,p.id); };
      find('#read').onclick = () => {
        if (mid && mail.id.includes(':')) original(p,find('.original'));
        else { pre.parentElement.open = true; pre.scrollIntoView({block:'nearest'}); }
      };
      dialog.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{
        const s = p.evidencias[b.dataset.key], start = text.indexOf(s);
        pre.parentElement.open = true;
        pre.textContent = text;
        if (start < 0) return A.toast('Trecho literal não localizado.');
        const mark = document.createElement('mark');
        mark.textContent = s;
        pre.replaceChildren(text.slice(0,start),mark,text.slice(start+s.length));
        mark.scrollIntoView({block:'center'});
      });
    }
    function summary() {
      show(`<h2>${title} · ${item}</h2><p>${result===base?'Análise salva':'Simulação temporária'} · ${result.provisoria?'Resultado provisório':'Recomendação'} · <strong>${e(name(result))}</strong></p>
        <p>${result.rankingEconomico?'Custo esperado = direto + probabilidade × impacto':'Custo direto = preço unitário × quantidade + frete'}</p>
        ${(result.rankingEconomico || result.rankingBase).map(v=>`<button class="evidence" data-i="${a.propostas.findIndex(p=>p.id===v.id)}">${e(v.fornecedor)} · ${money(v.E ?? v.D)} · ${v.prazo} dias</button>`).join('')}
        <p>${result.pendentes.length} pendentes · ${result.eliminadas.length} eliminadas · ${result.excluidas.length} excluídas</p>
        <p>Alçada indicativa · ${e(result.alcada?.papel || '—')}</p><a href="${path}5">Relatório da análise salva</a>`);
      dialog.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>details(+b.dataset.i));
    }
    function draw() {
      branches.innerHTML = `<button class="root">${icon}<strong>${title}</strong><span>${item}</span></button>
        ${result!==base?`<button class="scenario">Hipótese · ${e(name(base))} → ${e(name(result))} · Restaurar</button>`:''}
        <div class="leaves">${Array.from(groups.values(),docs=>{
          const i = docs.find(j=>result.propostas[j].id===result.recomendacao?.id) ?? docs.find(j=>result.propostas[j].situacao==="valida") ?? docs[0];
          const p = a.propostas[i], v = result.propostas[i];
          return `<div><button class="leaf" data-i="${i}"><span class="paper">${e((p.texto || '').slice(0,95))}<b>${docs.length>1?docs.length+' docs':/\.pdf$/i.test(p.arquivo)?'PDF':/\.csv$/i.test(p.arquivo)?'CSV':'TXT'}</b></span>
          <span><strong>${e(p.fornecedor || 'Sem nome')}</strong><em>${money(v.D)}</em><small class="${v.situacao} ${result.recomendacao?.id===v.id?'recommended':''}" >${status(v)}</small>${p.cota?.estado==='lida'?' <small class="cota">Lida pela Cota</small>':''}
          ${zoom>1.1?`<br>${e(p.prazo || '—')} dias · ${e(p.arquivo)}`:''}</span></button></div>`;
        }).join('')}</div>
        ${groups.size?'':`<div class="nx-vazio"><div class="folha-vazia"><span>?</span></div><h3>Nenhuma proposta nesta requisição ainda</h3><p>Cada fornecedor vira um galho assim que a proposta chega. A Cota lê o e-mail e mostra de onde saiu cada valor.</p><div class="row"><a class="btn btn-grad" href="#/caixa">Importar do Gmail</a><a class="btn btn-line" href="${path}2">Colar texto ou enviar arquivo</a></div></div>`}`;
      const leaves = find('.leaves');
      leaves.classList.toggle('many',groups.size > 3);
      branches.querySelector('.root').onclick = summary;
      if (result!==base) find('.scenario').onclick = ()=>{result=base;draw();};
      branches.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>details(+b.dataset.i));
    }
    function simulate() {
      if (!base.validas.length) return show('<h2>Simular risco</h2><p>Confirme pelo menos uma proposta válida.</p><a href="'+path+'2">Revisar propostas</a>');
      show(`<h2>Simular risco de atraso</h2><p>Hipótese temporária para todas as propostas válidas. A análise salva permanece igual.</p>
        <form>${base.validas.map(v=>`<fieldset><legend>${e(v.fornecedor)} · ${money(v.D)}</legend>
        <label>Probabilidade (0 a 1)<input class="input" required value="${e(a.riscos?.[v.id]?.p ?? '')}"></label>
        <label>Impacto (R$)<input class="input" required value="${e(a.riscos?.[v.id]?.L ?? '')}"></label></fieldset>`).join('')}
        <p role="alert"></p><button class="btn btn-grad">Recalcular árvore</button></form>`);
      find('form').onsubmit = ev=>{
        ev.preventDefault();
        const inputs = dialog.querySelectorAll('input'), riscos = {};
        base.validas.forEach((v,i)=>riscos[v.id]={p:inputs[2*i].value,L:inputs[2*i+1].value,fonte:'Simulação Nexus',natureza:'Hipótese'});
        const trial = R.analisar({...a,riscos});
        if (!trial.rankingEconomico) {
          find('[role=alert]').textContent = trial.riscoIncompleto.map(v=>v.fornecedor+' · '+v.erros.join(' ')).join(' ');
          return;
        }
        result = trial;
        dialog.close();
        draw();
      };
    }
    const controls = nx.querySelectorAll('footer button');
    function scale(z) {
      zoom = Math.min(1.6,Math.max(.5,z));
      branches.style.zoom = zoom;
      controls[1].textContent = Math.round(zoom*100)+'%';
      draw();
    }
    controls[0].onclick = ()=>scale(zoom-.2);
    controls[1].onclick = find('#tree').onclick = ()=>scale(1);
    controls[2].onclick = ()=>scale(zoom+.2);
    controls[3].onclick = simulate;
    controls[4].onclick = H.telaCheia;
    find('#summary').onclick = summary;
    draw();
    /* #/nexus/ANALISE/PROPOSTA: a Cota mandou abrir o documento desta proposta. */
    const alvo = decodeURIComponent((location.hash.split('/')[3] || ''));
    const k = alvo ? a.propostas.findIndex(p=>p.id===alvo) : -1;
    if (k >= 0) { details(k); find('#read').click(); }
  };
})();
