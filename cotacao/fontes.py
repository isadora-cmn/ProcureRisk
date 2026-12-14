"""Fontes públicas (somente referência; nunca mudam o ranking, D08).

Mesmas APIs de site/assets/js/app/fontes.js e site/servidor.py, para uso pela CLI,
pelo servidor MCP (P4), pela negociação (P6) e pelos sinais do fornecedor (P7).
Só o CNPJ ou o código do catálogo saem da máquina; nenhum dado da análise é enviado.
"""
from __future__ import annotations

import json
import re
import statistics
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Callable

COMPRAS = "https://dadosabertos.compras.gov.br"
BRASILAPI = "https://brasilapi.com.br/api/cnpj/v1/"
TIMEOUT = 20

Http = Callable[[str, dict], Any]


class ErroFonte(Exception):
    pass


def obter_json(url: str, cabecalhos: dict | None = None) -> Any:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "ProcureRisk-lab/1.0", **(cabecalhos or {})})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise ErroFonte(f"a fonte respondeu {e.code}") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise ErroFonte("sem conexão com a fonte pública") from e
    except json.JSONDecodeError as e:
        raise ErroFonte("a fonte não devolveu JSON") from e


def agora() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def so_digitos(v: Any) -> str:
    return re.sub(r"\D", "", str(v or ""))


def cnpj_valido(cnpj: str) -> bool:
    c = so_digitos(cnpj)
    if len(c) != 14 or len(set(c)) == 1:
        return False

    def dv(base: str) -> int:
        pesos = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] if len(base) == 12 else [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        r = sum(int(d) * p for d, p in zip(base, pesos)) % 11
        return 0 if r < 2 else 11 - r

    return dv(c[:12]) == int(c[12]) and dv(c[:13]) == int(c[13])


def consultar_cnpj(cnpj: str, http: Http = obter_json) -> dict:
    """Situação cadastral na BrasilAPI. Dados de sócios (pessoas físicas) não são devolvidos."""
    c = so_digitos(cnpj)
    if not cnpj_valido(c):
        raise ErroFonte("CNPJ inválido: confira os 14 dígitos.")
    d = http(BRASILAPI + c, {})
    return {
        "cnpj": c,
        "razaoSocial": d.get("razao_social"),
        "nomeFantasia": d.get("nome_fantasia") or "",
        "situacao": d.get("descricao_situacao_cadastral"),
        "dataSituacao": d.get("data_situacao_cadastral"),
        "abertura": d.get("data_inicio_atividade"),
        "porte": d.get("porte") or d.get("descricao_porte"),
        "municipio": " / ".join(x for x in (d.get("municipio"), d.get("uf")) if x),
        "fonte": "BrasilAPI (dados públicos da Receita Federal)",
        "url": BRASILAPI + c,
        "consultadoEm": agora(),
    }


def precos_publicos(catmat: str, http: Http = obter_json) -> dict:
    """Mediana dos preços unitários pagos por órgãos públicos para um código CATMAT."""
    c = so_digitos(catmat)
    if not c or len(c) > 10:
        raise ErroFonte("Código do catálogo inválido.")
    q = urllib.parse.urlencode({"pagina": 1, "tamanhoPagina": 100, "tipo": "codigoItemCatalogo", "codigo": c})
    url = f"{COMPRAS}/modulo-pesquisa-preco/1_consultarMaterial?{q}"
    d = http(url, {})
    precos = [x["precoUnitario"] for x in d.get("resultado") or [] if isinstance(x.get("precoUnitario"), (int, float)) and x["precoUnitario"] > 0]
    if not precos:
        raise ErroFonte("nenhum preço público para este código")
    med = statistics.median(precos)
    return {
        "codigo": c, "amostra": len(precos),
        "mediana": round(med, 2), "medianaCentavos": int(round(med * 100)),
        "minimo": min(precos), "maximo": max(precos),
        "fonte": "Compras.gov.br — API de Dados Abertos, módulo Pesquisa de Preço",
        "aviso": "Valores já contratados pela administração pública: referência, não preço justo.",
        "url": url, "consultadoEm": agora(),
    }
