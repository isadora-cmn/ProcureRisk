"""Teste opcional (Edge + Playwright) do canvas do Nexus. Executar na raiz:
    python tests/visual_nexus_canvas.py [pasta-de-saida]
Percorre os estados pedidos na especificação do Nexus, confere as contas com o motor
e mede a escala de 0 a 100 fornecedores. Só dados fictícios."""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('prints-nexus-canvas')
out.mkdir(exist_ok=True)
URL = Path('site/app.html').resolve().as_uri() + '?demo=1'

SOBREPOSICAO = """() => {
  const r = [...document.querySelectorAll('.nxc-no')].map(n => [n.dataset.id, n.getBoundingClientRect()]);
  const ruins = [];
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
    const [ia, a] = r[i], [ib, b] = r[j];
    const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (x > 1 && y > 1) ruins.push(ia + ' x ' + ib);
  }
  return ruins;
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1536, 'height': 940})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.accept())
    page.set_default_timeout(6000)

    def snap(nome):
        page.wait_for_timeout(450)
        page.screenshot(path=str(out / (nome + '.png')))

    def exemplo(chave):
        page.evaluate(f"PRApp.abrirExemplo('{chave}')")
        page.click('[data-act=confirmar-todas]')
        page.evaluate("location.hash = '#/nexus/' + PRApp.estado.analise.id")
        page.wait_for_selector('.nxc-no.t-forn')
        page.wait_for_timeout(300)

    def no(id_):
        return page.locator(f'.nxc-no[data-id="{id_}"] > .nxc-cartao')

    page.goto(URL + '#/inicio')
    page.evaluate('localStorage.clear()')
    page.reload()

    # 1-3: três fornecedores (exemplo do PRD), resumo contextual e fluxo de inteligência
    exemplo('prd')
    assert page.locator('.nxc-no.t-forn').count() == 3
    snap('01-arvore-tres-fornecedores')
    no('f:b').click()
    page.wait_for_selector('.nxc-painel:not([hidden]) #nxc-ler')
    assert 'B' in page.inner_text('.nxc-painel h3')
    assert page.locator('.nxc-palco.focando').count() == 1
    snap('02-fornecedor-selecionado')
    page.click('.nxc-ctrl [data-acao=geral]')
    for k in ['cota', 'motor', 'riscos', 'decisao', 'gov']:
        page.click(f'.nxc-no[data-id="c:{k}"] .nxc-exp')
    no('c:motor').click()
    assert 'RN01' in page.inner_text('.nxc-painel')
    snap('03-fluxo-de-inteligencia')

    # 4-5: documento original e investigação de uma evidência
    page.click('.nxc-ctrl [data-acao=geral]')
    no('f:b').click()
    page.click('#nxc-ler')
    page.wait_for_selector('dialog.nxc-leitor[open] mark[data-campo=preco]')
    snap('04-documento-original')
    page.click('dialog.nxc-leitor mark[data-campo=preco]')
    assert 'R$ 12.000,00' in page.inner_text('.nxc-ev-pop')
    snap('05-investigacao-evidencia')
    page.click('.nxc-ev-pop [data-acao=caminho]')
    page.wait_for_selector('.nxc-cadeia')
    assert '100 × R$ 119,00 + R$ 100,00 = R$ 12.000,00' in page.inner_text('.nxc-cadeia')
    assert 'B' in page.inner_text('.nxc-painel h3')

    # fronteira de decisão: exemplo do documento (10.000 com p 30% × 12.000 com p 5%) -> L = R$ 8.000
    page.click('.nxc-acoes [data-acao=fronteira]')
    page.wait_for_selector('.nxc-fr-saida .nxc-resumo')
    assert 'R$ 8.000,00' in page.inner_text('.nxc-fr-saida'), page.inner_text('.nxc-fr-saida')
    snap('fronteira-de-decisao')

    # 9-10: E se? com a recomendada indisponível -> recomendação muda de B para A
    page.click('.nxc-acoes [data-acao=sim]')
    page.check('.nxc-sim tr[data-k="b"] [name=fora]')
    page.click('.nxc-sim .btn-grad')
    page.wait_for_selector('.nxc-faixa:not([hidden])')
    assert 'B → A' in page.inner_text('.nxc-faixa'), page.inner_text('.nxc-faixa')
    snap('09-simulacao-de-risco')
    no('c:decisao').click()
    snap('10-recomendacao-atualizada')
    salvo = page.evaluate("PRDados.obterAnalise(PRApp.estado.analise.id).propostas.filter(p=>p.excluida).length")
    assert salvo == 0, 'o cenário não pode gravar na análise'
    page.click('.nxc-faixa [data-acao=restaurar]')
    assert page.locator('.nxc-faixa:not([hidden])').count() == 0

    # 6-8: demonstração com 13 fornecedores, agrupamentos e empresa com vários documentos
    exemplo('nexus')
    grupos = page.locator('.nxc-no.t-grupo').all_inner_texts()
    assert len(grupos) >= 3, grupos
    snap('06-arvore-mais-de-dez-fornecedores')
    snap('08-agrupamentos-inteligentes')
    no('f:beta componentes').click()
    page.click('.nxc-no[data-id="f:beta componentes"] .nxc-exp')
    page.wait_for_selector('.nxc-no.t-doc')
    papeis = page.locator('.nxc-no.t-doc .papel').all_inner_texts()
    assert {'Substituída', 'Vigente', 'Complementar'} <= set(papeis), papeis
    page.wait_for_timeout(500)
    ruins = page.evaluate(SOBREPOSICAO)
    assert not ruins, ruins
    snap('07-empresa-com-varios-documentos')
    # contradição: Iota tem duas propostas ativas; o comprador escolhe a vigente
    page.fill('.nxc-busca input', 'iota')
    page.press('.nxc-busca input', 'Enter')
    page.wait_for_selector('.nxc-no.sel[data-id="f:iota sistemas"]')
    assert 'Confirme qual o motor deve usar' in page.inner_text('.nxc-painel')
    page.locator('.nxc-painel [data-acao=vigente]').last.click()
    page.wait_for_selector('.nxc-no.t-forn')
    iota = page.evaluate("PRDados.obterAnalise(PRApp.estado.analise.id).propostas.filter(p=>p.fornecedor==='Iota Sistemas').map(p=>p.excluida)")
    assert sorted(iota) == [False, True], iota

    # busca + texto malicioso tratado como dado
    page.fill('.nxc-busca input', 'omicron')
    page.press('.nxc-busca input', 'Enter')
    page.wait_for_selector('.nxc-painel .nxc-avisos')
    assert 'ignoradas' in page.inner_text('.nxc-painel .nxc-avisos')
    page.fill('.nxc-busca input', '')
    page.evaluate("document.querySelector('.nxc-busca input').dispatchEvent(new Event('input'))")

    # teclado, zoom e histórico
    page.focus('.nxc-palco')
    antes = page.inner_text('.nxc-zoom')
    page.keyboard.press('+')
    assert page.inner_text('.nxc-zoom') != antes
    page.keyboard.press('0')
    page.click('.nxc-ctrl [data-acao=voltar]')
    assert 'Iota' in page.inner_text('.nxc-painel h3')

    # 11: modo apresentação em tela cheia
    page.click('.nxc-acoes [data-acao=tour]')
    page.wait_for_selector('.nxc-tour:not([hidden])')
    for _ in range(3):
        page.click('.nxc-tour [data-acao=tour-prox]')
    page.wait_for_selector('dialog.nxc-leitor[open] .nxc-tour')
    page.click('dialog.nxc-leitor .nxc-tour [data-acao=tour-prox]')
    page.wait_for_selector('dialog.nxc-leitor mark.ativo')
    page.click('dialog.nxc-leitor .nxc-tour [data-acao=tour-prox]')
    page.wait_for_selector('.nxc-cadeia')
    page.click('.nxc-palco .nxc-tour [data-acao=tour-prox]')
    snap('11-tela-cheia-apresentacao')
    page.click('.nxc-palco .nxc-tour [data-acao=tour-sair]')
    page.evaluate('document.fullscreenElement && document.exitFullscreen()')

    # Cota: pergunta de "por quê" com link que leva ao trecho na árvore
    page.evaluate("location.hash = '#/assistente'")
    page.wait_for_selector('#chat-q')
    page.fill('#chat-q', 'Por que o fornecedor mais barato foi eliminado na REQ-004?')
    page.press('#chat-q', 'Enter')
    page.wait_for_selector('.msg.cota a[href*="/prazo"]')
    resposta = page.locator('.msg.cota').last.inner_text()
    assert 'Alfa' in resposta and '25 dias' in resposta, resposta
    page.locator('.msg.cota a[href*="/prazo"]').first.click()
    page.wait_for_selector('dialog.nxc-leitor[open] mark.ativo[data-campo=prazo]')
    snap('cota-leva-ao-trecho')
    page.click('dialog.nxc-leitor [data-acao=fechar-leitor]')

    # 12: resolução reduzida
    page.set_viewport_size({'width': 390, 'height': 844})
    page.evaluate("location.hash = '#/nexus/' + PRApp.estado.analise.id")
    page.wait_for_selector('.nxc-no.t-forn')
    page.fill('.nxc-busca input', 'teta')
    page.press('.nxc-busca input', 'Enter')
    page.wait_for_selector('.nxc-painel:not([hidden])')
    page.evaluate("document.querySelector('.nxc-palco').scrollIntoView({block: 'end'})")
    snap('12-resolucao-reduzida')
    page.set_viewport_size({'width': 1536, 'height': 940})

    # escala: 0, 1, 3, 5, 10, 20, 50 e 100 fornecedores; uma empresa com 12 documentos
    tempos = {}
    for n in [0, 1, 3, 5, 10, 20, 50, 100]:
        aid = page.evaluate("""n => {
          const a = PRDados.novaAnalise();
          a.requisicao = {codigo: 'ESC-' + n, item: 'Item de teste', quantidade: '10', prazoMaximo: '10', catmat: '', requisitos: []};
          for (let i = 0; i < n; i++) a.propostas.push({id: 'P' + n + '-' + i, arquivo: 'f' + i + '.txt', texto: 'Fornecedor: Empresa ' + i + '\\nR$ ' + (10 + i) + ',00 cada, frete R$ 5,00, entrega em ' + (3 + i % 12) + ' dias.',
            fornecedor: 'Empresa ' + i, preco: (10 + i) + ',00', frete: '5,00', prazo: String(3 + i % 12), quantidade: '10', cnpj: '', pagamento: '', evidencias: {}, origem: {}, avisos: [],
            itemConfere: true, quantidadeConfere: true, requisitos: {}, confirmada: true, excluida: false});
          PRDados.salvarAnalise(a); return a.id;
        }""", n)
        for modo in (['auto', 'nenhum'] if n > 10 else ['auto']):
            t0 = time.perf_counter()
            page.evaluate(f"location.hash = '#/nexus/{aid}'")
            page.wait_for_selector('.nxc-no[data-id=raiz]')
            if modo != 'auto':
                page.select_option('.nxc-agr select', modo)
                page.wait_for_timeout(450)
            ms = page.evaluate("""() => { const t = performance.now(); PRApp.rerender(); return performance.now() - t; }""")
            tempos[f'{n}-{modo}'] = {'render_ms': round(ms, 1), 'abrir_s': round(time.perf_counter() - t0, 2),
                                     'nos': page.locator('.nxc-no').count()}
            ruins = page.evaluate(SOBREPOSICAO)
            assert not ruins, (n, modo, ruins[:5])
            if n == 20 and modo == 'nenhum':
                snap('escala-20-individuais')
            if n == 100 and modo == 'nenhum':
                snap('escala-100-individuais')
            page.select_option('.nxc-agr select', 'auto')
    aid = page.evaluate("""() => {
      const a = PRDados.novaAnalise();
      a.requisicao = {codigo: 'DOC-12', item: 'Item', quantidade: '10', prazoMaximo: '10', catmat: '', requisitos: []};
      for (let i = 0; i < 12; i++) a.propostas.push({id: 'D' + i, arquivo: 'versao-' + (i + 1) + '.txt', texto: 'Fornecedor: Uma Empresa\\nR$ ' + (20 + i) + ',00 cada',
        fornecedor: 'Uma Empresa', preco: (20 + i) + ',00', frete: '5,00', prazo: '5', quantidade: '10', evidencias: {}, origem: {}, avisos: [], itemConfere: true,
        quantidadeConfere: true, requisitos: {}, confirmada: true, excluida: i < 11, motivoExclusao: i < 11 ? 'Substituída pela versão seguinte.' : ''});
      PRDados.salvarAnalise(a); return a.id;
    }""")
    page.evaluate(f"location.hash = '#/nexus/{aid}'")
    page.wait_for_selector('.nxc-no.t-forn .nxc-exp')
    page.click('.nxc-no.t-forn .nxc-exp')
    page.wait_for_timeout(500)
    assert page.locator('.nxc-no.t-doc').count() == 12
    ruins = page.evaluate(SOBREPOSICAO)
    assert not ruins, ruins
    snap('empresa-com-12-documentos')

    print(json.dumps(tempos, indent=1))
    assert not errors, errors
    browser.close()
    print('OK')
