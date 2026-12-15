"""Registro de eventos do Chronos no PostgreSQL (specs/004-chronos-melhorias, melhoria 4).

Só dados fictícios. Os testes com banco usam DATABASE_URL_TESTE (fixture de test_banco)."""
import json

import pytest

from cotacao import eventos
from tests.test_acesso import chamar, srv  # noqa: F401  (fixtures reaproveitadas)
from tests.test_banco import conexao  # noqa: F401


def ev(seq, **extra):
    base = {"id": f"A1#{seq}", "analiseId": "A1", "seq": seq, "tipo": "proposta_recebida", "origem": "registrado",
            "dataConhecimento": "2026-11-03T10:00:00.000Z", "dataEfetiva": None, "autor": "Ana (fictícia)",
            "versaoRegras": "2.0", "fornecedor": "Alfa", "depois": {"preco": "10,00"}}
    base.update(extra)
    return base


def test_validar_recusa_evento_que_nao_veio_do_registro_local():
    with pytest.raises(eventos.EventoInvalido):
        eventos.validar(ev(1, origem="reconstruido"))
    with pytest.raises(eventos.EventoInvalido):
        eventos.validar(ev(1, tipo="apagar_tudo"))
    with pytest.raises(eventos.EventoInvalido):
        eventos.validar(ev(0))
    with pytest.raises(eventos.EventoInvalido):
        eventos.validar(ev(1, dataConhecimento="ontem"))
    assert eventos.validar(ev(1, origem="demonstracao"))[5] == "ficticio"


def test_grava_uma_vez_so_e_lista_em_ordem(conexao):  # noqa: F811
    assert eventos.gravar(conexao, [ev(2, tipo="preco_alterado"), ev(1)]) == 2
    assert eventos.gravar(conexao, [ev(1), ev(2, tipo="preco_alterado"), ev(3, tipo="risco_informado")]) == 1
    lista = eventos.listar(conexao, "A1")
    assert [e["seq"] for e in lista] == [1, 2, 3]
    assert lista[0]["fornecedor"] == "Alfa" and lista[0]["natureza"] == "real"


def test_lote_com_evento_invalido_nao_grava_nada(conexao):  # noqa: F811
    with pytest.raises(eventos.EventoInvalido):
        eventos.gravar(conexao, [ev(1), ev(2, origem="inventado")])
    assert eventos.listar(conexao, "A1") == []


def test_tabela_e_so_de_acrescimo(conexao):  # noqa: F811
    eventos.gravar(conexao, [ev(1)])
    for sql in ("UPDATE eventos_analise SET tipo = 'x'", "DELETE FROM eventos_analise", "TRUNCATE eventos_analise"):
        with pytest.raises(Exception, match="só de acréscimo"):
            conexao.execute(sql)
        conexao.rollback()
    assert len(eventos.listar(conexao, "A1")) == 1


def _entrar(url):
    st, cab, _ = chamar(url + "/api/auth/primeiro-acesso", {"login": "ana", "nome": "Ana", "senha": "segredo123"})
    assert st == 200
    return cab["Set-Cookie"].split(";")[0]


def test_rotas_exigem_login_e_respondem_503_sem_banco(srv, monkeypatch):  # noqa: F811
    url, _ = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr("cotacao.banco.ler_env", lambda *a, **k: {})
    assert chamar(url + "/api/eventos?analise=A1")[0] == 401
    assert chamar(url + "/api/eventos", {"eventos": []})[0] == 401
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/eventos", {"eventos": [ev(1)]}, cookie=cookie)
    assert st == 503 and json.loads(corpo)["semBanco"] is True


def test_rotas_gravam_e_listam_no_banco(srv, conexao, monkeypatch):  # noqa: F811
    url, _ = srv
    from cotacao import banco
    esquema = conexao.execute("SHOW search_path").fetchone()[0].strip('"')
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    monkeypatch.setenv("DATABASE_URL", f"{base}{'&' if '?' in base else '?'}options=-csearch_path%3D{esquema}")
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/eventos", {"eventos": [ev(1), ev(2, tipo="preco_alterado")]}, cookie=cookie)
    assert st == 200 and json.loads(corpo) == {"gravados": 2}
    st, _, corpo = chamar(url + "/api/eventos", {"eventos": [ev(1)]}, cookie=cookie)
    assert json.loads(corpo) == {"gravados": 0}
    st, _, corpo = chamar(url + "/api/eventos", {"eventos": [ev(3, origem="reconstruido")]}, cookie=cookie)
    assert st == 400
    st, _, corpo = chamar(url + "/api/eventos?analise=A1", cookie=cookie)
    assert st == 200 and [e["seq"] for e in json.loads(corpo)["eventos"]] == [1, 2]
