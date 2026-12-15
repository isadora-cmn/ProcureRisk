"""Teste opcional (Edge + Playwright): da Caixa de entrada até o anexo original no Nexus.
Executar na raiz:  python tests/visual_nexus.py [pasta-de-saida]
O Gmail é simulado no navegador (fetch falso); nenhum dado real é usado.
O canvas em si é coberto por tests/visual_nexus_canvas.py."""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('prints-nexus')
out.mkdir(exist_ok=True)

FETCH_FALSO = """() => {
  const fetchOld = window.fetch;
  window.fetch = (url, opts) => String(url).includes('/gmail/varrer')
    ? Promise.resolve(Response.json({propostas: Array.from({length: 6}, (_, i) => ({
        id: 'abcdef' + i + ':1', assunto: 'Proposta comercial REQ-001',
        remetente: 'Empresa ' + i + ' <compras@example.org>', data: '2026-12-14T15:00:00Z',
        arquivo: 'proposta.txt',
        texto: 'Fornecedor Teste ' + i + '\\n100 sensores R$ 25,00 cada, frete grátis, entrega em 10 dias.'}))}))
    : String(url).includes('/gmail/original')
      ? Promise.resolve(new Response('Texto integral do anexo', {headers: {'content-type': 'text/plain'}}))
      : fetchOld(url, opts);
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1536, 'height': 940})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)

    def snap(nome):
        page.wait_for_timeout(400)
        page.screenshot(path=str(out / ('nexus-' + nome + '.png')))

    page.goto(Path('site/app.html').resolve().as_uri() + '?demo=1#/inicio')
    page.evaluate('localStorage.clear()')
    page.reload()
    page.click('[data-ex=prd]')
    page.click('[data-act=confirmar-todas]')

    page.evaluate("location.hash='#/caixa'")
    page.evaluate(FETCH_FALSO)
    page.click('[data-act=caixa-varrer]')
    page.wait_for_selector('[data-act=caixa-importar]')
    snap('caixa')
    page.locator('[data-act=caixa-importar]').first.click()
    page.wait_for_timeout(300)

    ids = page.evaluate("""() => {
      for (const a of PRDados.listarAnalises()) {
        const p = a.propostas.find(p => p.origemEmail && /^abcdef/.test(p.origemEmail.id || ''));
        if (p) return [a.id, p.id];
      }
      return null;
    }""")
    assert ids, 'a proposta importada da Caixa não foi salva'
    page.evaluate(f"location.hash='#/nexus/{ids[0]}/{ids[1]}'")
    page.wait_for_selector('.nxc-leitor[open]')
    assert page.locator('.nxc-leitor .nxc-doc').inner_text().startswith('Fornecedor Teste')
    snap('leitor')
    page.click('.nxc-leitor [data-acao=original]')
    page.wait_for_selector('.nxc-orig:text("Texto integral do anexo")')
    snap('anexo')
    page.click('.nxc-leitor [data-acao=fechar-leitor]')
    assert '/nexus/' + ids[0] == page.evaluate('location.hash').lstrip('#')
    assert page.locator('.nxc-no.t-forn').count() >= 4
    snap('arvore-com-importada')
    assert not errors, errors
    browser.close()
    print('OK')
