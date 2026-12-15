/* ProcureRisk Chronos — cena 3D em WebGL (Three.js r158, MIT, em assets/js/vendor/three).
   Só desenha o que a tela manda: não calcula custo, ranking nem recomendação (isso é o motor de regras).

   Leitura da cena (sem 3D decorativo):
   - centro: a requisição (no modo global, cada requisição é um centro menor em volta de um centro comum);
   - distância do centro: ordem de chegada da proposta (espiral de ângulo áureo, sem sorteio);
   - altura: custo direto em relação ao primeiro custo conhecido da requisição (mais alto = mais caro);
     sem custo conhecido o nó fica no plano, translúcido;
   - folhas pequenas em volta de um nó: eventos já conhecidos daquela proposta;
   - raio luminoso curto: de onde veio a mudança (caixa de entrada ou comprador), como no Gource;
   - régua vertical com valores em R$ (a tela manda os valores; a cena só põe na altura certa);
   - disco translúcido: preço de referência pública × quantidade (referência, nunca regra).
   Desempenho: desenha só quando algo se move; para quando a aba ou o palco somem; libera a GPU ao sair. */
(function (global) {
  'use strict';

  var OURO = Math.PI * (3 - Math.sqrt(5));
  var COR = {
    fundo: 0x0a0f1c, plano: 0x2a3a5c, aresta: 0x6c7fa6, haste: 0x3b4d72,
    raiz: 0x9db8ff, valida: 0x41c1ae, pendente: 0xe0aa52, eliminada: 0xc95f72, excluida: 0x6b7385,
    lider: 0xf5f8ff, sel: 0x5b9bff, regua: 0x8ea3cc, ref: 0x7fd8ff,
    cat: { requisicao: 0x9db8ff, proposta: 0xe8eefc, campo: 0x7f9cd6, preco: 0xf0c060, revisao: 0x41c1ae, risco: 0xd9788a, decisao: 0xb79cff }
  };
  var tem = function (x) { return x !== undefined && x !== null; };

  function criar(palco, opcoes) {
    var THREE = global.THREE;
    opcoes = opcoes || {};
    var reduzir = !!opcoes.reduzir;
    var largura = palco.clientWidth || 800, altura = palco.clientHeight || 500;

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setSize(largura, altura);
    renderer.setClearColor(COR.fundo, 1);
    renderer.domElement.className = 'c3-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    palco.appendChild(renderer.domElement);
    var camadaRotulos = document.createElement('div');
    camadaRotulos.className = 'c3-rotulos';
    palco.appendChild(camadaRotulos);
    var ESCALA = 700, LIMITE = 150;   // altura = (D − Dref) / Dref × ESCALA, limitada a ±LIMITE

    var cena = new THREE.Scene();
    cena.fog = new THREE.Fog(COR.fundo, 900, 2600);
    var camera = new THREE.PerspectiveCamera(42, largura / altura, 1, 6000);
    cena.add(new THREE.HemisphereLight(0xd6e4ff, 0x0a0f1c, 1.15));
    var sol = new THREE.DirectionalLight(0xffffff, 0.9); sol.position.set(300, 600, 200); cena.add(sol);

    /* plano polar discreto (referência de altura zero) */
    var plano = new THREE.PolarGridHelper(1, 12, 8, 96, COR.plano, COR.plano);
    plano.material.transparent = true; plano.material.opacity = 0.22; plano.material.depthWrite = false;
    cena.add(plano);

    var geoEsfera = new THREE.SphereGeometry(1, 28, 18);
    var geoAnel = new THREE.RingGeometry(1, 1.07, 72);
    var geoAncora = new THREE.OctahedronGeometry(1, 0);
    var mats = {};
    function mat(chave, cor, extra) {
      if (!mats[chave]) mats[chave] = new THREE.MeshStandardMaterial(Object.assign({ color: cor, roughness: 0.42, metalness: 0.08, emissive: cor, emissiveIntensity: 0.16 }, extra || {}));
      return mats[chave];
    }
    var matAnel = new THREE.MeshBasicMaterial({ color: COR.lider, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    var matSel = new THREE.MeshBasicMaterial({ color: COR.sel, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });

    /* arestas e hastes: um único buffer cada, atualizado quando algo se move */
    var MAX_LIN = 8192;
    function linhas(cor, opac) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_LIN * 6), 3));
      g.setDrawRange(0, 0);
      var l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: cor, transparent: true, opacity: opac, depthWrite: false }));
      l.frustumCulled = false; cena.add(l); return l;
    }
    var arestas = linhas(COR.aresta, 0.42), hastes = linhas(COR.haste, 0.30), regua = linhas(COR.regua, 0.55);
    var rotRegua = [], reguaPts = [];
    /* referência pública: disco quase transparente com borda, na altura do valor de referência */
    var refDisco = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshBasicMaterial({ color: COR.ref, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
    var refBorda = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 128), new THREE.MeshBasicMaterial({ color: COR.ref, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    refDisco.rotation.x = refBorda.rotation.x = -Math.PI / 2;
    refDisco.visible = refBorda.visible = false;
    cena.add(refDisco); cena.add(refBorda);
    var rotRef = document.createElement('div'); rotRef.className = 'c3-rot c3-ref'; rotRef.style.opacity = '0';
    var refPonto = null, refOpcoes = [], postosAtuais = [];

    /* folhas: malha instanciada (milhares sem custo de um objeto por folha) */
    var folhas = null, capFolhas = 0;
    function garantirFolhas(n) {
      if (folhas && n <= capFolhas) return;
      if (folhas) { cena.remove(folhas); folhas.dispose(); }
      capFolhas = Math.max(1024, Math.pow(2, Math.ceil(Math.log2(n + 1))));
      folhas = new THREE.InstancedMesh(geoEsfera, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, emissiveIntensity: 0.25 }), capFolhas);
      folhas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      folhas.setColorAt(0, new THREE.Color(1, 1, 1));
      folhas.count = 0; folhas.frustumCulled = false;
      cena.add(folhas);
    }
    garantirFolhas(0);

    /* ---------- estado da cena ---------- */
    var nos = new Map();          // id -> {id, malha, pos, alvo, escala, alvoEscala, pai, tipo, dados, rotulo}
    var listaFolhas = [];         // {pai, j, cat, nasc}
    var feixes = [];
    var ancoras = {};
    var selecionado = null, sobre = null, modelo = null;
    var tmp = new THREE.Vector3(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpC = new THREE.Color();
    var raioMax = 120;

    function no(id, tipo) {
      var n = nos.get(id);
      if (n) return n;
      var m = new THREE.Mesh(geoEsfera, mat('valida', COR.valida));
      m.userData.id = id;
      cena.add(m);
      var r = document.createElement('div');
      r.className = 'c3-rot c3-' + tipo; r.dataset.id = id;
      camadaRotulos.appendChild(r);
      n = { id: id, tipo: tipo, malha: m, pos: new THREE.Vector3(), alvo: new THREE.Vector3(), escala: 0.01, alvoEscala: 1, anel: null, rotulo: r, vivo: true, pai: null };
      nos.set(id, n);
      return n;
    }
    function anel(n, liga, material, raio) {
      if (liga && !n.anel) { n.anel = new THREE.Mesh(geoAnel, material); cena.add(n.anel); }
      if (!liga && n.anel) { cena.remove(n.anel); n.anel = null; }
      if (n.anel) { n.anel.material = material; n.anel.userData.raio = raio; }
    }
    function ancora(chave, rotulo) {
      if (ancoras[chave]) return ancoras[chave];
      var m = new THREE.Mesh(geoAncora, new THREE.MeshStandardMaterial({ color: 0xb8c6e6, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.75 }));
      m.scale.setScalar(5); cena.add(m);
      var r = document.createElement('div'); r.className = 'c3-rot c3-ancora'; r.textContent = rotulo; camadaRotulos.appendChild(r);
      ancoras[chave] = { malha: m, rotulo: r };
      return ancoras[chave];
    }

    /* ---------- layout determinístico ---------- */
    function alturaCusto(D, Dref) {
      if (!tem(D) || !tem(Dref) || Dref <= 0) return 0;
      return Math.max(-LIMITE, Math.min(LIMITE, (D - Dref) / Dref * ESCALA));
    }
    function posicionar(m) {
      var centros = [];
      var global = !!m.global;
      var vivos = new Set();
      var raiz = no(m.raiz.id, 'raiz');
      raiz.alvo.set(0, 0, 0); raiz.alvoEscala = global ? 12 : 10; raiz.dados = m.raiz; vivos.add(raiz.id);
      raiz.malha.material = mat('raiz', COR.raiz);
      raioMax = 120;
      m.grupos.forEach(function (g, gi) {
        var centro = new THREE.Vector3();
        var gno = raiz;
        if (global) {
          var a = gi * OURO, r = 230 + 70 * Math.sqrt(gi);
          centro.set(Math.cos(a) * r, 0, Math.sin(a) * r);
          gno = no(g.id, 'grupo'); gno.alvo.copy(centro); gno.pai = raiz.id; gno.dados = g; vivos.add(g.id);
          gno.alvoEscala = g.colapsado ? Math.min(22, 6 + Math.sqrt(g.total || 1) * 2.2) : 7;
          gno.malha.material = mat(g.colapsado ? 'grupoC' : 'raiz', COR.raiz, g.colapsado ? { transparent: true, opacity: 0.85 } : null);
          if (!gno.nasceu) { gno.pos.set(0, 0, 0); gno.nasceu = true; }
        } else {
          raiz.dados = Object.assign({}, m.raiz, g);
        }
        centros.push(centro);
        if (g.colapsado) return;
        var escala = global ? 0.42 : 1;
        (g.filhos || []).forEach(function (f, i) {
          var ang = (i + 1) * OURO + (global ? gi : 0), raio = (58 + 34 * Math.sqrt(i + 1)) * escala;
          var n = no(f.id, 'forn');
          n.pai = gno.id; n.dados = f; vivos.add(f.id);
          n.alvo.set(centro.x + Math.cos(ang) * raio, alturaCusto(f.D, g.Dref) * escala, centro.z + Math.sin(ang) * raio);
          if (!n.nasceu) { n.pos.copy(gno.nasceu ? gno.pos : centro); n.nasceu = true; }
          n.alvoEscala = (global ? 3.6 : 7) * (f.lider ? 1.2 : 1);
          var semCusto = !tem(f.D);
          n.malha.material = mat(f.sit + (semCusto ? '-v' : ''), COR[f.sit] || COR.pendente, semCusto ? { transparent: true, opacity: 0.45, emissiveIntensity: 0.05 } : null);
          anel(n, !!f.lider || f.id === selecionado, f.id === selecionado ? matSel : matAnel, f.lider ? 1.9 : 1.7);
          raioMax = Math.max(raioMax, Math.hypot(n.alvo.x, n.alvo.z));
        });
      });
      nos.forEach(function (n, id) { if (!vivos.has(id)) { n.vivo = false; n.alvoEscala = 0.01; } else n.vivo = true; });
      /* folhas: uma por evento já conhecido do nó */
      var novas = [];
      var antigas = new Map();
      listaFolhas.forEach(function (f) { antigas.set(f.pai + '|' + f.j, f); });
      function folhasDe(id, cats) {
        (cats || []).forEach(function (cat, j) {
          var velha = antigas.get(id + '|' + j);
          novas.push({ pai: id, j: j, cat: cat, nasc: velha ? velha.nasc : performance.now() });
        });
      }
      m.grupos.forEach(function (g) {
        if (g.colapsado) return;
        folhasDe(global ? g.id : m.raiz.id, g.folhas);
        (g.filhos || []).forEach(function (f) { folhasDe(f.id, f.folhas); });
      });
      listaFolhas = novas;
      garantirFolhas(listaFolhas.length);
      plano.scale.setScalar(global ? raioMax + 140 : raioMax + 70);
      if (!global) {
        var ai = ancora('email', 'Caixa de entrada'), ac = ancora('comprador', 'Comprador');
        /* fontes das mudanças, no alto e ao fundo da cena (fora do caminho dos nós) */
        ai.malha.position.set(-raioMax * 1.0, 120, -raioMax * 0.25); ac.malha.position.set(-raioMax * 0.25, 120, -raioMax * 1.0);
        ai.malha.visible = ac.malha.visible = true;
      } else Object.keys(ancoras).forEach(function (k) { ancoras[k].malha.visible = false; });
      reguaERef(global ? null : m.grupos[0]);
    }

    /* régua de preço e referência pública (só no modo de uma requisição) */
    function reguaERef(g) {
      var pa = regua.geometry.attributes.position.array, i = 0;
      reguaPts = [];
      var ang = 0.75 - Math.PI / 2, ux = Math.cos(ang), uz = Math.sin(ang), R0 = raioMax * 1.25 + 40;   // longe dos nós: rótulos não brigam
      var bx = ux * R0, bz = uz * R0, tx = -uz, tz = ux;   // base da régua e direção dos tracinhos
      var marcas = g && tem(g.Dref) && g.regua ? g.regua : [];
      while (rotRegua.length < marcas.length) { var d = document.createElement('div'); d.className = 'c3-rot c3-regua'; camadaRotulos.appendChild(d); rotRegua.push(d); }
      rotRegua.forEach(function (el, j) { if (j >= marcas.length) el.style.opacity = '0'; });
      if (marcas.length) {
        var ys = marcas.map(function (mk) { return mk.y; }), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
        pa[i++] = bx; pa[i++] = y0; pa[i++] = bz; pa[i++] = bx; pa[i++] = y1; pa[i++] = bz;
        marcas.forEach(function (mk, j) {
          var meio = mk.y === 0 ? 10 : 5;
          pa[i++] = bx - tx * meio; pa[i++] = mk.y; pa[i++] = bz - tz * meio; pa[i++] = bx + tx * meio; pa[i++] = mk.y; pa[i++] = bz + tz * meio;
          reguaPts.push({ pos: new THREE.Vector3(bx + tx * 12, mk.y, bz + tz * 12), el: rotRegua[j], texto: mk.rotulo, zero: mk.y === 0 });
        });
      }
      regua.geometry.setDrawRange(0, i / 3); regua.geometry.attributes.position.needsUpdate = true;
      var ref = g && tem(g.Dref) && g.referencia && tem(g.referencia.D) ? g.referencia : null;
      refDisco.visible = refBorda.visible = !!ref;
      refPonto = null;
      if (ref) {
        var bruto = (ref.D - g.Dref) / g.Dref * ESCALA, y = Math.max(-LIMITE, Math.min(LIMITE, bruto));
        var raioRef = raioMax + 22;
        refDisco.position.set(0, y, 0); refBorda.position.set(0, y, 0);
        refDisco.scale.setScalar(raioRef); refBorda.scale.setScalar(raioRef);
        if (!rotRef.parentNode) camadaRotulos.appendChild(rotRef);
        var html = '<b>' + esc(ref.rotulo || 'Referência pública') + '</b>' + (ref.sub || Math.abs(bruto) > LIMITE ? '<span>' + esc((ref.sub || '') + (Math.abs(bruto) > LIMITE ? (ref.sub ? ' · ' : '') + 'fora da escala: desenhada na borda' : '')) + '</span>' : '');
        if (rotRef.__html !== html) { rotRef.innerHTML = html; rotRef.__html = html; }
        /* pontos da borda onde o rótulo pode ficar; o primeiro sem colisão vence */
        refPonto = new THREE.Vector3(Math.cos(0.75 + Math.PI / 2) * raioRef, y, Math.sin(0.75 + Math.PI / 2) * raioRef);
        refOpcoes = [0.75 + Math.PI / 2, 0.75 + 1.0, 0.75 + 0.45, 0.75 - 0.45, 0.75 - 1.0, 0.75 - Math.PI / 2].map(function (a) { return new THREE.Vector3(Math.cos(a) * raioRef * 1.12, y, Math.sin(a) * raioRef * 1.12); });
      }
    }

    /* ---------- câmera orbital própria (arrastar, roda, teclado) ---------- */
    var cam = { theta: 0.75, phi: 1.02, dist: 620, alvo: new THREE.Vector3(0, 0, 0) };
    var camAtual = { theta: cam.theta, phi: cam.phi, dist: cam.dist, alvo: cam.alvo.clone() };
    var girar = false, mexeu = false;
    function limitar() { cam.phi = Math.max(0.12, Math.min(1.5, cam.phi)); cam.dist = Math.max(80, Math.min(4200, cam.dist)); }
    function aplicarCamera(instantaneo) {
      var k = instantaneo || reduzir ? 1 : 0.14;
      camAtual.theta += (cam.theta - camAtual.theta) * k;
      camAtual.phi += (cam.phi - camAtual.phi) * k;
      camAtual.dist += (cam.dist - camAtual.dist) * k;
      camAtual.alvo.lerp(cam.alvo, k);
      var sp = Math.sin(camAtual.phi);
      camera.position.set(camAtual.alvo.x + camAtual.dist * sp * Math.cos(camAtual.theta), camAtual.alvo.y + camAtual.dist * Math.cos(camAtual.phi), camAtual.alvo.z + camAtual.dist * sp * Math.sin(camAtual.theta));
      camera.lookAt(camAtual.alvo);
      return Math.abs(cam.theta - camAtual.theta) + Math.abs(cam.phi - camAtual.phi) + Math.abs(cam.dist - camAtual.dist) / 100 + camAtual.alvo.distanceTo(cam.alvo) / 50 > 0.0005;
    }
    /* Enquadra tudo projetando os pontos de verdade (perspectiva incluída), com folga para os painéis do palco. */
    var camTeste = new THREE.PerspectiveCamera();
    function verTudo() {
      var pts = [], min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
      function ponto(v, folga) { [-1, 1].forEach(function (sy) { var q = v.clone(); q.y += sy * folga; pts.push(q); min.min(q); max.max(q); }); }
      nos.forEach(function (n) { if (n.vivo) ponto(n.alvo, n.alvoEscala * 2.2); });
      Object.keys(ancoras).forEach(function (k) { var a = ancoras[k].malha; if (a.visible) ponto(a.position, 14); });
      reguaPts.forEach(function (r) { ponto(r.pos, 4); });
      if (refPonto) ponto(refPonto, 6);
      if (!pts.length) return;
      var centro = min.clone().add(max).multiplyScalar(0.5);
      camTeste.copy(camera);
      var d = Math.max(200, max.clone().sub(min).length() * 1.4);
      for (var it = 0; it < 6; it++) {
        var sp = Math.sin(cam.phi);
        camTeste.position.set(centro.x + d * sp * Math.cos(cam.theta), centro.y + d * Math.cos(cam.phi), centro.z + d * sp * Math.sin(cam.theta));
        camTeste.lookAt(centro); camTeste.updateMatrixWorld(); camTeste.updateProjectionMatrix();
        var m = 0;
        pts.forEach(function (q) {
          tmp.copy(q).project(camTeste);
          m = Math.max(m, Math.abs(tmp.x) / 0.88, tmp.y > 0 ? tmp.y / 0.60 : -tmp.y / 0.80);   // topo livre para título e resumo curto
        });
        if (!m || !isFinite(m)) break;
        d *= Math.pow(m, 0.9);
      }
      cam.dist = d; cam.alvo.copy(centro);
      limitar();
    }
    function vista(nome) {
      if (nome === 'frente') { cam.phi = 1.42; }
      else if (nome === 'cima') { cam.phi = 0.14; }
      else { cam.phi = 1.02; cam.theta = 0.75; }
      verTudo(); acordar();
    }

    var arrasto = null;
    function aoApertar(ev) {
      arrasto = { x: ev.clientX, y: ev.clientY, mover: ev.button === 2 || ev.shiftKey, andou: 0 };
      renderer.domElement.setPointerCapture(ev.pointerId);
    }
    function aoMover(ev) {
      if (arrasto) {
        var dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
        arrasto.x = ev.clientX; arrasto.y = ev.clientY; arrasto.andou += Math.abs(dx) + Math.abs(dy);
        if (arrasto.andou > 3) { mexeu = true; girar = false; }
        if (arrasto.mover) {
          var f = cam.dist / 900, dir = new THREE.Vector3(-Math.sin(camAtual.theta), 0, Math.cos(camAtual.theta));
          cam.alvo.addScaledVector(dir, -dx * f); cam.alvo.y += dy * f;
        } else { cam.theta += dx * 0.006; cam.phi -= dy * 0.005; }
        limitar(); acordar();
        return;
      }
      sondar(ev);
    }
    function aoSoltar(ev) {
      var clique = arrasto && arrasto.andou <= 3;
      arrasto = null;
      if (clique) { var id = escolher(ev); if (opcoes.aoClicar) opcoes.aoClicar(id); }
    }
    function aoRolar(ev) { ev.preventDefault(); cam.dist *= Math.pow(1.0015, ev.deltaY); limitar(); mexeu = true; acordar(); }
    function aoTeclar(ev) {
      var k = ev.key, usou = true;
      if (k === 'ArrowLeft') cam.theta -= 0.12; else if (k === 'ArrowRight') cam.theta += 0.12;
      else if (k === 'ArrowUp') cam.phi -= 0.08; else if (k === 'ArrowDown') cam.phi += 0.08;
      else if (k === '+' || k === '=') cam.dist *= 0.88; else if (k === '-') cam.dist *= 1.14;
      else usou = false;
      if (usou) { ev.preventDefault(); limitar(); mexeu = true; acordar(); }
    }
    var raio = new THREE.Raycaster(), ponteiro = new THREE.Vector2();
    function escolher(ev) {
      var r = renderer.domElement.getBoundingClientRect();
      ponteiro.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
      raio.setFromCamera(ponteiro, camera);
      var alvos = []; nos.forEach(function (n) { if (n.vivo) alvos.push(n.malha); });
      var hit = raio.intersectObjects(alvos, false)[0];
      return hit ? hit.object.userData.id : null;
    }
    var ultimaSonda = 0;
    function sondar(ev) {
      var agora = performance.now(); if (agora - ultimaSonda < 50) return; ultimaSonda = agora;
      var id = escolher(ev);
      if (id !== sobre) { sobre = id; renderer.domElement.style.cursor = id ? 'pointer' : 'grab'; acordar(); }
    }
    var cv = renderer.domElement;
    cv.addEventListener('pointerdown', aoApertar);
    cv.addEventListener('pointermove', aoMover);
    cv.addEventListener('pointerup', aoSoltar);
    cv.addEventListener('wheel', aoRolar, { passive: false });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    palco.addEventListener('keydown', aoTeclar);

    /* ---------- feixes (de onde veio a mudança) ---------- */
    function feixe(alvoId, cat, fonte) {
      var n = nos.get(alvoId); if (!n || reduzir) return;
      var a = fonte === 'email' ? ancoras.email : fonte === 'comprador' ? ancoras.comprador : null;
      if (!a || !a.malha.visible) return;
      var g = new THREE.BufferGeometry().setFromPoints([a.malha.position.clone(), n.pos.clone()]);
      var l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: COR.cat[cat] || 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
      cena.add(l);
      feixes.push({ linha: l, nasc: performance.now(), alvo: alvoId });
      n.pulso = performance.now();
    }

    /* ---------- quadro a quadro ---------- */
    var rodando = false, visivel = true, ultimo = performance.now(), quadros = 0, fps = 0, tFps = performance.now();
    function acordar() { if (!rodando && visivel && !destruida) { rodando = true; ultimo = performance.now(); requestAnimationFrame(passo); } }
    function passo(agora) {
      if (!rodando || destruida) return;
      var k = reduzir ? 1 : Math.min(1, 0.11 * ((agora - ultimo) / 16.7 || 1));
      ultimo = agora;
      if (girar && !reduzir) cam.theta += 0.0016;
      var movendo = aplicarCamera() || girar;

      var ia = 0, ih = 0, pa = arestas.geometry.attributes.position.array, ph = hastes.geometry.attributes.position.array;
      nos.forEach(function (n, id) {
        var dp = n.pos.distanceTo(n.alvo), de = Math.abs(n.escala - n.alvoEscala);
        if (dp > 0.05 || de > 0.01) { n.pos.lerp(n.alvo, k); n.escala += (n.alvoEscala - n.escala) * k; movendo = true; }
        else { n.pos.copy(n.alvo); n.escala = n.alvoEscala; }
        var pulso = n.pulso ? Math.max(0, 1 - (agora - n.pulso) / 900) : 0;
        if (pulso > 0) movendo = true;
        n.malha.position.copy(n.pos);
        n.malha.scale.setScalar(n.escala * (1 + 0.5 * pulso));
        if (n.anel) {
          n.anel.position.copy(n.pos); n.anel.quaternion.copy(camera.quaternion);
          n.anel.scale.setScalar(n.escala * (n.anel.userData.raio || 1.8));
        }
        if (!n.vivo && n.escala < 0.05) {
          cena.remove(n.malha); if (n.anel) cena.remove(n.anel); n.rotulo.remove(); nos.delete(id); return;
        }
        if (n.pai && nos.get(n.pai) && ia < MAX_LIN - 1) {
          var p = nos.get(n.pai).pos;
          pa[ia++] = p.x; pa[ia++] = p.y; pa[ia++] = p.z; pa[ia++] = n.pos.x; pa[ia++] = n.pos.y; pa[ia++] = n.pos.z;
          if (n.tipo === 'forn' && Math.abs(n.pos.y) > 0.5) {
            ph[ih++] = n.pos.x; ph[ih++] = n.pos.y; ph[ih++] = n.pos.z; ph[ih++] = n.pos.x; ph[ih++] = 0; ph[ih++] = n.pos.z;
          }
        }
      });
      arestas.geometry.setDrawRange(0, ia / 3); arestas.geometry.attributes.position.needsUpdate = true;
      hastes.geometry.setDrawRange(0, ih / 3); hastes.geometry.attributes.position.needsUpdate = true;

      /* folhas em leque, do lado de fora do nó, acompanhando o movimento dele */
      var c = 0;
      for (var i = 0; i < listaFolhas.length; i++) {
        var f = listaFolhas[i], pai = nos.get(f.pai);
        if (!pai || !pai.vivo) continue;
        var cen = pai.pos, ux = cen.x, uz = cen.z, len = Math.hypot(ux, uz);
        if (len < 1) { ux = 1; uz = 0; } else { ux /= len; uz /= len; }
        var a = f.j * OURO, rr = (3.4 * Math.sqrt(f.j + 1) + pai.escala * 1.3) * (modelo && modelo.global ? 0.6 : 1);
        var cs = Math.cos(a), sn = Math.sin(a);
        tmp.set(cen.x + ux * (pai.escala * 1.4 + Math.abs(cs) * rr * 0.5) - uz * cs * rr, cen.y + sn * rr * 0.8, cen.z + uz * (pai.escala * 1.4 + Math.abs(cs) * rr * 0.5) + ux * cs * rr);
        var cresce = reduzir ? 1 : Math.min(1, (agora - f.nasc) / 500);
        if (cresce < 1) movendo = true;
        var s = (modelo && modelo.global ? 1.3 : 2.4) * cresce;
        tmpS.set(s, s, s); tmpM.compose(tmp, tmpQ, tmpS);
        folhas.setMatrixAt(c, tmpM);
        folhas.setColorAt(c, tmpC.setHex(COR.cat[f.cat] || 0xffffff));
        c++;
      }
      folhas.count = c; folhas.instanceMatrix.needsUpdate = true; if (folhas.instanceColor) folhas.instanceColor.needsUpdate = true;

      for (var j = feixes.length - 1; j >= 0; j--) {
        var fx = feixes[j], vida = (agora - fx.nasc) / 1100, alvo = nos.get(fx.alvo);
        if (vida >= 1 || !alvo) { cena.remove(fx.linha); fx.linha.geometry.dispose(); fx.linha.material.dispose(); feixes.splice(j, 1); continue; }
        fx.linha.material.opacity = 0.9 * (1 - vida);
        var arr = fx.linha.geometry.attributes.position.array; arr[3] = alvo.pos.x; arr[4] = alvo.pos.y; arr[5] = alvo.pos.z;
        fx.linha.geometry.attributes.position.needsUpdate = true;
        movendo = true;
      }
      Object.keys(ancoras).forEach(function (kk) { ancoras[kk].malha.rotation.y += reduzir ? 0 : 0.004; });

      renderer.render(cena, camera);
      rotulos();
      quadros++;
      if (agora - tFps > 1000) { fps = Math.round(quadros * 1000 / (agora - tFps)); quadros = 0; tFps = agora; }
      if (movendo || arrasto) requestAnimationFrame(passo); else rodando = false;
    }

    /* rótulos em HTML (legíveis; nada de texto minúsculo dentro dos objetos), com zoom semântico e sem sobreposição */
    function rotulos() {
      var w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
      var cands = [];
      nos.forEach(function (n) {
        if (!n.vivo) { n.rotulo.style.opacity = '0'; return; }
        tmp.copy(n.pos); tmp.y += n.escala * 1.6;
        var d = camera.position.distanceTo(n.pos);
        tmp.project(camera);
        var fora = tmp.z > 1 || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05;
        var dados = n.dados || {};
        var prio = n.tipo === 'raiz' ? 0 : n.id === selecionado ? 1 : n.id === sobre ? 1 : dados.lider ? 2 : n.tipo === 'grupo' ? 3 : 4;
        var limite = n.tipo === 'forn' ? (modelo && modelo.global ? 520 : 2400) : 99999;
        if (fora || (d > limite && prio > 2)) { n.rotulo.style.opacity = '0'; return; }
        var raioTela = n.escala / (d * Math.tan(camera.fov * Math.PI / 360)) * h / 2;
        cands.push({ n: n, x: (tmp.x + 1) / 2 * w, y: (1 - tmp.y) / 2 * h, prio: prio, d: d, r: raioTela });
      });
      cands.sort(function (a, b) { return a.prio - b.prio || a.d - b.d; });
      var postos = postosAtuais = [];
      /* a área do título e do resumo (HUD) conta como ocupada: nenhum rótulo passa por cima dela */
      var base = renderer.domElement.getBoundingClientRect();
      ['.c3-titulo', '.c3-legenda', '.c3-camera', '.c3-select'].forEach(function (sel) {
        var el = palco.querySelector(sel); if (!el) return;
        var hr = el.getBoundingClientRect(); if (hr.width) postos.push([hr.left - base.left - 6, hr.top - base.top - 6, hr.right - base.left + 6, hr.bottom - base.top + 8]);
      });
      var gruposMostrados = 0;   // visão global: no máximo 12 nomes de requisição (os outros aparecem sob o mouse)
      /* régua primeiro: rótulos pequenos e fixos; os dos nós procuram outro lugar livre */
      reguaPts.forEach(function (r) { colocarExtra({ opcoes: [r.pos], el: r.el, html: esc(r.texto), zero: r.zero }); });
      cands.forEach(function (c) {
        var el = c.n.rotulo, dados = c.n.dados || {};
        /* menos texto na cena: o custo aparece só no líder, no selecionado e sob o mouse */
        var foco = c.n.id === selecionado || c.n.id === sobre;
        var sub = c.n.tipo === 'raiz' ? '' : c.n.tipo === 'grupo' ? (foco ? dados.sub : '') : (dados.lider || foco) ? (dados.subCena || dados.sub) : '';
        var html = '<b>' + esc(dados.rotulo || '') + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '');
        if (el.__html !== html) { el.innerHTML = html; el.__html = html; }
        el.classList.toggle('lider', !!dados.lider); el.classList.toggle('sel', c.n.id === selecionado); el.classList.toggle('sobre', c.n.id === sobre);
        var bw = el.offsetWidth || 90, bh = el.offsetHeight || 30;
        var raioPx = c.r || 10;
        /* acima, abaixo, à direita, à esquerda: a primeira posição livre vence */
        var opcoesPos = [[c.x - bw / 2, c.y - bh - 6], [c.x - bw / 2, c.y + raioPx * 2 + 6], [c.x + raioPx + 8, c.y + raioPx - bh / 2], [c.x - raioPx - 8 - bw, c.y + raioPx - bh / 2]];
        var bateEm = function (rx, ry) { return postos.some(function (p) { return rx < p[2] && rx + bw > p[0] && ry < p[3] && ry + bh > p[1]; }); };
        var escolhida = null;
        for (var oi = 0; oi < opcoesPos.length; oi++) if (!bateEm(opcoesPos[oi][0], opcoesPos[oi][1])) { escolhida = opcoesPos[oi]; break; }
        if (!escolhida && c.prio > 1) { el.style.opacity = '0'; return; }
        if (c.n.tipo === 'grupo' && c.prio > 1) { if (gruposMostrados >= 12) { el.style.opacity = '0'; return; } gruposMostrados++; }
        escolhida = escolhida || opcoesPos[0];
        var rx = escolhida[0], ry = escolhida[1];
        postos.push([rx - 4, ry - 2, rx + bw + 4, ry + bh + 2]);
        el.style.transform = 'translate(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px)';
        el.style.opacity = '1';
      });
      Object.keys(ancoras).forEach(function (k) {
        var a = ancoras[k]; if (!a.malha.visible) { a.rotulo.style.opacity = '0'; return; }
        tmp.copy(a.malha.position); tmp.y += 10; tmp.project(camera);
        if (tmp.z > 1) { a.rotulo.style.opacity = '0'; return; }
        var bw = a.rotulo.offsetWidth || 110, bh = a.rotulo.offsetHeight || 16;
        var rx = (tmp.x + 1) / 2 * w - bw / 2, ry = (1 - tmp.y) / 2 * h - bh - 8;
        if (postos.some(function (p) { return rx < p[2] && rx + bw > p[0] && ry < p[3] && ry + bh > p[1]; })) { a.rotulo.style.opacity = '0'; return; }
        a.rotulo.style.transform = 'translate(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px)';
        a.rotulo.style.opacity = '0.8';
      });
      /* régua e referência: menor prioridade, somem se baterem em outro rótulo */
      if (refPonto) colocarExtra({ opcoes: refOpcoes, el: rotRef, html: null, ref: true });
    }
    /* Rótulo da régua ou da referência no primeiro lugar livre (postos = caixas já ocupadas). */
    function colocarExtra(x) {
      var w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight, postos = postosAtuais;
      (function () {
        if (x.html !== null && x.el.__html !== x.html) { x.el.innerHTML = x.html; x.el.__html = x.html; }
        x.el.classList.toggle('zero', !!x.zero);
        var bw = x.el.offsetWidth || 70, bh = x.el.offsetHeight || 14, livre = null;
        for (var oi = 0; oi < x.opcoes.length && !livre; oi++) {
          tmp.copy(x.opcoes[oi]).project(camera);
          if (tmp.z > 1 || Math.abs(tmp.x) > 0.98 || Math.abs(tmp.y) > 0.98) continue;
          var rx = (tmp.x + 1) / 2 * w + (x.ref ? -bw / 2 : 4), ry = (1 - tmp.y) / 2 * h - bh / 2 - (x.ref ? bh * 0.6 : 0);
          if (!postos.some(function (p) { return rx < p[2] && rx + bw > p[0] && ry < p[3] && ry + bh > p[1]; })) livre = [rx, ry];
        }
        if (!livre) { x.el.style.opacity = '0'; return; }
        postos.push([livre[0] - 2, livre[1] - 1, livre[0] + bw + 2, livre[1] + bh + 1]);
        x.el.style.transform = 'translate(' + livre[0].toFixed(1) + 'px,' + livre[1].toFixed(1) + 'px)';
        x.el.style.opacity = '1';
      })();
    }

    /* Imagem da cena com os rótulos visíveis e um rodapé (para exportar em PNG). */
    function capturar(rodape) {
      renderer.render(cena, camera); rotulos();
      var src = renderer.domElement, w = src.clientWidth, h = src.clientHeight, linhasRod = (rodape || []).filter(Boolean);
      var c = document.createElement('canvas'), dpr = Math.min(global.devicePixelRatio || 1, 2), extra = linhasRod.length ? 18 * linhasRod.length + 16 : 0;
      c.width = Math.round(w * dpr); c.height = Math.round((h + extra) * dpr);
      var g = c.getContext('2d'); g.scale(dpr, dpr);
      g.fillStyle = '#0a0f1c'; g.fillRect(0, 0, w, h + extra);
      g.drawImage(src, 0, 0, w, h);
      var base = camadaRotulos.getBoundingClientRect();
      camadaRotulos.querySelectorAll('.c3-rot').forEach(function (el) {
        if (el.style.opacity === '0' || !el.textContent) return;
        var r = el.getBoundingClientRect(), x = r.left - base.left, y = r.top - base.top;
        g.fillStyle = 'rgba(10,15,28,0.72)'; g.fillRect(x, y, r.width, r.height);
        var b = el.querySelector('b'), sp = el.querySelector('span');
        g.fillStyle = '#eef3ff'; g.font = '600 12px system-ui, sans-serif'; g.textBaseline = 'top';
        g.fillText(b ? b.textContent : el.textContent, x + 4, y + 2, r.width - 6);
        if (sp) { g.fillStyle = '#aab8d6'; g.font = '11px system-ui, sans-serif'; g.fillText(sp.textContent, x + 4, y + 17, r.width - 6); }
      });
      g.fillStyle = '#c9d4ee'; g.font = '12px system-ui, sans-serif'; g.textBaseline = 'top';
      linhasRod.forEach(function (t, i) { g.fillText(String(t), 10, h + 8 + i * 18, w - 20); });
      return c.toDataURL('image/png');
    }
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    /* ---------- tamanho, visibilidade, limpeza ---------- */
    function redimensionar() {
      var w = palco.clientWidth, h = palco.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (!mexeu) verTudo();
      acordar();
    }
    var ro = global.ResizeObserver ? new ResizeObserver(redimensionar) : null;
    if (ro) ro.observe(palco);
    var io = global.IntersectionObserver ? new IntersectionObserver(function (es) { visivel = es[0].isIntersecting && !document.hidden; if (visivel) acordar(); }) : null;
    if (io) io.observe(palco);
    function aoVisibilidade() { visivel = !document.hidden; if (visivel) acordar(); else rodando = false; }
    document.addEventListener('visibilitychange', aoVisibilidade);

    var destruida = false;
    function destruir() {
      if (destruida) return;
      destruida = true; rodando = false;
      if (ro) ro.disconnect(); if (io) io.disconnect();
      document.removeEventListener('visibilitychange', aoVisibilidade);
      palco.removeEventListener('keydown', aoTeclar);
      cena.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { m.dispose(); });
      });
      if (folhas) folhas.dispose();
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
      renderer.domElement.remove(); camadaRotulos.remove();
      nos.clear();
    }

    aplicarCamera(true);
    return {
      atualizar: function (m, pulsos) {
        modelo = m; posicionar(m);
        (pulsos || []).forEach(function (p) { feixe(p.alvo, p.cat, p.fonte); });
        if (!mexeu) verTudo();
        acordar();
      },
      selecionar: function (id) {
        selecionado = id;
        if (id && nos.get(id)) { var n = nos.get(id); cam.alvo.copy(n.alvo); cam.dist = Math.min(cam.dist, modelo && modelo.global ? 380 : 520); mexeu = true; }
        if (modelo) posicionar(modelo);
        acordar();
      },
      vista: vista,
      verTudo: function () { mexeu = false; verTudo(); acordar(); },
      zoom: function (f) { cam.dist *= f; limitar(); mexeu = true; acordar(); },
      girar: function (liga) { girar = !!liga && !reduzir; acordar(); return girar; },
      redimensionar: redimensionar,
      destruir: destruir,
      capturar: capturar,
      _regua: function () { return { marcas: reguaPts.map(function (r) { return { y: r.pos.y, texto: r.texto }; }), ref: refPonto ? { y: refPonto.y, visivel: refDisco.visible } : null }; },
      estatisticas: function () {
        return { fps: fps, nos: nos.size, folhas: folhas ? folhas.count : 0, chamadas: renderer.info.render.calls, geometrias: renderer.info.memory.geometries, rodando: rodando };
      },
      _nos: function () { var o = {}; nos.forEach(function (n, id) { o[id] = { x: n.alvo.x, y: n.alvo.y, z: n.alvo.z, vivo: n.vivo }; }); return o; }
    };
  }

  function suportaWebGL() {
    try { var c = document.createElement('canvas'); return !!(global.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch (e) { return false; }
  }

  global.PRChronosCena = { criar: criar, suportaWebGL: suportaWebGL, COR: COR, ESCALA: 700, LIMITE: 150 };
})(window);
