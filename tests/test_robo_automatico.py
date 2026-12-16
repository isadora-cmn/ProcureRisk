"""Robô de coleta automático (.github/workflows/robo-coleta.yml).

Confere o arquivo como texto: o endereço do banco vem só do segredo, nunca escrito no arquivo,
e o robô roda os mesmos comandos que a documentação manda rodar à mão."""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
WORKFLOW = (RAIZ / ".github" / "workflows" / "robo-coleta.yml").read_text(encoding="utf-8")
DOC = (RAIZ / "docs" / "banco" / "README.md").read_text(encoding="utf-8")


def test_endereco_do_banco_vem_so_do_segredo():
    assert "DATABASE_URL: ${{ secrets.DATABASE_URL }}" in WORKFLOW
    assert "postgresql://" not in WORKFLOW and "supabase.com" not in WORKFLOW


def test_so_le_o_repositorio():
    assert re.search(r"^permissions:\n  contents: read$", WORKFLOW, re.M)


def test_roda_sozinho_e_tambem_pelo_botao():
    assert re.search(r'cron: "\d+ \d+ \* \* [\d,]+"', WORKFLOW) and "workflow_dispatch:" in WORKFLOW


def test_roda_os_comandos_da_documentacao():
    comandos = ["python -m cotacao.banco migrar", "python -m cotacao.coleta precos 464619 255181",
                "python -m cotacao.coleta fornecedores", "python -m cotacao.coleta emails",
                "python -m cotacao.coleta resumo"]
    for comando in comandos:
        assert comando in WORKFLOW and comando in DOC, comando
