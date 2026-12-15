"""Teste opcional com Edge e Playwright. Executar na raiz com um diretório de saída."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
out = Path(sys.argv[1]) if len(sys.argv)>1 else Path('prints-nexus')
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page(viewport={'width':1536,'height':940})
    errors=[]
    page.on("pageerror",errors.append)
    page.set_default_timeout(4000)
    page.goto(Path('site/app.html').resolve().as_uri()+'?demo=1#/inicio')
    page.screenshot(path=str(out/'nexus-inicio.png'))
    page.click('[data-ex=prd]')
    page.click('[data-act=confirmar-todas]')
    def snap(name):
        page.wait_for_timeout(350)
        page.screenshot(path=str(out/('nexus-'+name+'.png')))
    page.click('[data-tab=nexus]')
    page.wait_for_selector('.leaf')
    page.wait_for_timeout(3400)
    snap('arvore')
    page.click('#summary')
    snap('ranking')
    page.keyboard.press('Escape')

    page.locator('.leaf').first.click()
    snap('resumo')
    page.locator('[data-key]').first.click()
    snap('evidencia')
    page.click('#read')
    assert page.locator('pre').is_visible()
    snap('texto')
    page.keyboard.press('Escape')
    page.click('.nx footer button:nth-child(4)')
    snap('risco')
    page.locator('.nx form input').first.fill('0')
    page.click('.nx form button')
    page.wait_for_selector('.scenario')
    assert 'B → A' in page.inner_text('.scenario')
    snap('simulado')
    page.click('.scenario')
    page.click('.nx footer button:nth-child(5)')
    snap('tela-cheia')
    page.evaluate('document.exitFullscreen()')
    page.set_viewport_size({'width':390,'height':844})
    page.evaluate("window.scrollTo(0,document.querySelector('.viewport').getBoundingClientRect().top+scrollY-145)")
    snap('mobile')
    page.set_viewport_size({'width':1496,'height':1051})
    page.click('.nx footer a[href$="/3"]')
    snap('comparacao')
    page.evaluate("location.hash='#/caixa'")
    page.evaluate("""() => {
      const fetchOld = window.fetch;
      window.fetch = (url,opts)=>url.includes('/gmail/varrer')?Promise.resolve(Response.json({propostas:Array.from({length:6},(_,i)=>({id:'abcdef'+i+':1',assunto:'Proposta comercial REQ-001',remetente:'Empresa '+i+' <compras@example.org>',data:'2026-12-14T15:00:00Z',arquivo:'proposta.txt',texto:'Fornecedor Teste '+i+'\\n100 sensores R$ 25,00 cada, frete grátis, entrega em 10 dias.'}))})):url.includes('/gmail/original')?Promise.resolve(new Response('Texto integral do anexo')):fetchOld(url,opts);
    }""")
    page.click('[data-act=caixa-varrer]')
    page.wait_for_selector('[data-act=caixa-importar]')
    snap('caixa')
    page.locator('[data-act=caixa-importar]').first.click()
    page.click('.voltar-geral a'); page.click('[data-tab=nexus]')
    page.wait_for_selector('.leaf')
    page.locator('.leaf').last.click()
    page.click('#read')
    page.wait_for_selector('.original:text("Texto integral do anexo")')
    snap('anexo')
    page.keyboard.press('Escape')
    page.evaluate("""() => {
      const a=PRDados.listarAnalises()[0];
      for(let i=0;i<10;i++) a.propostas.push({...a.propostas[0],id:'demo'+i,fornecedor:i?'Industrial '+i:'A',arquivo:'oferta'+i+'.txt'});
      PRDados.salvarAnalise(a);
      PRApp.rerender()
    }""")
    page.wait_for_timeout(3300)
    assert page.locator('.leaf').count()>10
    snap('grupo')
    page.locator('.leaf').first.click()
    assert page.locator('[data-doc]').count()==2
    snap('documentos')
    other=page.locator('[data-doc]:enabled').get_attribute('data-doc')
    page.locator('[data-doc]:enabled').click()
    assert page.locator('[data-doc]:disabled').get_attribute('data-doc')==other
    page.click('#ask')
    page.wait_for_selector('#chat-q')
    assert 'REQ-001' in page.input_value('#chat-q')
    page.press('#chat-q', 'Enter')
    page.wait_for_selector('.oferta-doc')
    snap('cota-nexus')
    page.fill('#chat-q', 'sim')
    page.press('#chat-q', 'Enter')
    page.wait_for_selector('.nx dialog[open]')
    assert '/nexus/' in page.evaluate('location.hash')
    assert not errors, errors
    browser.close()
