"""CA03, CA08, CA16, CA20 (RN02, RN06)."""
import pytest

from cotacao.motor import analisar
from cotacao.validation import validar_requisicao
from tests.conftest import prop, req


def test_ca03_prazo_acima_do_maximo_elimina_com_motivo():
    r = analisar(req(100, 10), [prop("c", "C", "80,00", "0,00", "15")])
    assert len(r.eliminadas) == 1
    assert "acima do máximo" in r.eliminadas[0].motivos[0]


@pytest.mark.parametrize("q", [0, -3, "2.5", "", None])
def test_ca08_quantidade_invalida_gera_erro_claro(q):
    v = validar_requisicao(req(q, 5))
    assert not v.ok
    assert isinstance(v.erros["quantidade"], str)


def test_ca16_requisito_incompativel_elimina_e_desconhecido_deixa_pendente():
    rq = [{"id": "t", "nome": "Tensão 24 V"}]
    r = analisar(req(10, 10, rq), [
        prop("a", "A", "1,00", "0,00", "5", requisitos={"t": "incompativel"}),
        prop("b", "B", "1,00", "0,00", "5", requisitos={}),
    ])
    assert r.eliminadas[0].fornecedor == "A"
    assert r.pendentes[0].fornecedor == "B"


def test_ca20_uma_valida_e_outra_pendente_resultado_provisorio():
    r = analisar(req(100, 10), [prop("a", "A", "99,00", "100,00", "8"), prop("p", "P", "90,00", None, "8")])
    assert r.provisoria
    assert r.recomendacao.fornecedor == "A"


def test_exclusao_explicita_resolve_a_pendencia():
    r = analisar(req(100, 10), [
        prop("a", "A", "99,00", "100,00", "8"),
        prop("p", "P", "90,00", None, "8", excluida=True, motivo_exclusao="Excluída pelo comprador: sem frete."),
    ])
    assert not r.provisoria
    assert r.excluidas[0].motivos == ["Excluída pelo comprador: sem frete."]


def test_proposta_nao_confirmada_fica_pendente():
    r = analisar(req(10, 10), [prop("a", "A", "1,00", "0,00", "5", confirmada=False)])
    assert r.pendentes and r.sem_recomendacao
