"""Login da plataforma: contas, senhas, sessões e bloqueio das rotas."""
import importlib.util
import json
import threading
import urllib.error
import urllib.request
from functools import partial
from tests.servidor_teste import ServidorTeste as ThreadingHTTPServer
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture
def ac(monkeypatch, tmp_path):
    monkeypatch.setenv("PROCURERISK_DIR", str(tmp_path))
    from cotacao import acesso
    acesso._erros.clear()
    return acesso


def test_senha_nunca_fica_salva(ac, tmp_path):
    ac.criar("ana", "Ana Teste", "segredo123", "admin")
    bruto = (tmp_path / "usuarios.json").read_text(encoding="utf-8")
    assert "segredo123" not in bruto and '"hash"' in bruto
    assert ac.verificar("ana", "segredo123")["papel"] == "admin"
    assert ac.verificar("ana", "errada123") is None
    assert ac.verificar("ninguem", "segredo123") is None


@pytest.mark.parametrize("login,senha", [("ab", "segredo123"), ("Ana Maria", "segredo123"), ("ana", "curta1"), ("ana", "sónumeros"), ("ana", "12345678")])
def test_regras_de_login_e_senha(ac, login, senha):
    with pytest.raises(ac.ErroAcesso):
        ac.criar(login, "Ana", senha)


def test_login_duplicado_e_papel_invalido(ac):
    ac.criar("ana", "Ana", "segredo123")
    with pytest.raises(ac.ErroAcesso, match="Já existe"):
        ac.criar("ANA", "Outra", "segredo123")
    with pytest.raises(ac.ErroAcesso, match="Papel"):
        ac.criar("bia", "Bia", "segredo123", "chefe")


def test_bloqueio_apos_cinco_erros(ac, monkeypatch):
    ac.criar("ana", "Ana", "segredo123")
    for _ in range(ac.MAX_ERROS):
        assert ac.verificar("ana", "errada000") is None
    with pytest.raises(ac.ErroAcesso, match="Muitas tentativas"):
        ac.verificar("ana", "segredo123")
    agora = ac.time.time()
    monkeypatch.setattr(ac.time, "time", lambda: agora + ac.BLOQUEIO_S + 1)
    assert ac.verificar("ana", "segredo123")  # passou o bloqueio


def test_conta_desativada_nao_entra_e_unico_admin(ac):
    ac.criar("ana", "Ana", "segredo123", "admin")
    ac.criar("bia", "Bia", "segredo123")
    with pytest.raises(ac.ErroAcesso, match="único administrador"):
        ac.definir_ativo("ana", False)
    ac.definir_ativo("bia", False)
    assert ac.verificar("bia", "segredo123") is None


def test_sessao_expira_e_cai_com_conta_desativada(ac, monkeypatch):
    u = ac.criar("ana", "Ana", "segredo123", "admin")
    b = ac.criar("bia", "Bia", "segredo123")
    s = ac.Sessoes()
    t = s.criar(u)
    assert s.obter(t)["login"] == "ana"
    assert s.obter("token-inventado") is None
    tb = s.criar(b)
    ac.definir_ativo("bia", False)
    assert s.obter(tb) is None
    agora = ac.time.time()
    monkeypatch.setattr(ac.time, "time", lambda: agora + ac.SESSAO_OCIOSA_S + 1)
    assert s.obter(t) is None


# ---------- servidor ----------

@pytest.fixture
def srv(monkeypatch, tmp_path):
    monkeypatch.setenv("PROCURERISK_DIR", str(tmp_path))
    spec = importlib.util.spec_from_file_location("servidor_acesso", RAIZ / "site" / "servidor.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.acesso._erros.clear()
    s = ThreadingHTTPServer(("127.0.0.1", 0), partial(mod.Manipulador, directory=str(RAIZ / "site")))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{s.server_address[1]}", mod
    s.shutdown()


class SemRedirecionar(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def chamar(url, dados=None, cookie=None, **cab):
    cab = dict(cab)
    if cookie:
        cab["Cookie"] = cookie
    corpo = None
    if dados is not None:
        corpo = json.dumps(dados).encode()
        cab.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=corpo, headers=cab)
    try:
        with urllib.request.build_opener(SemRedirecionar).open(req, timeout=10) as r:
            return r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def test_fluxo_completo_de_login(srv):
    url, mod = srv
    st, cab, _ = chamar(url + "/app.html")
    assert st == 302 and cab["Location"].startswith("/entrar.html?volta=app.html")
    assert json.loads(chamar(url + "/api/auth/eu")[2]) == {"usuario": None, "primeiro_acesso": True}
    assert chamar(url + "/api/gmail/status")[0] == 401

    st, cab, corpo = chamar(url + "/api/auth/primeiro-acesso", {"login": "ana", "nome": "Ana", "senha": "segredo123"})
    assert st == 200 and json.loads(corpo)["usuario"]["papel"] == "admin"
    assert "HttpOnly" in cab["Set-Cookie"] and "SameSite=Strict" in cab["Set-Cookie"]
    assert chamar(url + "/api/auth/primeiro-acesso", {"login": "eva", "nome": "Eva", "senha": "segredo123"})[0] == 409

    assert chamar(url + "/api/auth/entrar", {"login": "ana", "senha": "errada123"})[0] == 401
    st, cab, _ = chamar(url + "/api/auth/entrar", {"login": "ana", "senha": "segredo123"})
    cookie = cab["Set-Cookie"].split(";")[0]
    assert chamar(url + "/app.html", cookie=cookie)[0] == 200
    assert json.loads(chamar(url + "/api/auth/eu", cookie=cookie)[2])["usuario"]["login"] == "ana"

    # admin cria compradora; compradora não gerencia contas
    assert chamar(url + "/api/auth/usuarios", {"login": "bia", "nome": "Bia", "senha": "segredo123", "papel": "comprador"}, cookie=cookie)[0] == 200
    st, cab, _ = chamar(url + "/api/auth/entrar", {"login": "bia", "senha": "segredo123"})
    cb = cab["Set-Cookie"].split(";")[0]
    assert chamar(url + "/api/auth/usuarios", cookie=cb)[0] == 403
    assert chamar(url + "/api/auth/usuarios", {"login": "eva", "nome": "Eva", "senha": "segredo123"}, cookie=cb)[0] == 403

    # desativar derruba a sessão na hora
    assert chamar(url + "/api/auth/usuarios/ativo", {"login": "bia", "ativo": False}, cookie=cookie)[0] == 200
    assert chamar(url + "/app.html", cookie=cb)[0] == 302

    assert chamar(url + "/api/auth/sair", {}, cookie=cookie)[0] == 200
    assert chamar(url + "/app.html", cookie=cookie)[0] == 302


def test_post_de_outro_site_e_sem_json_sao_recusados(srv):
    url, _ = srv
    assert chamar(url + "/api/auth/entrar", {"login": "a", "senha": "b"}, Origin="https://site-malicioso.example")[0] == 403
    st, _, _ = chamar(url + "/api/auth/entrar", {"login": "a"}, **{"Content-Type": "text/plain"})
    assert st == 415


def test_paginas_publicas_e_cabecalhos(srv):
    url, _ = srv
    for pag in ("/", "/index.html", "/entrar.html"):
        st, cab, _ = chamar(url + pag)
        assert st == 200 and cab["X-Frame-Options"] == "DENY"


JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 100


def test_foto_so_aceita_jpeg_pequeno(ac, tmp_path):
    ac.criar("ana", "Ana", "segredo123", "admin")
    with pytest.raises(ac.ErroAcesso):
        ac.salvar_foto("ana", b"\x89PNG" + b"\x00" * 100)
    with pytest.raises(ac.ErroAcesso):
        ac.salvar_foto("ana", b"\xff\xd8\xff" + b"\x00" * ac.FOTO_MAX)
    ac.salvar_foto("ana", JPEG)
    assert ac.tem_foto("ana") and ac.ler_foto("ana") == JPEG
    ac.remover_foto("ana")
    assert not ac.tem_foto("ana")


def test_rota_da_foto(srv):
    import base64
    url, _ = srv
    st, cab, _ = chamar(url + "/api/auth/primeiro-acesso", {"login": "ana", "nome": "Ana", "senha": "segredo123"})
    cookie = cab["Set-Cookie"].split(";")[0]
    assert chamar(url + "/api/auth/foto")[0] == 401
    assert chamar(url + "/api/auth/foto", cookie=cookie)[0] == 404
    assert chamar(url + "/api/auth/foto", {"imagem": "data:image/png;base64,AAAA"}, cookie=cookie)[0] == 400
    dado = "data:image/jpeg;base64," + base64.b64encode(JPEG).decode()
    assert chamar(url + "/api/auth/foto", {"imagem": dado}, cookie=cookie)[0] == 200
    st, cab, corpo = chamar(url + "/api/auth/foto", cookie=cookie)
    assert st == 200 and cab["Content-Type"] == "image/jpeg" and corpo == JPEG
    assert json.loads(chamar(url + "/api/auth/eu", cookie=cookie)[2])["usuario"]["foto"] is True
    assert chamar(url + "/api/auth/foto/remover", {}, cookie=cookie)[0] == 200
    assert chamar(url + "/api/auth/foto", cookie=cookie)[0] == 404
