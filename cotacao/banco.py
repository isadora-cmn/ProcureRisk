"""Banco de dados PostgreSQL do ProcureRisk (docs/decisoes/D09-banco-postgresql.md).

O núcleo continua funcionando sem banco. Este módulo só é usado quando há um
PostgreSQL configurado, e o driver (psycopg 3) é uma dependência opcional:

    python -m pip install -e ".[banco]"

A conexão vem de DATABASE_URL, no ambiente ou no arquivo .env da raiz do
projeto. O esquema fica em migrações SQL numeradas em banco/migracoes/, que
também podem ser abertas e executadas no Query Tool do pgAdmin.

Uso:
    python -m cotacao.banco status     # mostra as migrações aplicadas e pendentes
    python -m cotacao.banco migrar     # aplica as que faltam, em ordem
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PASTA_MIGRACOES = RAIZ / "banco" / "migracoes"
ARQUIVO_ENV = RAIZ / ".env"
_NOME_MIGRACAO = re.compile(r"^(\d{3})_[a-z0-9_]+\.sql$")

_CONTROLE = """
CREATE TABLE IF NOT EXISTS migracoes_aplicadas (
    versao      TEXT        PRIMARY KEY,
    arquivo     TEXT        NOT NULL,
    aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
)"""


class ErroBanco(Exception):
    """Mensagem já pronta para mostrar à pessoa."""


# ---------- configuração ----------

def ler_env(arquivo: Path = ARQUIVO_ENV) -> dict[str, str]:
    """Lê as linhas CHAVE=valor do .env, ignorando comentários. Não altera os.environ."""
    valores: dict[str, str] = {}
    try:
        linhas = arquivo.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return valores
    for linha in linhas:
        linha = linha.strip()
        if not linha or linha.startswith("#") or "=" not in linha:
            continue
        chave, valor = linha.split("=", 1)
        valores[chave.strip()] = valor.strip().strip('"').strip("'")
    return valores


def url(variavel: str = "DATABASE_URL", *, obrigatoria: bool = True,
        arquivo_env: Path | None = None) -> str | None:
    """Endereço do banco: primeiro a variável de ambiente, depois o .env."""
    valor = os.environ.get(variavel) or ler_env(arquivo_env or ARQUIVO_ENV).get(variavel)
    if not valor and obrigatoria:
        raise ErroBanco(f"Defina {variavel} no arquivo .env da raiz do projeto (veja o .env.example).")
    return valor or None


def mascarar(endereco: str) -> str:
    """Esconde a senha antes de mostrar o endereço em mensagens."""
    return re.sub(r"//([^:/@]+):[^@]*@", r"//\1:***@", endereco)


# ---------- conexão ----------

def _psycopg():
    try:
        import psycopg
    except ImportError as erro:
        raise ErroBanco('Falta o driver do PostgreSQL. Instale com: python -m pip install "psycopg[binary]"') from erro
    return psycopg


def conectar(endereco: str | None = None):
    """Abre uma conexão. Use com `with conectar() as conexao:` para fechar no fim."""
    psycopg = _psycopg()
    endereco = endereco or url()
    try:
        return psycopg.connect(endereco, connect_timeout=10)
    except psycopg.OperationalError as erro:
        raise ErroBanco(
            f"Não consegui conectar em {mascarar(endereco)}. Confira no pgAdmin se o servidor "
            "PostgreSQL está ligado e se o usuário, a senha e o nome do banco estão certos."
        ) from erro


# ---------- migrações ----------

def migracoes(pasta: Path = PASTA_MIGRACOES) -> list[tuple[str, Path]]:
    """Migrações na ordem em que devem rodar, como pares (versão, arquivo)."""
    lista = []
    for arquivo in sorted(pasta.glob("*.sql")):
        achado = _NOME_MIGRACAO.match(arquivo.name)
        if not achado:
            raise ErroBanco(f"Nome de migração fora do padrão 000_nome.sql: {arquivo.name}")
        lista.append((achado.group(1), arquivo))
    versoes = [versao for versao, _ in lista]
    if len(set(versoes)) != len(versoes):
        raise ErroBanco("Há duas migrações com o mesmo número.")
    return lista


def aplicadas(conexao) -> set[str]:
    """Versões já aplicadas neste banco (cria a tabela de controle se faltar)."""
    conexao.execute(_CONTROLE)
    versoes = {linha[0] for linha in conexao.execute("SELECT versao FROM migracoes_aplicadas").fetchall()}
    conexao.commit()
    return versoes


def migrar(conexao, pasta: Path = PASTA_MIGRACOES) -> list[str]:
    """Aplica, em ordem, as migrações que faltam e devolve as versões aplicadas agora.

    Cada migração roda numa transação: ou entra inteira, ou nada dela fica no banco.
    """
    feitas = aplicadas(conexao)
    novas = []
    for versao, arquivo in migracoes(pasta):
        if versao in feitas:
            continue
        sql = arquivo.read_text(encoding="utf-8")
        try:
            with conexao.transaction():
                conexao.execute(sql)
                conexao.execute("INSERT INTO migracoes_aplicadas (versao, arquivo) VALUES (%s, %s)",
                                (versao, arquivo.name))
        except Exception as erro:  # noqa: BLE001 - qualquer falha vira mensagem clara
            raise ErroBanco(f"A migração {arquivo.name} falhou e nada dela foi gravado: {erro}") from erro
        novas.append(versao)
    return novas


# ---------- linha de comando ----------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m cotacao.banco", description="Banco PostgreSQL do ProcureRisk")
    parser.add_argument("comando", choices=("status", "migrar"),
                        help="status: lista as migrações; migrar: aplica as que faltam")
    args = parser.parse_args(argv)
    try:
        with conectar() as conexao:
            if args.comando == "status":
                feitas = aplicadas(conexao)
                for versao, arquivo in migracoes():
                    print(("aplicada " if versao in feitas else "pendente ") + arquivo.name)
                return 0
            novas = migrar(conexao)
            print(f"{len(novas)} migração(ões) aplicada(s): {', '.join(novas)}." if novas else "O banco já está em dia.")
            return 0
    except ErroBanco as erro:
        print(f"Erro: {erro}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
