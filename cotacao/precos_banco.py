"""Preços públicos do banco para a plataforma.

A rota /api/precos do servidor (site/servidor.py) usa este módulo quando o banco está ligado:

1. Se o banco tem preços do CATMAT coletados há até DIAS_RECENTE dias, a resposta sai do banco.
2. Senão, o servidor consulta a API pública, como antes, e guarda no banco o que veio, com o
   mesmo filtro de privacidade do robô de coleta (cotacao/coleta.py).
3. Se a API pública falhar, a resposta sai do banco mesmo com dados antigos, com um aviso.

O banco é opcional (D09): sem banco, ou com qualquer erro nele, a rota funciona como antes.
Os preços são referência, nunca regra (D08). Na saída, os valores viram número JSON, no mesmo
formato da API pública, porque a tela já trabalha assim. Dentro do banco seguem em NUMERIC exato.
"""
from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any, Callable

from cotacao import banco, coleta

DIAS_RECENTE = 7
FONTE = ("Banco de dados local: todos os preços do Compras.gov.br já guardados para este código pelo robô "
         "de coleta e pela plataforma. A API mostra até 100 por consulta, por isso a amostra pode ser maior")
AVISO_API_FORA = "A API pública não respondeu agora. Estes são os preços que o banco já tinha."

_SQL_PRECOS = """
SELECT p.preco_unitario, p.quantidade, p.descricao_item, p.fornecedor_nome, p.marca, p.orgao, p.uf,
       p.data_compra, p.data_resultado, p.visto_em, f.situacao
FROM precos_publicos p
LEFT JOIN fornecedores f ON f.cnpj = p.fornecedor_cnpj
WHERE p.catmat = %s
ORDER BY p.data_resultado DESC NULLS LAST, p.id
"""


def _numero(valor: Any) -> float | None:
    return None if valor is None else float(valor)  # só na saída JSON, como a API pública


def _iso(valor: Any) -> str | None:
    return valor.isoformat() if isinstance(valor, (date, datetime)) else None


def resposta(conexao, catmat: str, aviso: str | None = None) -> dict | None:
    """Os preços do CATMAT no formato da API pública, com a origem e a data da coleta.
    Devolve None quando o banco não tem nenhum preço desse código."""
    linhas = conexao.execute(_SQL_PRECOS, (catmat,)).fetchall()
    if not linhas:
        return None
    resultado = [{
        "codigoItemCatalogo": int(catmat),  # número, como na API pública
        "precoUnitario": _numero(l[0]),
        "quantidade": _numero(l[1]),
        "descricaoItem": l[2],
        "nomeFornecedor": l[3],
        "marca": l[4],
        "nomeOrgao": l[5],
        "estado": l[6],
        "dataCompra": _iso(l[7]),
        "dataResultado": _iso(l[8]),
        "situacaoFornecedor": l[10],   # situação na Receita, quando o robô já consultou o CNPJ
    } for l in linhas]
    corpo = {
        "resultado": resultado,
        "totalRegistros": len(resultado),
        "origem": "banco",
        "fonte": FONTE,
        "atualizadoEm": max(l[9] for l in linhas).isoformat(),
    }
    if aviso:
        corpo["aviso"] = aviso
    return corpo


def recente(conexao, catmat: str, dias: int = DIAS_RECENTE) -> bool:
    """True quando a fonte devolveu algum preço desse CATMAT há até `dias` dias (visto_em)."""
    linha = conexao.execute(
        "SELECT max(visto_em) >= now() - make_interval(days => %s) FROM precos_publicos WHERE catmat = %s",
        (dias, catmat),
    ).fetchone()
    return bool(linha and linha[0])


def guardar(conexao, catmat: str, dados: Any, url: str) -> int:
    """Guarda a resposta da API pública no banco e devolve quantos preços são novos.
    Usa a leitura do robô de coleta: refiltra pelo código e tira CPF e nome de pessoa física."""
    itens = dados.get("resultado") if isinstance(dados, dict) else None
    precos = []
    for item in itens or []:
        if str(item.get("codigoItemCatalogo") or catmat) != catmat:
            continue
        preco = coleta.ler_preco(item, catmat, url)
        if preco:
            precos.append(preco)
    return coleta.gravar_precos(conexao, precos) if precos else 0


def sem_dados_pessoais(dados: Any) -> Any:
    """A resposta da API pública sem dado pessoal, antes de ir para a tela: o mesmo filtro do robô
    de coleta. Pessoa física vira "Pessoa física (dado pessoal omitido)" e o CPF sai; os dígitos de
    CPF no fim do nome de um MEI também saem. Vale com ou sem banco."""
    if not isinstance(dados, dict) or not isinstance(dados.get("resultado"), list):
        return dados
    itens = []
    for item in dados["resultado"]:
        if isinstance(item, dict):
            item = dict(item)
            doc = coleta.documento(item.get("niFornecedor"))
            if len(doc) == 11 and doc.isdigit():
                item["niFornecedor"] = None
                item["nomeFornecedor"] = coleta.PF_NOME
            elif item.get("nomeFornecedor"):
                item["nomeFornecedor"] = coleta.nome_empresa(item["nomeFornecedor"])
        itens.append(item)
    return dict(dados, resultado=itens)


class BancoOpcional:
    """Conexão que nunca derruba a rota: sem banco, ou com erro nele, cada método devolve vazio.

        with BancoOpcional() as bd:
            bd.recente("464619")   # dict ou None
    """

    def __init__(self, conectar: Callable | None = None):
        self._conectar = conectar or banco.conectar
        self.conexao = None

    def __enter__(self) -> "BancoOpcional":
        try:
            if banco.url(obrigatoria=False):
                self.conexao = self._conectar()
        except Exception:  # noqa: BLE001 - banco desligado ou senha errada: segue sem banco
            self.conexao = None
        return self

    def __exit__(self, *_erro) -> bool:
        if self.conexao is not None:
            try:
                self.conexao.close()
            except Exception:  # noqa: BLE001
                pass
        return False

    def _usar(self, acao: Callable, vazio: Any) -> Any:
        if self.conexao is None:
            return vazio
        try:
            resultado = acao(self.conexao)
            self.conexao.commit()
            return resultado
        except Exception:  # noqa: BLE001 - ex.: migração 005 não aplicada; a rota segue sem banco
            try:
                self.conexao.rollback()
            except Exception:  # noqa: BLE001
                self.conexao = None
            return vazio

    def recente(self, catmat: str) -> dict | None:
        return self._usar(lambda c: resposta(c, catmat) if recente(c, catmat) else None, None)

    def reserva(self, catmat: str) -> dict | None:
        return self._usar(lambda c: resposta(c, catmat, AVISO_API_FORA), None)

    def marcar_situacao(self, dados: Any) -> Any:
        """Põe em cada preço vindo da API a situação na Receita do vendedor, quando o banco conhece o CNPJ."""
        if not isinstance(dados, dict) or not isinstance(dados.get("resultado"), list):
            return dados

        def marcar(conexao):
            from cotacao import fornecedores_banco
            cnpjs = {i.get("niFornecedor"): coleta.documento(i.get("niFornecedor"))
                     for i in dados["resultado"] if isinstance(i, dict) and i.get("niFornecedor")}
            conhecidas = fornecedores_banco.situacoes(conexao, [c for c in cnpjs.values() if coleta.eh_cnpj(c)])
            itens = []
            for item in dados["resultado"]:
                if isinstance(item, dict):
                    situacao = conhecidas.get(cnpjs.get(item.get("niFornecedor"), ""))
                    if situacao:
                        item = dict(item, situacaoFornecedor=situacao)
                itens.append(item)
            return dict(dados, resultado=itens)

        return self._usar(marcar, dados)

    def guardar(self, catmat: str, corpo: bytes, url: str) -> int:
        return self._usar(lambda c: guardar(c, catmat, json.loads(corpo), url), 0)
