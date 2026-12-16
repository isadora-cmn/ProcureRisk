"""Preços públicos do banco na plataforma (cotacao/precos_banco.py e a rota /api/precos).

Só dados fictícios. Os testes com banco usam DATABASE_URL_TESTE (fixture de test_banco)."""
import json
import urllib.error

import pytest

from cotacao import banco, precos_banco
from tests.test_acesso import chamar, srv  # noqa: F401  (fixtures reaproveitadas)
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


def test_sem_dados_pessoais_tira_cpf_e_nome_de_pessoa_fisica():
    limpo = precos_banco.sem_dados_pessoais({"resultado": [
        item(99.0, niFornecedor="12345678901", nomeFornecedor="FULANO DE TAL 12345678901"),
        item(10.0, nomeFornecedor="MARIA EXEMPLO 123.456.789-01"),
        item(20.0),
    ], "totalRegistros": 3})
    pf, mei, empresa = limpo["resultado"]
    assert pf["nomeFornecedor"] == "Pessoa física (dado pessoal omitido)" and pf["niFornecedor"] is None
    assert mei["nomeFornecedor"] == "MARIA EXEMPLO"
    assert empresa["nomeFornecedor"] == "EMPRESA EXEMPLO LTDA" and empresa["niFornecedor"] == "11222333000181"
    assert limpo["totalRegistros"] == 3
    assert "12345678901" not in json.dumps(limpo)
    assert precos_banco.sem_dados_pessoais({"erro": "x"}) == {"erro": "x"}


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
    assert r["fonte"] == precos_banco.FONTE and r["atualizadoEm"]
    assert r["resultado"][0]["dataResultado"] == "2025-08-01"           # mais recente primeiro
    assert r["resultado"][0]["codigoItemCatalogo"] == 464619            # número, como na API
    assert sorted(x["precoUnitario"] for x in r["resultado"]) == [26.89, 99.0, 406.62]


def test_recente_respeita_os_dias(conexao):  # noqa: F811
    precos_banco.guardar(conexao, CATMAT, API, URL)
    assert precos_banco.recente(conexao, CATMAT)
    conexao.execute("UPDATE precos_publicos SET visto_em = now() - interval '10 days'")
    assert not precos_banco.recente(conexao, CATMAT)
    assert not precos_banco.recente(conexao, "255181")


def test_guardar_de_novo_renova_o_visto_em_e_mantem_a_chegada(conexao):  # noqa: F811
    precos_banco.guardar(conexao, CATMAT, API, URL)
    conexao.execute("UPDATE precos_publicos SET visto_em = now() - interval '10 days', "
                    "coletado_em = now() - interval '10 days'")
    assert not precos_banco.recente(conexao, CATMAT)
    assert precos_banco.guardar(conexao, CATMAT, API, URL) == 0
    assert precos_banco.recente(conexao, CATMAT)
    chegada = conexao.execute("SELECT bool_and(coletado_em < now() - interval '9 days') FROM precos_publicos").fetchone()[0]
    assert chegada  # a data de chegada não muda


# ---------- rota /api/precos ----------

def _entrar(url):
    st, cab, _ = chamar(url + "/api/auth/primeiro-acesso", {"login": "ana", "nome": "Ana", "senha": "segredo123"})
    assert st == 200
    return cab["Set-Cookie"].split(";")[0]


def test_rota_sem_banco_funciona_como_antes(srv, monkeypatch):  # noqa: F811
    url, mod = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    monkeypatch.setattr(mod, "buscar", lambda caminho, params: json.dumps(API).encode())
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/precos?codigo=464619", cookie=cookie)
    assert st == 200 and json.loads(corpo) == precos_banco.sem_dados_pessoais(API)
    assert "12345678901" not in corpo.decode()

    def fora(caminho, params):
        raise urllib.error.URLError("sem rede")

    monkeypatch.setattr(mod, "buscar", fora)
    st, _, corpo = chamar(url + "/api/precos?codigo=464619", cookie=cookie)
    assert st == 502


def test_rota_guarda_usa_e_cai_para_o_banco(srv, conexao, monkeypatch):  # noqa: F811
    url, mod = srv
    esquema = conexao.execute("SHOW search_path").fetchone()[0].strip('"')
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    monkeypatch.setenv("DATABASE_URL", f"{base}{'&' if '?' in base else '?'}options=-csearch_path%3D{esquema}")
    chamadas = []

    def api(caminho, params):
        chamadas.append(params["codigo"])
        return json.dumps(API).encode()

    monkeypatch.setattr(mod, "buscar", api)
    cookie = _entrar(url)
    # 1. banco vazio: vem da API pública e fica guardado
    st, _, corpo = chamar(url + "/api/precos?codigo=464619", cookie=cookie)
    assert st == 200 and json.loads(corpo) == precos_banco.sem_dados_pessoais(API) and chamadas == ["464619"]
    # 2. guardado há pouco: sai do banco, sem chamar a API
    st, _, corpo = chamar(url + "/api/precos?codigo=464619", cookie=cookie)
    r = json.loads(corpo)
    assert st == 200 and r["origem"] == "banco" and r["totalRegistros"] == 3 and chamadas == ["464619"]
    # 3. antigo e API fora do ar: sai do banco com aviso
    conexao.execute("UPDATE precos_publicos SET visto_em = now() - interval '10 days'")
    conexao.commit()

    def fora(caminho, params):
        raise urllib.error.URLError("sem rede")

    monkeypatch.setattr(mod, "buscar", fora)
    st, _, corpo = chamar(url + "/api/precos?codigo=464619", cookie=cookie)
    r = json.loads(corpo)
    assert st == 200 and r["origem"] == "banco" and r["aviso"] == precos_banco.AVISO_API_FORA
    # 4. código sem nada no banco e API fora: 502 como antes
    st, _, _ = chamar(url + "/api/precos?codigo=255181", cookie=cookie)
    assert st == 502
