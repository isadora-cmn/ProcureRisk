"""Página "Testes ao vivo" (site/testes-ao-vivo.html): rota /api/testes do servidor."""
import json
import sys
import urllib.error
import urllib.request

import pytest

from tests.test_acesso import srv  # noqa: F401  (fixture reaproveitada)


def pedir(url, origem=None, tipo="application/json"):
    cab = {"Content-Type": tipo}
    if origem:
        cab["Origin"] = origem
    req = urllib.request.Request(url + "/api/testes", data=b"{}", headers=cab, method="POST")
    return urllib.request.urlopen(req, timeout=30)


def test_roda_o_comando_fixo_e_manda_a_saida_linha_por_linha(srv, monkeypatch):  # noqa: F811
    url, mod = srv
    monkeypatch.setattr(mod, "COMANDO_TESTES", [sys.executable, "-c", "print('teste_a PASSED'); print('1 passed in 0.01s')"])
    with pedir(url) as r:
        texto = r.read().decode()
    assert texto.startswith("$ python -m pytest -v")
    assert "teste_a PASSED" in texto and "1 passed in 0.01s" in texto
    assert "[fim: código 0]" in texto


def test_recusa_pedido_de_outro_site(srv):  # noqa: F811
    url, _ = srv
    with pytest.raises(urllib.error.HTTPError) as e:
        pedir(url, origem="https://outro-site.example")
    assert e.value.code == 403


def test_recusa_sem_json(srv):  # noqa: F811
    url, _ = srv
    with pytest.raises(urllib.error.HTTPError) as e:
        pedir(url, tipo="text/plain")
    assert e.value.code == 415


def test_uma_rodada_por_vez(srv, monkeypatch):  # noqa: F811
    url, mod = srv
    assert mod._TESTES_TRAVA.acquire(blocking=False)
    try:
        with pytest.raises(urllib.error.HTTPError) as e:
            pedir(url)
        assert e.value.code == 429
        assert "já estão rodando" in json.loads(e.value.read())["erro"]
    finally:
        mod._TESTES_TRAVA.release()


def test_o_comando_e_a_suite_inteira_sem_nada_da_pagina(srv):  # noqa: F811
    _, mod = srv
    assert mod.COMANDO_TESTES[1:4] == ["-m", "pytest", "-v"]
