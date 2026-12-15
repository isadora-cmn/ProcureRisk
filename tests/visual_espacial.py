"""Teste de tela (Edge + Playwright) do Chronos Espacial (specs/003-fundacao-temporal-chronos).
Executar na raiz:  python tests/visual_espacial.py [pasta-de-saida]
Só dados fictícios: a demonstração e o exemplo do PRD."""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('prints-espacial')
out.mkdir(exist_ok=True)
URL = Path('site/app.html').resolve().as_uri() + '?demo=1'

with sync_playwright() as pw:
    nav = pw.chromium.launch(channel='msedge', headless=True)
    pg = nav.new_page(viewport={'width': 1536, 'height': 940})
    erros = []
    pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.set_default_timeout(15000)
    estado = lambda: pg.evaluate('PRChronos.estado()')

    pg.goto(URL + '#/inicio')
    pg.evaluate('localStorage.clear()')
    pg.reload()

    # 1. Demonstração: carrega a cena 3D, selo de dados fictícios, começa no presente
    pg.goto(URL + '#/nexus/espacial/demo')
    pg.wait_for_selector('.c3-canvas')
    assert pg.locator('.c3-selo-demo').is_visible()
    s = estado()
    assert s['k'] == s['total'] == 19, s
    pg.wait_for_function('PRChronos.estado().cena && PRChronos.estado().cena.nos === 6')
    pg.screenshot(path=str(out / '1-demo.png'))

    # 2. Navegação evento a evento e por eventos relevantes
    pg.click('[data-t=inicio]'); assert estado()['k'] == 0
    pg.click('[data-t=prox]'); assert estado()['k'] == 1
    pg.click('[data-t=relProx]'); k = estado()['k']; assert k > 1
    pg.click('[data-t=ant]'); assert estado()['k'] == k - 1
    pg.click('[data-t=presente]'); assert estado()['k'] == 19

    # 3. Reproduzir: anda sozinho, para no fim; para trás também anda
    pg.click('[data-t=inicio]')
    pg.select_option('#c3-vel', '10')
    pg.click('[data-t=tocar]')
    pg.wait_for_function('PRChronos.estado().k >= 6')
    pg.wait_for_function('PRChronos.estado().tocando === 0 && PRChronos.estado().k === 19', timeout=30000)
    pg.click('[data-t=voltar]')
    pg.wait_for_function('PRChronos.estado().k < 19')
    pg.click('[data-t=voltar]')  # pausa
    assert estado()['tocando'] == 0

    # 4. Ir para uma data: sem informação do futuro (o preço revisado da Alfa ainda não existe)
    pg.evaluate("PRChronos.irPara('2026-11-08T09:30:00.000Z')")
    pg.wait_for_timeout(200)
    painel = pg.inner_text('.c3-painel')
    assert 'Beta Instrumentos' in painel and 'R$ 20.620,00' in painel, painel
    pg.evaluate("PRChronos.irPara('2026-11-08T10:30:00.000Z')")
    pg.wait_for_timeout(200)
    assert 'R$ 19.070,00' in pg.inner_text('.c3-painel')

    # 5. Clicar num evento do registro mostra antes/depois com diferença absoluta e percentual
    n = pg.evaluate("PRTempo.demonstracao().eventos.findIndex(e => e.tipo === 'preco_alterado') + 1")
    pg.click(f'.c3-diario li[data-n="{n}"] button')
    det = pg.inner_text('.c3-painel')
    assert 'R$ 410,00' in det and 'R$ 379,00' in det and '−R$ 31,00' in det and '−7,6%' in det, det
    assert 'Revisamos o preço unitário' in det
    pg.screenshot(path=str(out / '2-evento.png'))

    # 6. Comparar dois momentos
    pg.click('[data-t=inicio]'); pg.click('[data-t=relProx]'); pg.click('[data-t=relProx]')
    pg.click('[data-t=marcarA]'); pg.click('[data-t=presente]'); pg.click('[data-t=marcarB]')
    pg.click('[data-t=comparar]')
    comp = pg.inner_text('.c3-painel')
    assert 'A × B' in comp and 'chegaram' in comp.lower() and 'Épsilon Industrial' in comp, comp
    pg.screenshot(path=str(out / '3-comparar.png'))

    # 7. Versão em texto (alternativa sem 3D)
    pg.click('[data-cam=texto]')
    assert pg.locator('.c3-2d').is_visible() and not pg.locator('.c3-canvas').is_visible()
    assert 'Épsilon Industrial' in pg.inner_text('.c3-2d')
    pg.click('[data-cam=texto]')
    assert pg.locator('.c3-canvas').is_visible()

    # 8. Dados reais deste navegador: exemplo do PRD com texto malicioso numa evidência (nunca executa)
    pg.evaluate("window.__xss = 0")
    pg.evaluate("PRApp.abrirExemplo('prd')")
    pg.wait_for_timeout(400)
    pg.evaluate("""() => { const a = PRDados.listarAnalises()[0]; a.propostas[0].preco = '98,00';
      a.propostas[0].evidencias.preco = '<img src=x onerror="window.__xss=1">R$ 98,00'; a.propostas[0].origem.preco = 'extrator';
      PRDados.salvarAnalise(a); }""")
    pg.goto(URL + '#/nexus/espacial')
    pg.wait_for_selector('.c3-canvas')
    assert pg.locator('.c3-selo-demo').count() == 0
    ult = pg.evaluate('PRChronos.estado().total')
    pg.click(f'.c3-diario li[data-n="{ult}"] button')
    pg.wait_for_timeout(300)
    assert '<img src=x' in pg.inner_text('.c3-painel'), 'o trecho aparece como texto'
    assert pg.evaluate('window.__xss') == 0
    pg.screenshot(path=str(out / '4-prd.png'))

    # 9. Chronos global e limpeza da GPU ao sair
    pg.goto(URL + '#/nexus/espacial/todas')
    pg.wait_for_selector('.c3-canvas')
    pg.wait_for_function('PRChronos.estado().cena && PRChronos.estado().cena.nos >= 2')
    pg.screenshot(path=str(out / '5-global.png'))
    pg.goto(URL + '#/nexus')
    pg.wait_for_timeout(300)
    assert pg.locator('.c3-canvas').count() == 0 and pg.evaluate('typeof window.PRChronos') == 'undefined'

    # 9b. Chronos 3D antigo retirado: sem aba, e o endereço antigo abre o Chronos Espacial
    pg.goto(URL + '#/nexus/chronos')
    pg.wait_for_selector('.c3-canvas')
    assert pg.locator('.nx-abas a[href^="#/nexus/chronos"]').count() == 0
    assert pg.locator('.nx-abas a', has_text='Chronos Espacial').count() == 1

    # 10. Celular: palco e painel empilhados, sem estourar a largura
    pg.set_viewport_size({'width': 390, 'height': 844})
    pg.goto(URL + '#/nexus/espacial/demo')
    pg.wait_for_selector('.c3-canvas')
    pg.wait_for_timeout(600)
    larg = pg.evaluate("document.querySelector('.c3').scrollWidth <= document.querySelector('.c3').clientWidth + 1")
    assert larg, 'sem rolagem horizontal no celular'
    pg.screenshot(path=str(out / '6-celular.png'), full_page=True)

    assert erros == [], erros
    nav.close()
print('OK')
