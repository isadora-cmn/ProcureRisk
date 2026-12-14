"""Alertas de conflito entre propostas (mesma lógica de site/assets/js/app/alertas.js).

Não mudam as regras: avisam o comprador. Duas propostas são da mesma empresa quando
têm o mesmo CNPJ, o mesmo remetente de e-mail (domínio corporativo ou o endereço, em
e-mails pessoais) ou o mesmo nome. CNPJs diferentes separam, mesmo com nomes iguais.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .pricing import formatar_brl, normalizar_nome, parse_dinheiro
from .schemas import Proposta
from .validation import parse_inteiro

DOMINIOS_PESSOAIS = {"gmail.com", "googlemail.com", "hotmail.com", "outlook.com", "live.com", "yahoo.com", "yahoo.com.br",
                     "uol.com.br", "bol.com.br", "terra.com.br", "icloud.com", "proton.me", "protonmail.com", "ig.com.br"}


@dataclass
class Alerta:
    tipo: str  # "repetida" | "conflitante"
    ids: list[str]
    fornecedor: str
    mensagem: str
    diferencas: list[str] = field(default_factory=list)


def chave_email(remetente: str | None) -> str:
    m = re.search(r"([A-Z0-9._%+-]+)@([A-Z0-9.-]+\.[A-Z]{2,})", remetente or "", re.I)
    if not m:
        return ""
    dominio = m.group(2).lower()
    return f"{m.group(1)}@{dominio}".lower() if dominio in DOMINIOS_PESSOAIS else dominio


def _identidade(p: Proposta, remetente: str | None) -> tuple[str, str, str]:
    cnpj = re.sub(r"\D", "", p.cnpj or "")
    return (cnpj if len(cnpj) == 14 else "", chave_email(remetente), normalizar_nome(p.fornecedor or ""))


def _mesma(a: tuple[str, str, str], b: tuple[str, str, str]) -> bool:
    if a[0] and b[0]:
        return a[0] == b[0]
    return bool((a[1] and a[1] == b[1]) or (a[2] and a[2] == b[2]))


_CAMPOS = (
    ("preco", "preço unitário", parse_dinheiro, lambda v: "—" if v is None else formatar_brl(v)),
    ("frete", "frete", parse_dinheiro, lambda v: "—" if v is None else formatar_brl(v)),
    ("prazo", "prazo", parse_inteiro, lambda v: "—" if v is None else f"{v} dias"),
)


def verificar(propostas: list[Proposta], remetentes: dict[str, str] | None = None) -> list[Alerta]:
    remetentes = remetentes or {}
    ativas = [p for p in propostas if not p.excluida]
    ids = [_identidade(p, remetentes.get(p.id)) for p in ativas]
    pai = list(range(len(ativas)))

    def raiz(i: int) -> int:
        while pai[i] != i:
            pai[i] = pai[pai[i]]
            i = pai[i]
        return i

    for i in range(len(ativas)):
        for j in range(i + 1, len(ativas)):
            if _mesma(ids[i], ids[j]):
                pai[raiz(j)] = raiz(i)
    grupos: dict[int, list[Proposta]] = {}
    for i, p in enumerate(ativas):
        grupos.setdefault(raiz(i), []).append(p)

    alertas = []
    for ps in grupos.values():
        if len(ps) < 2:
            continue
        difs = []
        for k, rotulo, ler, fmt in _CAMPOS:
            vals = [ler(getattr(p, k)) for p in ps]
            if len(set(vals)) > 1:
                difs.append(f"{rotulo}: " + " / ".join(fmt(v) for v in vals))
        nome, origens = ps[0].fornecedor, ", ".join(p.arquivo or p.id for p in ps)
        if difs:
            msg = (f"{nome} enviou {len(ps)} propostas com valores diferentes ({'; '.join(difs)}). "
                   f"Origem: {origens}. Confirme com o fornecedor qual vale e exclua as outras.")
            alertas.append(Alerta("conflitante", [p.id for p in ps], nome, msg, difs))
        else:
            msg = f"{nome} aparece {len(ps)} vezes com os mesmos valores ({origens}). Exclua as cópias para não contar a mesma oferta duas vezes."
            alertas.append(Alerta("repetida", [p.id for p in ps], nome, msg))
    return alertas
