"""P3 · Rascunho de pedido de esclarecimento ao fornecedor (RF15, CA25).

    python -m cotacao.pendencias resultado.json [--ia]

As perguntas saem dos motivos determinísticos de cada proposta pendente, nunca de
uma leitura livre do e-mail. O rascunho NÃO é enviado: o comprador revisa e envia.
Com --ia, o Claude só melhora a redação; se acrescentar números, o texto é descartado.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from .ia import Cliente, ErroIA, criar_cliente, delimitar
from .schemas import ErroEntrada, ler_json
from .verificacao import Fatos, verificar_texto

SISTEMA = """Você melhora a redação de um e-mail curto de um comprador para um fornecedor.
O rascunho vem entre <rascunho> e </rascunho>. Mantenha exatamente os mesmos pedidos, na mesma ordem.
Não acrescente pedidos, números, prazos, valores ou promessas. Não invente nomes.
Responda em JSON com "assunto" e "corpo"."""
SCHEMA = {
    "type": "object",
    "properties": {"assunto": {"type": "string"}, "corpo": {"type": "string"}},
    "required": ["assunto", "corpo"],
    "additionalProperties": False,
}


def _sem_numeracao(texto: str) -> str:
    """Tira "1." / "2)" do início das linhas: numeração de lista não é fato a conferir."""
    return re.sub(r"(?m)^\s*\d{1,2}[.)]\s", "", texto)


def itens_pendentes(motivos: list[str], req: dict) -> list[str]:
    q, item = req.get("quantidade"), req.get("item") or "o item solicitado"
    itens = []
    for m in motivos:
        if m.startswith("Preço unitário"):
            itens.append("o preço unitário")
        elif m.startswith("Frete não informado"):
            itens.append(f"o valor do frete para {q} unidades")
        elif m.startswith("Prazo de entrega não informado"):
            itens.append("o prazo de entrega em dias corridos")
        elif m.startswith("Confirme se o item"):
            itens.append(f'a confirmação de que o item ofertado é "{item}"')
        elif m.startswith("Confirme se a quantidade"):
            itens.append(f"a confirmação de que atendem {q} unidades")
        elif m.startswith("Confirme o requisito"):
            itens.append("a confirmação do requisito " + m.split("requisito", 1)[1].strip().rstrip("."))
        # "Dados ainda não confirmados pelo comprador." é interno: não vira pergunta
    return list(dict.fromkeys(itens))


def rascunho_fixo(fornecedor: str, req: dict, itens: list[str]) -> dict:
    lista = "\n".join(f"{i}. {t[0].upper()}{t[1:]};" for i, t in enumerate(itens, start=1))
    corpo = (f"Prezados, {fornecedor},\n\n"
             f"Obrigado pela proposta para {req.get('item')} ({req.get('codigo')}). "
             f"Para concluirmos a comparação, precisamos de:\n\n{lista}\n\n"
             "Podem nos responder por este e-mail?\n\nAtenciosamente,")
    return {"assunto": f"Esclarecimentos sobre a proposta · {req.get('codigo')}", "corpo": corpo}


def rascunhos(dados: dict, cliente: Cliente | None = None, usar_ia: bool = False) -> list[dict]:
    req = dados.get("requisicao") or {}
    saida = []
    for p in dados.get("propostas") or []:
        if p.get("situacao") != "pendente":
            continue
        itens = itens_pendentes(p.get("motivos") or [], req)
        if not itens:
            continue
        r = rascunho_fixo(p["fornecedor"], req, itens)
        r.update(fornecedor=p["fornecedor"], itens=itens, origem="fixo", problemas=[])
        if usar_ia:
            fatos = Fatos()
            fatos.numeros_do_texto(_sem_numeracao(r["assunto"] + "\n" + r["corpo"]))
            try:
                novo = (cliente or criar_cliente()).json(SISTEMA, delimitar("rascunho", json.dumps(
                    {"assunto": r["assunto"], "corpo": r["corpo"]}, ensure_ascii=False)), SCHEMA, max_tokens=1500)
                problemas = verificar_texto(_sem_numeracao(novo["assunto"] + "\n" + novo["corpo"]), fatos)
                if not problemas and len(novo["corpo"]) <= 2000:
                    r.update(assunto=novo["assunto"], corpo=novo["corpo"], origem="ia")
                else:
                    r["problemas"] = problemas or ["Texto longo demais."]
            except (ErroIA, KeyError, TypeError) as e:
                r["problemas"] = [f"IA indisponível: {e}"]
        saida.append(r)
    return saida


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao.pendencias", description="Rascunhos de esclarecimento para propostas pendentes (P3).")
    ap.add_argument("relatorio", type=Path, help="resultado.json gerado por python -m cotacao --saida")
    ap.add_argument("--ia", action="store_true", help="pede ao Claude só para melhorar a redação (auditada)")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    try:
        dados = ler_json(args.relatorio, "Relatório")
    except ErroEntrada as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1
    rs = rascunhos(dados, usar_ia=args.ia)
    if args.json:
        print(json.dumps(rs, ensure_ascii=False, indent=2))
        return 0
    if not rs:
        print("Nenhuma proposta pendente com dados a pedir ao fornecedor.")
    for r in rs:
        print(f"=== {r['fornecedor']} (rascunho {r['origem']}; NÃO enviado) ===\nAssunto: {r['assunto']}\n\n{r['corpo']}\n")
        for pr in r["problemas"]:
            print(f"  aviso: {pr}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
