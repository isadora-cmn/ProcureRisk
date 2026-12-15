"""Coleta de dados públicos reais para o banco (docs/coleta-dados-publicos.md).

Duas fontes, as mesmas que a plataforma já usa (D08: referência, nunca regra):
- Compras.gov.br, módulo Pesquisa de Preço: quanto órgãos públicos pagaram por um código CATMAT;
- BrasilAPI: dados cadastrais públicos do CNPJ dos fornecedores dessas compras.

Privacidade (LGPD): só ficam dados de empresas. Fornecedor pessoa física é gravado sem
nome e sem documento; sócios, e-mails e telefones da BrasilAPI nunca são gravados; os
dígitos de CPF que costumam aparecer no fim do nome de um MEI são removidos.
"""
from __future__ import annotations

import re
import time
import urllib.parse
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from .fontes import BRASILAPI, COMPRAS, ErroFonte, Http, obter_json, so_digitos

PAUSA_S = 1.0           # entre chamadas, para não sobrecarregar as APIs do governo
TAMANHO_PAGINA = 100
PF_NOME = "Pessoa física (dado pessoal omitido)"
_CNPJ = re.compile(r"^[0-9A-Z]{12}[0-9]{2}$")          # aceita o CNPJ alfanumérico
_CPF_NO_FIM = re.compile(r"[\s\-]*\d{3}\.?\d{3}\.?\d{3}-?\d{2}\s*$")


# ---------- utilitários ----------

def documento(valor: Any) -> str:
    """CNPJ ou CPF só com letras maiúsculas e dígitos (sem pontos, barras e traços)."""
    return re.sub(r"[^0-9A-Z]", "", str(valor or "").upper())


def eh_cnpj(valor: str) -> bool:
    return bool(_CNPJ.match(valor))


def _decimal(valor: Any) -> Decimal | None:
    if valor is None or isinstance(valor, bool):
        return None
    try:
        numero = Decimal(str(valor))
    except InvalidOperation:
        return None
    return numero if numero.is_finite() else None


def _data(valor: Any) -> date | None:
    achado = re.match(r"^(\d{4})-(\d{2})-(\d{2})", str(valor or ""))
    if not achado:
        return None
    try:
        return date(int(achado[1]), int(achado[2]), int(achado[3]))
    except ValueError:
        return None


def _texto(valor: Any) -> str | None:
    texto = " ".join(str(valor).split()) if valor is not None else ""
    return texto or None


def _uf(valor: Any) -> str | None:
    uf = str(valor or "").strip().upper()
    return uf if re.fullmatch(r"[A-Z]{2}", uf) else None


def nome_empresa(valor: Any) -> str | None:
    """Nome da empresa sem os dígitos de CPF que o nome de um MEI costuma trazer no fim."""
    nome = _texto(valor)
    return _texto(_CPF_NO_FIM.sub("", nome)) if nome else None


# ---------- Compras.gov.br: Pesquisa de Preço ----------

@dataclass
class PrecoPublico:
    catmat: str
    chave_origem: str
    preco_unitario: Decimal
    descricao_item: str | None
    quantidade: Decimal | None
    unidade: str | None
    fornecedor_cnpj: str | None
    fornecedor_nome: str | None
    marca: str | None
    orgao: str | None
    uasg: str | None
    municipio: str | None
    uf: str | None
    data_compra: date | None
    data_resultado: date | None
    id_compra: str | None
    fonte_url: str


def url_precos(catmat: str, pagina: int) -> str:
    consulta = urllib.parse.urlencode({"pagina": pagina, "tamanhoPagina": TAMANHO_PAGINA, "codigoItemCatalogo": catmat})
    return f"{COMPRAS}/modulo-pesquisa-preco/1_consultarMaterial?{consulta}"


def ler_preco(item: dict, catmat: str, fonte_url: str) -> PrecoPublico | None:
    """Converte um registro da API. Devolve None quando não há preço positivo."""
    preco = _decimal(item.get("precoUnitario"))
    if preco is None or preco <= 0:
        return None
    doc = documento(item.get("niFornecedor"))
    pessoa_fisica = len(doc) == 11 and doc.isdigit()
    cnpj = doc if eh_cnpj(doc) else None
    referencia = cnpj or ("PF" if pessoa_fisica else doc)   # o CPF nunca entra na chave
    quantidade = _decimal(item.get("quantidade"))
    chave = "|".join(str(item.get(k) or "") for k in ("idCompra", "idItemCompra", "numeroItemCompra", "codigoUasg", "dataResultado"))
    return PrecoPublico(
        catmat=catmat,
        chave_origem=f"{catmat}|{chave}|{referencia}|{preco}",
        preco_unitario=preco,
        descricao_item=_texto(item.get("descricaoItem")),
        quantidade=quantidade if quantidade is not None and quantidade > 0 else None,
        unidade=_texto(item.get("siglaUnidadeFornecimento") or item.get("nomeUnidadeFornecimento")),
        fornecedor_cnpj=cnpj,
        fornecedor_nome=PF_NOME if pessoa_fisica else nome_empresa(item.get("nomeFornecedor")),
        marca=_texto(item.get("marca")),
        orgao=_texto(item.get("nomeOrgao") or item.get("nomeUasg")),
        uasg=_texto(item.get("codigoUasg")),
        municipio=_texto(item.get("municipio")),
        uf=_uf(item.get("estado")),
        data_compra=_data(item.get("dataCompra")),
        data_resultado=_data(item.get("dataResultado")),
        id_compra=_texto(item.get("idCompra")),
        fonte_url=fonte_url,
    )


def coletar_precos(catmat: str, http: Http = obter_json, paginas: int = 3, pausa: float = PAUSA_S) -> list[PrecoPublico]:
    """Lê até `paginas` páginas de preços pagos para um CATMAT."""
    codigo = so_digitos(catmat)
    if not codigo or len(codigo) > 9 or codigo != str(catmat).strip():
        raise ErroFonte(f"código CATMAT inválido: {catmat!r} (use só números)")
    precos: list[PrecoPublico] = []
    for pagina in range(1, paginas + 1):
        if pagina > 1:
            time.sleep(pausa)
        url = url_precos(codigo, pagina)
        dados = http(url, {})
        itens = dados.get("resultado") if isinstance(dados, dict) else None
        if not itens:
            break
        for item in itens:
            # APIs públicas já foram vistas ignorando filtros sem avisar: refiltra pelo código
            if str(item.get("codigoItemCatalogo") or codigo) != codigo:
                continue
            preco = ler_preco(item, codigo, url)
            if preco:
                precos.append(preco)
        if dados.get("paginasRestantes") == 0 or len(itens) < TAMANHO_PAGINA:
            break
    return precos


# ---------- BrasilAPI: dados cadastrais do CNPJ ----------

@dataclass
class Fornecedor:
    cnpj: str
    razao_social: str | None
    nome_fantasia: str | None
    situacao: str | None
    data_situacao: date | None
    data_abertura: date | None
    porte: str | None
    cnae_codigo: str | None
    cnae_descricao: str | None
    municipio: str | None
    uf: str | None
    fonte_url: str


def ler_fornecedor(dados: dict, cnpj: str) -> Fornecedor:
    """Só os campos da empresa. Sócios (qsa), e-mail e telefones são ignorados de propósito."""
    return Fornecedor(
        cnpj=cnpj,
        razao_social=nome_empresa(dados.get("razao_social")),
        nome_fantasia=nome_empresa(dados.get("nome_fantasia")),
        situacao=_texto(dados.get("descricao_situacao_cadastral")),
        data_situacao=_data(dados.get("data_situacao_cadastral")),
        data_abertura=_data(dados.get("data_inicio_atividade")),
        porte=_texto(dados.get("porte") or dados.get("descricao_porte")),
        cnae_codigo=_texto(dados.get("cnae_fiscal")),
        cnae_descricao=_texto(dados.get("cnae_fiscal_descricao")),
        municipio=_texto(dados.get("municipio")),
        uf=_uf(dados.get("uf")),
        fonte_url=BRASILAPI + cnpj,
    )


def consultar_fornecedor(cnpj: str, http: Http = obter_json) -> Fornecedor:
    doc = documento(cnpj)
    if not eh_cnpj(doc):
        raise ErroFonte(f"CNPJ inválido: {cnpj!r}")
    dados = http(BRASILAPI + doc, {})
    if not isinstance(dados, dict):
        raise ErroFonte("a BrasilAPI não devolveu os dados do CNPJ")
    return ler_fornecedor(dados, doc)


# ---------- banco ----------

_COLUNAS_PRECO = ("catmat", "chave_origem", "preco_unitario", "descricao_item", "quantidade", "unidade",
                  "fornecedor_cnpj", "fornecedor_nome", "marca", "orgao", "uasg", "municipio", "uf",
                  "data_compra", "data_resultado", "id_compra", "fonte_url")
_COLUNAS_FORNECEDOR = ("cnpj", "razao_social", "nome_fantasia", "situacao", "data_situacao", "data_abertura",
                       "porte", "cnae_codigo", "cnae_descricao", "municipio", "uf", "fonte_url")


def gravar_precos(conexao, precos: list[PrecoPublico]) -> int:
    """Grava os preços e devolve quantos são novos. Um registro já coletado antes não é duplicado."""
    sql = (f"INSERT INTO precos_publicos ({', '.join(_COLUNAS_PRECO)}) "
           f"VALUES ({', '.join(['%s'] * len(_COLUNAS_PRECO))}) ON CONFLICT (chave_origem) DO NOTHING")
    novos = 0
    with conexao.transaction():
        for preco in precos:
            novos += conexao.execute(sql, [getattr(preco, c) for c in _COLUNAS_PRECO]).rowcount
    return novos


def cnpjs_sem_cadastro(conexao, limite: int | None = None) -> list[str]:
    """CNPJs que aparecem nos preços e ainda não foram consultados na BrasilAPI."""
    sql = ("SELECT DISTINCT p.fornecedor_cnpj FROM precos_publicos p "
           "LEFT JOIN fornecedores f ON f.cnpj = p.fornecedor_cnpj "
           "WHERE p.fornecedor_cnpj IS NOT NULL AND f.cnpj IS NULL ORDER BY 1")
    cnpjs = [linha[0] for linha in conexao.execute(sql).fetchall()]
    return cnpjs[:limite] if limite else cnpjs


def gravar_fornecedor(conexao, fornecedor: Fornecedor) -> None:
    """Grava o fornecedor; se ele já existir, atualiza os dados e a data da consulta."""
    atualizar = ", ".join(f"{c} = EXCLUDED.{c}" for c in _COLUNAS_FORNECEDOR if c != "cnpj")
    sql = (f"INSERT INTO fornecedores ({', '.join(_COLUNAS_FORNECEDOR)}) "
           f"VALUES ({', '.join(['%s'] * len(_COLUNAS_FORNECEDOR))}) "
           f"ON CONFLICT (cnpj) DO UPDATE SET {atualizar}, consultado_em = now()")
    with conexao.transaction():
        conexao.execute(sql, [getattr(fornecedor, c) for c in _COLUNAS_FORNECEDOR])


def resumo(conexao) -> list[tuple]:
    """Por CATMAT: quantos preços, mediana, mínimo, máximo e a última coleta."""
    sql = ("SELECT catmat, count(*), percentile_cont(0.5) WITHIN GROUP (ORDER BY preco_unitario), "
           "min(preco_unitario), max(preco_unitario), max(coletado_em) "
           "FROM precos_publicos GROUP BY catmat ORDER BY catmat")
    return conexao.execute(sql).fetchall()
