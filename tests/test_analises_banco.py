"""Análises da plataforma no banco (cotacao/analises_banco.py, migração 010).

Só dados fictícios. Os testes com banco usam DATABASE_URL_TESTE (fixture de test_banco)."""
import json

import pytest

from cotacao import analises_banco as ab
from cotacao import banco
from tests.test_acesso import chamar, srv  # noqa: F401  (fixtures reaproveitadas)
from tests.test_banco import conexao  # noqa: F401
from tests.test_precos_banco import _entrar


def analise(id_="EX-TESTE1", texto="Preço unitário R$ 1.250,00. Prazo 30 dias."):
    return {"id": id_, "requisicao": {"codigo": "REQ-0001", "item": "", "quantidade": ""},
            "propostas": [{"id": "P-1", "fornecedor": "Empresa Exemplo LTDA", "texto": texto,
                           "cnpj": "11.222.333/0001-81", "evidencias": {"preco": {"inicio": 15, "fim": 27}}}],
            "riscos": {}, "passo": 1}


# ---------- sem banco: sempre rodam ----------

@pytest.mark.parametrize("pessoal", ["123.456.789-09", "CPF: 12345678909", "joao.silva@empresa.com.br",
                                     "(11) 98765-4321", "+55 11 98765-4321", "11 3456-7890"])
def test_mascara_dados_pessoais_com_o_mesmo_tamanho(pessoal):
    texto = f"Contato: {pessoal}. Preço R$ 10,00."
    limpo = ab.mascarar(texto)
    assert len(limpo) == len(texto) and "•" in limpo
    assert limpo.endswith(". Preço R$ 10,00.")
    assert not any(c.isdigit() for c in limpo.split(".")[0].replace("Contato:", ""))  # nada do dado sobra


@pytest.mark.parametrize("valor", ["11.222.333/0001-81", "R$ 43.305,00", "2026-12-16T17:54:00Z", "Prazo: 45 dias",
                                   "Qtd 1.000 un", "REQ-PUB-01"])
def test_nao_mascara_cnpj_precos_datas_e_codigos(valor):
    assert ab.mascarar(valor) == valor


def test_mascara_dentro_de_listas_e_objetos_e_mantem_as_posicoes():
    doc = analise(texto="Preço unitário R$ 1.250,00. Fale com ana@exemplo.com.br.")
    limpo = ab.mascarar(doc)
    texto = limpo["propostas"][0]["texto"]
    assert "ana@" not in texto and texto[15:27] == "R$ 1.250,00."
    assert limpo["propostas"][0]["cnpj"] == "11.222.333/0001-81"


def test_proposta_do_gmail_vai_sem_o_texto_inteiro_e_sem_o_remetente():
    doc = analise()
    doc["propostas"].append(dict(doc["propostas"][0], id="P-2", texto="E-mail com informação comercial",
                                 origemEmail={"id": "18c2f0a1b2", "remetente": "vendas@empresa.com.br", "assunto": "Proposta"}))
    doc["propostas"].append(dict(doc["propostas"][0], id="P-3", origemEmail={"id": "demo-P-3", "assunto": "Proposta (fictícia)"}))
    limpo = ab.sem_email_do_gmail(doc)
    gmail, demo = limpo["propostas"][1], limpo["propostas"][2]
    assert gmail["texto"] is None and gmail["textoSoNoNavegador"] is True
    assert gmail["origemEmail"] == {"id": "18c2f0a1b2", "assunto": "Proposta"} and gmail["evidencias"]
    assert demo["texto"] == doc["propostas"][0]["texto"] and "textoSoNoNavegador" not in demo
    assert limpo["propostas"][0] == doc["propostas"][0] and doc["propostas"][1]["texto"]   # o original não muda


def test_proposta_que_veio_dos_emails_do_banco_fica_com_o_texto():
    doc = analise()
    doc["propostas"][0]["origemEmail"] = {"id": "banco-r01-weg", "assunto": "Proposta pública real"}
    assert ab.sem_email_do_gmail(doc)["propostas"][0]["texto"] == doc["propostas"][0]["texto"]


@pytest.mark.parametrize("modo, doc, erro", [
    ("outro", analise(), "Modo"), ("reais", [], "objeto"), ("reais", {"id": "com espaço"}, "Id"),
    ("reais", {"id": "EX-1", "texto": "x" * (ab.LIMITE_BYTES + 1)}, "grande"),
])
def test_recusa_modo_id_formato_e_tamanho_errados(modo, doc, erro):
    with pytest.raises(ab.AnaliseInvalida, match=erro):
        ab.conferir(modo, doc)


# ---------- com banco ----------

def test_cria_lista_e_le_por_modo(conexao):  # noqa: F811
    gravada = ab.salvar(conexao, "reais", analise("EX-R1"))
    ab.salvar(conexao, "simulados", analise("EX-S1"))
    assert gravada["versao"] == 1 and gravada["atualizadaEm"]
    assert [a["id"] for a in ab.listar(conexao, "reais")] == ["EX-R1"]   # os modos nunca se misturam
    assert [a["id"] for a in ab.listar(conexao, "simulados")] == ["EX-S1"]
    assert ab.obter(conexao, "EX-R1")["documento"]["requisicao"]["codigo"] == "REQ-0001"


def test_rascunho_incompleto_tambem_entra(conexao):  # noqa: F811
    doc = {"id": "EX-RASC", "requisicao": {"codigo": "", "item": "", "quantidade": ""}, "propostas": []}
    assert ab.salvar(conexao, "simulados", doc)["documento"] == doc


def test_grava_sem_dados_pessoais(conexao):  # noqa: F811
    ab.salvar(conexao, "reais", analise("EX-LGPD", texto="Att. vendas, tel. (11) 98765-4321, CPF 123.456.789-09"))
    texto = conexao.execute("SELECT documento::text FROM analises WHERE id = 'EX-LGPD'").fetchone()[0]
    assert "98765" not in texto and "123.456" not in texto


def test_texto_do_gmail_nao_chega_ao_banco(conexao):  # noqa: F811
    doc = analise("EX-GMAIL", texto="Segredo comercial do e-mail")
    doc["propostas"][0]["origemEmail"] = {"id": "18c2f0a1b2", "remetente": "vendas@empresa.com.br"}
    ab.salvar(conexao, "simulados", doc)
    texto = conexao.execute("SELECT documento::text FROM analises WHERE id = 'EX-GMAIL'").fetchone()[0]
    assert "Segredo comercial" not in texto and "vendas@" not in texto


def test_cada_gravacao_sobe_a_versao(conexao):  # noqa: F811
    doc = analise("EX-V")
    ab.salvar(conexao, "reais", doc)
    doc["passo"] = 2
    nova = ab.salvar(conexao, "reais", doc, versao=1)
    assert nova["versao"] == 2 and nova["documento"]["passo"] == 2


def test_versao_velha_da_conflito_e_nao_apaga_a_outra_pessoa(conexao):  # noqa: F811
    doc = analise("EX-C")
    ab.salvar(conexao, "reais", doc)
    ab.salvar(conexao, "reais", dict(doc, passo=3), versao=1)          # a outra pessoa grava primeiro
    with pytest.raises(ab.Conflito) as erro:
        ab.salvar(conexao, "reais", dict(doc, passo=2), versao=1)     # esta tela ainda estava na versão 1
    assert erro.value.atual["versao"] == 2 and erro.value.atual["documento"]["passo"] == 3
    with pytest.raises(ab.Conflito):
        ab.salvar(conexao, "reais", doc)                               # criar de novo também não sobrescreve


def test_analise_nao_troca_de_modo(conexao):  # noqa: F811
    ab.salvar(conexao, "reais", analise("EX-M"))
    with pytest.raises(ab.AnaliseInvalida, match="outro modo"):
        ab.salvar(conexao, "simulados", analise("EX-M"), versao=1)


def test_excluir_so_no_proprio_modo(conexao):  # noqa: F811
    ab.salvar(conexao, "reais", analise("EX-X"))
    assert ab.excluir(conexao, "simulados", "EX-X") is False
    assert ab.excluir(conexao, "reais", "EX-X") is True
    assert ab.excluir(conexao, "reais", "EX-X") is False                 # já estava apagada
    assert ab.listar(conexao, "reais") == [] and ab.apagadas(conexao, "reais") == ["EX-X"]


def test_apagada_fica_sem_conteudo_e_nao_volta(conexao):  # noqa: F811
    ab.salvar(conexao, "reais", analise("EX-AP"))
    ab.excluir(conexao, "reais", "EX-AP")
    marca = ab.obter(conexao, "EX-AP")
    assert marca["apagada"] is True and marca["documento"] == {"id": "EX-AP"}   # o conteúdo saiu
    for versao in (None, 1, marca["versao"]):                                   # ninguém traz de volta
        with pytest.raises(ab.Conflito) as erro:
            ab.salvar(conexao, "reais", analise("EX-AP"), versao=versao)
        assert erro.value.atual["apagada"] is True


def test_excluir_recusa_modo_errado(conexao):  # noqa: F811
    with pytest.raises(ab.AnaliseInvalida):
        ab.excluir(conexao, "outro", "EX-X")


# ---------- rotas /api/analises ----------

def _no_esquema(conexao, monkeypatch):  # noqa: F811
    esquema = conexao.execute("SHOW search_path").fetchone()[0].strip('"')
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    monkeypatch.setenv("DATABASE_URL", f"{base}{'&' if '?' in base else '?'}options=-csearch_path%3D{esquema}")


def test_rotas_exigem_login_e_respondem_503_sem_banco(srv, monkeypatch):  # noqa: F811
    url, _ = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    assert chamar(url + "/api/analises?modo=reais")[0] == 401
    assert chamar(url + "/api/analises", {"modo": "reais", "documento": analise()})[0] == 401
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/analises?modo=reais", cookie=cookie)
    assert st == 503 and json.loads(corpo)["semBanco"] is True
    st, _, corpo = chamar(url + "/api/analises", {"modo": "reais", "documento": analise()}, cookie=cookie)
    assert st == 503 and json.loads(corpo)["semBanco"] is True


def test_rotas_gravam_listam_e_apagam(srv, conexao, monkeypatch):  # noqa: F811
    url, _ = srv
    _no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/analises", {"modo": "reais", "documento": analise("EX-API")}, cookie=cookie)
    assert st == 200 and json.loads(corpo)["analise"]["versao"] == 1
    st, _, corpo = chamar(url + "/api/analises?modo=reais", cookie=cookie)
    assert st == 200 and [a["id"] for a in json.loads(corpo)["analises"]] == ["EX-API"]
    assert json.loads(chamar(url + "/api/analises?modo=simulados", cookie=cookie)[2])["analises"] == []
    st, _, corpo = chamar(url + "/api/analises/excluir", {"modo": "reais", "id": "EX-API"}, cookie=cookie)
    assert st == 200 and json.loads(corpo)["excluida"] is True
    d = json.loads(chamar(url + "/api/analises?modo=reais", cookie=cookie)[2])
    assert d["analises"] == [] and d["apagadas"] == ["EX-API"]


def test_rota_responde_409_com_a_versao_atual(srv, conexao, monkeypatch):  # noqa: F811
    url, _ = srv
    _no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    doc = analise("EX-409")
    chamar(url + "/api/analises", {"modo": "reais", "documento": doc}, cookie=cookie)
    chamar(url + "/api/analises", {"modo": "reais", "documento": dict(doc, passo=3), "versao": 1}, cookie=cookie)
    st, _, corpo = chamar(url + "/api/analises", {"modo": "reais", "documento": dict(doc, passo=2), "versao": 1}, cookie=cookie)
    d = json.loads(corpo)
    assert st == 409 and d["conflito"] is True and d["atual"]["versao"] == 2


@pytest.mark.parametrize("dados", [{"modo": "outro", "documento": {"id": "EX-1"}}, {"modo": "reais", "documento": {"id": "EX-1"}, "versao": "1"}])
def test_rota_recusa_pedido_errado(srv, conexao, monkeypatch, dados):  # noqa: F811
    url, _ = srv
    _no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    assert chamar(url + "/api/analises", dados, cookie=cookie)[0] == 400


def test_rota_aceita_analise_grande_com_textos_de_propostas(srv, conexao, monkeypatch):  # noqa: F811
    url, _ = srv
    _no_esquema(conexao, monkeypatch)
    cookie = _entrar(url)
    doc = analise("EX-GRANDE", texto="Proposta comercial. " * 25_000)   # ~500 KB, como um PDF longo
    assert chamar(url + "/api/analises", {"modo": "simulados", "documento": doc}, cookie=cookie)[0] == 200
