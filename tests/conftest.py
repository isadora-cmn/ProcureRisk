import copy
from pathlib import Path

import pytest

from cotacao.schemas import Premissa, Proposta, Requisicao, Requisito

RAIZ = Path(__file__).resolve().parent.parent
EXEMPLOS = RAIZ / "exemplos"


def prop(id, nome, preco, frete, prazo, **extra):
    """Proposta já conferida e confirmada (igual ao helper de site/testes.html)."""
    base = dict(id=id, fornecedor=nome, preco=preco, frete=frete, prazo=prazo,
                item_confere=True, quantidade_confere=True, confirmada=True, requisitos={})
    base.update(extra)
    return Proposta(**base)


def req(q, maximo, requisitos=None):
    return Requisicao(codigo="REQ-T", item="Item de teste", quantidade=str(q), prazo_maximo=str(maximo),
                      requisitos=[Requisito(**r) for r in (requisitos or [])])


def premissa(p, L, fonte="teste", natureza="Hipótese"):
    return Premissa(p=p, L=L, fonte=fonte, natureza=natureza)


@pytest.fixture
def cenario_ca12():
    return {
        "requisicao": req(100, 10),
        "propostas": [prop("a", "A", "99,00", "100,00", "8"), prop("b", "B", "119,00", "100,00", "5")],
        "riscos": {"a": premissa("0,30", "20.000,00"), "b": premissa("0,05", "20.000,00")},
    }


def clonar(c):
    return copy.deepcopy(c)
