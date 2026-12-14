"""RN04: premissas de risco e custo esperado E = D + p × L."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .pricing import dividir_half_up, parse_dinheiro
from .schemas import Premissa

ESCALA_P = 1_000_000  # probabilidade em milionésimos


def parse_probabilidade(texto: Any) -> int | None:
    """'0,30' | '0.3' | '30%' -> milionésimos, ou None."""
    if texto is None or isinstance(texto, bool):
        return None
    t = re.sub(r"\s+", "", str(texto)).replace(",", ".", 1)
    pct = t.endswith("%")
    if pct:
        t = t[:-1]
    if not re.fullmatch(r"\d+(\.\d{1,6})?", t):
        return None
    inteiro, _, frac = t.partition(".")
    v = int(inteiro) * ESCALA_P + int((frac + "000000")[:6])
    return dividir_half_up(v, 100) if pct else v


@dataclass
class RiscoAvaliado:
    ok: bool
    erros: list[str] = field(default_factory=list)
    p: int | None = None
    L: int | None = None
    natureza: str = "Hipótese"
    fonte: str = ""


def avaliar_risco(r: Premissa | None) -> RiscoAvaliado:
    if r is None:
        return RiscoAvaliado(ok=False, erros=["Premissas não informadas."])
    erros = []
    p = parse_probabilidade(r.p)
    L = parse_dinheiro(r.L)
    if p is None or p > ESCALA_P:
        erros.append("p deve estar entre 0 e 1.")
    if L is None:
        erros.append("L deve ser um valor em reais de 0 ou mais.")
    fonte = str(r.fonte or "").strip()
    if not fonte:
        erros.append("Informe a fonte da premissa.")
    return RiscoAvaliado(ok=not erros, erros=erros, p=p, L=L, natureza=r.natureza or "Hipótese", fonte=fonte)


def custo_esperado(D: int, p_micro: int, L_cent: int) -> int:
    return D + dividir_half_up(p_micro * L_cent, ESCALA_P)


def formatar_prob(micro: int | None) -> str:
    if micro is None:
        return "—"
    s = f"{micro / ESCALA_P:.4f}".rstrip("0").rstrip(".")
    return s.replace(".", ",")
