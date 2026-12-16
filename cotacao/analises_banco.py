"""Análises da plataforma guardadas no banco (tabela analises, migração 010).

O navegador manda a análise inteira, como está na tela; aqui ela é conferida, perde os dados
pessoais e é gravada. Cada gravação sobe a versão: quem grava com versão velha recebe Conflito,
para não apagar a mudança que a outra pessoa acabou de fazer.

Privacidade (LGPD): CPF, telefone e e-mail viram pontos do mesmo tamanho em qualquer texto da
análise. O tamanho igual mantém certas as posições das evidências (o trecho de onde saiu cada valor).
O CNPJ fica, porque é da empresa. E-mail real do Gmail nunca vai para o banco (docs/banco, seção 8):
da proposta que veio de lá ficam os valores lidos e as evidências, sem o texto inteiro e sem o remetente.
"""
from __future__ import annotations

import json
import re
from typing import Any

MODOS = ("simulados", "reais")
LIMITE_BYTES = 2_000_000
_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_PESSOAL = [
    re.compile(r"(?<![\d./-])\d{3}\.\d{3}\.\d{3}-\d{2}(?![\d/-])"),                   # CPF com pontos
    re.compile(r"(?i)(?<=cpf)[\s:nº°.-]{0,5}\d{11}(?!\d)"),                         # "CPF 12345678901"
    re.compile(r"(?<![\w@.-])[\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}", re.I),  # e-mail
    re.compile(r"(?<![\d/.-])(?:\+55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]\d{4}(?![\d/-])"),  # telefone
]


class AnaliseInvalida(ValueError):
    """A análise não pode ser gravada (id, modo ou formato errados, ou grande demais)."""


class Conflito(Exception):
    """Outra pessoa gravou a análise depois da versão que a tela conhecia."""

    def __init__(self, atual: dict[str, Any]):
        super().__init__("Esta análise mudou em outro lugar. Atualize a tela antes de gravar.")
        self.atual = atual


def _pontos(m: re.Match) -> str:
    return "".join(c if c.isspace() else "•" for c in m.group(0))


def mascarar(valor: Any) -> Any:
    """Troca CPF, telefone e e-mail por pontos do mesmo tamanho, em qualquer texto da análise."""
    if isinstance(valor, str):
        for padrao in _PESSOAL:
            valor = padrao.sub(_pontos, valor)
        return valor
    if isinstance(valor, list):
        return [mascarar(v) for v in valor]
    if isinstance(valor, dict):
        return {k: mascarar(v) for k, v in valor.items()}
    return valor


def sem_email_do_gmail(documento: dict[str, Any]) -> dict[str, Any]:
    """Tira o texto inteiro e o remetente das propostas importadas do Gmail. Os exemplos
    fictícios do Chronos (id "demo-...") e os e-mails que vieram do próprio banco (id "banco-...",
    públicos ou fictícios) não são do Gmail e ficam como estão."""
    propostas = documento.get("propostas")
    if not isinstance(propostas, list):
        return documento
    novas = []
    for p in propostas:
        origem = p.get("origemEmail") if isinstance(p, dict) else None
        if isinstance(origem, dict) and not str(origem.get("id") or "").startswith(("demo-", "banco-")):
            p = dict(p, texto=None, textoSoNoNavegador=True,
                     origemEmail={k: v for k, v in origem.items() if k != "remetente"})
        novas.append(p)
    return dict(documento, propostas=novas)


def conferir(modo: Any, documento: Any) -> None:
    if modo not in MODOS:
        raise AnaliseInvalida("Modo inválido: use simulados ou reais.")
    if not isinstance(documento, dict):
        raise AnaliseInvalida("A análise precisa ser um objeto JSON.")
    if not isinstance(documento.get("id"), str) or not _ID.match(documento["id"]):
        raise AnaliseInvalida("Id da análise inválido.")
    if len(json.dumps(documento, ensure_ascii=False).encode()) > LIMITE_BYTES:
        raise AnaliseInvalida("Análise grande demais para o banco.")


def _linha(id_, documento, versao, atualizada_em, apagada_em=None) -> dict[str, Any]:
    linha = {"id": id_, "documento": documento, "versao": versao, "atualizadaEm": atualizada_em.isoformat()}
    if apagada_em is not None:
        linha["apagada"] = True
    return linha


def listar(conexao, modo: str) -> list[dict[str, Any]]:
    if modo not in MODOS:
        raise AnaliseInvalida("Modo inválido: use simulados ou reais.")
    linhas = conexao.execute("SELECT id, documento, versao, atualizada_em FROM analises "
                             "WHERE modo = %s AND apagada_em IS NULL ORDER BY atualizada_em DESC, id", (modo,)).fetchall()
    return [_linha(*linha) for linha in linhas]


def apagadas(conexao, modo: str) -> list[str]:
    """Ids das análises apagadas no modo, para os outros navegadores apagarem a cópia deles."""
    if modo not in MODOS:
        raise AnaliseInvalida("Modo inválido: use simulados ou reais.")
    return [i for (i,) in conexao.execute("SELECT id FROM analises WHERE modo = %s AND apagada_em IS NOT NULL "
                                          "ORDER BY id", (modo,)).fetchall()]


def obter(conexao, id_: str) -> dict[str, Any] | None:
    linha = conexao.execute("SELECT id, documento, versao, atualizada_em, apagada_em FROM analises WHERE id = %s",
                            (id_,)).fetchone()
    return _linha(*linha) if linha else None


def salvar(conexao, modo: str, documento: dict[str, Any], versao: int | None = None) -> dict[str, Any]:
    """Grava a análise. Sem versão, só cria (se já existir, é Conflito); com versão, só atualiza
    se o banco ainda estiver nela. Análise apagada não volta: é Conflito com "apagada". Devolve a
    análise gravada, com a versão nova."""
    conferir(modo, documento)
    limpo = json.dumps(mascarar(sem_email_do_gmail(documento)), ensure_ascii=False)
    with conexao.transaction():
        atual = conexao.execute("SELECT modo, versao, apagada_em FROM analises WHERE id = %s FOR UPDATE",
                                (documento["id"],)).fetchone()
        if atual is None and versao is None:
            linha = conexao.execute("INSERT INTO analises (id, modo, documento) VALUES (%s, %s, %s::jsonb) "
                                    "RETURNING id, documento, versao, atualizada_em",
                                    (documento["id"], modo, limpo)).fetchone()
            return _linha(*linha)
        if atual is not None and atual[2] is not None:
            raise Conflito({"id": documento["id"], "versao": atual[1], "apagada": True})
        if atual is not None and atual[0] != modo:
            raise AnaliseInvalida("Esta análise é de outro modo (simulados ou reais), que nunca se misturam.")
        if atual is None or versao != atual[1]:
            raise Conflito(obter(conexao, documento["id"]) or {})
        linha = conexao.execute("UPDATE analises SET documento = %s::jsonb, versao = versao + 1, atualizada_em = now() "
                                "WHERE id = %s RETURNING id, documento, versao, atualizada_em",
                                (limpo, documento["id"])).fetchone()
        return _linha(*linha)


def excluir(conexao, modo: str, id_: str) -> bool:
    """Apaga a análise do modo: o conteúdo sai e fica só a marca, para os outros navegadores
    apagarem a cópia deles e ela não voltar. Devolve False se ela não existia ou já estava apagada."""
    if modo not in MODOS:
        raise AnaliseInvalida("Modo inválido: use simulados ou reais.")
    with conexao.transaction():
        return conexao.execute("UPDATE analises SET documento = jsonb_build_object('id', id), apagada_em = now(), "
                               "versao = versao + 1, atualizada_em = now() "
                               "WHERE id = %s AND modo = %s AND apagada_em IS NULL", (id_, modo)).rowcount > 0
