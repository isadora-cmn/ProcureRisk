"""Grava as leituras da Cota para os e-mails de exemplo da plataforma (modo demonstração).

No site online (Vercel) não há IA local. Para a demonstração mostrar o agente de verdade, a Cota
lê aqui, uma vez, os e-mails de exemplo de site/assets/js/app/dados.js, e o resultado vai para
site/assets/demo/cota-leituras.json. O navegador acha a leitura pelo texto exato do e-mail.

Uso (com o Ollama ligado):
    python -m cotacao.demo_cota
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

from .extractors import conferir_evidencias
from .extrator_ia import ExtratorCota

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "site" / "assets" / "js" / "app" / "dados.js"
SAIDA = RAIZ / "site" / "assets" / "demo" / "cota-leituras.json"
_EMAIL = re.compile(r"\{\s*arquivo:\s*'([^']*)',\s*texto:\s*'((?:[^'\\]|\\.)*)'\s*\}")


def _js_str(s: str) -> str:
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t", "r": "\r"}.get(m.group(1), m.group(1)), s)


def chave(texto: str) -> str:
    """FNV-1a de 32 bits sobre as unidades UTF-16 do texto, igual ao demo.js."""
    s = texto.replace("\r\n", "\n").strip()
    h = 0x811C9DC5
    b = s.encode("utf-16-le")
    for i in range(0, len(b), 2):
        h ^= b[i] | (b[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def emails_de_exemplo() -> list[tuple[str, str]]:
    return [(arq, _js_str(txt)) for arq, txt in _EMAIL.findall(DADOS.read_text(encoding="utf-8"))]


def main() -> None:
    ex = ExtratorCota()
    saida: dict[str, dict] = {}
    for arquivo, texto in emails_de_exemplo():
        t0 = time.time()
        res = conferir_evidencias(ex.extrair(texto, arquivo), texto)
        seg = round(time.time() - t0, 1)
        saida[chave(texto)] = {"arquivo": arquivo, "segundos": seg, "avisos": res.avisos,
                               "campos": {k: {"valor": c.valor, "evidencia": c.evidencia} for k, c in (res.campos or {}).items()}}
        print(f"{arquivo:12} {seg:>5}s  " + "  ".join(f"{k}={c.valor}" for k, c in (res.campos or {}).items() if c.valor), flush=True)
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    SAIDA.write_text(json.dumps(saida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(saida)} leituras gravadas em {SAIDA.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
