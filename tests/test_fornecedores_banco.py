"""Fornecedores reais do banco na plataforma (cotacao/fornecedores_banco.py e a rota /api/fornecedores)
e a situação na Receita marcada nos preços públicos.

Só dados fictícios. Os testes com banco usam DATABASE_URL_TESTE (fixture de test_banco)."""
import json

from cotacao import banco, coleta, fornecedores_banco, precos_banco
from tests.test_acesso import chamar, srv  # noqa: F401  (fixtures reaproveitadas)
from tests.test_banco import conexao  # noqa: F401
from tests.test_precos_banco import API, CATMAT, URL, _entrar

ATIVA = "11222333000181"
BAIXADA = "11444777000161"


def empresa(cnpj, nome, situacao):
    return coleta.Fornecedor(cnpj=cnpj, razao_social=nome, nome_fantasia=None, situacao=situacao, data_situacao=None,
                             data_abertura=None, porte="ME", cnae_codigo=None, cnae_descricao="Comércio", municipio="BRASILIA",
                             uf="DF", email_comercial=None, fonte_url=f"https://brasilapi.com.br/api/cnpj/v1/{cnpj}")


def preparar(c):
    api = json.loads(json.dumps(API))
    api["resultado"].append(dict(api["resultado"][0], idItemCompra="I9", precoUnitario=300.0,
                                 niFornecedor=BAIXADA, nomeFornecedor="EMPRESA BAIXADA LTDA"))
    precos_banco.guardar(c, CATMAT, api, URL)
    coleta.gravar_fornecedor(c, empresa(ATIVA, "EMPRESA EXEMPLO LTDA", "ATIVA"))
    coleta.gravar_fornecedor(c, empresa(BAIXADA, "EMPRESA BAIXADA LTDA", "BAIXADA"))
    return api


def test_ativa():
    assert fornecedores_banco.ativa("ATIVA") and fornecedores_banco.ativa(" ativa ")
    assert not fornecedores_banco.ativa("BAIXADA") and not fornecedores_banco.ativa(None)


def test_listar_poe_as_nao_ativas_primeiro_e_conta_as_vendas(conexao):  # noqa: F811
    preparar(conexao)
    d = fornecedores_banco.listar(conexao)
    assert d["total"] == 2 and d["naoAtivos"] == 1 and d["fonte"] == fornecedores_banco.FONTE
    primeira, segunda = d["fornecedores"]
    assert primeira["cnpj"] == BAIXADA and primeira["ativa"] is False and primeira["vendas"] == 1
    assert segunda["cnpj"] == ATIVA and segunda["ativa"] is True and segunda["vendas"] == 2
    assert d["atualizadoEm"]


def test_situacoes_so_dos_cnpjs_conhecidos(conexao):  # noqa: F811
    preparar(conexao)
    assert fornecedores_banco.situacoes(conexao, [ATIVA, BAIXADA, "99999999000191", ""]) == {ATIVA: "ATIVA", BAIXADA: "BAIXADA"}
    assert fornecedores_banco.situacoes(conexao, []) == {}


# ---------- rota /api/fornecedores ----------

def test_rota_exige_login_e_responde_503_sem_banco(srv, monkeypatch):  # noqa: F811
    url, _ = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    assert chamar(url + "/api/fornecedores")[0] == 401
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/fornecedores", cookie=cookie)
    assert st == 503 and json.loads(corpo)["semBanco"] is True


def test_rota_lista_os_fornecedores_do_banco(srv, conexao, monkeypatch):  # noqa: F811
    url, _ = srv
    preparar(conexao)
    conexao.commit()
    esquema = conexao.execute("SHOW search_path").fetchone()[0].strip('"')
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    monkeypatch.setenv("DATABASE_URL", f"{base}{'&' if '?' in base else '?'}options=-csearch_path%3D{esquema}")
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/fornecedores", cookie=cookie)
    d = json.loads(corpo)
    assert st == 200 and d["total"] == 2 and d["naoAtivos"] == 1
    assert [f["situacao"] for f in d["fornecedores"]] == ["BAIXADA", "ATIVA"]
