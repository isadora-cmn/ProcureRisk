/* Alertas de conflito entre propostas (não mudam as regras; avisam o comprador).
 * Duas propostas são da mesma empresa quando têm o mesmo CNPJ, o mesmo remetente de
 * e-mail (domínio corporativo ou endereço, em e-mails pessoais) ou o mesmo nome.
 * CNPJs diferentes separam, mesmo com nomes iguais.
 * - "repetida": mesma empresa, mesmos preço, frete e prazo;
 * - "conflitante": mesma empresa, valores diferentes.
 */
(function (global) {
  'use strict';
  var R = global.PRRegras;
  var DOMINIOS_PESSOAIS = ['gmail.com', 'googlemail.com', 'hotmail.com', 'outlook.com', 'live.com', 'yahoo.com', 'yahoo.com.br',
    'uol.com.br', 'bol.com.br', 'terra.com.br', 'icloud.com', 'proton.me', 'protonmail.com', 'ig.com.br'];

  function chaveEmail(remetente) {
    var m = /([A-Z0-9._%+-]+)@([A-Z0-9.-]+\.[A-Z]{2,})/i.exec(remetente || '');
    if (!m) return '';
    var dominio = m[2].toLowerCase();
    return DOMINIOS_PESSOAIS.indexOf(dominio) >= 0 ? (m[1] + '@' + dominio).toLowerCase() : dominio;
  }

  function identidade(p) {
    var cnpj = String(p.cnpj || '').replace(/\D/g, '');
    return {
      cnpj: cnpj.length === 14 ? cnpj : '',
      email: chaveEmail(p.origemEmail && p.origemEmail.remetente),
      nome: R.normalizarNome(p.fornecedor || '')
    };
  }

  function mesmaEmpresa(a, b) {
    if (a.cnpj && b.cnpj) return a.cnpj === b.cnpj;
    return Boolean((a.email && a.email === b.email) || (a.nome && a.nome === b.nome));
  }

  var CAMPOS = [
    { k: 'preco', rotulo: 'preço unitário', ler: function (v) { return R.parseDinheiro(v); }, fmt: function (v) { return v === null ? '—' : R.formatarBRL(v); } },
    { k: 'frete', rotulo: 'frete', ler: function (v) { return R.parseDinheiro(v); }, fmt: function (v) { return v === null ? '—' : R.formatarBRL(v); } },
    { k: 'prazo', rotulo: 'prazo', ler: function (v) { return R.parseInteiro(v); }, fmt: function (v) { return v === null ? '—' : v + ' dias'; } }
  ];

  function verificar(propostas) {
    var ativas = (propostas || []).filter(function (p) { return !p.excluida; });
    var ids = ativas.map(identidade);
    var pai = ativas.map(function (_, i) { return i; });
    function raiz(i) { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; }
    for (var i = 0; i < ativas.length; i++) {
      for (var j = i + 1; j < ativas.length; j++) if (mesmaEmpresa(ids[i], ids[j])) pai[raiz(j)] = raiz(i);
    }
    var grupos = {};
    ativas.forEach(function (p, i) { (grupos[raiz(i)] = grupos[raiz(i)] || []).push(p); });

    var alertas = [];
    Object.keys(grupos).forEach(function (g) {
      var ps = grupos[g];
      if (ps.length < 2) return;
      var diferencas = [];
      CAMPOS.forEach(function (c) {
        var vals = ps.map(function (p) { return c.ler(p[c.k]); });
        var unicos = vals.filter(function (v, i) { return vals.indexOf(v) === i; });
        if (unicos.length > 1) diferencas.push(c.rotulo + ': ' + vals.map(c.fmt).join(' / '));
      });
      var nome = ps[0].fornecedor;
      var origens = ps.map(function (p) { return p.arquivo; }).join(', ');
      alertas.push(diferencas.length ? {
        tipo: 'conflitante', ids: ps.map(function (p) { return p.id; }), fornecedor: nome, diferencas: diferencas,
        mensagem: nome + ' enviou ' + ps.length + ' propostas com valores diferentes (' + diferencas.join('; ') + '). ' +
          'Origem: ' + origens + '. Confirme com o fornecedor qual vale e exclua as outras.'
      } : {
        tipo: 'repetida', ids: ps.map(function (p) { return p.id; }), fornecedor: nome, diferencas: [],
        mensagem: nome + ' aparece ' + ps.length + ' vezes com os mesmos valores (' + origens + '). Exclua as cópias para não contar a mesma oferta duas vezes.'
      });
    });
    return alertas;
  }

  global.PRAlertas = { verificar: verificar, chaveEmail: chaveEmail };
})(window);
