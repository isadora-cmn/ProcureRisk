"""Propostas em PDF: texto extraído segue o mesmo caminho do e-mail; digitalizado não vira dado."""
import pytest

from cotacao.cli import ler_emails, main
from cotacao.extractors import ExtratorLocal
from cotacao.pdf import ErroPdf, texto_do_pdf

from .conftest import EXEMPLOS

PASTA = EXEMPLOS / "pdf"


def test_pdf_com_texto():
    t = texto_do_pdf(PASTA / "emails" / "b-orcamento.pdf")
    assert "Preço unitário: R$ 119,00" in t and "Prazo de entrega: 5 dias" in t


def test_pdf_digitalizado_da_erro_claro():
    with pytest.raises(ErroPdf, match="digitalizado"):
        texto_do_pdf(PASTA / "emails" / "c-digitalizado.pdf")


def test_arquivo_que_nao_e_pdf(tmp_path):
    f = tmp_path / "falso.pdf"
    f.write_bytes(b"isto nao e um pdf")
    with pytest.raises(ErroPdf):
        texto_do_pdf(f)


def test_pasta_mista_txt_e_pdf():
    lidos = {n: (t, e) for n, t, e in ler_emails(PASTA / "emails")}
    assert set(lidos) == {"a.txt", "b-orcamento.pdf", "c-digitalizado.pdf"}
    assert lidos["b-orcamento.pdf"][1] is None and lidos["c-digitalizado.pdf"][0] is None


def test_validade_do_orcamento_nao_vira_quantidade():
    r = ExtratorLocal().extrair("Orçamento válido por 15 dias.\nQuantidade: 100 sensores\nPreço R$ 1,00 cada", "x.txt")
    assert r.campos["quantidade"].valor == "100"
    r = ExtratorLocal().extrair("Prazo de 20 dias. Preço R$ 1,00 cada", "x.txt")
    assert r.campos["quantidade"].valor is None


def test_cli_recomenda_a_partir_do_pdf(capsys):
    codigo = main([str(PASTA / "requisicao.json"), str(PASTA / "emails"), "--riscos", str(PASTA / "riscos.json"), "--confirmar-tudo"])
    out = capsys.readouterr().out
    assert codigo == 0
    assert "B: R$ 12.000,00 | 5 dias | VÁLIDA" in out
    assert "Recomendação no cenário hipotético: B" in out and "RESULTADO PROVISÓRIO" in out
