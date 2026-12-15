"""Contas e sessões da plataforma ProcureRisk (servidor local).

- As contas ficam em ``~/.procurerisk/usuarios.json`` (ou na pasta de
  ``PROCURERISK_DIR``), fora do repositório. A senha nunca é guardada: só um
  hash scrypt com sal aleatório por conta.
- A sessão é um token aleatório guardado só na memória do servidor e enviado ao
  navegador num cookie HttpOnly / SameSite=Strict. Reiniciar o servidor encerra
  todas as sessões.
- Após 5 senhas erradas seguidas, o login fica bloqueado por 5 minutos.

Papéis: ``comprador`` (monta e compara), ``aprovador`` (também aprova pela
alçada) e ``admin`` (também gerencia contas).

Uso pela linha de comando:
    python -m cotacao.acesso criar LOGIN --nome "Nome" --papel admin
    python -m cotacao.acesso listar
"""
from __future__ import annotations

import argparse
import getpass
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

PAPEIS = ("comprador", "aprovador", "admin")
NOMES_PAPEIS = {"comprador": "Comprador(a)", "aprovador": "Aprovador(a)", "admin": "Administrador(a)"}
_LOGIN = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")
MAX_ERROS = 5
BLOQUEIO_S = 5 * 60
SESSAO_MAX_S = 8 * 3600      # dura no máximo 8 horas
SESSAO_OCIOSA_S = 2 * 3600   # e cai após 2 horas sem uso

_trava = threading.Lock()


class ErroAcesso(Exception):
    """Mensagem já pronta para mostrar à pessoa."""


def pasta() -> Path:
    return Path(os.environ.get("PROCURERISK_DIR") or Path.home() / ".procurerisk")


def _arquivo() -> Path:
    return pasta() / "usuarios.json"


def _ler() -> dict:
    try:
        return json.loads(_arquivo().read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"usuarios": {}}


def _gravar(dados: dict) -> None:
    arq = _arquivo()
    arq.parent.mkdir(parents=True, exist_ok=True)
    tmp = arq.with_suffix(".tmp")
    tmp.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, arq)


def _hash(senha: str, sal: bytes) -> str:
    return hashlib.scrypt(senha.encode("utf-8"), salt=sal, n=2**14, r=8, p=1, dklen=32).hex()


def validar_senha(senha: str) -> None:
    if len(senha) < 8:
        raise ErroAcesso("A senha precisa ter pelo menos 8 caracteres.")
    if not (re.search(r"[A-Za-zÀ-ÿ]", senha) and re.search(r"\d", senha)):
        raise ErroAcesso("Use letras e números na senha.")
    if len(senha) > 128:
        raise ErroAcesso("Senha longa demais (máximo 128 caracteres).")


def normalizar_login(login: str) -> str:
    login = (login or "").strip().lower()
    if not _LOGIN.match(login):
        raise ErroAcesso("Login inválido: use de 3 a 32 letras minúsculas, números, ponto, hífen ou sublinhado.")
    return login


def publico(u: dict) -> dict:
    """O que pode ir para o navegador (sem hash nem sal)."""
    return {"login": u["login"], "nome": u["nome"], "papel": u["papel"], "papel_nome": NOMES_PAPEIS[u["papel"]],
            "ativo": u.get("ativo", True), "criado_em": u.get("criado_em")}


def existe_conta() -> bool:
    return bool(_ler()["usuarios"])


def criar(login: str, nome: str, senha: str, papel: str = "comprador") -> dict:
    login = normalizar_login(login)
    nome = " ".join((nome or "").split())[:80]
    if not nome:
        raise ErroAcesso("Informe o nome.")
    if papel not in PAPEIS:
        raise ErroAcesso("Papel inválido.")
    validar_senha(senha)
    with _trava:
        dados = _ler()
        if login in dados["usuarios"]:
            raise ErroAcesso("Já existe uma conta com esse login.")
        sal = secrets.token_bytes(16)
        u = {"login": login, "nome": nome, "papel": papel, "sal": sal.hex(), "hash": _hash(senha, sal),
             "ativo": True, "criado_em": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        dados["usuarios"][login] = u
        _gravar(dados)
    return publico(u)


def listar() -> list[dict]:
    return [publico(u) for u in sorted(_ler()["usuarios"].values(), key=lambda u: u["login"])]


def definir_ativo(login: str, ativo: bool) -> dict:
    with _trava:
        dados = _ler()
        u = dados["usuarios"].get(login)
        if not u:
            raise ErroAcesso("Conta não encontrada.")
        if not ativo and u["papel"] == "admin" and sum(
                1 for x in dados["usuarios"].values() if x["papel"] == "admin" and x.get("ativo", True)) <= 1:
            raise ErroAcesso("Não dá para desativar o único administrador.")
        u["ativo"] = ativo
        _gravar(dados)
    return publico(u)


def trocar_senha(login: str, atual: str, nova: str) -> None:
    if not verificar(login, atual):
        raise ErroAcesso("Senha atual incorreta.")
    validar_senha(nova)
    with _trava:
        dados = _ler()
        u = dados["usuarios"][login]
        sal = secrets.token_bytes(16)
        u["sal"], u["hash"] = sal.hex(), _hash(nova, sal)
        _gravar(dados)


# ---------- verificação com bloqueio por tentativas ----------
_erros: dict[str, tuple[int, float]] = {}
# ---------- foto de perfil ----------
FOTO_MAX = 200_000  # bytes; o navegador já manda reduzida para 256 × 256


def _foto(login: str) -> Path:
    return pasta() / "fotos" / f"{normalizar_login(login)}.jpg"


def tem_foto(login: str) -> bool:
    return _foto(login).is_file()


def ler_foto(login: str) -> bytes | None:
    f = _foto(login)
    return f.read_bytes() if f.is_file() else None


def salvar_foto(login: str, dados: bytes) -> None:
    """Só aceita JPEG pequeno (o navegador converte antes de enviar)."""
    if not dados.startswith(b"\xff\xd8\xff") or len(dados) > FOTO_MAX:
        raise ErroAcesso("Envie uma imagem JPEG de até 200 KB.")
    f = _foto(login)
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_bytes(dados)
    os.replace(tmp, f)


def remover_foto(login: str) -> None:
    _foto(login).unlink(missing_ok=True)


_HASH_FALSO = _hash("senha-que-nao-existe-1", b"\0" * 16)


def verificar(login: str, senha: str) -> dict | None:
    """Devolve a conta (pública) se login e senha conferem; senão None.

    Levanta ErroAcesso se o login estiver bloqueado por excesso de tentativas.
    """
    chave = (login or "").strip().lower()
    n, ate = _erros.get(chave, (0, 0.0))
    if n >= MAX_ERROS and time.time() < ate:
        minutos = max(1, round((ate - time.time()) / 60))
        raise ErroAcesso(f"Muitas tentativas. Tente de novo em {minutos} minuto(s).")
    if n >= MAX_ERROS:  # o bloqueio já passou: recomeça a contagem
        n = 0
    u =_ler()["usuarios"].get(chave)
    # compara sempre um hash, exista a conta ou não (mesmo tempo de resposta)
    esperado = u["hash"] if u else _HASH_FALSO
    calculado = _hash(senha or "", bytes.fromhex(u["sal"]) if u else b"\0" * 16)
    if u and u.get("ativo", True) and hmac.compare_digest(esperado, calculado):
        _erros.pop(chave, None)
        return publico(u)
    n += 1
    _erros[chave] = (n, time.time() + BLOQUEIO_S if n >= MAX_ERROS else 0.0)
    return None


# ---------- sessões em memória ----------
class Sessoes:
    def __init__(self) -> None:
        self._s: dict[str, dict] = {}
        self._t = threading.Lock()

    def criar(self, usuario: dict) -> str:
        token = secrets.token_urlsafe(32)
        agora = time.time()
        with self._t:
            self._s[token] = {"login": usuario["login"], "inicio": agora, "uso": agora}
        return token

    def obter(self, token: str | None) -> dict | None:
        if not token:
            return None
        agora = time.time()
        with self._t:
            s = self._s.get(token)
            if not s or agora - s["inicio"] > SESSAO_MAX_S or agora - s["uso"] > SESSAO_OCIOSA_S:
                self._s.pop(token, None)
                return None
            s["uso"] = agora
        u = _ler()["usuarios"].get(s["login"])
        if not u or not u.get("ativo", True):
            self.encerrar(token)
            return None
        return publico(u)

    def encerrar(self, token: str | None) -> None:
        with self._t:
            self._s.pop(token or "", None)

    def encerrar_de(self, login: str) -> None:
        with self._t:
            for k in [k for k, s in self._s.items() if s["login"] == login]:
                del self._s[k]


def main() -> None:
    ap = argparse.ArgumentParser(description="Contas da plataforma ProcureRisk")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("criar", help="cria uma conta (a senha é pedida sem aparecer na tela)")
    c.add_argument("login")
    c.add_argument("--nome", required=True)
    c.add_argument("--papel", choices=PAPEIS, default="comprador")
    sub.add_parser("listar", help="lista as contas")
    a = ap.parse_args()
    try:
        if a.cmd == "criar":
            senha = getpass.getpass("Senha: ")
            if senha != getpass.getpass("Repita a senha: "):
                raise ErroAcesso("As senhas não conferem.")
            u = criar(a.login, a.nome, senha, a.papel)
            print(f"Conta criada: {u['login']} ({u['papel_nome']}).")
        else:
            for u in listar():
                print(f"{u['login']:<20} {u['papel_nome']:<18} {'ativa' if u['ativo'] else 'desativada'}  {u['nome']}")
    except ErroAcesso as e:
        raise SystemExit(str(e))


if __name__ == "__main__":
    main()
