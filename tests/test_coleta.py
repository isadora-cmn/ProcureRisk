"""Testes da coleta de dados públicos (cotacao/coleta.py, docs/coleta-dados-publicos.md).

Nenhum teste acessa a internet: as respostas das APIs são gravadas aqui, com os nomes de
campos do manual da API do Compras.gov.br e da BrasilAPI. Os testes que gravam no banco
usam a mesma fixture `conexao` de tests/test_banco.py (esquema temporário, apagado no fim).
"""
import time
import urllib.parse
from dataclasses import asdict
from datetime import datetime, timezone
from decimal import Decimal

import pytest

from cotacao import banco, coleta
from cotacao.fontes import ErroFonte
from tests.test_banco import conexao  # noqa: F401  (fixture reaproveitada)

CATMAT = "464619"


def compra(**campos):
    base = {"idCompra": "15000105900012025", "idItemCompra": "1", "numeroItemCompra": 1,
            "descricaoItem": "Termo-higrômetro digital", "codigoItemCatalogo": 464619,
            "siglaUnidadeFornecimento": "UN", "quantidade": 20, "precoUnitario": 289.9,
            "niFornecedor": "33.000.167/0001-01", "nomeFornecedor": "EMPRESA DE INSTRUMENTOS LTDA",
            "marca": "Marca X", "codigoUasg": "150001", "nomeUasg": "UASG Teste", "nomeOrgao": "Órgão de Teste",
            "municipio": "Brasília", "estado": "DF", "dataCompra": "2025-03-01", "dataResultado": "2025-03-10T00:00:00"}
    base.update(campos)
    return base


RESPOSTA = {"resultado": [
    compra(),
    compra(idItemCompra="2", precoUnitario=0.0345, niFornecedor="123.456.789-09", nomeFornecedor="Maria da Silva"),
    compra(idItemCompra="3", precoUnitario=150, niFornecedor="11222333000181", nomeFornecedor="JOAO PEREIRA 12345678909"),
    compra(idItemCompra="4", precoUnitario=0),
    compra(idItemCompra="5", precoUnitario=None),
    compra(idItemCompra="6", codigoItemCatalogo=999999),
], "totalRegistros": 6, "totalPaginas": 1, "paginasRestantes": 0}


def http_fixo(resposta):
    chamadas = []

    def http(url, cabecalhos):
        chamadas.append(url)
        return resposta
    http.chamadas = chamadas
    return http


# ---------- leitura das fontes: sempre rodam ----------

def test_consulta_usa_os_parametros_da_api_atual():
    """A API atual exige tipo e codigo (sem eles responde 404), como já faz site/servidor.py."""
    consulta = urllib.parse.parse_qs(urllib.parse.urlsplit(coleta.url_precos(CATMAT, 2)).query)
    assert consulta["tipo"] == ["codigoItemCatalogo"]
    assert consulta["codigo"] == [CATMAT]
    assert consulta["pagina"] == ["2"]
    assert "codigoItemCatalogo" not in consulta


def test_consulta_igual_a_da_plataforma():
    from cotacao import fontes
    capturada = []

    def http(url, cabecalhos):
        capturada.append(url)
        return {"resultado": [{"precoUnitario": 10}]}
    fontes.precos_publicos(CATMAT, http=http)
    plataforma = urllib.parse.parse_qs(urllib.parse.urlsplit(capturada[0]).query)
    coleta_q = urllib.parse.parse_qs(urllib.parse.urlsplit(coleta.url_precos(CATMAT, 1)).query)
    assert {k: plataforma[k] for k in ("tipo", "codigo")} == {k: coleta_q[k] for k in ("tipo", "codigo")}


def test_le_os_campos_da_compra():
    precos = coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)
    p = precos[0]
    assert p.preco_unitario == Decimal("289.9")
    assert p.fornecedor_cnpj == "33000167000101"
    assert p.orgao == "Órgão de Teste" and p.uf == "DF"
    assert str(p.data_resultado) == "2025-03-10"
    assert p.fonte_url.startswith("https://dadosabertos.compras.gov.br/")


def test_pessoa_fisica_nao_guarda_nome_nem_cpf():
    pf = coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)[1]
    assert pf.fornecedor_cnpj is None
    assert pf.fornecedor_nome == coleta.PF_NOME
    assert "12345678909" not in str(asdict(pf)) and "Maria" not in str(asdict(pf))


def test_nome_de_mei_perde_os_digitos_do_cpf():
    mei = coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)[2]
    assert mei.fornecedor_nome == "JOAO PEREIRA"


def test_preco_zero_ausente_ou_de_outro_codigo_e_descartado():
    assert len(coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)) == 3


def test_preco_guarda_todas_as_casas_sem_float():
    assert coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)[1].preco_unitario == Decimal("0.0345")


def test_catmat_invalido_e_recusado_sem_chamar_a_api():
    http = http_fixo(RESPOSTA)
    for codigo in ("", "abc", "46.4619", "1234567890"):
        with pytest.raises(ErroFonte):
            coleta.coletar_precos(codigo, http=http, pausa=0)
    assert http.chamadas == []


def test_paginacao_para_quando_a_fonte_acaba():
    paginas = {1: {"resultado": [compra(idItemCompra=str(i)) for i in range(coleta.TAMANHO_PAGINA)], "paginasRestantes": 1},
               2: {"resultado": [compra(idItemCompra="x")], "paginasRestantes": 0}}

    def http(url, cabecalhos):
        return paginas[int(urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["pagina"][0])]
    assert len(coleta.coletar_precos(CATMAT, http=http, paginas=5, pausa=0)) == coleta.TAMANHO_PAGINA + 1


BRASILAPI = {"cnpj": "33000167000101", "razao_social": "EMPRESA DE INSTRUMENTOS LTDA", "nome_fantasia": "",
             "descricao_situacao_cadastral": "ATIVA", "data_situacao_cadastral": "2005-11-03",
             "data_inicio_atividade": "1966-09-28", "porte": "DEMAIS", "cnae_fiscal": 2651500,
             "cnae_fiscal_descricao": "Fabricação de aparelhos de medida", "municipio": "BRASILIA", "uf": "DF",
             "qsa": [{"nome_socio": "FULANO DE TAL", "cnpj_cpf_do_socio": "***123456**"}],
             "email": "contato@empresa.com.br", "ddd_telefone_1": "6133334444"}


def test_fornecedor_sem_socios_e_sem_telefone():
    f = coleta.consultar_fornecedor("33.000.167/0001-01", http=http_fixo(BRASILAPI))
    texto = str(asdict(f))
    assert f.situacao == "ATIVA" and f.cnae_codigo == "2651500" and f.uf == "DF"
    assert "FULANO" not in texto and "6133334444" not in texto


def test_fornecedor_guarda_o_email_comercial_generico():
    f = coleta.consultar_fornecedor("33.000.167/0001-01", http=http_fixo(BRASILAPI))
    assert f.email_comercial == "contato@empresa.com.br"


@pytest.mark.parametrize("email,esperado", [
    ("contato@empresa.com.br", "contato@empresa.com.br"),
    ("Vendas@Empresa.COM.BR", "vendas@empresa.com.br"),
    ("comercial01@metalurgica.ind.br", "comercial01@metalurgica.ind.br"),
    ("sac@loja.com", "sac@loja.com"),
    ("joao.silva@empresa.com.br", None),
    ("maria@empresa.com.br", None),
    ("vendas@gmail.com", None),
    ("contato@hotmail.com", None),
    ("contabil123@uol.com.br", None),
    ("sem-arroba", None),
    ("", None),
    (None, None),
])
def test_email_so_fica_se_for_generico_e_de_dominio_proprio(email, esperado):
    assert coleta.email_comercial(email) == esperado


def test_email_pessoal_da_brasilapi_nao_e_gravado():
    dados = dict(BRASILAPI, email="fulano.detal@gmail.com")
    f = coleta.consultar_fornecedor("33000167000101", http=http_fixo(dados))
    assert f.email_comercial is None and "fulano" not in str(asdict(f)).lower()


def test_cnpj_invalido_nao_consulta_a_brasilapi():
    http = http_fixo(BRASILAPI)
    with pytest.raises(ErroFonte):
        coleta.consultar_fornecedor("123", http=http)
    assert http.chamadas == []


# ---------- gravação no banco: só com DATABASE_URL_TESTE ----------

def test_migracao_005_cria_as_tabelas(conexao):  # noqa: F811
    nomes = {linha[0] for linha in conexao.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()").fetchall()}
    assert {"fornecedores", "precos_publicos"} <= nomes


def test_coletar_de_novo_nao_duplica(conexao):  # noqa: F811
    precos = coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)
    assert coleta.gravar_precos(conexao, precos) == 3
    assert coleta.gravar_precos(conexao, precos) == 0
    assert conexao.execute("SELECT count(*) FROM precos_publicos").fetchone()[0] == 3


def test_banco_guarda_o_preco_exato(conexao):  # noqa: F811
    coleta.gravar_precos(conexao, coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0))
    menor = conexao.execute("SELECT min(preco_unitario) FROM precos_publicos").fetchone()[0]
    assert menor == Decimal("0.0345")


def test_fornecedores_pendentes_e_gravacao(conexao):  # noqa: F811
    coleta.gravar_precos(conexao, coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0))
    assert coleta.cnpjs_sem_cadastro(conexao) == ["11222333000181", "33000167000101"]
    coleta.gravar_fornecedor(conexao, coleta.consultar_fornecedor("33000167000101", http=http_fixo(BRASILAPI)))
    coleta.gravar_fornecedor(conexao, coleta.consultar_fornecedor("33000167000101", http=http_fixo(BRASILAPI)))
    assert coleta.cnpjs_sem_cadastro(conexao) == ["11222333000181"]
    assert conexao.execute("SELECT count(*) FROM fornecedores").fetchone()[0] == 1
    assert conexao.execute("SELECT email_comercial FROM fornecedores").fetchone()[0] == "contato@empresa.com.br"


def test_resumo_calcula_a_mediana(conexao):  # noqa: F811
    coleta.gravar_precos(conexao, coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0))
    catmat, total, mediana, minimo, maximo, _ = coleta.resumo(conexao)[0]
    assert (catmat, total, mediana, minimo, maximo) == (CATMAT, 3, Decimal("150"), Decimal("0.0345"), Decimal("289.9"))


def test_comando_completo_no_banco(conexao, monkeypatch, capsys):  # noqa: F811
    esquema = conexao.execute("SELECT current_schema()").fetchone()[0]
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    separador = "&" if "?" in base else "?"
    monkeypatch.setenv("DATABASE_URL", f"{base}{separador}options=-csearch_path%3D{esquema}")

    def http(url, cabecalhos):
        return BRASILAPI if "brasilapi" in url else RESPOSTA
    assert coleta.main(["precos", CATMAT], http=http, pausa=0) == 0
    assert coleta.main(["fornecedores"], http=http, pausa=0) == 0
    assert coleta.main(["resumo"], http=http, pausa=0) == 0
    saida = capsys.readouterr().out
    assert "3 preço(s) lido(s), 3 novo(s)" in saida
    assert "2 de 2 fornecedor(es) gravado(s)" in saida
    assert "mediana R$ 150,00" in saida


# ---------- revisão (Alessandra): mediana sem float e CPF só quando é o número inteiro ----------

def test_numero_longo_no_fim_do_nome_nao_e_cortado_como_cpf():
    """Só 11 dígitos soltos no fim são CPF; os últimos 11 de um número maior (ex.: um CNPJ) ficam."""
    assert coleta.nome_empresa("EMPRESA 12345678000190") == "EMPRESA 12345678000190"
    assert coleta.nome_empresa("JOAO PEREIRA 123.456.789-09") == "JOAO PEREIRA"


def test_resumo_mediana_exata_em_decimal(conexao):  # noqa: F811
    """percentile_cont devolve double precision (float); a mediana precisa ser NUMERIC exato (constituição III)."""
    precos = coleta.coletar_precos(CATMAT, http=http_fixo(RESPOSTA), pausa=0)
    coleta.gravar_precos(conexao, [p for p in precos if p.preco_unitario != Decimal("289.9")])
    _, total, mediana, *_ = coleta.resumo(conexao)[0]
    assert total == 2
    assert isinstance(mediana, Decimal) and mediana == Decimal("75.01725")


def test_atualizar_consulta_de_novo_os_ja_cadastrados(conexao, monkeypatch, capsys):  # noqa: F811
    esquema = conexao.execute("SELECT current_schema()").fetchone()[0]
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    separador = "&" if "?" in base else "?"
    monkeypatch.setenv("DATABASE_URL", f"{base}{separador}options=-csearch_path%3D{esquema}")
    sem_email = dict(BRASILAPI, email=None)
    respostas = {"brasilapi": sem_email}

    def http(url, cabecalhos):
        return respostas["brasilapi"] if "brasilapi" in url else RESPOSTA
    coleta.main(["precos", CATMAT], http=http, pausa=0)
    coleta.main(["fornecedores"], http=http, pausa=0)
    assert conexao.execute("SELECT count(*) FROM fornecedores WHERE email_comercial IS NOT NULL").fetchone()[0] == 0
    respostas["brasilapi"] = BRASILAPI
    assert coleta.main(["fornecedores"], http=http, pausa=0) == 0          # sem --atualizar: nada pendente
    assert "0 de 0" in capsys.readouterr().out
    assert coleta.main(["fornecedores", "--atualizar"], http=http, pausa=0) == 0
    assert "2 de 2" in capsys.readouterr().out
    assert conexao.execute("SELECT count(*) FROM fornecedores WHERE email_comercial IS NOT NULL").fetchone()[0] == 2


@pytest.mark.skipif(not hasattr(time, "tzset"), reason="time.tzset só existe em Linux e macOS")
def test_hora_da_coleta_no_fuso_do_computador(monkeypatch):
    # O Supabase devolve as datas em UTC; o resumo mostra a hora de quem está rodando.
    monkeypatch.setenv("TZ", "America/Sao_Paulo")
    time.tzset()
    try:
        assert coleta._hora_local(datetime(2026, 12, 16, 17, 54, tzinfo=timezone.utc)) == "16/12/2026 14:54"
    finally:
        monkeypatch.undo()
        time.tzset()
