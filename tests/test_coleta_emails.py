"""Testes da parte de e-mails do robô de coleta (cotacao/coleta_emails.py).

Lê os arquivos de verdade da pasta exemplos/. Os testes que gravam no banco usam a fixture
`conexao` de tests/test_banco.py (esquema temporário, apagado no fim).
"""
from cotacao import banco, coleta, coleta_emails
from tests.test_banco import conexao  # noqa: F401  (fixture reaproveitada)


# ---------- requisições ----------

def test_le_as_requisicoes_dos_exemplos_sem_repetir():
    reqs = {r.codigo: r for r in coleta_emails.ler_requisicoes()}
    assert {"REQ-001", "REQ-002", "REQ-201", "REQ-202", "REQ-203", "REQ-301", "REQ-302", "REQ-303", "REQ-304"} <= set(reqs)
    assert len(reqs) == len(coleta_emails.ler_requisicoes())


def test_requisicao_do_termo_higrometro_tem_catmat_e_requisito():
    req = {r.codigo: r for r in coleta_emails.ler_requisicoes()}["REQ-002"]
    assert req.catmat == "464619"
    assert req.requisitos == [("r1", "Alimentação 9 V")]
    assert req.arquivo_origem == "exemplos/pendencia/requisicao.json"


def test_grava_requisicoes_uma_vez_so(conexao):  # noqa: F811
    reqs = coleta_emails.ler_requisicoes()
    assert coleta_emails.gravar_requisicoes(conexao, reqs) == len(reqs)
    assert coleta_emails.gravar_requisicoes(conexao, reqs) == 0
    assert conexao.execute("SELECT count(*) FROM requisitos").fetchone()[0] == 1


# ---------- e-mails ----------

def _emails():
    return {e.codigo: e for e in coleta_emails.ler_emails()}


def test_le_os_164_emails_do_projeto():
    emails = _emails()
    assert len(emails) == 164
    assert sum(e.natureza == "publico" for e in emails.values()) == 15


def test_email_do_estudo_de_caso():
    e = _emails()["201-01-alfa"]
    assert e.requisicao_codigo == "REQ-201" and e.fornecedor == "Alfa Sensores"
    assert e.remetente.endswith("@alfa-sensores.example>")
    assert "R$ 182,00" in e.corpo and e.natureza == "ficticio"


def test_proposta_publica_tem_fonte_e_link():
    e = _emails()["r01-weg"]
    assert e.natureza == "publico" and e.fornecedor == "WEG"
    assert e.fonte_url.startswith("https://") and "páginas" in e.fonte
    assert all(x.fonte_url for x in _emails().values() if x.natureza == "publico")


def test_anexo_csv_e_pdf_viram_texto():
    emails = _emails()
    assert emails["301-c01-metrion"].texto_anexo                     # CSV
    assert emails["301-p01-termaris"].anexo == "301-p01-termaris.pdf"


def test_fornecedor_pela_primeira_linha():
    emails = _emails()
    assert emails["corpus-e01"].fornecedor == "Alfa Sensores"
    assert emails["corpus-e05"].fornecedor == "Epsilon Instrumentos"
    assert emails["corpus-e18"].fornecedor == "Sigma Ltda"
    assert emails["prd-a"].fornecedor == "Fornecedor A"
    assert emails["corpus-e11"].fornecedor == "corpus e11"            # "Hi team," não é nome


def test_email_de_pasta_liga_com_a_requisicao():
    emails = _emails()
    assert emails["pendencia-delta"].requisicao_codigo == "REQ-002"
    assert emails["corpus-e01"].requisicao_codigo is None


def test_grava_emails_uma_vez_so(conexao):  # noqa: F811
    emails = coleta_emails.ler_emails()
    assert coleta_emails.gravar_emails(conexao, emails) == 164
    assert coleta_emails.gravar_emails(conexao, emails) == 0
    assert conexao.execute("SELECT count(*) FROM emails_propostas WHERE natureza = 'publico' AND fonte_url IS NOT NULL").fetchone()[0] == 15


def test_emails_conversam_com_requisicoes_e_precos(conexao):  # noqa: F811
    from decimal import Decimal
    coleta_emails.gravar_requisicoes(conexao, coleta_emails.ler_requisicoes())
    coleta_emails.gravar_emails(conexao, coleta_emails.ler_emails())
    conexao.execute("INSERT INTO precos_publicos (catmat, preco_unitario, chave_origem, fonte_url) "
                    "VALUES ('464619', 300, 'teste', 'https://exemplo')")
    linha = conexao.execute(
        "SELECT r.codigo, count(DISTINCT e.id), min(p.preco_unitario) FROM requisicoes r "
        "JOIN emails_propostas e ON e.requisicao_codigo = r.codigo "
        "JOIN precos_publicos p ON p.catmat = r.catmat GROUP BY r.codigo").fetchone()
    assert linha == ("REQ-002", 3, Decimal("300"))


def test_comando_emails_no_banco(conexao, monkeypatch, capsys):  # noqa: F811
    esquema = conexao.execute("SELECT current_schema()").fetchone()[0]
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    separador = "&" if "?" in base else "?"
    monkeypatch.setenv("DATABASE_URL", f"{base}{separador}options=-csearch_path%3D{esquema}")
    assert coleta.main(["emails"]) == 0
    primeira = capsys.readouterr().out
    assert "164 e-mail(s) lido(s) (15 público(s), 149 fictício(s)), 164 novo(s) no banco." in primeira
    assert coleta.main(["emails"]) == 0
    assert "0 novo(s) no banco." in capsys.readouterr().out


# ---------- revisão (Alessandra): fictício nunca se mistura com real ----------

def test_requisicoes_de_exemplo_ficam_marcadas_como_ficticias(conexao):  # noqa: F811
    """As requisições dos exemplos são fictícias; as cadastradas de verdade continuam 'real' por padrão."""
    coleta_emails.gravar_requisicoes(conexao, coleta_emails.ler_requisicoes())
    conexao.execute("INSERT INTO requisicoes (codigo, item, quantidade, prazo_maximo_dias) VALUES ('REQ-REAL-1', 'Item real', 1, 5)")
    naturezas = dict(conexao.execute("SELECT codigo, natureza FROM requisicoes").fetchall())
    assert naturezas.pop("REQ-REAL-1") == "real"
    assert set(naturezas.values()) == {"ficticio"}
