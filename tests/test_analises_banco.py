"""Análises da plataforma no banco (cotacao/analises_banco.py, migração 010).

Só dados fictícios. Os testes com banco usam DATABASE_URL_TESTE (fixture de test_banco)."""
import pytest

from cotacao import analises_banco as ab
from tests.test_banco import conexao  # noqa: F401  (fixture reaproveitada)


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
    assert ab.obter(conexao, "EX-X") is None
