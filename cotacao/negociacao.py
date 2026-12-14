"""P6 · Copiloto de negociação (RF18), no formato "núcleo determinístico + narrador".

    python -m cotacao.negociacao resultado.json [--mediana 250,00 | --catmat 464619] [--ia]

O motor calcula os argumentos (diferenças, percentuais, prazos). Com --ia, o Claude só
reescreve o texto, e o verificador garante que nenhum número novo apareceu.
Os argumentos são sugestões: não mudam o ranking (mesmo princípio da D08).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .ia import Cliente, ErroIA, criar_cliente, delimitar
from .pricing import formatar_brl, parse_dinheiro
from .schemas import ErroEntrada, ler_json
from .verificacao import Fatos, verificar_texto

SISTEMA = """Você ajuda um comprador a negociar. Os argumentos já calculados vêm entre <argumentos> e </argumentos>.
Reescreva-os como dicas curtas e cordiais para o comprador usar com o fornecedor, uma por argumento, na mesma ordem.
Use exatamente os mesmos números e nomes. Não faça contas, não crie argumentos novos, não prometa resultados.
Responda em JSON com a lista "dicas"."""
SCHEMA = {
    "type": "object",
    "properties": {"dicas": {"type": "array", "items": {"type": "string"}}},
    "required": ["dicas"],
    "additionalProperties": False,
}
RESSALVA_MEDIANA = "A mediana pública reflete valores já contratados pela administração; é referência, não preço justo."


def argumentos(dados: dict, mediana_cent: int | None = None, amostra: int | None = None) -> list[str]:
    props = dados.get("propostas") or []
    rec = dados.get("recomendacao")
    req = dados.get("requisicao") or {}
    D = {p["fornecedor"]: parse_dinheiro(p.get("custoDireto")) for p in props}
    args: list[str] = []

    if rec and rec.get("difereDoBase") and dados.get("rankingBase"):
        lider = dados["rankingBase"][0]["fornecedor"]
        dif = D[rec["fornecedor"]] - D[lider]
        if dif > 0:
            args.append(f"{rec['fornecedor']} é a recomendada pelo custo esperado, mas custa {formatar_brl(dif)} a mais que "
                        f"{lider} no custo direto. Vale pedir a {rec['fornecedor']} um desconto para reduzir essa diferença.")

    d_rec = D.get(rec["fornecedor"]) if rec else None
    for p in props:
        motivos = " ".join(p.get("motivos") or [])
        if p.get("situacao") == "eliminada" and "acima do máximo" in motivos and D.get(p["fornecedor"]) is not None:
            if d_rec is None or D[p["fornecedor"]] < d_rec:
                args.append(f"{p['fornecedor']} teria o menor custo direto ({p['custoDireto']}), mas promete {p['prazoDias']} dias, "
                            f"acima do máximo de {req.get('prazoMaximo')}. Vale perguntar se consegue entregar em "
                            f"{req.get('prazoMaximo')} dias.")

    if mediana_cent:
        for p in props:
            preco = parse_dinheiro(p.get("precoUnitario"))
            if p.get("situacao") == "valida" and preco and preco > mediana_cent:
                pct = round((preco / mediana_cent - 1) * 100)
                if pct >= 1:
                    base = f" em {amostra} compras" if amostra else ""
                    args.append(f"O preço unitário de {p['fornecedor']} ({formatar_brl(preco)}) está {pct}% acima da mediana "
                                f"de compras públicas ({formatar_brl(mediana_cent)}{base}). {RESSALVA_MEDIANA}")
    return args


def dicas(dados: dict, mediana_cent: int | None = None, amostra: int | None = None,
          cliente: Cliente | None = None, usar_ia: bool = False) -> dict:
    base = argumentos(dados, mediana_cent, amostra)
    r = {"argumentos": base, "dicas": base, "origem": "fixo", "problemas": []}
    if not (usar_ia and base):
        return r
    fatos = Fatos()
    for a in base:
        fatos.numeros_do_texto(a)
    try:
        novo = (cliente or criar_cliente()).json(SISTEMA, delimitar("argumentos", json.dumps(base, ensure_ascii=False)), SCHEMA, max_tokens=1500)
        textos = [str(t) for t in novo.get("dicas") or []]
        problemas = [pr for t in textos for pr in verificar_texto(t, fatos)]
        if len(textos) != len(base):
            problemas.append("A IA mudou a quantidade de argumentos.")
        if problemas:
            r["problemas"] = problemas
        else:
            r.update(dicas=textos, origem="ia")
    except ErroIA as e:
        r["problemas"] = [f"IA indisponível: {e}"]
    return r


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao.negociacao", description="Argumentos de negociação (P6).")
    ap.add_argument("relatorio", type=Path)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--mediana", help="mediana pública do preço unitário, ex.: 250,00")
    g.add_argument("--catmat", help="busca a mediana no Compras.gov.br por este código")
    ap.add_argument("--ia", action="store_true", help="pede ao Claude só para reescrever os argumentos (auditado)")
    args = ap.parse_args(argv)
    try:
        dados = ler_json(args.relatorio, "Relatório")
    except ErroEntrada as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1
    mediana, amostra = parse_dinheiro(args.mediana) if args.mediana else None, None
    if args.catmat:
        from .fontes import ErroFonte, precos_publicos
        try:
            ref = precos_publicos(args.catmat)
            mediana, amostra = ref["medianaCentavos"], ref["amostra"]
        except ErroFonte as e:
            print(f"Aviso: preços públicos indisponíveis ({e}).", file=sys.stderr)
    r = dicas(dados, mediana, amostra, usar_ia=args.ia)
    if not r["dicas"]:
        print("Nenhum argumento de negociação encontrado para esta análise.")
    for i, t in enumerate(r["dicas"], start=1):
        print(f"{i}. {t}")
    for pr in r["problemas"]:
        print(f"  aviso: {pr}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
