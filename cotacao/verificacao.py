"""Verificador determinístico de texto gerado (P5, usado também por P3 e P6).

Regra: "texto livre, fatos verificados". Todo número que aparece no texto precisa
existir nos fatos de origem (valor a valor e cobertura). Assim, diferenças,
percentuais ou prazos inventados reprovam o texto, que é trocado pelo modelo fixo.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .pricing import parse_dinheiro
from .risk import parse_probabilidade

_DINHEIRO = re.compile(r"R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?")
_PCT = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
# dígitos colados a letras ou hífen ("REQ-002", "A1") são identificadores, não números
_NUM = re.compile(r"(?<![\w-])\d+(?:[.,]\d+)*(?![\w-])")


@dataclass
class Fatos:
    dinheiro: set[int] = field(default_factory=set)  # centavos
    inteiros: set[int] = field(default_factory=set)
    percentuais: set[int] = field(default_factory=set)  # inteiros (20 = 20%)
    probabilidades: set[int] = field(default_factory=set)  # milionésimos
    nomes_obrigatorios: list[str] = field(default_factory=list)
    termos_obrigatorios: list[str] = field(default_factory=list)

    def dinheiro_de(self, texto) -> None:
        for m in _DINHEIRO.finditer(str(texto or "")):
            self.dinheiro.add(_centavos(m))
        v = parse_dinheiro(texto) if texto is not None else None
        if v is not None:
            self.dinheiro.add(v)

    def inteiro_de(self, v) -> None:
        try:
            self.inteiros.add(int(str(v)))
        except (TypeError, ValueError):
            pass

    def numeros_do_texto(self, texto: str) -> None:
        """Libera todos os números de um texto de origem (ex.: os itens de uma pendência)."""
        for m in _DINHEIRO.finditer(texto):
            self.dinheiro.add(_centavos(m))
        for m in _PCT.finditer(texto):
            v = m.group(1).replace(",", ".")
            if float(v).is_integer():
                self.percentuais.add(int(float(v)))
        for m in _NUM.finditer(texto):
            tok = m.group(0)
            if "," in tok:
                self.dinheiro_de(tok)
            else:
                self.inteiro_de(tok.replace(".", ""))


def _centavos(m: re.Match) -> int:
    return int(m.group(1).replace(".", "")) * 100 + int((m.group(2) or "0").ljust(2, "0"))


def fatos_do_relatorio(dados: dict) -> Fatos:
    """Fatos permitidos a partir do relatório JSON (formato de reporting.relatorio_json)."""
    f = Fatos()
    rq = dados.get("requisicao") or {}
    f.inteiro_de(rq.get("quantidade"))
    f.inteiro_de(rq.get("prazoMaximo"))
    for d in re.findall(r"\d+", str(rq.get("codigo") or "") + " " + str(rq.get("catmat") or "")):
        f.inteiro_de(d)
    props = dados.get("propostas") or []
    for i in range(len(props) + 1):
        f.inteiros.add(i)
    for p in props:
        for k in ("precoUnitario", "frete", "custoDireto"):
            f.dinheiro_de(p.get(k))
        f.inteiro_de(p.get("prazoDias"))
        for m in p.get("motivos") or []:
            f.numeros_do_texto(m)
    for p in dados.get("rankingBase") or []:
        f.dinheiro_de(p.get("custoDireto"))
        f.inteiro_de(p.get("prazo"))
    for p in dados.get("rankingEconomico") or []:
        f.dinheiro_de(p.get("custoEsperado"))
        f.dinheiro_de(p.get("L"))
        pr = parse_probabilidade(p.get("p"))
        if pr is not None:
            f.probabilidades.add(pr)
            if pr % 10_000 == 0:
                f.percentuais.add(pr // 10_000)
    rec = dados.get("recomendacao")
    if rec:
        for k in ("custoDireto", "custoEsperado", "diferencaEsperada"):
            f.dinheiro_de(rec.get(k))
        f.nomes_obrigatorios.append(rec["fornecedor"])
        if rec.get("provisoria"):
            f.termos_obrigatorios.append("provisóri")
        if rec.get("hipotetico"):
            f.termos_obrigatorios.append("hipot")
    al = dados.get("alcada")
    if al:
        f.dinheiro_de(al.get("faixa"))
        f.nomes_obrigatorios.append(al["papel"])
    for lim in ("5.000,00", "5.000,01", "20.000,00", "20.000,01"):
        f.dinheiro_de(lim)
    return f


def verificar_texto(texto: str, fatos: Fatos) -> list[str]:
    """Devolve a lista de problemas; vazia quando o texto é aceito."""
    problemas = []
    resto = texto
    for m in _DINHEIRO.finditer(texto):
        if _centavos(m) not in fatos.dinheiro:
            problemas.append(f'Valor "{m.group(0)}" não está nos dados de origem.')
    resto = _DINHEIRO.sub(" ", resto)
    for m in _PCT.finditer(resto):
        v = m.group(1).replace(",", ".")
        if not (v.replace(".", "", 1).isdigit() and float(v).is_integer() and int(float(v)) in fatos.percentuais):
            problemas.append(f'Percentual "{m.group(0)}" não está nos dados de origem.')
    resto = _PCT.sub(" ", resto)
    for m in _NUM.finditer(resto):
        tok = m.group(0)
        if "," in tok:
            ok = parse_dinheiro(tok) in fatos.dinheiro or parse_probabilidade(tok) in fatos.probabilidades
        else:
            ok = int(tok.replace(".", "")) in fatos.inteiros or parse_dinheiro(tok) in fatos.dinheiro
        if not ok:
            problemas.append(f'Número "{tok}" não está nos dados de origem.')
    baixo = texto.lower()
    for nome in fatos.nomes_obrigatorios:
        if nome.lower() not in baixo:
            problemas.append(f'O texto não menciona "{nome}".')
    for termo in fatos.termos_obrigatorios:
        if termo not in baixo:
            problemas.append(f'O texto omite a ressalva "{termo}…".')
    return problemas
