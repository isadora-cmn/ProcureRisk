"""SPEC-001: ponto de equilíbrio de risco entre duas propostas (specs/001-ponto-de-equilibrio)."""
import pytest

from cotacao.equilibrio import ponto_equilibrio


# T01: pré-condições (spec §5)
@pytest.mark.parametrize("ruim", [1000.0, True, None])
def test_rejeita_float_bool_none(ruim):
    with pytest.raises(TypeError):
        ponto_equilibrio("A", ruim, 100_000, "B", 1000, 100_000)
    with pytest.raises(TypeError):
        ponto_equilibrio("A", 1000, ruim, "B", 1000, 100_000)


def test_rejeita_D_negativo_e_p_fora_do_intervalo():
    with pytest.raises(ValueError, match="negativo"):
        ponto_equilibrio("A", -1, 100_000, "B", 1000, 100_000)
    with pytest.raises(ValueError, match="entre 0 e 1"):
        ponto_equilibrio("A", 1000, 1_000_001, "B", 1000, 100_000)
    with pytest.raises(ValueError, match="entre 0 e 1"):
        ponto_equilibrio("A", 1000, 100_000, "B", 1000, -1)


# T02: caso principal (CA-01.x)
from cotacao.pricing import formatar_brl  # noqa: E402
from cotacao.risk import custo_esperado  # noqa: E402

A = ("A", 1_000_000, 300_000)  # D = R$ 10.000,00, p = 0,30
B = ("B", 1_200_000, 50_000)   # D = R$ 12.000,00, p = 0,05


def test_ca01_1_exemplo_do_prd_da_8000():
    r = ponto_equilibrio(*A, *B)
    assert formatar_brl(r.L) == "R$ 8.000,00"
    assert (r.abaixo, r.acima) == ("A", "B")


def test_ca01_2_no_ponto_os_custos_esperados_empatam():
    L = ponto_equilibrio(*A, *B).L
    assert custo_esperado(A[1], A[2], L) == custo_esperado(B[1], B[2], L) == 1_240_000


def test_ca01_3_ordem_nao_importa():
    assert ponto_equilibrio(*B, *A) == ponto_equilibrio(*A, *B)
