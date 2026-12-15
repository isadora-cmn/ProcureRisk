"""Teste opcional (Edge + Playwright) do Chronos 3D (specs/002-chronos-3d). Executar na raiz:
    python tests/visual_chronos.py [pasta-de-saida]
Só dados fictícios (exemplo do PRD)."""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('prints-chronos')
out.mkdir(exist_ok=True)
URL = Path('site/app.html').resolve().as_uri() + '?demo=1'

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1536, 'height': 940})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)

    def snap(nome):
        page.wait_for_timeout(600)
        page.screenshot(path=str(out / (nome + '.png')))

    def visiveis():
        return page.locator('.chr-galho:not(.futuro)').count()

    def lider():
        return page.locator('.chr-galho.lider .chr-nome').inner_text()

    def momento(k):
        page.locator('#chr-tempo').fill(str(k))
        page.wait_for_timeout(100)

    yaw = lambda: page.evaluate("getComputedStyle(document.querySelector('.chr-mundo')).getPropertyValue('--yaw').trim()")

    page.goto(URL + '#/inicio')
    page.evaluate('localStorage.clear()')
    page.reload()
    page.click('[data-ex=prd]')
    page.click('[data-act=confirmar-todas]')
    aid = page.evaluate('PRApp.estado.analise.id')

    # A aba nova existe ao lado das antigas, que continuam lá
    page.evaluate(f"location.hash = '#/nexus/{aid}'")
    page.wait_for_selector('.nx-abas')
    abas = page.locator('.nx-abas a').all_inner_texts()
    assert abas[:3] == ['Árvore da requisição', 'Árvore por tema', 'Galeria de fornecedores'], abas
    page.click('.nx-abas a[href^="#/nexus/chronos"]')
    page.wait_for_selector('.chr-galho .chr-cartao')

    # CA-01.1: 3 galhos, momento final; invariante 2: líder final = recomendação do motor
    assert page.locator('.chr-galho').count() == 3
    assert visiveis() == 3
    rec = page.evaluate('PRRegras.analisar(PRDados.obterAnalise(PRApp.estado.analise.id)).recomendacao.fornecedor')
    assert lider() == rec == 'B', (lider(), rec)
    snap('01-chronos-final')

    # CA-01.2 a CA-01.4
    momento(1)
    assert visiveis() == 1 and lider() == 'A'
    snap('02-momento-1')
    momento(2)
    assert visiveis() == 2 and lider() == 'B'
    assert 'passou a liderar' in page.locator('.chr-diario li[data-k="2"]').inner_text()
    momento(3)
    assert visiveis() == 3 and lider() == 'B'
    assert page.locator('.chr-galho[data-forn="C"]').get_attribute('data-sit') == 'eliminada'

    # CA-03.1: diário com um item por momento (0 a 3) e clique muda o momento
    assert page.locator('.chr-diario li').count() == 4
    page.click('.chr-diario li[data-k="1"] button')
    assert page.input_value('#chr-tempo') == '1' and visiveis() == 1
    momento(3)

    # CA-02.1 / 02.2: câmera
    y0 = yaw()
    caixa = page.locator('.chr-palco').bounding_box()
    page.mouse.move(caixa['x'] + 300, caixa['y'] + 200)
    page.mouse.down()
    page.mouse.move(caixa['x'] + 420, caixa['y'] + 220, steps=6)
    page.mouse.up()
    assert yaw() != y0
    page.click('[data-vista=cima]')
    snap('03-vista-cima')
    page.click('[data-vista=inicial]')
    assert yaw() == y0
    page.locator('.chr-palco').focus()
    page.keyboard.press('ArrowLeft')
    assert yaw() != y0
    page.click('[data-vista=inicial]')

    # CA-02.3: detalhes ao clicar no galho
    page.click('.chr-galho[data-forn="C"] .chr-cartao')
    info = page.inner_text('.chr-info')
    assert 'R$ 8.000,00' in info and 'Prazo' in info, info
    snap('04-detalhe-C')

    # Play leva do começo ao fim
    momento(0)
    page.click('#chr-play')
    page.wait_for_function("document.querySelector('#chr-tempo').value === '3'", timeout=8000)

    # Abrir o Chronos não grava nada (invariante 1)
    antes = page.evaluate("localStorage.getItem('procurerisk.analises.v1')")
    page.evaluate('PRApp.rerender()')
    page.wait_for_selector('.chr-galho .chr-cartao')
    assert page.evaluate("localStorage.getItem('procurerisk.analises.v1')") == antes

    # Celular
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(300)
    snap('05-celular')

    assert not errors, errors
    browser.close()
    print('OK')
