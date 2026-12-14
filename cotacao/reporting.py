"""RF12: relatório em JSON (mesmo formato do "Exportar JSON" da plataforma) e em texto."""
from __future__ import annotations

from datetime import datetime, timezone

from .motor import Resultado
from .pricing import formatar_brl
from .risk import formatar_prob
from .schemas import Proposta, Requisicao

AVISO = "Indicação de alçada não equivale a aprovação. Nenhum pedido foi enviado."


def _brl(v):
    return None if v is None else formatar_brl(v)


def relatorio_json(execucao: str, req: Requisicao, propostas: list[Proposta], res: Resultado, extrator: str) -> dict:
    por_id = {p.id: p for p in res.propostas}
    return {
        "execucao": execucao,
        "geradoEm": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "versaoRegras": res.versao_regras,
        "origem": f"cli (extrator {extrator})",
        "requisicao": {
            "codigo": req.codigo, "item": req.item, "quantidade": req.quantidade, "prazoMaximo": req.prazo_maximo,
            "catmat": req.catmat, "requisitos": [{"id": r.id, "nome": r.nome} for r in req.requisitos],
        },
        "propostas": [
            {
                "id": p.id, "fornecedor": p.fornecedor, "arquivo": p.arquivo,
                "precoUnitario": p.preco, "frete": p.frete, "prazoDias": p.prazo,
                "pagamento": p.pagamento, "cnpj": p.cnpj,
                "evidencias": p.evidencias, "posicoes": p.posicoes, "origem": p.origem, "confirmada": p.confirmada,
                "situacao": por_id[p.id].situacao, "motivos": por_id[p.id].motivos,
                "custoDireto": _brl(por_id[p.id].D),
            }
            for p in propostas
        ],
        "rankingBase": [
            {"posicao": i, "fornecedor": p.fornecedor, "custoDireto": _brl(p.D), "prazo": p.prazo}
            for i, p in enumerate(res.ranking_base, start=1)
        ],
        "rankingEconomico": None if res.ranking_economico is None else [
            {"posicao": i, "fornecedor": p.fornecedor, "custoEsperado": _brl(p.E), "p": formatar_prob(p.risco.p),
             "L": _brl(p.risco.L), "fonte": p.risco.fonte, "natureza": p.risco.natureza}
            for i, p in enumerate(res.ranking_economico, start=1)
        ],
        "riscoIncompleto": res.risco_incompleto,
        "recomendacao": None if res.recomendacao is None else {
            "fornecedor": res.recomendacao.fornecedor, "criterio": res.criterio, "provisoria": res.provisoria,
            "hipotetico": res.hipotetico, "difereDoBase": res.difere_do_base,
            "custoDireto": _brl(res.recomendacao.D), "custoEsperado": _brl(res.recomendacao.E),
            "diferencaEsperada": _brl(res.diferenca_esperada),
        },
        "alcada": res.alcada,
        "aviso": AVISO,
    }


def relatorio_texto(req: Requisicao, res: Resultado) -> str:
    L = [f"ProcureRisk · {req.codigo} · {req.item} · {req.quantidade} un. · prazo máx. {req.prazo_maximo} dias · regras v{res.versao_regras}", ""]
    situacao = {"valida": "VÁLIDA", "pendente": "PENDENTE", "eliminada": "ELIMINADA", "excluida": "EXCLUÍDA"}
    for p in res.propostas:
        linha = f"{p.fornecedor}: {formatar_brl(p.D)} | {p.prazo if p.prazo is not None else '?'} dias | {situacao[p.situacao]}"
        if p.motivos:
            linha += " | " + " ".join(p.motivos)
        L.append(linha)
    L.append("")
    L.append("Ranking-base: " + (", ".join(p.fornecedor for p in res.ranking_base) or "nenhuma proposta válida"))
    if res.ranking_economico:
        L.append("Ranking econômico: " + ", ".join(f"{p.fornecedor} ({formatar_brl(p.E)})" for p in res.ranking_economico))
    elif res.ranking_base:
        faltam = ", ".join(x["fornecedor"] for x in res.risco_incompleto)
        L.append(f"Ranking econômico: indisponível (faltam premissas de {faltam}). O ranking-base não é uma conclusão sobre risco.")
    L.append("")
    if res.recomendacao is None:
        L.append("Sem recomendação: nenhuma proposta válida.")
        for p in res.eliminadas + res.excluidas:
            L.append(f"  - {p.fornecedor}: {' '.join(p.motivos)}")
        if res.pendentes:
            L.append(f"  - {len(res.pendentes)} proposta(s) pendente(s) aguardando confirmação.")
    else:
        r = res.recomendacao
        if res.provisoria:
            L.append(f"RESULTADO PROVISÓRIO: {len(res.pendentes)} proposta(s) pendente(s). Resolva ou exclua antes de encaminhar.")
        if res.criterio == "economico":
            cenario = " hipotético" if res.hipotetico else ""
            L.append(f"Recomendação no cenário{cenario}: {r.fornecedor} (custo esperado {formatar_brl(r.E)})")
            if res.diferenca_esperada is not None:
                L.append(f"Diferença esperada: {formatar_brl(res.diferenca_esperada)} (não é economia garantida)")
            if res.difere_do_base:
                L.append(f"Difere da escolha por custo direto ({res.ranking_base[0].fornecedor}).")
        else:
            L.append(f"Recomendação por custo direto: {r.fornecedor} ({formatar_brl(r.D)})")
        rotulo = "Alçada indicativa" if res.provisoria else "Alçada"
        L.append(f"{rotulo} pelo custo direto de {r.fornecedor} ({formatar_brl(r.D)}): {res.alcada['papel']} ({res.alcada['faixa']}).")
        if res.hipotetico:
            L.append("Premissas hipotéticas: não representam previsão validada.")
    L.append(AVISO)
    return "\n".join(L)
