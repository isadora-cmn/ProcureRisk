"""CA01, CA02, CA04, CA07 e detalhes de RN01 (centavos, HALF_UP, formatos)."""
import pytest

from cotacao.motor import analisar
from cotacao.pricing import custo_direto, formatar_brl, parse_dinheiro
from tests.conftest import prop, req


def test_ca01_custo_direto():
    assert formatar_brl(custo_direto(parse_dinheiro("10,00"), 100, parse_dinheiro("50,00"))) == "R$ 1.050,00"


def test_ca02_menor_total_lidera_mesmo_com_preco_maior():
    r = analisar(req(100, 10), [prop("x", "X", "9,00", "500,00", "5"), prop("y", "Y", "10,00", "0,00", "5")])
    assert r.ranking_base[0].fornecedor == "Y"


def test_ca04_desempate_prazo_nome_id():
    r1 = analisar(req(10, 30), [prop("1", "Beta", "10,00", "0,00", "9"), prop("2", "Alfa", "10,00", "0,00", "7")])
    r2 = analisar(req(10, 30), [prop("2", "Beta", "10,00", "0,00", "7"), prop("1", "Álfa", "10,00", "0,00", "7")])
    r3 = analisar(req(10, 30), [prop("z", "Mesmo", "10,00", "0,00", "7"), prop("k", "Mesmo", "10,00", "0,00", "7")])
    assert r1.recomendacao.fornecedor == "Alfa"
    assert r2.recomendacao.fornecedor == "Álfa"
    assert r3.recomendacao.id == "k"


def test_ca07_todas_fora_do_prazo():
    r = analisar(req(10, 5), [prop("a", "A", "1,00", "0,00", "6"), prop("b", "B", "1,00", "0,00", "9")])
    assert r.sem_recomendacao
    assert all(p.motivos for p in r.eliminadas)


@pytest.mark.parametrize("texto,centavos", [
    ("1.234,56", 123456), ("99,00", 9900), ("99.5", 9950), ("R$ 10", 1000), ("0,00", 0), ("20000.00", 2000000),
])
def test_formatos_de_dinheiro_aceitos(texto, centavos):
    assert parse_dinheiro(texto) == centavos


@pytest.mark.parametrize("texto", [None, "", "-10", "1,234", "abc", "1.2345", "NaN", "inf", True])
def test_formatos_de_dinheiro_rejeitados(texto):
    assert parse_dinheiro(texto) is None


def test_frete_zero_explicito_e_valido_mas_ausente_e_pendente():
    r = analisar(req(10, 10), [prop("a", "A", "1,00", "0,00", "5"), prop("b", "B", "1,00", None, "5")])
    assert [p.fornecedor for p in r.validas] == ["A"]
    assert [p.fornecedor for p in r.pendentes] == ["B"]
