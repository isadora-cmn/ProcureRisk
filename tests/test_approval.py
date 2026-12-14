"""CA05, CA06, CA17, CA21 (RN07: alçada pelo custo direto)."""
import pytest

from cotacao.approval import alcada
from cotacao.motor import analisar
from cotacao.pricing import formatar_brl, parse_dinheiro
from tests.conftest import premissa, prop, req


@pytest.mark.parametrize("valor,papel", [
    ("5.000,00", "Comprador"),      # CA05
    ("5.000,01", "Gerente"),        # CA06
    ("20.000,00", "Gerente"),       # CA17
    ("20.000,01", "Diretoria"),     # CA17
])
def test_limites_de_alcada(valor, papel):
    assert alcada(parse_dinheiro(valor))["papel"] == papel


def test_ca21_alcada_pelo_desembolso_nao_pelo_custo_esperado():
    r = analisar(req(1, 10), [prop("a", "A", "4.900,00", "0,00", "5")], {"a": premissa("0,5", "4.200,00")})
    assert formatar_brl(r.recomendacao.E) == "R$ 7.000,00"
    assert r.alcada["papel"] == "Comprador"


def test_sem_recomendacao_sem_alcada():
    r = analisar(req(10, 5), [prop("a", "A", "1,00", "0,00", "9")])
    assert r.alcada is None
