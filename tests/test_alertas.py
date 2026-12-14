"""Alertas de proposta repetida e de propostas diferentes da mesma empresa."""
from datetime import date

import pytest

from cotacao import gmail as g
from cotacao.alertas import chave_email, verificar

from .conftest import prop


def test_sem_conflito():
    assert verificar([prop("a", "A", "99,00", "100,00", "8"), prop("b", "B", "119,00", "100,00", "5")]) == []


def test_repetida_pelo_nome():
    (al,) = verificar([prop("b1", "Fornecedor B", "119,00", "100,00", "5"), prop("b2", "fornecedor b", "119,00", "100,00", "5")])
    assert al.tipo == "repetida" and al.ids == ["b1", "b2"]


def test_conflitante_mostra_diferencas():
    (al,) = verificar([prop("b1", "B", "119,00", "100,00", "5"), prop("b2", "B", "115,00", "100,00", "7")])
    assert al.tipo == "conflitante"
    assert al.diferencas == ["preço unitário: R$ 119,00 / R$ 115,00", "prazo: 5 dias / 7 dias"]


def test_mesmo_cnpj_com_nomes_diferentes():
    ps = [prop("x", "Alfa Ltda", "10,00", "0,00", "5", cnpj="11.222.333/0001-81"),
          prop("y", "ALFA Comércio", "12,00", "0,00", "5", cnpj="11222333000181")]
    assert verificar(ps)[0].tipo == "conflitante"


def test_cnpj_diferente_separa_mesmo_nome():
    ps = [prop("x", "Alfa", "10,00", "0,00", "5", cnpj="11.222.333/0001-81"),
          prop("y", "Alfa", "10,00", "0,00", "5", cnpj="33.000.167/0001-01")]
    assert verificar(ps) == []


def test_mesmo_dominio_de_email_corporativo():
    ps = [prop("x", "Vendas B", "10,00", "0,00", "5"), prop("y", "Orçamento 118", "11,00", "0,00", "5")]
    rem = {"x": "Ana <ana@fornecedorb.com.br>", "y": "Comercial <comercial@fornecedorb.com.br>"}
    assert verificar(ps, rem)[0].tipo == "conflitante"


def test_email_pessoal_nao_junta_empresas_diferentes():
    assert chave_email("Joao <joao@gmail.com>") == "joao@gmail.com"
    assert chave_email("x <vendas@empresa.com.br>") == "empresa.com.br"
    ps = [prop("x", "Loja X", "10,00", "0,00", "5"), prop("y", "Loja Y", "11,00", "0,00", "5")]
    assert verificar(ps, {"x": "a@gmail.com", "y": "b@gmail.com"}) == []


def test_excluida_nao_conta():
    ps = [prop("b1", "B", "119,00", "100,00", "5"), prop("b2", "B", "119,00", "100,00", "5", excluida=True)]
    assert verificar(ps) == []


# ---------- varredura do Gmail por período ----------

def test_consulta_periodo_padrao():
    q = g.consulta_periodo(date(2026, 12, 1), date(2026, 12, 13))
    assert q.startswith("in:inbox after:2026/12/01 before:2026/12/14 ")
    assert "filename:pdf" in q and "orçamento" in q


def test_consulta_periodo_com_termo_e_validacoes():
    assert g.consulta_periodo(date(2026, 12, 1), date(2026, 12, 1), "sensor").endswith('"sensor"')
    with pytest.raises(g.ErroGmail):
        g.consulta_periodo(date(2026, 12, 2), date(2026, 12, 1))
    with pytest.raises(g.ErroGmail):
        g.consulta_periodo(date(2024, 1, 1), date(2026, 1, 1))
    with pytest.raises(g.ErroGmail):
        g.consulta_periodo(date(2026, 12, 1), date(2026, 12, 2), 'x" OR in:sent')
