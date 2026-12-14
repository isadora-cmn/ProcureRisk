"""Planilhas .csv de proposta viram texto legível para o extrator.

Linha de dois campos ("Frete;R$ 250,00") vira "Frete: R$ 250,00". As demais linhas (tabelas)
viram as células separadas por " | ". O separador (; , ou tab) é detectado pela primeira linha.
A evidência mostrada ao comprador é este texto, que é o que o extrator leu.
"""
from __future__ import annotations

import csv
import io


def texto_de_csv(texto: str) -> str:
    linhas = texto.splitlines()
    amostra = next((l for l in linhas if l.strip()), "")
    sep = max(";,\t", key=amostra.count) if amostra else ";"
    if not amostra.count(sep):
        return texto
    saida = []
    for celulas in csv.reader(io.StringIO(texto), delimiter=sep):
        celulas = [c.strip() for c in celulas]
        while celulas and not celulas[-1]:
            celulas.pop()
        if not celulas:
            saida.append("")
        elif len(celulas) == 2:
            saida.append(f"{celulas[0]}: {celulas[1]}")
        else:
            saida.append(" | ".join(celulas))
    return "\n".join(saida)
