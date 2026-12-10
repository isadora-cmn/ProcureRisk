/* ProcureRisk — interações do site (sem dependências). */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Cabeçalho que muda ao rolar ---------- */
  var header = document.querySelector('[data-header]');
  function onScroll() {
    if (header) header.classList.toggle('scrolled', window.scrollY > 24);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Menu móvel ---------- */
  var toggle = document.querySelector('[data-menu-toggle]');
  var menu = document.querySelector('[data-menu]');
  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      var open = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.querySelector('.sr-only').textContent = open ? 'Fechar menu' : 'Abrir menu';
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a') && window.innerWidth <= 980) {
        menu.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- Dropdown "Soluções" ---------- */
  document.querySelectorAll('[data-drop]').forEach(function (btn) {
    var list = document.getElementById(btn.getAttribute('aria-controls'));
    if (!list) return;
    function setOpen(open) {
      list.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!list.classList.contains('open'));
    });
    list.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', function (e) {
      if (!list.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && list.classList.contains('open')) {
        setOpen(false);
        btn.focus();
      }
    });
  });

  /* ---------- Cubo: inclina com o mouse ---------- */
  var stage = document.querySelector('[data-cube-stage]');
  var tilt = document.querySelector('[data-cube-tilt]');
  if (stage && tilt && !reduceMotion) {
    stage.addEventListener('pointermove', function (e) {
      var r = stage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      tilt.style.transform = 'rotateX(' + (-y * 22).toFixed(2) + 'deg) rotateY(' + (x * 28).toFixed(2) + 'deg)';
    });
    stage.addEventListener('pointerleave', function () {
      tilt.style.transform = '';
    });
  }

  /* ---------- Onda de partículas ---------- */
  var canvas = document.querySelector('[data-wave]');
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    var w = 0, h = 0, dpr = 1, t = 0, running = true;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function draw() {
      ctx.clearRect(0, 0, w, h);
      var cols = Math.max(60, Math.round(w / 9));
      var rows = 26;
      for (var r = 0; r < rows; r++) {
        var depth = r / (rows - 1);               // 0 = fundo, 1 = frente
        var baseY = h * (0.30 + depth * 0.72);
        var amp = 18 + depth * 46;
        var size = 0.5 + depth * 1.5;
        for (var c = 0; c <= cols; c++) {
          var u = c / cols;
          var x = u * w;
          var y = baseY
            + Math.sin(u * 7.5 + t * 0.9 + r * 0.32) * amp * 0.55
            + Math.sin(u * 3.1 - t * 0.6 + r * 0.18) * amp * 0.45;
          // ciano à direita, violeta à esquerda
          var hue = 280 - u * 100;
          var alpha = (0.18 + depth * 0.55) * (0.35 + 0.65 * Math.abs(Math.sin(u * 3.14)));
          ctx.fillStyle = 'hsla(' + hue.toFixed(0) + ', 95%, 65%, ' + alpha.toFixed(3) + ')';
          ctx.fillRect(x, y, size, size);
        }
      }
    }
    function loop() {
      if (!running) return;
      t += 0.012;
      draw();
      requestAnimationFrame(loop);
    }
    resize();
    window.addEventListener('resize', function () { resize(); if (reduceMotion) draw(); });
    if (reduceMotion) {
      draw();
    } else {
      // só anima enquanto o hero está visível
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (entries) {
          var vis = entries[0].isIntersecting;
          if (vis && !running) { running = true; loop(); }
          if (!vis) running = false;
        }).observe(canvas);
      }
      loop();
    }
  }

  /* ---------- Revelar ao rolar ---------- */
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    reveals.forEach(function (el, i) {
      el.style.transitionDelay = (i % 5) * 70 + 'ms';
      io.observe(el);
    });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- Simulador de custo esperado ---------- */
  var sim = document.querySelector('[data-sim]');
  if (sim) {
    var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    var D = { a: 10000, b: 12000 };
    var PRAZO = { a: 8, b: 5 };
    var q = function (sel) { return sim.querySelector(sel); };
    var inputs = { pa: q('[data-in="pa"]'), pb: q('[data-in="pb"]'), l: q('[data-in="l"]') };

    function round2(n) { return Math.round(n * 100) / 100; }
    function alcada(d) { return d <= 5000 ? 'Comprador' : d <= 20000 ? 'Gerente' : 'Diretoria'; }

    function update() {
      var pa = Number(inputs.pa.value) / 100;
      var pb = Number(inputs.pb.value) / 100;
      var L = Number(inputs.l.value);
      var E = { a: round2(D.a + pa * L), b: round2(D.b + pb * L) };

      q('[data-out="pa"]').textContent = inputs.pa.value + '%';
      q('[data-out="pb"]').textContent = inputs.pb.value + '%';
      q('[data-out="l"]').textContent = brl.format(L);

      // desempate: menor E, depois menor D, depois menor prazo
      var lead = (E.a < E.b || (E.a === E.b && (D.a < D.b || (D.a === D.b && PRAZO.a <= PRAZO.b)))) ? 'a' : 'b';
      var other = lead === 'a' ? 'b' : 'a';
      var max = Math.max(E.a, E.b, 1);

      ['a', 'b'].forEach(function (k) {
        var bar = q('[data-bar="' + k + '"]');
        bar.style.width = Math.max(6, (E[k] / max) * 100) + '%';
        bar.classList.toggle('lead', k === lead);
        bar.classList.toggle('trail', k !== lead);
        q('[data-val="' + k + '"]').textContent = brl.format(E[k]);
      });

      var nome = lead === 'a' ? 'Fornecedor A' : 'Fornecedor B';
      var diff = round2(E[other] - E[lead]);
      var msg = 'Recomendado no cenário: <strong>' + nome + '</strong>';
      msg += diff > 0 ? ', ' + brl.format(diff) + ' abaixo em custo esperado.' : ', empate em custo esperado resolvido pelo menor custo direto.';
      if (lead === 'b') msg += ' Difere da escolha pelo menor preço (A).';
      q('[data-verdict]').innerHTML = msg;
      q('[data-alcada]').textContent = alcada(D[lead]);
    }

    Object.keys(inputs).forEach(function (k) { inputs[k].addEventListener('input', update); });
    update();
  }

  /* ---------- Ano no rodapé ---------- */
  var y = document.querySelector('[data-year]');
  if (y) y.textContent = new Date().getFullYear();
})();
