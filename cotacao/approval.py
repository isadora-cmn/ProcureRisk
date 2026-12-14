"""RN07: alçada pelo custo direto da recomendada. Indicação de papel não é aprovação."""
from __future__ import annotations

LIMITES_ALCADA = [
    (500_000, "Comprador", "até R$ 5.000,00"),
    (2_000_000, "Gerente", "de R$ 5.000,01 a R$ 20.000,00"),
    (None, "Diretoria", "acima de R$ 20.000,00"),
]


def alcada(D_cent: int | None) -> dict | None:
    if D_cent is None:
        return None
    for ate, papel, faixa in LIMITES_ALCADA:
        if ate is None or D_cent <= ate:
            return {"papel": papel, "faixa": faixa}
    return None
