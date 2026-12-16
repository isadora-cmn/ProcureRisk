/* ProcureRisk — fontes públicas reais (somente referência; não alteram o ranking).
   - CNPJ: BrasilAPI (https://brasilapi.com.br), consultada direto do navegador.
   - Preços de compras públicas: API de Dados Abertos do Compras.gov.br,
     via servidor local (servidor.py), porque a API não aceita chamadas do navegador.
   Só o CNPJ ou o código do catálogo são enviados; nenhum dado da análise sai do navegador. */
(function (global) {
  'use strict';

  var TIMEOUT_MS = 20000;

  function comTempo(url, opcoes) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
    return fetch(url, Object.assign({ signal: ctrl ? ctrl.signal : undefined }, opcoes || {}))
      .finally(function () { if (t) clearTimeout(t); });
  }

  function servidorLocal() {
    if (location.protocol === 'file:') return Promise.resolve(false);
    return comTempo('api/status').then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  /* ---------- CNPJ ---------- */

  function cnpjValido(cnpj) {
    var c = String(cnpj || '').replace(/\D/g, '');
    if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
    function dv(base) {
      var pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      var s = 0; for (var i = 0; i < pesos.length; i++) s += Number(base[i]) * pesos[i];
      var r = s % 11; return r < 2 ? 0 : 11 - r;
    }
    return dv(c.slice(0, 12)) === Number(c[12]) && dv(c.slice(0, 13)) === Number(c[13]);
  }

  function formatarCNPJ(c) {
    c = String(c || '').replace(/\D/g, '');
    return c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c;
  }

  function consultarCNPJ(cnpj) {
    var c = String(cnpj || '').replace(/\D/g, '');
    if (!cnpjValido(c)) return Promise.reject(new Error('CNPJ inválido: confira os 14 dígitos.'));
    return comTempo('https://brasilapi.com.br/api/cnpj/v1/' + c)
      .then(function (r) {
        if (r.status === 404) throw new Error('CNPJ não encontrado na base pública.');
        if (!r.ok) throw new Error('A consulta pública respondeu com erro (' + r.status + ').');
        return r.json();
      })
      .then(function (d) {
        // Só dados da empresa. Dados de sócios (pessoas físicas) não são exibidos.
        return {
          cnpj: formatarCNPJ(d.cnpj),
          razaoSocial: d.razao_social || '—',
          nomeFantasia: d.nome_fantasia || '',
          situacao: d.descricao_situacao_cadastral || '—',
          dataSituacao: d.data_situacao_cadastral || '',
          abertura: d.data_inicio_atividade || '',
          cnae: d.cnae_fiscal ? d.cnae_fiscal + ' · ' + (d.cnae_fiscal_descricao || '') : '—',
          naturezaJuridica: d.natureza_juridica || '—',
          porte: d.porte || d.descricao_porte || '—',
          municipio: [d.municipio, d.uf].filter(Boolean).join(' / ') || '—',
          capitalSocial: typeof d.capital_social === 'number' ? d.capital_social : null,
          fonte: 'BrasilAPI (dados públicos da Receita Federal)',
          consultadoEm: new Date().toISOString()
        };
      })
      .catch(function (e) {
        if (e.name === 'AbortError') throw new Error('A consulta demorou demais. Tente de novo.');
        if (e instanceof TypeError) throw new Error('Sem conexão com a fonte pública. Verifique a internet.');
        throw e;
      });
  }

  /* ---------- Preços de compras públicas ---------- */

  function mediana(v) {
    var s = v.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function consultarPrecos(codigoCatmat) {
    var c = String(codigoCatmat || '').replace(/\D/g, '');
    if (!c) return Promise.reject(new Error('Informe o código do item no catálogo (CATMAT).'));
    return servidorLocal().then(function (ok) {
      if (!ok) {
        var e = new Error('Para consultar preços reais, abra a plataforma pelo servidor local: no terminal, rode "python servidor.py" dentro da pasta site e acesse http://localhost:8000/app.html.');
        e.semServidor = true;
        throw e;
      }
      return Promise.all([
        comTempo('api/precos?codigo=' + c).then(function (r) {
          if (!r.ok) throw new Error('A API de preços respondeu com erro (' + r.status + ').');
          return r.json();
        }),
        comTempo('api/catalogo?codigo=' + c).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      ]);
    }).then(function (res) {
      var d = res[0], cat = res[1];
      var doBanco = d.origem === 'banco';   // o servidor respondeu com os preços guardados no banco
      var itens = (d.resultado || []).filter(function (x) { return typeof x.precoUnitario === 'number' && x.precoUnitario > 0; });
      var precos = itens.map(function (x) { return x.precoUnitario; });
      var descricao = (cat && cat.resultado && cat.resultado[0] && cat.resultado[0].descricaoItem) ||
                      (itens[0] && itens[0].descricaoItem) || '';
      return {
        codigo: c,
        descricao: descricao,
        total: d.totalRegistros || itens.length,
        amostra: itens.length,
        estatisticas: precos.length ? {
          minimo: Math.min.apply(null, precos),
          maximo: Math.max.apply(null, precos),
          mediana: mediana(precos),
          media: precos.reduce(function (a, b) { return a + b; }, 0) / precos.length
        } : null,
        compras: itens.slice().sort(function (a, b) { return String(b.dataResultado).localeCompare(String(a.dataResultado)); }).map(function (x) {
          return {
            data: x.dataResultado || x.dataCompra || '',
            orgao: x.nomeOrgao || x.nomeUasg || '—',
            uf: x.estado || '',
            quantidade: x.quantidade,
            preco: x.precoUnitario,
            fornecedor: x.nomeFornecedor || '—',
            marca: x.marca || '',
            situacao: x.situacaoFornecedor || ''   // situação na Receita, quando o banco conhece o CNPJ
          };
        }),
        fonte: doBanco ? (d.fonte || 'Banco de dados local') + (d.aviso ? '. ' + d.aviso : '')
                       : 'Compras.gov.br — API de Dados Abertos, módulo Pesquisa de Preço',
        consultadoEm: doBanco && d.atualizadoEm ? d.atualizadoEm : new Date().toISOString(),
        origem: doBanco ? 'banco' : 'api'
      };
    });
  }

  /* ---------- Fornecedores reais do banco (robô de coleta) ---------- */

  function fornecedoresDoBanco() {
    return servidorLocal().then(function (ok) {
      if (!ok) {
        var e = new Error('Para ver os fornecedores do banco, abra a plataforma pelo servidor local: rode "python servidor.py" dentro da pasta site.');
        e.semServidor = true;
        throw e;
      }
      return comTempo('api/fornecedores').then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) {
            var e = new Error(d.erro || ('O servidor respondeu com erro (' + r.status + ').'));
            e.semBanco = !!d.semBanco;
            throw e;
          }
          return d;
        });
      });
    });
  }

  global.PRFontes = {
    servidorLocal: servidorLocal,
    cnpjValido: cnpjValido,
    formatarCNPJ: formatarCNPJ,
    consultarCNPJ: consultarCNPJ,
    consultarPrecos: consultarPrecos,
    fornecedoresDoBanco: fornecedoresDoBanco,
    EXEMPLOS_CATMAT: [
      { codigo: '464619', nome: 'Termo-higrômetro digital' },
      { codigo: '255181', nome: 'Pirômetro óptico digital' },
      { codigo: '317276', nome: 'Termo-higrômetro digital 9 V' },
      { codigo: '442790', nome: 'Termo-higrômetro, faixa 0 a 50 °C' }
    ]
  };
})(window);
