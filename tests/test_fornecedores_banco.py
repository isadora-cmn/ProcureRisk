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
SEM_SITUACAO = "99999999000191"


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


def test_empresa_sem_situacao_nao_conta_como_nao_ativa(conexao):  # noqa: F811
    preparar(conexao)
    coleta.gravar_fornecedor(conexao, empresa(SEM_SITUACAO, "EMPRESA SEM SITUACAO LTDA", None))
    d = fornecedores_banco.listar(conexao)
    assert (d["total"], d["ativos"], d["naoAtivos"], d["semSituacao"]) == (3, 1, 1, 1)
    assert [f["cnpj"] for f in d["fornecedores"]] == [BAIXADA, ATIVA, SEM_SITUACAO]
    assert d["fornecedores"][-1]["ativa"] is None


def test_situacoes_so_dos_cnpjs_conhecidos(conexao):  # noqa: F811
    preparar(conexao)
    assert fornecedores_banco.situacoes(conexao, [ATIVA, BAIXADA, "99999999000191", ""]) == {ATIVA: "ATIVA", BAIXADA: "BAIXADA"}
    assert fornecedores_banco.situacoes(conexao, []) == {}


def test_preco_do_banco_traz_a_situacao_do_vendedor(conexao):  # noqa: F811
    preparar(conexao)
    r = precos_banco.resposta(conexao, CATMAT)
    por_nome = {x["nomeFornecedor"]: x["situacaoFornecedor"] for x in r["resultado"]}
    assert por_nome["EMPRESA BAIXADA LTDA"] == "BAIXADA" and por_nome["EMPRESA EXEMPLO LTDA"] == "ATIVA"
    assert por_nome["Pessoa física (dado pessoal omitido)"] is None


def test_preco_da_api_ganha_a_situacao_quando_o_banco_conhece(conexao):  # noqa: F811
    api = preparar(conexao)
    bd = precos_banco.BancoOpcional()
    bd.conexao = conexao  # usa a conexão da fixture, sem abrir outra
    marcado = bd.marcar_situacao(precos_banco.sem_dados_pessoais(api))
    situacoes = {x["nomeFornecedor"]: x.get("situacaoFornecedor") for x in marcado["resultado"]}
    assert situacoes["EMPRESA BAIXADA LTDA"] == "BAIXADA" and situacoes["EMPRESA EXEMPLO LTDA"] == "ATIVA"
    assert situacoes["Pessoa física (dado pessoal omitido)"] is None


def test_marcar_situacao_sem_banco_nao_muda_nada(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    with precos_banco.BancoOpcional() as bd:
        assert bd.marcar_situacao(API) == API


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
