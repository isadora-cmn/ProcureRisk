"""PDF mínimo de uma página, sem dependências: texto (6 fontes padrão), retângulos e linhas.

Usado só para gerar as propostas fictícias. As fontes são as 14 padrão do PDF (Helvetica, Times,
Courier), com acentos pela codificação WinAnsi (cp1252).
"""
from __future__ import annotations

FONTES = {"H": "Helvetica", "HB": "Helvetica-Bold", "T": "Times-Roman", "TB": "Times-Bold",
          "C": "Courier", "CB": "Courier-Bold"}
_LARG = {"H": 0.50, "HB": 0.54, "T": 0.45, "TB": 0.48, "C": 0.60, "CB": 0.60}


def largura(s: str, tam: float, fonte: str = "H") -> float:
    """Largura aproximada do texto em pontos (bom o bastante para quebrar linhas e alinhar)."""
    return len(s) * tam * _LARG[fonte]


def quebrar(s: str, largura_max: float, tam: float, fonte: str = "H") -> list[str]:
    linhas, atual = [], ""
    for palavra in s.split():
        teste = f"{atual} {palavra}".strip()
        if atual and largura(teste, tam, fonte) > largura_max:
            linhas.append(atual)
            atual = palavra
        else:
            atual = teste
    if atual:
        linhas.append(atual)
    return linhas


class Pagina:
    LARGURA, ALTURA = 595, 842

    def __init__(self):
        self.c = bytearray()

    @staticmethod
    def _esc(s: str) -> bytes:
        return s.encode("cp1252", "replace").replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")

    def texto(self, x, y, s, tam=10, fonte="H", cor=(0.1, 0.1, 0.1), direita=False, centro=False):
        if direita:
            x -= largura(s, tam, fonte)
        elif centro:
            x -= largura(s, tam, fonte) / 2
        self.c += b"BT %.3f %.3f %.3f rg /%s %.1f Tf 1 0 0 1 %.1f %.1f Tm (%s) Tj ET\n" % (
            *cor, fonte.encode(), tam, x, y, self._esc(s))

    def paragrafo(self, x, y, s, largura_max, tam=10, fonte="H", cor=(0.1, 0.1, 0.1), entre=None) -> float:
        """Escreve com quebra de linha e devolve o y abaixo do último texto."""
        entre = entre or tam * 1.35
        for linha in quebrar(s, largura_max, tam, fonte):
            self.texto(x, y, linha, tam, fonte, cor)
            y -= entre
        return y

    def ret(self, x, y, w, h, cor=None, borda=None, espessura=0.8):
        if cor:
            self.c += b"%.3f %.3f %.3f rg %.1f %.1f %.1f %.1f re f\n" % (*cor, x, y, w, h)
        if borda:
            self.c += b"%.3f %.3f %.3f RG %.2f w %.1f %.1f %.1f %.1f re S\n" % (*borda, espessura, x, y, w, h)

    def linha(self, x1, y1, x2, y2, cor=(0.7, 0.7, 0.7), espessura=0.8, tracejada=False):
        self.c += (b"[2 2] 0 d " if tracejada else b"") + b"%.3f %.3f %.3f RG %.2f w %.1f %.1f m %.1f %.1f l S" % (
            *cor, espessura, x1, y1, x2, y2) + (b" [] 0 d\n" if tracejada else b"\n")

    def pdf(self, com_texto: bool = True) -> bytes:
        fontes = b" ".join(b"/%s %d 0 R" % (k.encode(), 5 + i) for i, k in enumerate(FONTES))
        objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R"
                + (b" /Resources << /Font << " + fontes + b" >> >>" if com_texto else b" /Resources << >>") + b" >>",
                b"<< /Length %d >>\nstream\n" % len(self.c) + bytes(self.c) + b"\nendstream"]
        if com_texto:
            objs += [b"<< /Type /Font /Subtype /Type1 /BaseFont /%s /Encoding /WinAnsiEncoding >>" % n.encode()
                     for n in FONTES.values()]
        out, offs = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"), []
        for i, o in enumerate(objs, start=1):
            offs.append(len(out))
            out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
        xref = len(out)
        out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
        for o in offs:
            out += b"%010d 00000 n \n" % o
        out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
        return bytes(out)
