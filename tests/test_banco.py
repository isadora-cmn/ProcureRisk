"""Testes do banco PostgreSQL (docs/decisoes/D09-banco-postgresql.md).

Os testes marcados com a fixture `conexao` só rodam com DATABASE_URL_TESTE
definida (no ambiente ou no .env) e com o psycopg instalado. Sem isso, são
pulados e o resto da suíte segue normal.

Cada teste cria um esquema temporário com nome aleatório, aplica as migrações
nele e apaga o esquema no fim. Nenhuma tabela de verdade é tocada.
"""
import uuid
from pathlib import Path

import pytest

from cotacao import banco

TABELAS = {"requisicoes", "requisitos", "propostas", "proposta_requisitos", "evidencias",
           "premissas_risco", "decisoes", "analises", "migracoes_aplicadas"}


# ---------- sem banco: sempre rodam ----------

def test_migracoes_numeradas_e_em_ordem():
    versoes = [versao for versao, _ in banco.migracoes()]
    assert versoes[:3] == ["001", "002", "003"]
    assert versoes == sorted(versoes)


def test_nome_de_migracao_fora_do_padrao_e_recusado(tmp_path):
    (tmp_path / "1_errado.sql").write_text("SELECT 1;", encoding="utf-8")
    with pytest.raises(banco.ErroBanco, match="fora do padrão"):
        banco.migracoes(tmp_path)


def test_sem_database_url_a_mensagem_explica_o_que_fazer(monkeypatch, tmp_path):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(banco.ErroBanco, match="DATABASE_URL"):
        banco.url(arquivo_env=tmp_path / "nao-existe.env")


def test_database_url_vem_do_env(monkeypatch, tmp_path):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    env = tmp_path / ".env"
    env.write_text("# comentário\nDATABASE_URL=postgresql://u:s@localhost/db\n", encoding="utf-8")
    assert banco.url(arquivo_env=env) == "postgresql://u:s@localhost/db"


def test_senha_nunca_aparece_na_mensagem():
    assert "segredo" not in banco.mascarar("postgresql://procurerisk:segredo@localhost:5432/procurerisk")


# ---------- com PostgreSQL ----------

@pytest.fixture
def conexao():
    psycopg = pytest.importorskip("psycopg")
    endereco = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    if not endereco:
        pytest.skip("defina DATABASE_URL_TESTE para rodar os testes do banco")
    esquema = "teste_" + uuid.uuid4().hex[:10]
    with psycopg.connect(endereco) as c:
        c.execute(f'CREATE SCHEMA "{esquema}"')
        c.execute(f'SET search_path TO "{esquema}"')
        c.commit()
        try:
            banco.migrar(c)
            yield c
        finally:
            c.rollback()
            c.execute(f'DROP SCHEMA "{esquema}" CASCADE')
            c.commit()


def nova_requisicao(c, codigo="REQ-T"):
    return c.execute(
        "INSERT INTO requisicoes (codigo, item, quantidade, prazo_maximo_dias) "
        "VALUES (%s, 'Sensor industrial', 100, 10) RETURNING id", (codigo,)).fetchone()[0]


def nova_proposta(c, requisicao_id, **campos):
    dados = {"requisicao_id": requisicao_id, "codigo": "P1", "fornecedor": "Fornecedor A", **campos}
    colunas = ", ".join(dados)
    marcas = ", ".join(["%s"] * len(dados))
    return c.execute(f"INSERT INTO propostas ({colunas}) VALUES ({marcas}) RETURNING id",
                     list(dados.values())).fetchone()[0]


def test_migracoes_criam_todas_as_tabelas(conexao):
    nomes = {linha[0] for linha in conexao.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()").fetchall()}
    assert TABELAS <= nomes


def test_migrar_de_novo_nao_faz_nada(conexao):
    assert banco.migrar(conexao) == []


def test_frete_nao_informado_fica_null_e_nao_zero(conexao):
    """D04: frete "a combinar" nunca vira zero."""
    req = nova_requisicao(conexao)
    sem_frete = nova_proposta(conexao, req, codigo="P1", preco_unitario_centavos=9900, prazo_dias=8)
    gratis = nova_proposta(conexao, req, codigo="P2", preco_unitario_centavos=8000, frete_centavos=0)
    linhas = dict(conexao.execute("SELECT id, frete_centavos FROM propostas").fetchall())
    assert linhas[sem_frete] is None
    assert linhas[gratis] == 0


def test_quantidade_zero_e_recusada(conexao):
    psycopg = pytest.importorskip("psycopg")
    with pytest.raises(psycopg.errors.CheckViolation):
        conexao.execute("INSERT INTO requisicoes (codigo, item, quantidade, prazo_maximo_dias) "
                        "VALUES ('REQ-0', 'Item', 0, 10)")


def test_cnpj_sem_pontuacao_e_alfanumerico_aceito(conexao):
    psycopg = pytest.importorskip("psycopg")
    req = nova_requisicao(conexao)
    nova_proposta(conexao, req, codigo="P1", cnpj="33000167000101")
    nova_proposta(conexao, req, codigo="P2", cnpj="12ABC34501DE35")
    with pytest.raises(psycopg.errors.CheckViolation):
        nova_proposta(conexao, req, codigo="P3", cnpj="33.000.167/0001-01")


def test_probabilidade_fora_de_0_a_1_e_recusada(conexao):
    psycopg = pytest.importorskip("psycopg")
    prop = nova_proposta(conexao, nova_requisicao(conexao))
    with pytest.raises(psycopg.errors.CheckViolation):
        conexao.execute("INSERT INTO premissas_risco (proposta_id, probabilidade_atraso) VALUES (%s, 1.5)", (prop,))


def test_um_trecho_por_campo_em_cada_proposta(conexao):
    psycopg = pytest.importorskip("psycopg")
    prop = nova_proposta(conexao, nova_requisicao(conexao))
    sql = "INSERT INTO evidencias (proposta_id, campo, trecho, origem) VALUES (%s, 'preco', %s, 'extrator')"
    conexao.execute(sql, (prop, "R$ 99,00 cada"))
    with pytest.raises(psycopg.errors.UniqueViolation):
        conexao.execute(sql, (prop, "R$ 98,00"))


def test_apagar_requisicao_apaga_propostas_evidencias_e_riscos(conexao):
    req = nova_requisicao(conexao)
    prop = nova_proposta(conexao, req)
    conexao.execute("INSERT INTO evidencias (proposta_id, campo, origem) VALUES (%s, 'prazo', 'manual')", (prop,))
    conexao.execute("INSERT INTO premissas_risco (proposta_id, probabilidade_atraso, perda_centavos, fonte) "
                    "VALUES (%s, 0.30, 2000000, 'Hipótese de demonstração')", (prop,))
    conexao.execute("DELETE FROM requisicoes WHERE id = %s", (req,))
    for tabela in ("propostas", "evidencias", "premissas_risco"):
        assert conexao.execute(f"SELECT count(*) FROM {tabela}").fetchone()[0] == 0


def test_migracao_com_erro_nao_deixa_nada_pela_metade(conexao, tmp_path):
    (tmp_path / "001_ok.sql").write_text("CREATE TABLE ok_temporaria (id INT);", encoding="utf-8")
    (tmp_path / "002_quebrada.sql").write_text(
        "CREATE TABLE meio_caminho (id INT);\nSELECT * FROM tabela_que_nao_existe;", encoding="utf-8")
    conexao.execute("DROP TABLE migracoes_aplicadas")
    conexao.commit()
    with pytest.raises(banco.ErroBanco, match="002_quebrada.sql"):
        banco.migrar(conexao, Path(tmp_path))
    nomes = {linha[0] for linha in conexao.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()").fetchall()}
    assert "ok_temporaria" in nomes
    assert "meio_caminho" not in nomes


def test_probabilidade_guarda_6_casas_como_a_plataforma(conexao):
    """A plataforma e o motor usam milionésimos (risk.ESCALA_P). O banco não pode arredondar p."""
    from decimal import Decimal
    prop = nova_proposta(conexao, nova_requisicao(conexao))
    conexao.execute("INSERT INTO premissas_risco (proposta_id, probabilidade_atraso) VALUES (%s, %s)",
                    (prop, Decimal("0.123456")))
    p = conexao.execute("SELECT probabilidade_atraso FROM premissas_risco").fetchone()[0]
    assert p == Decimal("0.123456")
