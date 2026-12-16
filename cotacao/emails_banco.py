"""E-mails de propostas que o robô guardou (tabela emails_propostas), para importar numa análise.

Só leitura: nada é enviado a ninguém. Os modos nunca se misturam: Reais mostra só os e-mails
públicos (publicados por órgãos públicos) e Simulados só os fictícios, criados pela dupla para teste.
No Simulados, aparecem os e-mails com o mesmo código da requisição; no Reais, todos os públicos,
porque são poucos e cada um traz o próprio item.

Privacidade (LGPD): o remetente não sai daqui (o fornecedor basta para a análise), e CPF, telefone
e e-mail no texto viram pontos, como nas análises (cotacao/analises_banco.py).
"""
from __future__ import annotations

from typing import Any

from .analises_banco import mascarar

NATUREZA = {"reais": "publico", "simulados": "ficticio"}
FONTE = "E-mails de propostas guardados pelo robô de coleta (python -m cotacao.coleta emails)."


class ModoInvalido(ValueError):
    """Modo que não é simulados nem reais."""


def _texto(corpo: str | None, texto_anexo: str | None) -> str:
    return "\n\n".join(t for t in (corpo or "", texto_anexo or "") if t.strip())


def listar(conexao, modo: str, codigo: str | None = None) -> dict[str, Any]:
    """E-mails do modo, com o texto pronto para a Cota ler. No Simulados, só os do código da
    requisição; os códigos que têm e-mail vêm à parte, para a tela dizer onde procurar."""
    if modo not in NATUREZA:
        raise ModoInvalido("Modo inválido: use simulados ou reais.")
    natureza = NATUREZA[modo]
    sql = ("SELECT codigo, requisicao_codigo, fornecedor, assunto, anexo, fonte, fonte_url, tema, corpo, texto_anexo "
           "FROM emails_propostas WHERE natureza = %s")
    params: list[Any] = [natureza]
    if modo == "simulados":
        sql += " AND upper(requisicao_codigo) = upper(%s)"
        params.append((codigo or "").strip())
    linhas = conexao.execute(sql + " ORDER BY codigo", params).fetchall()
    codigos = conexao.execute("SELECT requisicao_codigo, count(*) FROM emails_propostas WHERE natureza = %s "
                              "AND requisicao_codigo IS NOT NULL GROUP BY requisicao_codigo ORDER BY requisicao_codigo",
                              (natureza,)).fetchall()
    return {
        "emails": [{"codigo": c, "requisicao": r, "fornecedor": f, "assunto": a, "anexo": x, "fonte": fo,
                    "fonteUrl": fu, "tema": t, "texto": mascarar(_texto(corpo, anexo_texto))}
                   for c, r, f, a, x, fo, fu, t, corpo, anexo_texto in linhas],
        "codigos": [{"codigo": c, "emails": n} for c, n in codigos],
        "fonte": FONTE,
    }
