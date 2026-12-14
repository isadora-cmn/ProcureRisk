"""P4 · Servidor MCP do ProcureRisk (stdio).

    pip install -e ".[mcp]"
    python -m cotacao.mcp_server

Expõe o motor como ferramentas para qualquer agente compatível com MCP (Claude
Code, Claude Desktop etc.). O agente pode extrair, analisar e consultar fontes
públicas; não pode enviar e-mails, aprovar compras nem alterar premissas.
"""
from __future__ import annotations

from typing import Any

from . import ferramentas as f

try:
    from mcp.server.mcpserver import MCPServer
except ImportError as e:  # pragma: no cover
    raise SystemExit('Instale o extra MCP: pip install -e ".[mcp]"') from e

INSTRUCOES = (
    "Ferramentas do ProcureRisk (Cotação Certa). A recomendação vem só do motor determinístico "
    "(ferramenta analisar). Extraia com extrair_proposta, mostre os valores e as evidências ao "
    "usuário e só marque confirmada=true depois que ele revisar. Nunca invente p ou L: premissas "
    "de risco vêm do analista. Sinais e preços públicos são referência e não mudam o ranking."
)

servidor = MCPServer("procurerisk", instructions=INSTRUCOES)


@servidor.tool(name="extrair_proposta", description=(
    "Extrai preço unitário, frete, prazo, quantidade, CNPJ e pagamento do texto de um e-mail de "
    "fornecedor. Devolve só campos tipados com evidência literal e posição; campo sem evidência fica nulo."))
def extrair_proposta(texto: str, nome: str = "proposta.txt") -> dict[str, Any]:
    return f.extrair_proposta(texto, nome)


@servidor.tool(name="analisar", description=(
    "Roda as regras RN01–RN08 e devolve o mesmo relatório da CLI. requisicao: {codigo, item, "
    "quantidade, prazo_maximo_dias, requisitos}. propostas: [{id, fornecedor, preco, frete, prazo, "
    "quantidade, confirmada, item_confere, quantidade_confere, requisitos}]. riscos (opcional): "
    "{id_ou_fornecedor: {p, L, fonte, natureza}}."))
def analisar(requisicao: dict[str, Any], propostas: list[dict[str, Any]], riscos: dict[str, Any] | None = None) -> dict[str, Any]:
    return f.analisar(requisicao, propostas, riscos)


@servidor.tool(name="alcada", description="Indica o papel de aprovação (RN07) para um custo direto em reais. Não aprova nada.")
def alcada(valor: str) -> dict[str, Any]:
    return f.alcada(valor)


@servidor.tool(name="precos_publicos", description="Mediana de preços pagos por órgãos públicos para um código CATMAT (Compras.gov.br). Referência, não preço justo.")
def precos_publicos(catmat: str) -> dict[str, Any]:
    return f.precos_publicos(catmat)


@servidor.tool(name="consultar_cnpj", description="Situação cadastral de um CNPJ na BrasilAPI (dados públicos da Receita).")
def consultar_cnpj(cnpj: str) -> dict[str, Any]:
    return f.consultar_cnpj(cnpj)


@servidor.tool(name="sinais_fornecedor", description=(
    "Fatos públicos sobre o fornecedor (situação cadastral, CEIS, CNEP) com fonte e data. "
    "Não sugere probabilidade nem perda."))
def sinais_fornecedor(cnpj: str) -> dict[str, Any]:
    return f.sinais_fornecedor(cnpj)


def main() -> None:
    servidor.run(transport="stdio")


if __name__ == "__main__":
    main()
