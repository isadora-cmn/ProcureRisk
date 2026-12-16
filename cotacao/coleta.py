"""Robô de coleta: busca dados públicos reais e grava no banco (docs/coleta-dados-publicos.md).

Duas fontes, as mesmas que a plataforma já usa (D08: referência, nunca regra):
- Compras.gov.br, módulo Pesquisa de Preço: quanto órgãos públicos pagaram por um código CATMAT;
- BrasilAPI: dados cadastrais públicos do CNPJ dos fornecedores dessas compras.

Privacidade (LGPD): só ficam dados de empresas. Fornecedor pessoa física é gravado sem
nome e sem documento; sócios e telefones da BrasilAPI nunca são gravados; do e-mail, só o
comercial genérico da empresa (vendas@, contato@...) em domínio próprio; os dígitos de CPF
que costumam aparecer no fim do nome de um MEI são removidos.

Uso (com o banco configurado e migrado; veja docs/decisoes/D09-banco-postgresql.md):
    python -m cotacao.coleta precos 464619 255181    # preços pagos para esses códigos CATMAT
    python -m cotacao.coleta fornecedores             # CNPJs que apareceram nesses preços
    python -m cotacao.coleta fornecedores --atualizar # consulta de novo os já cadastrados
    python -m cotacao.coleta resumo                   # quantos preços e a mediana por CATMAT
    python -m cotacao.coleta emails                   # requisições e e-mails de propostas do projeto
"""
from __future__ import annotations

import argparse
import re
import sys
import time
import urllib.parse
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from . import banco
from .fontes import BRASILAPI, COMPRAS, ErroFonte, Http, obter_json, so_digitos

PAUSA_S = 1.0           # entre chamadas, para não sobrecarregar as APIs do governo
TAMANHO_PAGINA = 100
PF_NOME = "Pessoa física (dado pessoal omitido)"
_CNPJ = re.compile(r"^[0-9A-Z]{12}[0-9]{2}$")          # aceita o CNPJ alfanumérico
_CPF_NO_FIM = re.compile(r"[\s\-]*(?<![\d.\-/])\d{3}\.?\d{3}\.?\d{3}-?\d{2}\s*$")   # só um CPF inteiro, não o fim de um número maior
_EMAIL = re.compile(r"([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})")
# caixas de setor, não de pessoa: só estas ficam (LGPD)
_CAIXAS_GENERICAS = {"vendas", "venda", "comercial", "contato", "contatos", "orcamento", "orcamentos",
                     "cotacao", "cotacoes", "atendimento", "sac", "faleconosco", "licitacao", "licitacoes",
                     "pedidos", "compras", "suporte", "info", "financeiro", "administrativo", "adm", "geral"}
# provedores gratuitos: o endereço é de uma pessoa, não da empresa
_PROVEDORES_GRATUITOS = {"gmail.com", "googlemail.com", "hotmail.com", "hotmail.com.br", "outlook.com",
                         "outlook.com.br", "live.com", "msn.com", "yahoo.com", "yahoo.com.br", "icloud.com",
                         "bol.com.br", "uol.com.br", "terra.com.br", "ig.com.br", "globo.com", "globomail.com",
                         "r7.com", "zipmail.com.br", "protonmail.com", "proton.me", "aol.com"}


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


def email_comercial(valor: Any) -> str | None:
    """E-mail genérico da empresa (vendas@, contato@...) em domínio próprio; qualquer outro vira None.

    E-mail com nome de pessoa (joao.silva@empresa) ou de provedor gratuito (gmail, hotmail...)
    identifica alguém e é dado pessoal pela LGPD: não é guardado.
    """
    achado = _EMAIL.fullmatch(str(valor or "").strip().lower())
    if not achado:
        return None
    caixa, dominio = achado.groups()
    if dominio in _PROVEDORES_GRATUITOS:
        return None
    caixa_sem_numero = re.sub(r"[._-]?\d+$", "", caixa)
    return achado.group(0) if caixa_sem_numero in _CAIXAS_GENERICAS else None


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
    """Mesmos parâmetros de site/servidor.py e cotacao/fontes.py: a API atual exige tipo e codigo.

    O manual em PDF ainda mostra codigoItemCatalogo, mas a documentação viva
    (dadosabertos.compras.gov.br/v3/api-docs) pede tipo=codigoItemCatalogo e codigo=<CATMAT>;
    sem eles a API responde 404.
    """
    consulta = urllib.parse.urlencode({"pagina": pagina, "tamanhoPagina": TAMANHO_PAGINA,
                                       "tipo": "codigoItemCatalogo", "codigo": catmat})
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
    email_comercial: str | None
    fonte_url: str


def ler_fornecedor(dados: dict, cnpj: str) -> Fornecedor:
    """Só os campos da empresa. Sócios (qsa) e telefones são ignorados; do e-mail, só o comercial genérico."""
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
        email_comercial=email_comercial(dados.get("email")),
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
                       "porte", "cnae_codigo", "cnae_descricao", "municipio", "uf", "email_comercial", "fonte_url")


def gravar_precos(conexao, precos: list[PrecoPublico]) -> int:
    """Grava os preços e devolve quantos são novos. Um registro já coletado antes não é duplicado:
    só o visto_em (última vez que a fonte devolveu o preço) é renovado. O coletado_em guarda a chegada."""
    # xmax = 0 só na linha recém-inserida; na atualizada por ON CONFLICT ele é diferente de 0.
    sql = (f"INSERT INTO precos_publicos ({', '.join(_COLUNAS_PRECO)}) "
           f"VALUES ({', '.join(['%s'] * len(_COLUNAS_PRECO))}) "
           "ON CONFLICT (chave_origem) DO UPDATE SET visto_em = now() RETURNING (xmax = 0)")
    novos = 0
    with conexao.transaction():
        for preco in precos:
            inserido = conexao.execute(sql, [getattr(preco, c) for c in _COLUNAS_PRECO]).fetchone()[0]
            novos += int(inserido)
    return novos


def cnpjs_sem_cadastro(conexao, limite: int | None = None) -> list[str]:
    """CNPJs que aparecem nos preços e ainda não foram consultados na BrasilAPI."""
    sql = ("SELECT DISTINCT p.fornecedor_cnpj FROM precos_publicos p "
           "LEFT JOIN fornecedores f ON f.cnpj = p.fornecedor_cnpj "
           "WHERE p.fornecedor_cnpj IS NOT NULL AND f.cnpj IS NULL ORDER BY 1")
    cnpjs = [linha[0] for linha in conexao.execute(sql).fetchall()]
    return cnpjs[:limite] if limite else cnpjs


def cnpjs_cadastrados(conexao, limite: int | None = None) -> list[str]:
    """CNPJs já gravados, do consultado há mais tempo para o mais recente (para --atualizar)."""
    cnpjs = [linha[0] for linha in conexao.execute(
        "SELECT cnpj FROM fornecedores ORDER BY consultado_em, cnpj").fetchall()]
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
    # Mediana exata em NUMERIC: média dos dois valores do meio (percentile_cont devolveria float).
    sql = ("SELECT catmat, count(*), (percentile_disc(0.5) WITHIN GROUP (ORDER BY preco_unitario) "
           "+ percentile_disc(0.5) WITHIN GROUP (ORDER BY preco_unitario DESC)) / 2, "
           "min(preco_unitario), max(preco_unitario), max(visto_em) "
           "FROM precos_publicos GROUP BY catmat ORDER BY catmat")
    return conexao.execute(sql).fetchall()


# ---------- linha de comando ----------

def _reais(valor: Any) -> str:
    texto = f"{Decimal(str(valor)).quantize(Decimal('0.01')):,.2f}"
    return "R$ " + texto.replace(",", "X").replace(".", ",").replace("X", ".")


def _hora_local(quando) -> str:
    """Hora no fuso do computador: o Supabase responde em UTC (17:54 em vez de 14:54 em Brasília)."""
    return f"{quando.astimezone():%d/%m/%Y %H:%M}"


def main(argv: list[str] | None = None, http: Http = obter_json, pausa: float = PAUSA_S) -> int:
    parser = argparse.ArgumentParser(prog="python -m cotacao.coleta",
                                     description="Robô de coleta: busca dados públicos reais (Compras.gov.br e BrasilAPI) e grava no banco.")
    comandos = parser.add_subparsers(dest="comando", required=True)
    p_precos = comandos.add_parser("precos", help="preços pagos por órgãos públicos para códigos CATMAT")
    p_precos.add_argument("catmat", nargs="+", help="um ou mais códigos CATMAT, ex.: 464619")
    p_precos.add_argument("--paginas", type=int, default=3, help="páginas de 100 registros por código (padrão: 3)")
    p_forn = comandos.add_parser("fornecedores", help="consulta na BrasilAPI os CNPJs que apareceram nos preços")
    p_forn.add_argument("--limite", type=int, default=50, help="máximo de CNPJs por vez (padrão: 50)")
    p_forn.add_argument("--atualizar", action="store_true",
                        help="consulta de novo os fornecedores já cadastrados (ex.: para trazer o e-mail comercial)")
    comandos.add_parser("resumo", help="quantos preços e a mediana por CATMAT")
    comandos.add_parser("emails", help="carrega as requisições e os e-mails de propostas do projeto (fictícios e públicos)")
    args = parser.parse_args(argv)

    try:
        with banco.conectar() as conexao:
            faltam = {versao for versao, _ in banco.migracoes()} - banco.aplicadas(conexao)
            if faltam:
                print("Erro: o banco não está em dia. Rode antes: python -m cotacao.banco migrar", file=sys.stderr)
                return 1

            if args.comando == "precos":
                for i, codigo in enumerate(args.catmat):
                    if i:
                        time.sleep(pausa)
                    try:
                        precos = coletar_precos(codigo, http=http, paginas=args.paginas, pausa=pausa)
                    except ErroFonte as erro:
                        print(f"CATMAT {codigo}: {erro}", file=sys.stderr)
                        continue
                    novos = gravar_precos(conexao, precos)
                    print(f"CATMAT {codigo}: {len(precos)} preço(s) lido(s), {novos} novo(s) no banco.")

            elif args.comando == "fornecedores":
                pendentes = (cnpjs_cadastrados(conexao, args.limite) if args.atualizar
                             else cnpjs_sem_cadastro(conexao, args.limite))
                gravados = 0
                for i, cnpj in enumerate(pendentes):
                    if i:
                        time.sleep(pausa)
                    try:
                        gravar_fornecedor(conexao, consultar_fornecedor(cnpj, http=http))
                        gravados += 1
                    except ErroFonte as erro:
                        print(f"CNPJ {cnpj}: {erro}", file=sys.stderr)
                print(f"{gravados} de {len(pendentes)} fornecedor(es) gravado(s).")

            elif args.comando == "emails":
                from . import coleta_emails
                requisicoes = coleta_emails.ler_requisicoes()
                novas = coleta_emails.gravar_requisicoes(conexao, requisicoes)
                print(f"{len(requisicoes)} requisição(ões) lida(s), {novas} nova(s) no banco.")
                emails = coleta_emails.ler_emails()
                novos = coleta_emails.gravar_emails(conexao, emails)
                publicos = sum(e.natureza == "publico" for e in emails)
                print(f"{len(emails)} e-mail(s) lido(s) ({publicos} público(s), {len(emails) - publicos} fictício(s)), "
                      f"{novos} novo(s) no banco.")

            else:
                linhas = resumo(conexao)
                if not linhas:
                    print("Ainda não há preços no banco. Rode: python -m cotacao.coleta precos 464619")
                for catmat, total, mediana, minimo, maximo, quando in linhas:
                    print(f"CATMAT {catmat}: {total} preço(s), mediana {_reais(mediana)} "
                          f"(de {_reais(minimo)} a {_reais(maximo)}), última coleta em {_hora_local(quando)}")
            return 0
    except banco.ErroBanco as erro:
        print(f"Erro: {erro}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
