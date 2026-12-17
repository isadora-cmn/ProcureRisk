"""Botão Simulados | Reais: cada modo tem a sua gaveta e os dados nunca se misturam.
Os dados reais são as propostas públicas da UFES (WEG, Romagnole, Comtrafo). Executado no Edge."""
from pathlib import Path

import pytest

sync_api = pytest.importorskip("playwright.sync_api")
URL = (Path(__file__).resolve().parent.parent / "site" / "app.html").as_uri() + "?demo=1#/inicio"


@pytest.fixture()
def pagina():
    with sync_api.sync_playwright() as pw:
        try:
            nav = pw.chromium.launch(channel="msedge", headless=True)
        except Exception as erro:  # pragma: no cover - depende da máquina
            pytest.skip(f"Edge indisponível: {erro}")
        pg = nav.new_page()
        erros = []
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.goto(URL)
        pg.evaluate("localStorage.clear()")
        pg.reload()
        pg.wait_for_function("window.PRApp && window.PRDados")
        yield pg
        assert not erros, erros
        nav.close()


def codigos(pg):
    return sorted(pg.evaluate("PRDados.listarAnalises().map(a => a.requisicao.codigo)"))


def test_comeca_nos_simulados(pagina):
    assert pagina.evaluate("PRDados.modo()") == "simulados"
    assert pagina.get_attribute('[data-act="modo-dados"][data-m="simulados"]', "aria-pressed") == "true"


def test_trocar_para_reais_carrega_as_propostas_publicas(pagina):
    pagina.evaluate("PRApp.abrirExemplo('prd')")
    pagina.click('[data-act="modo-dados"][data-m="reais"]')
    assert pagina.evaluate("PRDados.modo()") == "reais"
    assert codigos(pagina) == ["REQ-PUB-01"]                       # nada dos simulados aparece aqui
    props = pagina.evaluate("PRDados.listarAnalises()[0].propostas.map(p => [p.fornecedor, p.preco, p.prazo])")
    assert ["WEG", "43.305,00", "50"] in props and ["Comtrafo", "33.227,00", "45"] in props
    romagnole = [p for p in props if p[0] == "Romagnole"][0]
    assert romagnole[1] == "" and romagnole[2] == ""                # preço com 4 casas e sem prazo: pendente, sem chute
    pagina.wait_for_selector("#view >> text=Dados reais", timeout=10_000)   # a tela troca logo depois dos dados: espera, sem olhar cedo demais


def test_voltar_para_simulados_mantem_cada_gaveta(pagina):
    pagina.evaluate("PRApp.abrirExemplo('prd')")
    pagina.click('[data-act="modo-dados"][data-m="reais"]')
    pagina.click('[data-act="modo-dados"][data-m="simulados"]')
    assert codigos(pagina) == ["REQ-001"]
    pagina.click('[data-act="modo-dados"][data-m="reais"]')
    assert codigos(pagina) == ["REQ-PUB-01"]                       # não carrega as reais de novo


def test_painel_do_banco_so_nos_dados_reais(pagina):
    pagina.goto(URL.replace("#/inicio", "#/fornecedores"))
    pagina.wait_for_selector("text=Consultar CNPJ")
    assert "Fornecedores reais no banco" not in pagina.inner_text("#view")
    pagina.click('[data-act="modo-dados"][data-m="reais"]')
    pagina.wait_for_selector("text=Fornecedores reais no banco")
