"""Análises no banco pelas telas (site/assets/js/app/sincronia.js): duas pessoas, dois navegadores,
o mesmo banco. Roda no Edge (ou no Chrome, se não houver Edge) com o servidor de verdade e o banco de teste.

Só dados fictícios. Usa DATABASE_URL_TESTE (fixture de test_banco)."""
import json
import time

import pytest

from cotacao import analises_banco, banco
from tests.test_acesso import srv  # noqa: F401  (fixture reaproveitada)
from tests.test_banco import conexao  # noqa: F401
from tests.test_precos_banco import _entrar

sync_api = pytest.importorskip("playwright.sync_api")


@pytest.fixture()
def navegador():
    with sync_api.sync_playwright() as pw:
        nav = None
        for canal in ("msedge", "chrome"):
            try:
                nav = pw.chromium.launch(channel=canal, headless=True)
                break
            except Exception:  # noqa: BLE001 - depende da máquina
                continue
        if nav is None:
            pytest.skip("Edge e Chrome indisponíveis")
        yield nav
        nav.close()


def no_esquema(conexao, monkeypatch):  # noqa: F811
    esquema = conexao.execute("SHOW search_path").fetchone()[0].strip('"')
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    monkeypatch.setenv("DATABASE_URL", f"{base}{'&' if '?' in base else '?'}options=-csearch_path%3D{esquema}")


def pessoa(navegador, url, cookie):
    """Um navegador novo (gaveta vazia), já com login."""
    ctx = navegador.new_context()
    nome, valor = cookie.split("=", 1)
    ctx.add_cookies([{"name": nome, "value": valor, "url": url}])
    pg = ctx.new_page()
    erros = []
    pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto(url + "/app.html#/inicio")
    pg.wait_for_function("window.PRApp && window.PRDados && window.PRDados.__sincronia")
    pg.erros = erros
    return pg


def esperar(condicao, segundos=8.0):
    fim = time.time() + segundos
    while time.time() < fim:
        if condicao():
            return True
        time.sleep(0.2)
    return False


def no_banco(conexao, modo):  # noqa: F811
    conexao.commit()   # enxerga o que o servidor gravou
    return analises_banco.listar(conexao, modo)


def codigos(pg):
    return sorted(pg.evaluate("PRDados.listarAnalises().map(a => a.requisicao.codigo)"))


def test_analise_salva_vai_para_o_banco_e_chega_na_outra_pessoa(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    assert no_banco(conexao, "reais") == []                       # os modos nunca se misturam
    assert isadora.evaluate("PRDados.situacaoBanco().ligado") is True

    ale = pessoa(navegador, url, cookie)                           # outro navegador, gaveta vazia
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)
    assert codigos(ale) == codigos(isadora)
    assert not isadora.erros and not ale.erros


def test_mudanca_de_uma_pessoa_chega_na_outra(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    ale = pessoa(navegador, url, cookie)
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)

    ale.evaluate("var a = PRDados.listarAnalises()[0]; a.requisicao.item = 'Item trocado pela Ale'; PRDados.salvarAnalise(a)")
    assert esperar(lambda: no_banco(conexao, "simulados")[0]["versao"] == 2)
    isadora.evaluate("PRDados.sincronizarAgora()")
    assert esperar(lambda: isadora.evaluate("PRDados.listarAnalises()[0].requisicao.item") == "Item trocado pela Ale")


def test_versao_velha_nao_apaga_a_mudanca_da_outra_pessoa(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    ale = pessoa(navegador, url, cookie)
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)

    ale.evaluate("var a = PRDados.listarAnalises()[0]; a.requisicao.item = 'Versão da Ale'; PRDados.salvarAnalise(a)")
    assert esperar(lambda: no_banco(conexao, "simulados")[0]["versao"] == 2)
    # A Isadora ainda está na versão 1 e muda outra coisa: o banco recusa e a tela dela recebe a versão da Ale.
    isadora.evaluate("var a = PRDados.listarAnalises()[0]; a.requisicao.item = 'Versão velha'; PRDados.salvarAnalise(a)")
    assert esperar(lambda: isadora.evaluate("PRDados.listarAnalises()[0].requisicao.item") == "Versão da Ale")
    assert no_banco(conexao, "simulados")[0]["documento"]["requisicao"]["item"] == "Versão da Ale"


def test_texto_do_gmail_e_dados_pessoais_ficam_so_em_quem_importou(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("""PRApp.abrirExemplo('prd');
        var a = PRDados.listarAnalises()[0], p = a.propostas[0];
        p.texto = 'Proposta do Gmail. Contato (11) 98765-4321.';
        p.origemEmail = { id: '18c2f0a1b2', remetente: 'vendas@empresa.com.br', assunto: 'Proposta' };
        a.propostas[1].texto = 'Outra proposta. Tel. (11) 3456-7890.';
        PRDados.salvarAnalise(a)""")
    assert esperar(lambda: (no_banco(conexao, "simulados") or [{"versao": 0}])[0]["versao"] >= 1)
    assert esperar(lambda: "3456-7890" not in json.dumps(no_banco(conexao, "simulados")))
    texto_banco = json.dumps(no_banco(conexao, "simulados"), ensure_ascii=False)
    assert "Proposta do Gmail" not in texto_banco and "vendas@" not in texto_banco

    ale = pessoa(navegador, url, cookie)
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)
    assert ale.evaluate("PRDados.listarAnalises()[0].propostas[0].texto") is None
    versao = no_banco(conexao, "simulados")[0]["versao"]
    ale.evaluate("var a = PRDados.listarAnalises()[0]; a.requisicao.item = 'Mudança da Ale'; PRDados.salvarAnalise(a)")
    assert esperar(lambda: no_banco(conexao, "simulados")[0]["versao"] == versao + 1)
    isadora.evaluate("PRDados.sincronizarAgora()")
    assert esperar(lambda: isadora.evaluate("PRDados.listarAnalises()[0].requisicao.item") == "Mudança da Ale")
    # A mudança da Ale chegou, e a Isadora continua com o texto do Gmail e o telefone que só ela tem.
    assert isadora.evaluate("PRDados.listarAnalises()[0].propostas[0].texto") == "Proposta do Gmail. Contato (11) 98765-4321."
    assert isadora.evaluate("PRDados.listarAnalises()[0].propostas[1].texto") == "Outra proposta. Tel. (11) 3456-7890."


def test_apagar_apaga_no_banco(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    isadora = pessoa(navegador, url, _entrar(url))
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    isadora.evaluate("PRDados.excluirAnalise(PRDados.listarAnalises()[0].id)")
    assert esperar(lambda: no_banco(conexao, "simulados") == [])


def item(pg):
    return pg.evaluate("PRDados.listarAnalises().map(a => a.requisicao.item)[0] || null")


def mudar(pg, texto):
    pg.evaluate(f"var a = PRDados.listarAnalises()[0]; a.requisicao.item = {json.dumps(texto)}; PRDados.salvarAnalise(a)")


def test_mudanca_que_nao_chegou_ao_banco_e_reenviada(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    isadora = pessoa(navegador, url, _entrar(url))
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    isadora.route("**/api/analises*", lambda r: r.abort())               # a internet cai
    mudar(isadora, "Mudança sem internet")
    assert esperar(lambda: isadora.evaluate("PRDados.situacaoBanco().ligado") is False)
    assert no_banco(conexao, "simulados")[0]["versao"] == 1
    isadora.unroute("**/api/analises*")                                  # a internet volta
    isadora.evaluate("PRDados.sincronizarAgora()")
    assert esperar(lambda: no_banco(conexao, "simulados")[0]["documento"]["requisicao"]["item"] == "Mudança sem internet")


def test_mudanca_presa_nunca_e_trocada_sem_aviso(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    ale = pessoa(navegador, url, cookie)
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)

    isadora.route("**/api/analises*", lambda r: r.abort())
    mudar(isadora, "Versão da Isadora")                                   # fica presa no navegador
    assert esperar(lambda: isadora.evaluate("PRDados.situacaoBanco().ligado") is False)
    mudar(ale, "Versão da Ale")                                           # a Ale grava nesse meio-tempo
    assert esperar(lambda: no_banco(conexao, "simulados")[0]["versao"] == 2)
    isadora.unroute("**/api/analises*")
    isadora.evaluate("PRDados.sincronizarAgora()")
    # A versão da Isadora não é trocada em silêncio: o banco recusa a versão velha e ela recebe o aviso.
    assert esperar(lambda: item(isadora) == "Versão da Ale")
    assert esperar(lambda: "mudou no outro computador" in isadora.inner_text("body"))
    assert no_banco(conexao, "simulados")[0]["documento"]["requisicao"]["item"] == "Versão da Ale"


def test_apagada_some_na_outra_pessoa(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    ale = pessoa(navegador, url, cookie)
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)
    isadora.evaluate("PRDados.excluirAnalise(PRDados.listarAnalises()[0].id)")
    assert esperar(lambda: no_banco(conexao, "simulados") == [])
    ale.evaluate("PRDados.sincronizarAgora()")
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 0)
    assert esperar(lambda: "apagada no outro computador" in ale.inner_text("body"))


def test_apagada_nao_volta_quando_a_outra_pessoa_salva(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    isadora = pessoa(navegador, url, cookie)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    assert esperar(lambda: len(no_banco(conexao, "simulados")) == 1)
    ale = pessoa(navegador, url, cookie)
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 1)
    isadora.evaluate("PRDados.excluirAnalise(PRDados.listarAnalises()[0].id)")
    assert esperar(lambda: no_banco(conexao, "simulados") == [])
    mudar(ale, "Ale ainda estava com ela aberta")                         # salva antes de saber que foi apagada
    assert esperar(lambda: ale.evaluate("PRDados.listarAnalises().length") == 0)
    conexao.commit()
    assert no_banco(conexao, "simulados") == [] and len(analises_banco.apagadas(conexao, "simulados")) == 1


def test_sem_banco_tudo_segue_no_navegador(srv, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    isadora = pessoa(navegador, url, _entrar(url))
    assert esperar(lambda: isadora.evaluate("PRDados.situacaoBanco().ligado") is False)
    isadora.evaluate("PRApp.abrirExemplo('prd')")
    time.sleep(2)
    assert isadora.evaluate("PRDados.listarAnalises().length") == 1
    assert not isadora.erros, json.dumps(isadora.erros)
