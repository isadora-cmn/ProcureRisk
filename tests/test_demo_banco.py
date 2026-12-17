"""Cópia pública do banco para a demonstração online (cotacao/demo_banco.py e site/assets/demo/banco)."""
import json
import re
from pathlib import Path

import pytest

from cotacao.demo_banco import NOME_OMITIDO, nome_publico, sem_telefone

PASTA = Path(__file__).resolve().parent.parent / "site" / "assets" / "demo" / "banco"


@pytest.mark.parametrize("nome", ["41.478.572 LEANDRO DE OLIVEIRA SILVA", "41478572 FULANA DE TAL", "ANTONIO MARCOS SOARES DA SILVA"])
def test_nome_de_pessoa_some(nome):
    assert nome_publico(nome) == NOME_OMITIDO


@pytest.mark.parametrize("nome", ["CAIAN LTDA", "INSTRULABOR CALIBRACAO E MANUTENCAO EIRELI", "N.H.NETO COMERCIO DE INSTRUMENTOS DE MEDICAO"])
def test_empresa_fica(nome):
    assert nome_publico(nome) == nome


def test_telefone_vira_pontos():
    assert sem_telefone("Telefone: (27) 3335-2282, cel 27 99876-5432") == "Telefone: (••) ••••-••••, cel •• •••••-••••"
    assert sem_telefone("CEP 29075-910") == "CEP 29075-910"


@pytest.mark.skipif(not PASTA.exists(), reason="cópia ainda não gerada")
def test_copia_publicada_sem_dado_pessoal():
    cpf = re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b")
    fone = re.compile(r"\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b")
    email = re.compile(r"[\w.%+-]+@[\w-]+\.[\w.]{2,}")
    for arq in PASTA.glob("*.json"):
        texto = arq.read_text(encoding="utf-8")
        assert not cpf.search(texto), arq.name
        assert not fone.search(texto), arq.name
        assert not email.search(texto), arq.name
        assert "analises" not in json.loads(texto), arq.name   # análises de quem usa nunca entram
    nomes = [f["razaoSocial"] for f in json.loads((PASTA / "fornecedores.json").read_text(encoding="utf-8"))["fornecedores"]]
    assert not any(re.match(r"\d{2}\.\d{3}\.\d{3}\s", n or "") for n in nomes)
    reais = json.loads((PASTA / "emails-reais.json").read_text(encoding="utf-8"))["emails"]
    simulados = json.loads((PASTA / "emails-simulados-REQ-001.json").read_text(encoding="utf-8"))["emails"]
    assert all(e["requisicao"].upper().startswith("REQ-PUB") for e in reais)          # modos não se misturam
    assert not any(e["requisicao"].upper().startswith("REQ-PUB") for e in simulados)
