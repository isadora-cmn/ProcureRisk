"""P7 · Sinais factuais sobre o fornecedor (RF19).

    python -m cotacao.sinais 33.000.167/0001-01 [--json]

Traz FATOS com fonte e data: situação cadastral (BrasilAPI) e sanções no CEIS e no
CNEP (Portal da Transparência). Não sugere p nem L: quem decide a premissa de risco
continua sendo o analista (D05). Coleta determinística, sem IA.

O CEIS e o CNEP exigem a chave gratuita da API do Portal da Transparência em
TRANSPARENCIA_API_KEY (cabeçalho chave-api-dados). Sem ela, o sinal aparece como
"não consultado". Como APIs públicas já foram vistas ignorando filtros sem avisar,
cada registro devolvido é refiltrado aqui pelo CNPJ antes de virar sinal.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
from dataclasses import asdict, dataclass

from .fontes import ErroFonte, Http, agora, cnpj_valido, consultar_cnpj, obter_json, so_digitos

TRANSPARENCIA = "https://api.portaldatransparencia.gov.br/api-de-dados/"


@dataclass
class Sinal:
    fato: str
    fonte: str
    url: str
    consultadoEm: str
    status: str = "ok"  # ok | nao_consultado | erro


def _cnpj_do_registro(r: dict) -> str:
    pessoa = r.get("pessoa") or {}
    sanc = r.get("sancionado") or {}
    return so_digitos(pessoa.get("cnpjFormatado") or sanc.get("codigoFormatado") or "")


def _sancoes(cadastro: str, cnpj: str, chave: str | None, http: Http) -> Sinal:
    url = TRANSPARENCIA + cadastro.lower() + "?" + urllib.parse.urlencode({"codigoSancionado": cnpj, "pagina": 1})
    fonte = f"Portal da Transparência (CGU), cadastro {cadastro}"
    if not chave:
        return Sinal(f"{cadastro} não consultado: defina TRANSPARENCIA_API_KEY.", fonte, url, agora(), "nao_consultado")
    try:
        dados = http(url, {"chave-api-dados": chave})
    except ErroFonte as e:
        return Sinal(f"{cadastro} indisponível ({e}).", fonte, url, agora(), "erro")
    registros = [r for r in (dados if isinstance(dados, list) else []) if _cnpj_do_registro(r) == cnpj]
    if not registros:
        return Sinal(f"Nenhum registro no {cadastro}.", fonte, url, agora())
    tipos = sorted({str((r.get("tipoSancao") or {}).get("descricaoResumida") or "sanção") for r in registros})
    return Sinal(f"{len(registros)} registro(s) no {cadastro}: {', '.join(tipos)}.", fonte, url, agora())


def coletar_sinais(cnpj: str, http: Http = obter_json, chave: str | None = None) -> list[Sinal]:
    c = so_digitos(cnpj)
    if not cnpj_valido(c):
        raise ErroFonte("CNPJ inválido: confira os 14 dígitos.")
    chave = chave if chave is not None else os.environ.get("TRANSPARENCIA_API_KEY")
    sinais: list[Sinal] = []
    try:
        d = consultar_cnpj(c, http)
        sinais.append(Sinal(f"Situação cadastral: {d['situacao']} (desde {d['dataSituacao']}).", d["fonte"], d["url"], d["consultadoEm"]))
        if d.get("abertura"):
            sinais.append(Sinal(f"Início de atividade: {d['abertura']}.", d["fonte"], d["url"], d["consultadoEm"]))
        if d.get("porte"):
            sinais.append(Sinal(f"Porte: {d['porte']}.", d["fonte"], d["url"], d["consultadoEm"]))
    except ErroFonte as e:
        sinais.append(Sinal(f"Situação cadastral indisponível ({e}).", "BrasilAPI", "https://brasilapi.com.br/", agora(), "erro"))
    for cadastro in ("CEIS", "CNEP"):
        sinais.append(_sancoes(cadastro, c, chave, http))
    return sinais


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao.sinais", description="Sinais públicos sobre um fornecedor (P7). Não sugere p nem L.")
    ap.add_argument("cnpj")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    try:
        sinais = coletar_sinais(args.cnpj)
    except ErroFonte as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps([asdict(s) for s in sinais], ensure_ascii=False, indent=2))
    else:
        for s in sinais:
            print(f"- {s.fato}  [{s.fonte}, consultado em {s.consultadoEm}]")
        print("\nSão fatos públicos, não uma previsão. A premissa de risco (p, L) continua sendo decisão do analista.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
