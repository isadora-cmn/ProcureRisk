/* ProcureRisk — e-mails do banco no passo Propostas (rota /api/emails, cotacao/emails_banco.py).
   Mostra os e-mails de propostas que o robô de coleta guardou e importa com um clique: a proposta
   entra na análise como as do Gmail, e a Cota lê preço, frete e prazo. Só leitura: nada é enviado.
   Reais mostra só os e-mails públicos; Simulados, só os fictícios com o código da requisição.
   O quadro entra logo depois do quadro do Gmail, sem mudar o app.js: um observador olha a tela. */
(function (global) {
  'use strict';

  var A = global.PRApp, DB = global.PRDados;
  if (!A || !DB || !A.view || global.__emailsBanco) return;
  global.__emailsBanco = true;
  if (!/^https?:$/.test(location.protocol)) return;   // aberto direto do arquivo: não há servidor

  var esc = A.esc, cache = {};

  function rota() {
    var h = (location.hash || '#/inicio').slice(2).split('/');
    return { nome: h[0], id: h[1], passo: Number(h[2]) || 1 };
  }
  function chave(a) { return DB.modo() + '|' + (DB.modo() === 'reais' ? '' : (a.requisicao.codigo || '').trim().toUpperCase()); }

  function carregar(a, forcar) {
    var k = chave(a), c = cache[k];
    if (c && !forcar && (c.carregando || Date.now() - c.em < 60000)) return c;   // depois de 1 minuto, lê de novo
    cache[k] = { carregando: true };
    var url = 'api/emails?modo=' + encodeURIComponent(DB.modo()) + '&codigo=' + encodeURIComponent((a.requisicao.codigo || '').trim());
    fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { st: r.status, d: d }; }); })
      .then(function (x) {
        cache[k] = x.st === 200 ? { dados: x.d } : x.st === 404 ? { semServidor: true } : { erro: x.d.erro || 'O servidor respondeu com erro (' + x.st + ').', semBanco: !!x.d.semBanco };
        cache[k].em = Date.now();
      })
      .catch(function () { cache[k] = { semServidor: true, em: Date.now() }; })
      .then(function () { var painel = document.getElementById('painel-emails-banco'); if (painel) painel.remove(); encaixar(); });
    return cache[k];
  }

  function jaNaAnalise(a, e) {
    return a.propostas.some(function (p) {
      return !p.excluida && ((p.origemEmail && p.origemEmail.id === 'banco-' + e.codigo) || (e.anexo && p.arquivo === e.anexo));
    });
  }
  function descricao(e) {
    var assunto = e.assunto || '';
    var partes = assunto.split(' – ');
    return partes.length > 2 ? partes[partes.length - 1] : (assunto || e.tema || '');
  }

  function html(a) {
    var est = carregar(a, false);
    if (est.semServidor) return '';   // demonstração online: sem servidor, sem quadro
    var reais = DB.modo() === 'reais', cod = (a.requisicao.codigo || '').trim();
    var h = '<section class="panel no-print" id="painel-emails-banco"><div class="panel-head"><div><h2>E-mails do banco</h2><p class="muted small">' +
      (reais ? 'Propostas públicas de verdade que o robô de coleta guardou.' : 'E-mails fictícios do projeto com o código ' + esc(cod || '(sem código)') + '.') +
      ' Importe com um clique: a Cota lê preço, frete e prazo, e você revisa. Só leitura: nada é enviado.</p></div></div>';
    if (est.carregando) return h + '<p class="muted">Lendo o banco…</p></section>';
    if (est.erro) return h + A.banner('info', est.semBanco ? 'Banco de dados desligado' : 'E-mails do banco indisponíveis', ' ' + esc(est.erro)) + '</section>';
    var lista = est.dados.emails || [];
    if (!lista.length) {
      var outros = (est.dados.codigos || []).map(function (c) { return esc(c.codigo) + ' (' + c.emails + ')'; }).join(', ');
      return h + '<p class="muted">' + (reais ? 'O banco ainda não tem e-mails públicos. Rode o robô: <code>python -m cotacao.coleta emails</code>.'
        : 'Nenhum e-mail do banco com o código ' + esc(cod || '(sem código)') + '.' + (outros ? ' Há e-mails para: ' + outros + '.' : ' Rode o robô: <code>python -m cotacao.coleta emails</code>.')) + '</p></section>';
    }
    var novos = lista.filter(function (e) { return !jaNaAnalise(a, e); }).length;   // importar todos só no Simulados: no Reais, cada e-mail é de um item diferente
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>Fornecedor</th><th>Proposta</th><th></th></tr></thead><tbody>' +
      lista.map(function (e) {
        var acao = jaNaAnalise(a, e) ? '<span class="chip chip-ok">Na análise</span>'
          : '<button class="btn btn-line btn-sm" type="button" data-act="banco-email-importar" data-cod="' + esc(e.codigo) + '">Importar</button>';
        var fonte = e.fonteUrl ? ' · <a href="' + esc(e.fonteUrl) + '" target="_blank" rel="noopener">fonte</a>' : '';
        return '<tr><td><strong>' + esc(e.fornecedor) + '</strong></td><td class="small">' + esc(descricao(e)) + (e.anexo ? '<br><span class="muted">' + esc(e.anexo) + '</span>' : '') + fonte + '</td><td style="text-align:right;white-space:nowrap">' + acao + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    if (!reais && novos > 1) h += '<div class="row" style="margin-top:10px"><button class="btn btn-line btn-sm" type="button" data-act="banco-email-todos">Importar os ' + novos + ' que faltam</button></div>';
    return h + '</section>';
  }

  /* Encaixa o quadro logo depois do quadro do Gmail, no passo 2 de uma análise. */
  function encaixar() {
    var r = rota();
    if (r.nome !== 'analise' || r.passo !== 2 || document.getElementById('painel-emails-banco')) return;
    var a = DB.obterAnalise(r.id);
    if (!a) return;
    var titulo = Array.prototype.find.call(A.view.querySelectorAll('section.panel h2'), function (h2) { return /Buscar propostas no Gmail/.test(h2.textContent); });
    var gmail = titulo && titulo.closest('section');
    if (!gmail) return;
    var conteudo = html(a);
    if (conteudo) gmail.insertAdjacentHTML('afterend', conteudo);
  }

  function importar(a, e) {
    var id = 'banco-' + e.codigo;   // removida da análise antes: pode entrar de novo
    if (a.gmail && Array.isArray(a.gmail.itens) && !jaNaAnalise(a, e)) a.gmail.itens = a.gmail.itens.filter(function (x) { return x !== id; });
    return A.importarDoGmail(a, { id: 'banco-' + e.codigo, texto: e.texto, arquivo: e.anexo || e.codigo + '.txt', assunto: e.assunto || '', data: null });
  }
  function acharEmail(a, codigo) {
    var est = cache[chave(a)];
    return est && est.dados ? (est.dados.emails || []).find(function (e) { return e.codigo === codigo; }) : null;
  }

  A.acoes['banco-email-importar'] = function (b) {
    var a = DB.obterAnalise(rota().id), e = a && acharEmail(a, b.getAttribute('data-cod'));
    if (!e) return;
    if (!importar(a, e)) return A.toast('Não entrou: já está na análise ou a análise chegou a 20 propostas.');
    DB.salvarAnalise(a);
    A.toast('Proposta de ' + e.fornecedor + ' importada do banco. Revise os campos.');
    A.rerender();
  };
  A.acoes['banco-email-todos'] = function () {
    var a = DB.obterAnalise(rota().id), est = a && cache[chave(a)];
    if (!est || !est.dados) return;
    var n = 0, sobra = 0;
    (est.dados.emails || []).forEach(function (e) { if (!jaNaAnalise(a, e)) { if (importar(a, e)) n++; else sobra++; } });
    if (n) DB.salvarAnalise(a);
    A.toast(n + ' proposta(s) importada(s) do banco. Revise os campos.' + (sobra ? ' ' + sobra + ' não entraram (limite de 20).' : ''));
    A.rerender();
  };

  new MutationObserver(encaixar).observe(A.view, { childList: true });
  global.addEventListener('hashchange', function () { cache = {}; setTimeout(encaixar, 0); });   // abrir a tela de novo lê o banco de novo
  encaixar();
})(window);
