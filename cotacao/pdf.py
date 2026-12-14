"""Propostas em PDF (anexo de e-mail, orçamento gerado pelo sistema do fornecedor).

Só o texto é extraído; o resultado passa pelo mesmo extrator e pela mesma revisão
humana dos e-mails em .txt. PDF digitalizado (só imagem) não tem texto: o
comprador digita os dados. Requer o extra opcional: pip install -e ".[pdf]".
"""
from __future__ import annotations

import re
from pathlib import Path

LIMITE_PDF_BYTES = 5 * 1024 * 1024
LIMITE_PAGINAS = 20


class ErroPdf(Exception):
    pass


def texto_do_pdf(caminho: Path) -> str:
    if caminho.stat().st_size > LIMITE_PDF_BYTES:
        raise ErroPdf("O PDF passa do limite de 5 MB.")
    return texto_de_bytes(caminho.read_bytes())


def texto_de_bytes(dados: bytes) -> str:
    """Mesmo que texto_do_pdf, para anexos que chegam em memória (Gmail)."""
    import io

    try:
        from pypdf import PdfReader
        from pypdf.errors import PdfReadError
    except ImportError as e:
        raise ErroPdf('Leitura de PDF indisponível: instale com pip install -e ".[pdf]".') from e
    if len(dados) > LIMITE_PDF_BYTES:
        raise ErroPdf("O PDF passa do limite de 5 MB.")
    try:
        leitor = PdfReader(io.BytesIO(dados))
        if leitor.is_encrypted:
            raise ErroPdf("O PDF tem senha.")
        if len(leitor.pages) > LIMITE_PAGINAS:
            raise ErroPdf(f"O PDF tem mais de {LIMITE_PAGINAS} páginas.")
        paginas = [p.extract_text() or "" for p in leitor.pages]
    except ErroPdf:
        raise
    except (PdfReadError, ValueError, KeyError, OSError) as e:
        raise ErroPdf("O arquivo não é um PDF válido.") from e
    texto = re.sub(r"[ \t]+\n", "\n", "\n\n".join(paginas)).strip()
    if not texto:
        raise ErroPdf("O PDF não tem texto (parece digitalizado). Preencha os campos manualmente.")
    return texto
