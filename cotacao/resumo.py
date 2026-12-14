"""P5 · Resumo do relatório para o aprovador, com auditoria (RF17, CA26).

    python -m cotacao.resumo resultado.json [--ia]

O resumo fixo (Alternativa B, D06) é sempre gerado. Com --ia, o Claude escreve um
parágrafo a partir só do relatório JSON; o verificador confere cada número e a
cobertura. Qualquer divergência descarta o texto da IA e mostra o resumo fixo.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .ia import Cliente, ErroIA, criar_cliente, delimitar
from .reporting import AVISO
from .schemas import ErroEntrada, ler_json
from .verificacao import fatos_do_relatorio, verificar_texto

SISTEMA = """Você escreve o resumo de uma análise de compras para quem vai aprovar a compra.
Os dados vêm entre <relatorio> e </relatorio>, em JSON. Use SOMENTE esses dados.
Regras:
- 3 a 5 frases, em português, tom profissional e direto.
- Copie valores exatamente como estão no JSON (ex.: "R$ 12.000,00"). Não faça contas, não arredonde, não crie diferenças, percentuais ou totais novos.
- Diga quem é a recomendada e por qual critério, o custo direto, quem precisa aprovar e por quê.
- Se "provisoria" for true, diga que o resultado é provisório. Se "hipotetico" for true, diga que o cenário é hipotético.
- Termine lembrando que a indicação de alçada não equivale a aprovação.
Responda só com o texto do resumo."""


def resumo_fixo(dados: dict) -> str:
    rec, al = dados.get("recomendacao"), dados.get("alcada")
    if not rec:
        n_pend = sum(1 for p in dados.get("propostas") or [] if p.get("situacao") == "pendente")
        extra = f" Há {n_pend} proposta(s) pendente(s) aguardando confirmação." if n_pend else ""
        return f"Sem recomendação: nenhuma proposta válida.{extra} {AVISO}"
    partes = [f"Recomendação{' provisória' if rec.get('provisoria') else ''}: {rec['fornecedor']}, "
              f"custo direto de {rec['custoDireto']}."]
    if rec.get("criterio") == "economico":
        partes.append(f"Escolhida pelo menor custo esperado ({rec['custoEsperado']}) no cenário"
                      f"{' hipotético' if rec.get('hipotetico') else ''} de risco de atraso.")
        if rec.get("difereDoBase") and dados.get("rankingBase"):
            partes.append(f"Pelo custo direto, a primeira seria {dados['rankingBase'][0]['fornecedor']}.")
        if rec.get("diferencaEsperada"):
            partes.append(f"Diferença esperada para a segunda colocada: {rec['diferencaEsperada']}, que não é economia garantida.")
    else:
        partes.append("Escolhida pelo menor custo direto entre as propostas válidas.")
    if al:
        partes.append(f"Alçada: {al['papel']} ({al['faixa']}), calculada sobre o custo direto.")
    if rec.get("provisoria"):
        partes.append("O resultado é provisório: há pendências a resolver antes de encaminhar.")
    partes.append(AVISO)
    return " ".join(partes)


def _entrada_ia(dados: dict) -> str:
    """Só o necessário: sem e-mails, evidências ou textos dos fornecedores."""
    enxuto = {
        "requisicao": {k: (dados.get("requisicao") or {}).get(k) for k in ("codigo", "item", "quantidade", "prazoMaximo")},
        "rankingBase": dados.get("rankingBase"),
        "rankingEconomico": dados.get("rankingEconomico"),
        "recomendacao": dados.get("recomendacao"),
        "alcada": dados.get("alcada"),
        "propostas": [{k: p.get(k) for k in ("fornecedor", "situacao", "custoDireto", "prazoDias")} for p in dados.get("propostas") or []],
    }
    return delimitar("relatorio", json.dumps(enxuto, ensure_ascii=False, indent=1))


def gerar_resumo(dados: dict, cliente: Cliente | None = None, usar_ia: bool = False) -> dict:
    """Devolve {"texto", "origem": "fixo"|"ia", "problemas": [...]}."""
    fixo = resumo_fixo(dados)
    if not usar_ia:
        return {"texto": fixo, "origem": "fixo", "problemas": []}
    try:
        texto = (cliente or criar_cliente()).texto(SISTEMA, _entrada_ia(dados), max_tokens=1500).strip()
    except ErroIA as e:
        return {"texto": fixo, "origem": "fixo", "problemas": [f"IA indisponível: {e}"]}
    problemas = verificar_texto(texto, fatos_do_relatorio(dados))
    if problemas:
        return {"texto": fixo, "origem": "fixo", "problemas": problemas, "descartado": texto}
    return {"texto": texto, "origem": "ia", "problemas": []}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao.resumo", description="Resumo para o aprovador (P5).")
    ap.add_argument("relatorio", type=Path, help="resultado.json gerado por python -m cotacao --saida")
    ap.add_argument("--ia", action="store_true", help="pede ao Claude um texto e o audita; sem --ia usa o resumo fixo")
    args = ap.parse_args(argv)
    try:
        dados = ler_json(args.relatorio, "Relatório")
    except ErroEntrada as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1
    r = gerar_resumo(dados, usar_ia=args.ia)
    print(r["texto"])
    if r["problemas"]:
        print("\nTexto da IA descartado pelo verificador:" if r.get("descartado") else "\nAviso:", file=sys.stderr)
        for p in r["problemas"]:
            print(f"  - {p}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
