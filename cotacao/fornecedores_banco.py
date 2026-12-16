"""Fornecedores reais do banco para a plataforma.

A rota GET /api/fornecedores do servidor (site/servidor.py) lista as empresas que o robô de
coleta consultou na BrasilAPI (dados públicos da Receita Federal), com quantas vezes cada uma
vendeu ao governo. As que não estão ATIVAS na Receita vêm primeiro, porque são um sinal de risco.
Empresa sem situação (NULL) é "não informado" (D04): não conta como não ativa e fica por último.

Só dados de empresa: sócios, telefones e e-mails pessoais nunca entram no banco (LGPD).
O banco é opcional (D09): sem banco, a rota responde 503 e a tela segue sem esta lista.
Os dados são referência, nunca regra (D08): não mudam o ranking.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

FONTE = "Banco de dados local: empresas consultadas pelo robô de coleta na BrasilAPI (dados públicos da Receita Federal)"

_SQL = """
SELECT f.cnpj, f.razao_social, f.nome_fantasia, f.situacao, f.data_situacao, f.porte,
       f.cnae_descricao, f.municipio, f.uf, f.consultado_em,
       count(p.id) AS vendas, count(DISTINCT p.catmat) AS itens, max(p.data_resultado) AS ultima_venda
FROM fornecedores f
LEFT JOIN precos_publicos p ON p.fornecedor_cnpj = f.cnpj
GROUP BY f.cnpj
ORDER BY CASE WHEN f.situacao IS NULL THEN 2 WHEN upper(trim(f.situacao)) = 'ATIVA' THEN 1 ELSE 0 END,
         count(p.id) DESC, f.razao_social
"""


def ativa(situacao: Any) -> bool | None:
    """True ou False conforme a situação na Receita; None quando ela não foi informada (D04)."""
    return None if situacao is None else str(situacao).strip().upper() == "ATIVA"


def _iso(valor: Any) -> str | None:
    return valor.isoformat() if isinstance(valor, (date, datetime)) else None


def listar(conexao) -> dict:
    """Todas as empresas do banco, com as vendas ao governo, para a tela Fornecedores."""
    linhas = conexao.execute(_SQL).fetchall()
    fornecedores = [{
        "cnpj": l[0], "razaoSocial": l[1], "nomeFantasia": l[2], "situacao": l[3],
        "dataSituacao": _iso(l[4]), "porte": l[5], "atividade": l[6], "municipio": l[7], "uf": l[8],
        "consultadoEm": _iso(l[9]), "vendas": l[10], "itens": l[11], "ultimaVenda": _iso(l[12]),
        "ativa": ativa(l[3]),
    } for l in linhas]
    datas = [l[9] for l in linhas if l[9]]
    return {
        "fornecedores": fornecedores,
        "total": len(fornecedores),
        "ativos": sum(1 for f in fornecedores if f["ativa"] is True),
        "naoAtivos": sum(1 for f in fornecedores if f["ativa"] is False),
        "semSituacao": sum(1 for f in fornecedores if f["ativa"] is None),
        "fonte": FONTE,
        "atualizadoEm": max(datas).isoformat() if datas else None,
    }


def situacoes(conexao, cnpjs: list[str]) -> dict[str, str]:
    """A situação na Receita de cada CNPJ que o banco conhece, para marcar o vendedor nos preços."""
    cnpjs = sorted({c for c in cnpjs if c})
    if not cnpjs:
        return {}
    linhas = conexao.execute("SELECT cnpj, situacao FROM fornecedores WHERE cnpj = ANY(%s) AND situacao IS NOT NULL",
                             (cnpjs,)).fetchall()
    return {cnpj: situacao for cnpj, situacao in linhas}
