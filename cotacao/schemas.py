"""Contratos de dados (Tech Design §4) e leitura dos arquivos JSON de entrada.

Valores monetários e probabilidades ficam como texto até a validação, igual à
plataforma web: um campo desconhecido é None, nunca zero (RN02 / D04).
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

LIMITE_JSON_BYTES = 1024 * 1024


class ErroEntrada(Exception):
    """Erro de entrada mostrado ao usuário sem traceback (CA08 / CA09)."""


@dataclass
class Requisito:
    id: str
    nome: str


@dataclass
class Requisicao:
    codigo: str
    item: str
    quantidade: Any
    prazo_maximo: Any
    requisitos: list[Requisito] = field(default_factory=list)
    catmat: str = ""


@dataclass
class Proposta:
    id: str
    fornecedor: str
    arquivo: str = ""
    texto: str = ""
    preco: str | None = None
    frete: str | None = None
    prazo: str | None = None
    quantidade: str | None = None
    cnpj: str | None = None
    pagamento: str | None = None
    evidencias: dict[str, str | None] = field(default_factory=dict)
    origem: dict[str, str] = field(default_factory=dict)  # campo -> "extrator" | "manual"
    posicoes: dict[str, list[int]] = field(default_factory=dict)  # campo -> [início, fim] no e-mail
    avisos: list[str] = field(default_factory=list)
    erro: str | None = None
    item_confere: bool | None = None
    quantidade_confere: bool | None = None
    requisitos: dict[str, str] = field(default_factory=dict)  # id -> "ok" | "incompativel"
    confirmada: bool = False
    excluida: bool = False
    motivo_exclusao: str = ""


@dataclass
class Premissa:
    p: Any = None
    L: Any = None
    fonte: str = ""
    natureza: str = "Hipótese"  # "Hipótese" | "Histórico"


def ler_json(caminho: Path, rotulo: str) -> Any:
    if not caminho.exists():
        raise ErroEntrada(f"{rotulo} não encontrado: {caminho}")
    if not caminho.is_file() or caminho.is_symlink():
        raise ErroEntrada(f"{rotulo} precisa ser um arquivo comum: {caminho}")
    if caminho.stat().st_size > LIMITE_JSON_BYTES:
        raise ErroEntrada(f"{rotulo} passa do limite de 1 MB: {caminho}")
    try:
        texto = caminho.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError as e:
        raise ErroEntrada(f"{rotulo} não está em UTF-8: {caminho}") from e
    if not texto.strip():
        raise ErroEntrada(f"{rotulo} está vazio: {caminho}")
    try:
        return json.loads(texto, parse_float=str, parse_constant=_rejeitar_constante)
    except json.JSONDecodeError as e:
        raise ErroEntrada(f"{rotulo} não é um JSON válido (linha {e.lineno}, coluna {e.colno}): {caminho}") from e


def _rejeitar_constante(nome: str) -> Any:
    raise ErroEntrada(f"Valor {nome} não é aceito: use números finitos.")


def _texto(v: Any) -> Any:
    """Números do JSON viram texto ("100", "0.30") para passar pelos mesmos parsers da web."""
    if isinstance(v, bool):
        return v  # rejeitado depois pelos parsers
    if isinstance(v, (int, float)):
        return str(v)
    return v


def requisicao_de_dict(d: Any) -> Requisicao:
    if not isinstance(d, dict):
        raise ErroEntrada("A requisição deve ser um objeto JSON.")
    requisitos = []
    for i, r in enumerate(d.get("requisitos") or [], start=1):
        if isinstance(r, str):
            requisitos.append(Requisito(id=f"r{i}", nome=r))
        elif isinstance(r, dict) and str(r.get("nome", "")).strip():
            requisitos.append(Requisito(id=str(r.get("id") or f"r{i}"), nome=str(r["nome"])))
        else:
            raise ErroEntrada(f"Requisito {i} inválido: use um texto ou {{\"id\", \"nome\"}}.")
    return Requisicao(
        codigo=str(d.get("id") or d.get("codigo") or "REQ"),
        item=str(d.get("item") or ""),
        quantidade=_texto(d.get("quantidade")),
        prazo_maximo=_texto(d.get("prazo_maximo_dias", d.get("prazoMaximo"))),
        requisitos=requisitos,
        catmat=str(d.get("catmat") or ""),
    )


def premissas_de_dict(d: Any) -> dict[str, Premissa]:
    """riscos.json: chave = id da proposta (nome do arquivo sem .txt) ou nome do fornecedor."""
    if not isinstance(d, dict):
        raise ErroEntrada("O arquivo de riscos deve ser um objeto JSON: {\"A\": {\"p\": ..., \"L\": ..., \"fonte\": ...}}.")
    saida = {}
    for chave, r in d.items():
        if str(chave).startswith("$"):  # metadados, ex.: "$schema"
            continue
        if not isinstance(r, dict):
            raise ErroEntrada(f"Premissa de \"{chave}\" deve ser um objeto com p, L e fonte.")
        natureza = str(r.get("natureza") or "Hipótese")
        if natureza.lower() in ("historico", "histórico"):
            natureza = "Histórico"
        elif natureza.lower() in ("hipotese", "hipótese"):
            natureza = "Hipótese"
        else:
            raise ErroEntrada(f"Natureza de \"{chave}\" deve ser Hipótese ou Histórico.")
        saida[str(chave)] = Premissa(p=_texto(r.get("p")), L=_texto(r.get("L")), fonte=str(r.get("fonte") or ""), natureza=natureza)
    return saida
