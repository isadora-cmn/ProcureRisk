"""Análise completa (RN01–RN08). Mesma entrada confirmada => mesmo resultado (RNF01)."""
from __future__ import annotations

from dataclasses import dataclass, field, replace

from . import VERSAO_REGRAS
from .approval import alcada
from .pricing import chave_base, chave_economica
from .risk import avaliar_risco, custo_esperado
from .schemas import Premissa, Proposta, Requisicao
from .validation import Avaliada, avaliar_proposta


@dataclass
class Resultado:
    versao_regras: str
    propostas: list[Avaliada]
    validas: list[Avaliada]
    eliminadas: list[Avaliada]
    pendentes: list[Avaliada]
    excluidas: list[Avaliada]
    ranking_base: list[Avaliada]
    ranking_economico: list[Avaliada] | None
    risco_incompleto: list[dict] = field(default_factory=list)
    recomendacao: Avaliada | None = None
    criterio: str | None = None  # "economico" | "base"
    difere_do_base: bool = False
    diferenca_esperada: int | None = None
    provisoria: bool = False
    hipotetico: bool = False
    alcada: dict | None = None

    @property
    def sem_recomendacao(self) -> bool:
        return self.recomendacao is None


def analisar(requisicao: Requisicao, propostas: list[Proposta], riscos: dict[str, Premissa] | None = None) -> Resultado:
    props = [avaliar_proposta(p, requisicao) for p in propostas]
    validas = [p for p in props if p.situacao == "valida"]
    eliminadas = [p for p in props if p.situacao == "eliminada"]
    pendentes = [p for p in props if p.situacao == "pendente"]
    excluidas = [p for p in props if p.situacao == "excluida"]

    ranking_base = sorted(validas, key=chave_base)

    # RN05: ranking econômico só com premissas completas para todas as válidas
    riscos = riscos or {}
    faltando = []
    economico = None
    if ranking_base:
        com_risco = []
        for p in ranking_base:
            rv = avaliar_risco(riscos.get(p.id))
            if not rv.ok:
                faltando.append({"id": p.id, "fornecedor": p.fornecedor, "erros": rv.erros})
            com_risco.append(replace(p, risco=rv, E=custo_esperado(p.D, rv.p, rv.L) if rv.ok else None))
        if not faltando:
            economico = sorted(com_risco, key=chave_economica)

    rec, criterio = None, None
    if economico:
        rec, criterio = economico[0], "economico"
    elif ranking_base:
        rec, criterio = ranking_base[0], "base"

    diferenca = economico[1].E - economico[0].E if economico and len(economico) > 1 else None
    hipotetico = bool(economico and any(p.risco.natureza != "Histórico" for p in economico))

    return Resultado(
        versao_regras=VERSAO_REGRAS,
        propostas=props,
        validas=validas, eliminadas=eliminadas, pendentes=pendentes, excluidas=excluidas,
        ranking_base=ranking_base,
        ranking_economico=economico,
        risco_incompleto=faltando,
        recomendacao=rec,
        criterio=criterio,
        difere_do_base=bool(rec and ranking_base and rec.id != ranking_base[0].id),
        diferenca_esperada=diferenca,
        provisoria=rec is not None and len(pendentes) > 0,
        hipotetico=hipotetico,
        alcada=alcada(rec.D) if rec else None,
    )
