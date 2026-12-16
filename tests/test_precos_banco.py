"""Preços públicos do banco na plataforma (cotacao/precos_banco.py e a rota /api/precos).

Só dados fictícios. Os testes com banco usam DATABASE_URL_TESTE (fixture de test_banco)."""
import json
import urllib.error

import pytest

from cotacao import banco, precos_banco
from tests.test_banco import conexao  # noqa: F401

CATMAT = "464619"
URL = "https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial?codigo=464619"


def item(preco, **extra):
    base = {"codigoItemCatalogo": 464619, "precoUnitario": preco, "quantidade": 2, "descricaoItem": "TERMO-HIGRÔMETRO",
            "niFornecedor": "11222333000181", "nomeFornecedor": "EMPRESA EXEMPLO LTDA", "marca": "Marca Exemplo",
            "nomeOrgao": "Órgão Exemplo", "estado": "DF", "codigoUasg": "150000", "idCompra": "C1",
            "idItemCompra": f"I{preco}", "dataCompra": "2025-06-10", "dataResultado": "2025-06-20"}
    base.update(extra)
    return base


API = {"resultado": [
    item(406.62),
    item(26.89, idItemCompra="I2", dataResultado="2025-08-01"),
    item(99.0, idItemCompra="I3", niFornecedor="12345678901", nomeFornecedor="FULANO DE TAL 12345678901"),
    item(0, idItemCompra="I4"),                               # preço zerado: fora
    item(50.0, idItemCompra="I5", codigoItemCatalogo=999),    # outro código: fora
], "totalRegistros": 5}


# ---------- sem banco ----------

def test_banco_opcional_sem_banco_devolve_vazio(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    with precos_banco.BancoOpcional() as bd:
        assert bd.conexao is None
        assert bd.recente(CATMAT) is None
        assert bd.reserva(CATMAT) is None
        assert bd.guardar(CATMAT, json.dumps(API).encode(), URL) == 0


def test_banco_opcional_com_banco_fora_do_ar_nao_derruba(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://x:y@localhost:1/nada")

    def falha():
        raise banco.ErroBanco("fora do ar")

    with precos_banco.BancoOpcional(conectar=falha) as bd:
        assert bd.recente(CATMAT) is None and bd.reserva(CATMAT) is None


# ---------- com PostgreSQL ----------

def test_guardar_usa_o_filtro_do_robo_e_nao_duplica(conexao):  # noqa: F811
    assert precos_banco.guardar(conexao, CATMAT, API, URL) == 3
    assert precos_banco.guardar(conexao, CATMAT, API, URL) == 0
    nomes = [l[0] for l in conexao.execute("SELECT fornecedor_nome FROM precos_publicos ORDER BY preco_unitario")]
    assert "Pessoa física (dado pessoal omitido)" in nomes
    assert not any("12345678901" in (n or "") for n in nomes)


def test_resposta_no_formato_da_api_com_origem(conexao):  # noqa: F811
    assert precos_banco.resposta(conexao, CATMAT) is None
    precos_banco.guardar(conexao, CATMAT, API, URL)
    r = precos_banco.resposta(conexao, CATMAT, aviso="teste")
    assert r["origem"] == "banco" and r["totalRegistros"] == 3 and r["aviso"] == "teste"
    assert r["fonte"] == precos_banco.FONTE and r["coletadoEm"]
    assert r["resultado"][0]["dataResultado"] == "2025-08-01"           # mais recente primeiro
    assert sorted(x["precoUnitario"] for x in r["resultado"]) == [26.89, 99.0, 406.62]


def test_recente_respeita_os_dias(conexao):  # noqa: F811
    precos_banco.guardar(conexao, CATMAT, API, URL)
    assert precos_banco.recente(conexao, CATMAT)
    conexao.execute("UPDATE precos_publicos SET coletado_em = now() - interval '10 days'")
    assert not precos_banco.recente(conexao, CATMAT)
    assert not precos_banco.recente(conexao, "255181")
