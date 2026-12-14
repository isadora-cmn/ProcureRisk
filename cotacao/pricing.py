"""RN01 e RN03: dinheiro em centavos inteiros, custo direto e ordenação.

Port fiel de regras.js: mesmos formatos aceitos, mesmo arredondamento HALF_UP.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

_COM_VIRGULA = re.compile(r"^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$")
_SEM_VIRGULA = re.compile(r"^\d+(\.\d{1,2})?$")


def parse_dinheiro(texto: Any) -> int | None:
    """'1.234,56' | '99,00' | '99.5' | 'R$ 10' -> centavos, ou None se inválido/ausente."""
    if texto is None or isinstance(texto, bool):
        return None
    t = re.sub(r"\s+", "", re.sub(r"R\$", "", str(texto), flags=re.I))
    if t == "":
        return None
    if "," in t:
        if not _COM_VIRGULA.match(t):
            return None
        t = t.replace(".", "").replace(",", ".")
    elif not _SEM_VIRGULA.match(t):
        return None
    reais, _, cent = t.partition(".")
    return int(reais) * 100 + (int((cent + "0")[:2]) if cent else 0)


def dividir_half_up(num: int, den: int) -> int:
    """num >= 0, den > 0."""
    return (2 * num + den) // (2 * den)


def formatar_brl(centavos: int | None) -> str:
    if centavos is None:
        return "—"
    neg = centavos < 0
    c = -centavos if neg else centavos
    reais = f"{c // 100:,}".replace(",", ".")
    return f"{'-' if neg else ''}R$ {reais},{c % 100:02d}"


def normalizar_nome(s: Any) -> str:
    sem_acento = "".join(ch for ch in unicodedata.normalize("NFD", str(s or "")) if not unicodedata.combining(ch))
    return sem_acento.lower().strip()


def custo_direto(preco: int | None, quantidade: int | None, frete: int | None) -> int | None:
    """RN01: D = P × Q + F (centavos exatos)."""
    if preco is None or quantidade is None or frete is None:
        return None
    return preco * quantidade + frete


def chave_base(p) -> tuple:
    """RN03: menor D, menor prazo, nome normalizado, identificador."""
    return (p.D, p.prazo, normalizar_nome(p.fornecedor), str(p.id))


def chave_economica(p) -> tuple:
    """RN05: menor E, depois o mesmo desempate do ranking-base."""
    return (p.E,) + chave_base(p)
