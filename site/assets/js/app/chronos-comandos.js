/* ProcureRisk — comandos da Cota para o Chronos Espacial (specs/004-chronos-melhorias, melhoria 3).
   Interpretação por regras, sem IA: frases como "mostra quando a Alfa baixou o preço", "vai para 08/11",
   "toca", "pausa", "compara o início com agora" viram um comando estruturado.
   Só navegação: nenhum comando salva, apaga ou muda dados. Fora da tela do Chronos, a Cota abre o
   Chronos e deixa o comando guardado nesta aba (sessionStorage) para ele executar ao abrir. */
(function (global) {
  'use strict';

  var CHAVE = 'procurerisk.chronos.comando';
  var tirarAcento = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var GENERICAS = { de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, a: 1, o: 1, ltda: 1, sa: 1, me: 1, eireli: 1, comercio: 1, industria: 1, industrial: 1, fornecedor: 1, empresa: 1 };

  /* Nome do fornecedor citado na frase: casa por palavra significativa do nome (ex.: "alfa" em "Alfa Medição"). */
  function acharFornecedor(frase, nomes) {
    var f = ' ' + tirarAcento(frase).replace(/[^a-z0-9]+/g, ' ') + ' ';
    var melhor = null, nota = 0;
    (nomes || []).forEach(function (nome) {
      var n = tirarAcento(nome).replace(/[^a-z0-9]+/g, ' ').trim();
      if (!n) return;
      var pontos = f.indexOf(' ' + n + ' ') >= 0 ? 100 : 0;
      n.split(' ').forEach(function (p) { if (p.length >= 3 && !GENERICAS[p] && f.indexOf(' ' + p + ' ') >= 0) pontos += p.length; });
      if (pontos > nota) { nota = pontos; melhor = nome; }
    });
    return melhor;
  }

  /* dd/mm ou dd/mm/aaaa → fim daquele dia (hora local), em ISO. */
  function data(frase, anoPadrao) {
    var m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(frase);
    if (!m) return null;
    var ano = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : (anoPadrao || new Date().getFullYear());
    var d = new Date(ano, +m[2] - 1, +m[1], 23, 59, 59);
    if (isNaN(d) || d.getDate() !== +m[1]) return null;
    return d.toISOString();
  }
  function datas(frase, anoPadrao) {
    var out = [], re = /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, m;
    while ((m = re.exec(frase))) { var d = data(m[0], anoPadrao); if (d) out.push(d); }
    return out;
  }

  /* Texto → comando. nomes: fornecedores conhecidos. naTela: true quando o Chronos está aberto
     (aí "toca", "pausa" etc. bastam; fora dele é preciso falar do Chronos ou da linha do tempo). */
  function interpretar(texto, opcoes) {
    opcoes = opcoes || {};
    var t = tirarAcento(texto).trim();
    if (!t) return null;
    /* "como funciona o Chronos?", "pra que serve a linha do tempo?": pedido de explicação, não de navegação */
    if (/\b(como funciona|como e que funciona|pra que serve|para que serve|o que e|o que significa|o que faz|explica|explique|me explica|diferenca entre|por que)\b/.test(t)) return null;
    var falaDoChronos = /\b(chronos|linha do tempo|filme da (cotacao|compra|requisicao)|o filme|replay|historia da cotacao)\b/.test(t);
    var forn = acharFornecedor(texto, opcoes.nomes);
    var quando = /\bquando\b|\bmomento em que\b|\bhora em que\b/.test(t);

    if (quando && forn) {
      if (/\b(baix|reduz|diminu|desc)\w*/.test(t)) return { acao: 'buscar', tipo: 'preco_alterado', fornecedor: forn, sentido: -1, frase: forn + ' baixou o preço' };
      if (/\b(sub|aument|encarec)\w*/.test(t)) return { acao: 'buscar', tipo: 'preco_alterado', fornecedor: forn, sentido: 1, frase: forn + ' subiu o preço' };
      if (/\bpreco\b|\bvalor\b/.test(t)) return { acao: 'buscar', tipo: 'preco_alterado', fornecedor: forn, frase: forn + ' mudou o preço' };
      if (/\bfrete\b/.test(t)) return { acao: 'buscar', tipo: 'campo', campo: 'frete', fornecedor: forn, frase: 'o frete de ' + forn + ' mudou' };
      if (/\bprazo\b/.test(t)) return { acao: 'buscar', tipo: 'campo', campo: 'prazo', fornecedor: forn, frase: 'o prazo de ' + forn + ' mudou' };
      if (/\b(lider|primeir|assumiu|venc|ganh|recomend)\w*/.test(t)) return { acao: 'buscar', tipo: 'lider', fornecedor: forn, frase: forn + ' assumiu a liderança' };
      if (/\b(exclu|tir|remov)\w*/.test(t)) return { acao: 'buscar', tipo: 'proposta_excluida', fornecedor: forn, frase: forn + ' foi excluída' };
      if (/\brisco\b|\bpremissa\b/.test(t)) return { acao: 'buscar', tipo: 'risco', fornecedor: forn, frase: 'entrou a premissa de risco de ' + forn };
      if (/\b(revis|confirm)\w*/.test(t)) return { acao: 'buscar', tipo: 'proposta_revisada', fornecedor: forn, frase: 'o comprador revisou ' + forn };
      return { acao: 'buscar', tipo: 'proposta_recebida', fornecedor: forn, frase: 'chegou a proposta de ' + forn };
    }
    if (quando && /\b(recomendacao|lider)\w*\s+mud/.test(t)) return { acao: 'relevante', dir: 1, frase: 'próxima mudança relevante' };

    var ds = datas(t, opcoes.ano);
    if (/\bcompar/.test(t)) {
      if (ds.length >= 2) return { acao: 'comparar', de: ds[0], ate: ds[1], frase: 'comparar os dois dias' };
      return { acao: 'comparar', frase: 'comparar o início com o momento atual' };
    }
    if (ds.length && (/\b(vai|va|ir|leva|mostra|abre|volta|pula)\w*/.test(t) || falaDoChronos || opcoes.naTela)) return { acao: 'irPara', quando: ds[0], frase: 'ir para ' + /\d{1,2}\/\d{1,2}(\/\d{2,4})?/.exec(t)[0] };

    if (!opcoes.naTela && !falaDoChronos) return null;
    if (/\b(pausa|pause|para de tocar|parar|stop)\b/.test(t)) return { acao: 'pausar', frase: 'pausar' };
    if (/\b(toca|tocar|reproduz\w*|play|anima\w*|roda o filme)\b/.test(t)) return { acao: 'tocar', frase: 'reproduzir' };
    if (/\b(presente|agora|hoje|final|fim)\b/.test(t)) return { acao: 'presente', frase: 'voltar ao presente' };
    if (/\b(inicio|comeco|primeiro evento)\b/.test(t)) return { acao: 'evento', n: 0, frase: 'ir para o início' };
    var v = /\b(0[,.]5|1|2|5|10)\s*(x|vezes)\b/.exec(t);
    if (v && /\bveloc/.test(t)) return { acao: 'velocidade', v: parseFloat(v[1].replace(',', '.')), frase: 'velocidade ' + v[1] + '×' };
    if (/\b(proximo|seguinte)\b.*\b(relevante|importante)\b/.test(t)) return { acao: 'relevante', dir: 1, frase: 'próximo evento relevante' };
    if (/\banterior\b.*\b(relevante|importante)\b/.test(t)) return { acao: 'relevante', dir: -1, frase: 'evento relevante anterior' };
    if (/\b(proximo|avanca|seguinte)\b/.test(t)) return { acao: 'passo', dir: 1, frase: 'próximo evento' };
    if (/\b(anterior|volta um)\b/.test(t)) return { acao: 'passo', dir: -1, frase: 'evento anterior' };
    if (falaDoChronos) return { acao: 'abrir', frase: 'abrir o Chronos' };
    return null;
  }

  /* Fora do Chronos: escolhe a requisição (a que tem o fornecedor citado; senão a atual) e guarda o comando. */
  function escopoPara(cmd) {
    var DB = global.PRDados, A = global.PRApp;
    var lista = DB ? DB.listarAnalises() : [];
    if (cmd.fornecedor) {
      var alvo = tirarAcento(cmd.fornecedor);
      var a = lista.filter(function (x) { return (x.propostas || []).some(function (p) { return tirarAcento(p.fornecedor) === alvo; }); })[0];
      if (a) return a.id;
      if (nomesDemo().some(function (n) { return tirarAcento(n) === alvo; })) return 'demo';
    }
    var atual = A && A.estado && A.estado.analise;
    return atual ? atual.id : (lista[0] ? lista[0].id : 'demo');
  }
  function nomesDemo() {
    var T = global.PRTempo;
    if (!T) return [];
    return T.demonstracao().analise.propostas.map(function (p) { return p.fornecedor; });
  }
  function nomesConhecidos() {
    var DB = global.PRDados, nomes = {};
    (DB ? DB.listarAnalises() : []).forEach(function (a) { (a.propostas || []).forEach(function (p) { if (p.fornecedor) nomes[p.fornecedor] = 1; }); });
    nomesDemo().forEach(function (n) { nomes[n] = 1; });
    return Object.keys(nomes);
  }
  function guardar(cmd) { try { sessionStorage.setItem(CHAVE, JSON.stringify(cmd)); } catch (e) { /* sem sessionStorage: abre sem comando */ } }
  function retirar() {
    try { var c = JSON.parse(sessionStorage.getItem(CHAVE)); sessionStorage.removeItem(CHAVE); return c; } catch (e) { return null; }
  }

  global.PRChronosComandos = { interpretar: interpretar, acharFornecedor: acharFornecedor, escopoPara: escopoPara,
    nomesConhecidos: nomesConhecidos, guardar: guardar, retirar: retirar, CHAVE: CHAVE };
})(window);
