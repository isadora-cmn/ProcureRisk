"""RNF05: logs estruturados sem conteúdo sensível.

Registra id da execução, etapa, duração, contagens e categoria de erro.
Nunca registra texto de e-mail, preços, nomes de fornecedor, chaves ou resposta de IA.
"""
from __future__ import annotations

import json
import logging
import sys
import time
import uuid
from contextlib import contextmanager

_log = logging.getLogger("procurerisk")


def configurar(nivel: str = "WARNING") -> None:
    if not _log.handlers:
        h = logging.StreamHandler(sys.stderr)
        h.setFormatter(logging.Formatter("%(message)s"))
        _log.addHandler(h)
    _log.setLevel(getattr(logging, nivel.upper(), logging.WARNING))
    _log.propagate = False


def novo_id_execucao() -> str:
    return "EXE-" + uuid.uuid4().hex[:10].upper()


def evento(execucao: str, etapa: str, **dados) -> None:
    permitidos = {k: v for k, v in dados.items() if isinstance(v, (int, float, bool)) or k in ("status", "erro", "extrator")}
    _log.info(json.dumps({"execucao": execucao, "etapa": etapa, **permitidos}, ensure_ascii=False))


@contextmanager
def etapa(execucao: str, nome: str, **dados):
    inicio = time.perf_counter()
    try:
        yield
    except Exception as e:
        evento(execucao, nome, status="erro", erro=type(e).__name__, ms=round((time.perf_counter() - inicio) * 1000, 1), **dados)
        raise
    evento(execucao, nome, status="ok", ms=round((time.perf_counter() - inicio) * 1000, 1), **dados)
