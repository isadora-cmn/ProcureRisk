"""Validação da requisição e RN02: situação de cada proposta."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .pricing import custo_direto, parse_dinheiro
from .schemas import Proposta, Requisicao


def parse_inteiro(texto: Any) -> int | None:
    if texto is None or isinstance(texto, bool):
        return None
    t = str(texto).strip()
    return int(t) if re.fullmatch(r"\d+", t) else None


@dataclass
class ValidacaoRequisicao:
    ok: bool
    erros: dict[str, str]
    quantidade: int | None
    prazo_maximo: int | None


def validar_requisicao(r: Requisicao) -> ValidacaoRequisicao:
    erros = {}
    if not str(r.item or "").strip():
        erros["item"] = "Informe o item solicitado."
    q = parse_inteiro(r.quantidade)
    if q is None or q <= 0:
        erros["quantidade"] = "Quantidade deve ser um número inteiro maior que zero."
    p = parse_inteiro(r.prazo_maximo)
    if p is None:
        erros["prazo_maximo"] = "Prazo máximo deve ser um número inteiro de 0 ou mais dias."
    return ValidacaoRequisicao(ok=not erros, erros=erros, quantidade=q, prazo_maximo=p)


@dataclass
class Avaliada:
    id: str
    fornecedor: str
    situacao: str  # valida | pendente | eliminada | excluida
    motivos: list[str]
    preco: int | None
    frete: int | None
    prazo: int | None
    D: int | None
    E: int | None = None
    risco: Any = None
    extras: dict = field(default_factory=dict)


def avaliar_proposta(prop: Proposta, req: Requisicao) -> Avaliada:
    q = parse_inteiro(req.quantidade)
    maximo = parse_inteiro(req.prazo_maximo)
    preco = parse_dinheiro(prop.preco)
    frete = parse_dinheiro(prop.frete)
    prazo = parse_inteiro(prop.prazo)
    D = custo_direto(preco, q, frete)
    base = dict(id=prop.id, fornecedor=prop.fornecedor or "Sem nome", preco=preco, frete=frete, prazo=prazo, D=D)

    if prop.excluida:
        return Avaliada(situacao="excluida", motivos=[prop.motivo_exclusao or "Excluída explicitamente pelo comprador."], **base)

    motivos = []
    if prazo is not None and maximo is not None and prazo > maximo:
        motivos.append(f"Prazo de {prazo} dias acima do máximo de {maximo}.")
    if prop.item_confere is False:
        motivos.append("Item não corresponde ao solicitado.")
    if prop.quantidade_confere is False:
        motivos.append("Quantidade não corresponde à solicitada.")
    for rq in req.requisitos:
        if prop.requisitos.get(rq.id) == "incompativel":
            motivos.append(f'Incompatível com o requisito "{rq.nome}".')
    if motivos:
        return Avaliada(situacao="eliminada", motivos=motivos, **base)

    if preco is None or preco <= 0:
        motivos.append("Preço unitário ausente ou inválido.")
    if frete is None:
        motivos.append("Frete não informado (ausência não significa zero).")
    if prazo is None:
        motivos.append("Prazo de entrega não informado.")
    if prop.item_confere is not True:
        motivos.append("Confirme se o item corresponde ao solicitado.")
    if prop.quantidade_confere is not True:
        motivos.append("Confirme se a quantidade corresponde à solicitada.")
    for rq in req.requisitos:
        if prop.requisitos.get(rq.id) != "ok":
            motivos.append(f'Confirme o requisito "{rq.nome}".')
    if not prop.confirmada:
        motivos.append("Dados ainda não confirmados pelo comprador.")
    if motivos:
        return Avaliada(situacao="pendente", motivos=motivos, **base)

    return Avaliada(situacao="valida", motivos=[], **base)
