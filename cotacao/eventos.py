"""Registro de eventos do Chronos no PostgreSQL (specs/004-chronos-melhorias, melhoria 4).

O navegador continua sendo a fonte: tempo.js grava cada mudança no registro local e, quando a
plataforma está aberta pelo servidor local com banco configurado, manda uma cópia para cá.
A tabela é só de acréscimo (migração 008): gravar o mesmo evento de novo não muda nada.
"""
from __future__ import annotations

import json
from datetime import datetime

TIPOS = {
    "requisicao_criada", "requisicao_alterada", "proposta_recebida", "proposta_removida",
    "campo_preenchido", "preco_alterado", "campo_alterado", "proposta_revisada",
    "proposta_excluida", "proposta_reincluida", "risco_informado", "risco_alterado",
    "decisao_registrada", "estado_conhecido",
}
ORIGENS = {"registrado", "demonstracao"}
MAX_POR_ENVIO = 200


class EventoInvalido(ValueError):
    """Mensagem pronta para devolver a quem enviou."""


def _data(valor, nome: str, obrigatoria: bool) -> datetime | None:
    if valor in (None, ""):
        if obrigatoria:
            raise EventoInvalido(f"Falta {nome}.")
        return None
    try:
        return datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
    except ValueError as erro:
        raise EventoInvalido(f"{nome} inválida: {valor!r}.") from erro


def validar(ev: dict) -> tuple:
    """Confere um evento e devolve a linha a gravar. Recusa o que não veio do registro local."""
    if not isinstance(ev, dict):
        raise EventoInvalido("Cada evento deve ser um objeto.")
    ident, analise = str(ev.get("id") or ""), str(ev.get("analiseId") or "")
    if not ident or len(ident) > 200 or not analise or len(analise) > 100:
        raise EventoInvalido("Evento sem id ou sem analiseId.")
    seq = ev.get("seq")
    if not isinstance(seq, int) or isinstance(seq, bool) or seq <= 0:
        raise EventoInvalido(f"Evento {ident}: seq inválido.")
    if ev.get("tipo") not in TIPOS:
        raise EventoInvalido(f"Evento {ident}: tipo desconhecido.")
    origem = ev.get("origem")
    if origem not in ORIGENS:
        raise EventoInvalido(f"Evento {ident}: só eventos registrados no navegador são aceitos.")
    natureza = "ficticio" if origem == "demonstracao" else "real"
    return (ident, analise, seq, ev["tipo"], origem, natureza,
            _data(ev.get("dataConhecimento"), "dataConhecimento", True),
            _data(ev.get("dataEfetiva"), "dataEfetiva", False),
            str(ev.get("autor") or "")[:200] or None, str(ev.get("versaoRegras") or "")[:20] or None,
            json.dumps(ev, ensure_ascii=False))


def gravar(conexao, eventos: list) -> int:
    """Grava os eventos que ainda não estão no banco. Devolve quantos entraram agora."""
    if not isinstance(eventos, list):
        raise EventoInvalido("Envie uma lista de eventos.")
    if len(eventos) > MAX_POR_ENVIO:
        raise EventoInvalido(f"No máximo {MAX_POR_ENVIO} eventos por envio.")
    linhas = [validar(ev) for ev in eventos]  # valida tudo antes de gravar qualquer coisa
    novos = 0
    with conexao.transaction():
        for linha in linhas:
            cur = conexao.execute(
                "INSERT INTO eventos_analise (id, analise_id, seq, tipo, origem, natureza, data_conhecimento,"
                " data_efetiva, autor, versao_regras, dados) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)"
                " ON CONFLICT DO NOTHING", linha)
            novos += cur.rowcount
    return novos


def listar(conexao, analise_id: str) -> list[dict]:
    """Eventos de uma análise, na ordem em que foram registrados."""
    linhas = conexao.execute(
        "SELECT dados, natureza, gravado_em FROM eventos_analise WHERE analise_id = %s ORDER BY seq",
        (analise_id,)).fetchall()
    return [dict(d, natureza=n, gravadoEm=g.isoformat()) for d, n, g in linhas]
