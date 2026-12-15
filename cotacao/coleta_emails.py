"""Robô de coleta, parte dos e-mails: carrega no banco as requisições e os e-mails de propostas do projeto.

Só entram dados que o projeto já usa e que podem ser guardados (constituição, item VI; PRD, RNF04):
- e-mails fictícios, criados para teste (exemplos/prd, pendencia, pdf, corpus, estudo-de-caso, ofertas);
- propostas públicas reais, publicadas por órgãos públicos, com a fonte e os dados pessoais
  mascarados (exemplos/publicas, docs/publicas.md).
E-mails reais do Gmail não passam por aqui: eles trazem informação comercial sigilosa.

Uso: python -m cotacao.coleta emails
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
EXEMPLOS = RAIZ / "exemplos"


# ---------- requisições ----------

@dataclass
class RequisicaoExemplo:
    codigo: str
    item: str
    quantidade: int
    prazo_maximo_dias: int
    catmat: str | None
    requisitos: list[tuple[str, str]]
    arquivo_origem: str


def ler_requisicoes(pasta: Path = EXEMPLOS) -> list[RequisicaoExemplo]:
    """Requisições dos arquivos requisicao.json. A mesma requisição em duas pastas entra uma vez só."""
    vistas: dict[str, RequisicaoExemplo] = {}
    for arquivo in sorted(pasta.rglob("requisicao.json")):
        dados = json.loads(arquivo.read_text(encoding="utf-8"))
        codigo = str(dados.get("id") or "").strip()
        if not codigo or codigo in vistas:
            continue
        vistas[codigo] = RequisicaoExemplo(
            codigo=codigo,
            item=str(dados["item"]).strip(),
            quantidade=int(dados["quantidade"]),
            prazo_maximo_dias=int(dados["prazo_maximo_dias"]),
            catmat=str(dados.get("catmat") or "").strip() or None,
            requisitos=[(str(r["id"]), str(r["nome"])) for r in dados.get("requisitos") or []],
            arquivo_origem=arquivo.relative_to(pasta.parent).as_posix(),
        )
    return list(vistas.values())


def gravar_requisicoes(conexao, requisicoes: list[RequisicaoExemplo]) -> int:
    """Grava as requisições e os requisitos; uma requisição que já existe não é alterada."""
    novas = 0
    with conexao.transaction():
        for r in requisicoes:
            linha = conexao.execute(
                "INSERT INTO requisicoes (codigo, item, quantidade, prazo_maximo_dias, catmat) "
                "VALUES (%s, %s, %s, %s, %s) ON CONFLICT (codigo) DO NOTHING RETURNING id",
                (r.codigo, r.item, r.quantidade, r.prazo_maximo_dias, r.catmat)).fetchone()
            if linha is None:
                continue
            novas += 1
            for codigo, nome in r.requisitos:
                conexao.execute("INSERT INTO requisitos (requisicao_id, codigo, nome) VALUES (%s, %s, %s)",
                                (linha[0], codigo, nome))
    return novas
