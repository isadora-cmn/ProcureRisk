"""Cota sem IA: conversa simples ("oi", "obrigada", "quem é você") é respondida direto,
sem ir para a IA, e perguntas de verdade continuam indo para os dados. Executado no Edge."""
from pathlib import Path

import pytest

sync_api = pytest.importorskip("playwright.sync_api")
URL = (Path(__file__).resolve().parent.parent / "site" / "app.html").as_uri() + "?demo=1#/inicio"


@pytest.fixture(scope="module")
def pagina():
    with sync_api.sync_playwright() as pw:
        try:
            nav = pw.chromium.launch(channel="msedge", headless=True)
        except Exception as erro:  # pragma: no cover - depende da máquina
            pytest.skip(f"Edge indisponível: {erro}")
        pg = nav.new_page()
        pg.goto(URL)
        pg.wait_for_function("window.PRCotaLocal")
        yield pg
        nav.close()


def conversa(pg, q, nome=""):
    return pg.evaluate("([q, n]) => PRCotaLocal.conversa(q, n)", [q, nome])


@pytest.mark.parametrize("q", ["oi", "oi chat", "Olá!", "bom dia", "boa noite cota", "e aí", "opa"])
def test_cumprimentos(pagina, q):
    r = conversa(pagina, q, "Ana")
    assert r and r.startswith("<p>Oi, Ana!"), r


@pytest.mark.parametrize("q, trecho", [
    ("obrigada", "De nada"), ("valeu!", "De nada"), ("tchau", "Até mais"),
    ("tudo bem?", "Tudo ótimo"), ("oi, tudo bem?", "Tudo ótimo"),
    ("quem é você?", "Sou a <b>Cota</b>"), ("o que você faz?", "Sou a <b>Cota</b>"),
])
def test_conversa_simples(pagina, q, trecho):
    assert trecho in (conversa(pagina, q) or "")


@pytest.mark.parametrize("q", ["oi, quais valores a Sigma Lab propôs?", "alguma empresa que vende sensor entrou em contato?",
                               "qual o prazo da proposta da Delta?", ""])
def test_pergunta_de_verdade_nao_vira_conversa(pagina, q):
    assert conversa(pagina, q) is None


def test_nome_e_escapado(pagina):
    assert "<img" not in conversa(pagina, "oi", "<img src=x>")
