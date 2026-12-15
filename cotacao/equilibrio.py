"""SPEC-001: ponto de equilíbrio de risco entre duas propostas.

L* = (D_B - D_A) / (p_A - p_B): a perda L em que E = D + p × L (RN04) empata.
Dinheiro em centavos inteiros, probabilidade em milionésimos, HALF_UP. Sem float.
"""
from __future__ import annotations

from dataclasses import dataclass

from .pricing import dividir_half_up, formatar_brl
from .risk import ESCALA_P


@dataclass(frozen=True)
class Equilibrio:
    L: int | None
    abaixo: str | None = None
    acima: str | None = None
    vencedor: str | None = None
    motivo: str = ""


def _validar(D, p) -> None:
    for v in (D, p):
        if not isinstance(v, int) or isinstance(v, bool):
            raise TypeError("Use centavos e milionésimos inteiros; valor ausente ou com casas binárias não é aceito.")
    if D < 0:
        raise ValueError("Custo direto não pode ser negativo.")
    if not 0 <= p <= ESCALA_P:
        raise ValueError("Probabilidade deve estar entre 0 e 1.")


def ponto_equilibrio(nome_a: str, D_a: int, p_a: int, nome_b: str, D_b: int, p_b: int) -> Equilibrio:
    _validar(D_a, p_a)
    _validar(D_b, p_b)
    # Normaliza: "barata" é a de menor D (empate: menor p). Garante a simetria.
    (nb, Db, pb), (nc, Dc, pc) = sorted([(nome_a, D_a, p_a), (nome_b, D_b, p_b)], key=lambda x: (x[1], x[2]))
    if pb == pc:
        if Db == Dc:
            return Equilibrio(L=None, motivo="Mesmo custo direto e probabilidades iguais: as duas empatam para qualquer perda.")
        return Equilibrio(L=None, vencedor=nb,
                          motivo=f"Com probabilidades iguais, a perda não muda a diferença: {nb} vence sempre.")
    if Db == Dc:
        return Equilibrio(L=0, acima=nb,
                          motivo=f"Mesmo custo direto: para qualquer perda acima de R$ 0,00 vence {nb}, de menor probabilidade.")
    if pb < pc:
        return Equilibrio(L=None, vencedor=nb,
                          motivo=f"{nb} é mais barata e mais segura: vence para qualquer perda.")
    L = dividir_half_up((Dc - Db) * ESCALA_P, pb - pc)
    return Equilibrio(L=L, abaixo=nb, acima=nc,
                      motivo=f"Até {formatar_brl(L)} de perda vence {nb}; acima disso vence {nc}.")
