"""CA12, CA13, CA14, CA15, CA19 e RNF01."""
import pytest

from cotacao.motor import analisar
from cotacao.pricing import formatar_brl
from cotacao.risk import avaliar_risco, parse_probabilidade
from tests.conftest import clonar, premissa


def rodar(c):
    return analisar(c["requisicao"], c["propostas"], c["riscos"])


def test_ca12_custo_esperado_muda_a_recomendacao(cenario_ca12):
    r = rodar(cenario_ca12)
    E = {p.fornecedor: formatar_brl(p.E) for p in r.ranking_economico}
    assert E == {"A": "R$ 16.000,00", "B": "R$ 13.000,00"}
    assert r.recomendacao.fornecedor == "B"
    assert formatar_brl(r.diferenca_esperada) == "R$ 3.000,00"
    assert r.alcada["papel"] == "Gerente"
    assert r.difere_do_base and r.hipotetico


def test_ca13_sensibilidade_L_zero(cenario_ca12):
    c = clonar(cenario_ca12)
    c["riscos"]["a"].L = "0"
    c["riscos"]["b"].L = "0"
    r = rodar(c)
    assert r.recomendacao.fornecedor == "A"
    assert formatar_brl(r.recomendacao.E) == "R$ 10.000,00"


def test_ca14_premissas_fora_do_intervalo_sao_rejeitadas():
    assert not avaliar_risco(premissa("1,5", "10")).ok
    assert not avaliar_risco(premissa("0,2", "-10")).ok
    assert not avaliar_risco(premissa("0,2", "10", fonte="  ")).ok
    assert avaliar_risco(premissa("0,2", "10")).ok


def test_ca15_sem_premissa_ranking_economico_indisponivel(cenario_ca12):
    c = clonar(cenario_ca12)
    del c["riscos"]["b"]
    r = rodar(c)
    assert len(r.ranking_base) == 2
    assert r.ranking_economico is None
    assert r.criterio == "base"
    assert r.risco_incompleto[0]["fornecedor"] == "B"


def test_ca19_resultado_registra_entradas_ranking_alcada_e_versao(cenario_ca12):
    r = rodar(cenario_ca12)
    assert r.versao_regras == "2.0"
    assert len(r.propostas) == 2 and len(r.ranking_base) == 2
    assert r.ranking_economico and r.alcada


def test_rnf01_determinismo(cenario_ca12):
    a, b = rodar(cenario_ca12), rodar(clonar(cenario_ca12))
    assert [(p.id, p.E) for p in a.ranking_economico] == [(p.id, p.E) for p in b.ranking_economico]


def test_historico_nao_e_rotulado_hipotetico(cenario_ca12):
    c = clonar(cenario_ca12)
    for prem in c["riscos"].values():
        prem.natureza = "Histórico"
    assert not rodar(c).hipotetico


@pytest.mark.parametrize("texto,micro", [("0,30", 300000), ("0.3", 300000), ("30%", 300000), ("1", 1000000), ("0", 0)])
def test_formatos_de_probabilidade(texto, micro):
    assert parse_probabilidade(texto) == micro
