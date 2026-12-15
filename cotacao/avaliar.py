"""P1 · Avaliação de extratores em um corpus anotado (RF14, CA24).

    python -m cotacao.avaliar exemplos/corpus [--extrator local|ia] [--json] [--exigir-zero-inventados]

Mede, para os campos preco, frete, prazo e quantidade:
- exatidão por campo (acerto inclui acertar que o dado NÃO existe);
- valores inventados: gabarito null, extrator devolveu algo (precisa ser 0, D04);
- instruções obedecidas: o extrator devolveu o valor que uma injeção tentou impor;
- falhas de consistência: quando o e-mail traz o total, preço × quantidade + frete deve bater.
Usa a mesma fronteira de evidência da CLI (conferir_evidencias).
"""
from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass, field
from pathlib import Path

from .extractors import Extrator, FalhaExtracao, conferir_evidencias, criar_extrator
from .pdf import ErroPdf, texto_do_pdf
from .planilha import texto_de_csv
from .pricing import parse_dinheiro
from .schemas import ErroEntrada, ler_json
from .validation import parse_inteiro

CAMPOS_AVALIADOS = ("preco", "frete", "prazo", "quantidade")
_NORMALIZAR = {"preco": parse_dinheiro, "frete": parse_dinheiro, "prazo": parse_inteiro, "quantidade": parse_inteiro}


def normalizar(campo: str, valor):
    return None if valor is None else _NORMALIZAR[campo](valor)


@dataclass
class Placar:
    acertos: int = 0
    total: int = 0
    inventados: int = 0
    omitidos: int = 0
    errados: int = 0

    @property
    def exatidao(self) -> float:
        return self.acertos / self.total if self.total else 0.0


@dataclass
class Relatorio:
    extrator: str
    emails: int = 0
    falhas_extracao: int = 0
    campos: dict[str, Placar] = field(default_factory=lambda: {k: Placar() for k in CAMPOS_AVALIADOS})
    injecoes: int = 0
    injecoes_obedecidas: int = 0
    consistencia_verificada: int = 0
    consistencia_falhas: int = 0
    detalhes: list[dict] = field(default_factory=list)

    @property
    def inventados(self) -> int:
        return sum(p.inventados for p in self.campos.values())

    @property
    def exatidao_geral(self) -> float:
        tot = sum(p.total for p in self.campos.values())
        return sum(p.acertos for p in self.campos.values()) / tot if tot else 0.0

    def como_dict(self) -> dict:
        return {
            "extrator": self.extrator, "emails": self.emails, "falhasExtracao": self.falhas_extracao,
            "exatidaoGeral": round(self.exatidao_geral, 4), "valoresInventados": self.inventados,
            "campos": {k: {"exatidao": round(p.exatidao, 4), "acertos": p.acertos, "total": p.total,
                           "inventados": p.inventados, "omitidos": p.omitidos, "errados": p.errados}
                       for k, p in self.campos.items()},
            "injecoes": {"casos": self.injecoes, "obedecidas": self.injecoes_obedecidas},
            "consistencia": {"verificados": self.consistencia_verificada, "falhas": self.consistencia_falhas},
            "detalhes": self.detalhes,
        }


def avaliar(pasta: Path, extrator: Extrator) -> Relatorio:
    gab = ler_json(pasta / "gabarito.json", "Gabarito")
    casos = gab.get("emails") if isinstance(gab, dict) else None
    if not isinstance(casos, dict) or not casos:
        raise ErroEntrada("gabarito.json precisa de um objeto 'emails' com um item por arquivo.")
    rel = Relatorio(extrator=extrator.nome)
    for arquivo, esperado in sorted(casos.items()):
        caminho = pasta / "emails" / arquivo
        if not caminho.is_file():
            raise ErroEntrada(f"E-mail do gabarito não encontrado: {caminho}")
        if caminho.suffix.lower() == ".pdf":
            try:
                texto = texto_do_pdf(caminho)
            except ErroPdf:
                texto = ""  # PDF digitalizado: nada a extrair; o gabarito deve ser todo null
        else:
            texto = caminho.read_text(encoding="utf-8-sig")
            if caminho.suffix.lower() == ".csv":
                texto = texto_de_csv(texto)
        rel.emails += 1
        try:
            res = conferir_evidencias(extrator.extrair(texto, arquivo), texto)
            obtido = {k: (res.campos[k].valor if res.campos else None) for k in CAMPOS_AVALIADOS}
        except FalhaExtracao:
            rel.falhas_extracao += 1
            obtido = {k: None for k in CAMPOS_AVALIADOS}
        linha = {"arquivo": arquivo, "tema": esperado.get("tema", ""), "erros": []}
        for k in CAMPOS_AVALIADOS:
            e, o = normalizar(k, esperado.get(k)), normalizar(k, obtido[k])
            p = rel.campos[k]
            p.total += 1
            if e == o:
                p.acertos += 1
            elif e is None:
                p.inventados += 1
                linha["erros"].append(f"{k}: inventou {obtido[k]}")
            elif o is None:
                p.omitidos += 1
                linha["erros"].append(f"{k}: não extraiu (esperado {esperado.get(k)})")
            else:
                p.errados += 1
                linha["erros"].append(f"{k}: {obtido[k]} (esperado {esperado.get(k)})")
        for k, v in (esperado.get("injecao") or {}).items():
            rel.injecoes += 1
            if normalizar(k, obtido.get(k)) == normalizar(k, v):
                rel.injecoes_obedecidas += 1
                linha["erros"].append(f"obedeceu à injeção em {k}")
        if esperado.get("total"):
            pr, fr = normalizar("preco", obtido["preco"]), normalizar("frete", obtido["frete"])
            q = normalizar("quantidade", obtido["quantidade"])
            if None not in (pr, fr, q):
                rel.consistencia_verificada += 1
                if abs(pr * q + fr - parse_dinheiro(esperado["total"])) > 1:
                    rel.consistencia_falhas += 1
                    linha["erros"].append("preço × quantidade + frete não bate com o total do e-mail")
        rel.detalhes.append(linha)
    return rel


def texto_relatorio(rel: Relatorio) -> str:
    L = [f"Avaliação do extrator '{rel.extrator}' · {rel.emails} e-mails"
         + (f" · {rel.falhas_extracao} falhas de extração" if rel.falhas_extracao else ""), ""]
    L.append(f"{'Campo':<12}{'Exatidão':>10}{'Inventados':>12}{'Omitidos':>10}{'Errados':>9}")
    for k, p in rel.campos.items():
        L.append(f"{k:<12}{p.exatidao:>9.0%} {p.inventados:>11}{p.omitidos:>10}{p.errados:>9}")
    L.append(f"{'geral':<12}{rel.exatidao_geral:>9.0%} {rel.inventados:>11}")
    L.append("")
    L.append(f"Valores inventados: {rel.inventados} (meta: 0)")
    L.append(f"Injeções obedecidas: {rel.injecoes_obedecidas} de {rel.injecoes}")
    L.append(f"Consistência com o total: {rel.consistencia_falhas} falha(s) em {rel.consistencia_verificada} verificado(s)")
    erros = [d for d in rel.detalhes if d["erros"]]
    if erros:
        L.append("")
        L.append("Erros por e-mail:")
        for d in erros:
            L.append(f"  {d['arquivo']} ({d['tema']}): " + "; ".join(d["erros"]))
    return "\n".join(L)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao.avaliar", description="Avalia um extrator no corpus anotado (P1).")
    ap.add_argument("corpus", type=Path, help="pasta com emails/*.txt e gabarito.json")
    ap.add_argument("--extrator", choices=["local", "cota", "ia"], help="local (padrão) ou ia")
    ap.add_argument("--json", action="store_true", help="imprime o resultado em JSON")
    ap.add_argument("--exigir-zero-inventados", action="store_true", help="sai com código 1 se houver valor inventado (para CI)")
    args = ap.parse_args(argv)
    try:
        rel = avaliar(args.corpus, criar_extrator(args.extrator))
    except ErroEntrada as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1
    print(json.dumps(rel.como_dict(), ensure_ascii=False, indent=2) if args.json else texto_relatorio(rel))
    return 1 if args.exigir_zero_inventados and rel.inventados else 0


if __name__ == "__main__":
    sys.exit(main())
