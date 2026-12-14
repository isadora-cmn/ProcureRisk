/* Leitura de propostas em PDF no navegador (pdf.js 3.11.174, copiado em assets/js/vendor/pdfjs).
 * Só extrai o texto: o PDF não é desenhado nem executado. O texto segue para o mesmo
 * extrator dos e-mails, com evidência e revisão humana. PDF digitalizado (só imagem)
 * não tem texto: o comprador digita os dados.
 */
(function (global) {
  'use strict';

  var BASE = 'assets/js/vendor/pdfjs/';
  var LIMITE_BYTES = 5 * 1024 * 1024;
  var LIMITE_PAGINAS = 20;
  var carregando = null;

  function carregarBiblioteca() {
    if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
    if (carregando) return carregando;
    carregando = new Promise(function (ok, falha) {
      var s = document.createElement('script');
      s.src = BASE + 'pdf.min.js';
      s.onload = function () {
        if (!global.pdfjsLib) return falha(new Error('leitor de PDF indisponível.'));
        global.pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.js';
        ok(global.pdfjsLib);
      };
      s.onerror = function () { carregando = null; falha(new Error('não foi possível carregar o leitor de PDF.')); };
      document.head.appendChild(s);
    });
    return carregando;
  }

  function lerBytes(file) {
    return new Promise(function (ok, falha) {
      var rd = new FileReader();
      rd.onload = function () { ok(new Uint8Array(rd.result)); };
      rd.onerror = function () { falha(new Error('não foi possível ler o arquivo.')); };
      rd.readAsArrayBuffer(file);
    });
  }

  function textoDaPagina(pagina) {
    return pagina.getTextContent().then(function (tc) {
      return tc.items.map(function (it) { return (it.str || '') + (it.hasEOL ? '\n' : ''); }).join('');
    });
  }

  /** Devolve uma Promise com o texto do PDF; rejeita com mensagem pronta para o usuário. */
  function extrairTexto(file) {
    if (file.size > LIMITE_BYTES) return Promise.reject(new Error('PDF maior que 5 MB.'));
    return Promise.all([carregarBiblioteca(), lerBytes(file)]).then(function (r) {
      // isEvalSupported:false fecha a brecha CVE-2024-4367 das versões antigas do pdf.js
      return r[0].getDocument({ data: r[1], isEvalSupported: false, disableFontFace: true, enableXfa: false }).promise;
    }).then(function (doc) {
      if (doc.numPages > LIMITE_PAGINAS) throw new Error('PDF com mais de ' + LIMITE_PAGINAS + ' páginas.');
      var paginas = [];
      for (var i = 1; i <= doc.numPages; i++) paginas.push(doc.getPage(i).then(textoDaPagina));
      return Promise.all(paginas);
    }).then(function (textos) {
      var texto = textos.join('\n\n').replace(/[ \t]+\n/g, '\n').trim();
      if (!texto) throw new Error('o PDF não tem texto (parece digitalizado). Use "Digitar manualmente".');
      return texto;
    }, function (e) {
      if (e && e.name === 'PasswordException') throw new Error('o PDF tem senha.');
      if (e && e.name === 'InvalidPDFException') throw new Error('o arquivo não é um PDF válido.');
      throw e instanceof Error ? e : new Error('não foi possível ler o PDF.');
    });
  }

  global.PRPdf = { extrairTexto: extrairTexto, LIMITE_BYTES: LIMITE_BYTES };
})(window);
