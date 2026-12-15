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
