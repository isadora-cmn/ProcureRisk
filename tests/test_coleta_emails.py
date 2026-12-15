"""Testes da parte de e-mails do robô de coleta (cotacao/coleta_emails.py).

Lê os arquivos de verdade da pasta exemplos/. Os testes que gravam no banco usam a fixture
`conexao` de tests/test_banco.py (esquema temporário, apagado no fim).
"""
from cotacao import coleta_emails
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
