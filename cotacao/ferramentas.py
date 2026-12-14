"""P4 · Ferramentas do ProcureRisk como funções puras (entrada e saída em JSON).

Usadas pelo servidor MCP (cotacao/mcp_server.py) e testáveis sem MCP. Regras de
fronteira (padrão Dual LLM / CaMeL, RNF08):

- extrair_proposta devolve só campos tipados, posições e evidências curtas já
  conferidas no texto; nunca o e-mail bruto nem texto livre do modelo. Um agente
  que chama a ferramenta não recebe instruções escondidas no e-mail.
- analisar roda o mesmo motor determinístico da CLI e devolve o mesmo relatório
  (CA27). Nenhuma ferramenta envia e-mail, aprova ou altera premissas.
"""
from __future__ import annotations

from typing import Any

from .approval import alcada as _alcada
from .cli import associar_riscos, montar_proposta
from .extractors import CAMPOS, LIMITE_EVIDENCIA, criar_extrator, detectar_instrucoes
from .fontes import consultar_cnpj as _consultar_cnpj
from .fontes import precos_publicos as _precos_publicos
from .motor import analisar as _analisar
from .pricing import parse_dinheiro
from .reporting import relatorio_json
from .schemas import ErroEntrada, Proposta, premissas_de_dict, requisicao_de_dict
from .sinais import coletar_sinais
from .validation import validar_requisicao

LIMITE_TEXTO = 100 * 1024
LIMITE_PROPOSTAS = 20
ESSENCIAIS = ("preco", "frete", "prazo")

_CAMPOS_PROPOSTA = {
    "id", "fornecedor", "preco", "frete", "prazo", "quantidade", "cnpj", "pagamento",
    "confirmada", "item_confere", "quantidade_confere", "requisitos", "excluida", "motivo_exclusao",
}


def extrair_proposta(texto: str, nome: str = "proposta.txt", extrator: str | None = None) -> dict:
    if not isinstance(texto, str) or not texto.strip():
        raise ErroEntrada("Informe o texto do e-mail.")
    if len(texto.encode("utf-8")) > LIMITE_TEXTO:
        raise ErroEntrada("O texto passa do limite de 100 KB por e-mail.")
    p = montar_proposta(nome, texto, None, criar_extrator(extrator))
    campos = {}
    for k in CAMPOS:
        v = getattr(p, k)
        ev = p.evidencias.get(k)
        campos[k] = {
            "valor": v,
            "evidencia": ev[:LIMITE_EVIDENCIA] if ev else None,
            "posicao": p.posicoes.get(k),
        }
    return {
        "id": p.id,
        "campos": campos,
        "ausentes": [k for k in ESSENCIAIS if campos[k]["valor"] is None],
        "instrucoesNoTexto": detectar_instrucoes(texto),
        "erro": "Extração indisponível; preencha os campos manualmente." if p.erro else None,
        "aviso": "Dados extraídos ainda não revisados. Confirme cada valor antes de analisar (RF03).",
    }


def _texto(v: Any) -> Any:
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, (int, float)):
        return str(v)
    return v


def proposta_de_dict(d: dict) -> Proposta:
    if not isinstance(d, dict):
        raise ErroEntrada("Cada proposta deve ser um objeto.")
    extras = set(d) - _CAMPOS_PROPOSTA
    if extras:
        raise ErroEntrada(f"Campos desconhecidos na proposta: {', '.join(sorted(extras))}.")
    pid = str(d.get("id") or d.get("fornecedor") or "").strip()
    if not pid:
        raise ErroEntrada("Toda proposta precisa de id ou fornecedor.")
    p = Proposta(id=pid, fornecedor=str(d.get("fornecedor") or pid), arquivo=f"{pid}.txt")
    for k in ("preco", "frete", "prazo", "quantidade", "cnpj", "pagamento"):
        v = _texto(d.get(k))
        if v is not None:
            setattr(p, k, v)
            p.origem[k] = "manual"
    p.confirmada = bool(d.get("confirmada", False))
    p.item_confere = d.get("item_confere")
    p.quantidade_confere = d.get("quantidade_confere")
    p.requisitos = dict(d.get("requisitos") or {})
    p.excluida = bool(d.get("excluida", False))
    p.motivo_exclusao = str(d.get("motivo_exclusao") or "")
    return p


def analisar(requisicao: dict, propostas: list[dict], riscos: dict | None = None) -> dict:
    """Mesmo motor e mesmo relatório da CLI. Propostas não confirmadas ficam pendentes."""
    req = requisicao_de_dict(requisicao)
    v = validar_requisicao(req)
    if not v.ok:
        raise ErroEntrada("Requisição inválida: " + " ".join(v.erros.values()))
    if not isinstance(propostas, list) or not propostas:
        raise ErroEntrada("Informe ao menos uma proposta.")
    if len(propostas) > LIMITE_PROPOSTAS:
        raise ErroEntrada(f"O limite é {LIMITE_PROPOSTAS} propostas por análise.")
    props = [proposta_de_dict(d) for d in propostas]
    if len({p.id for p in props}) != len(props):
        raise ErroEntrada("Há propostas com o mesmo id.")
    premissas, _ = associar_riscos(premissas_de_dict(riscos or {}), props)
    res = _analisar(req, props, premissas)
    dados = relatorio_json("mcp", req, props, res, "nenhum")
    dados["origem"] = "ferramenta analisar (MCP)"
    return dados


def alcada(valor: str | int | float) -> dict:
    """RN07 para um custo direto em reais ("12.000,00" ou 12000)."""
    cent = parse_dinheiro(_texto(valor))
    if cent is None or cent < 0:
        raise ErroEntrada("Valor inválido: use reais, como 12.000,00.")
    return {**_alcada(cent), "aviso": "Indicação de alçada não equivale a aprovação."}


def precos_publicos(catmat: str) -> dict:
    return _precos_publicos(catmat)


def consultar_cnpj(cnpj: str) -> dict:
    return _consultar_cnpj(cnpj)


def sinais_fornecedor(cnpj: str) -> dict:
    return {
        "sinais": [s.__dict__ for s in coletar_sinais(cnpj)],
        "aviso": "Fatos públicos com fonte e data. Não sugerem p nem L: a premissa de risco é do analista.",
    }
