"""Integração com o Gmail usando um serviço falso: nenhum e-mail real é lido."""
import base64
import importlib.util
import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from functools import partial
from types import SimpleNamespace

import pytest

from cotacao import gmail as g
from cotacao.extractors import ExtratorLocal

from .conftest import EXEMPLOS, RAIZ


def b64(dados: bytes) -> str:
    return base64.urlsafe_b64encode(dados).decode().rstrip("=")


def msg(mid, assunto, partes, remetente="Vendas B <vendas@fornecedor-b.example>"):
    return {"id": mid, "payload": {"mimeType": "multipart/mixed", "parts": partes, "headers": [
        {"name": "From", "value": remetente}, {"name": "Subject", "value": assunto},
        {"name": "Date", "value": "Mon, 14 Dec 2026 10:00:00 -0300"}]}}


def texto(s, tipo="text/plain"):
    return {"mimeType": tipo, "filename": "", "body": {"data": b64(s.encode())}}


PDF = (EXEMPLOS / "pdf" / "emails" / "b-orcamento.pdf").read_bytes()

MENSAGENS = {
    "18c3f0a1b2c3d4a1": msg("18c3f0a1b2c3d4a1", "Re: Cotação REQ-001", [texto(
        "Fornecedor A\nPara 100 sensores: R$ 99,00 cada, frete R$ 100,00, entrega em 8 dias.\n\n"
        "Em seg., 14 de dez. de 2026 às 09:00, Compras <compras@empresa.example> escreveu:\n"
        "> Pedimos cotação de 100 sensores, prazo máximo de 10 dias.")]),
    "18c3f0a1b2c3d4b2": msg("18c3f0a1b2c3d4b2", "Re: Cotação REQ-001", [texto("Segue orçamento em anexo."),
              {"mimeType": "application/pdf", "filename": "orcamento-b.pdf", "body": {"attachmentId": "anx1"}}]),
    "18c3f0a1b2c3d4c3": msg("18c3f0a1b2c3d4c3", "Re: Cotação REQ-001", [texto(
        "<p>Fornecedor C</p><p>R$ 80,00 por unidade, frete R$ 0,00, entrega em 15 dias.</p>", "text/html")]),
}


class FakeExec:
    def __init__(self, valor):
        self.valor = valor

    def execute(self):
        if isinstance(self.valor, Exception):
            raise self.valor
        return self.valor


class FakeGmail:
    def __init__(self, mensagens=MENSAGENS, erro=None):
        self.mensagens, self.erro, self.consultas, self.baixados = mensagens, erro, [], []

    def users(self):
        return self

    def messages(self):
        return self

    def attachments(self):
        return SimpleNamespace(get=lambda userId, messageId, id: FakeExec({"data": b64(PDF)}))

    def list(self, userId, q, maxResults):
        self.consultas.append(q)
        if self.erro:
            return FakeExec(self.erro)
        return FakeExec({"messages": [{"id": i} for i in reversed(list(self.mensagens))]})

    def get(self, userId, id, format):
        self.baixados.append(id)
        return FakeExec(self.mensagens[id])


def test_consulta_so_caixa_de_entrada_e_codigo_valido():
    assert g.consulta("REQ-001") == 'in:inbox subject:"REQ-001" newer_than:30d'
    for ruim in ('REQ" OR from:x', "", "a b"):
        with pytest.raises(g.ErroGmail):
            g.consulta(ruim)


def test_busca_corpo_pdf_e_html():
    itens = {i.id: i for i in g.buscar("REQ-001", svc=FakeGmail())}
    assert set(itens) == {"18c3f0a1b2c3d4a1", "18c3f0a1b2c3d4b2:1", "18c3f0a1b2c3d4c3"}
    assert "R$ 99,00" in itens["18c3f0a1b2c3d4a1"].texto and "Pedimos cotação" not in itens["18c3f0a1b2c3d4a1"].texto
    assert itens["18c3f0a1b2c3d4b2:1"].arquivo == "orcamento-b.pdf" and "R$ 119,00" in itens["18c3f0a1b2c3d4b2:1"].texto
    assert "Fornecedor C" in itens["18c3f0a1b2c3d4c3"].texto and "<p>" not in itens["18c3f0a1b2c3d4c3"].texto


def test_pedido_citado_nao_vira_dado_do_fornecedor():
    a1 = next(i for i in g.buscar("REQ-001", svc=FakeGmail()) if i.id == "18c3f0a1b2c3d4a1")
    r = ExtratorLocal().extrair(a1.texto, a1.arquivo)
    assert r.campos["prazo"].valor == "8"  # e não os 10 dias do pedido citado


def test_mensagens_ja_vistas_nao_sao_baixadas_de_novo():
    svc = FakeGmail()
    itens = g.buscar("REQ-001", svc=svc, ja_vistas={"18c3f0a1b2c3d4a1", "18c3f0a1b2c3d4b2"})
    assert [i.id for i in itens] == ["18c3f0a1b2c3d4c3"] and svc.baixados == ["18c3f0a1b2c3d4c3"]


def test_erro_do_gmail_vira_mensagem_clara():
    erro = Exception("boom")
    erro.resp = SimpleNamespace(status=403)
    with pytest.raises(g.ErroGmail, match="403"):
        g.buscar("REQ-001", svc=FakeGmail(erro=erro))


def test_email_sem_texto_nem_anexo():
    vazio = {"18c3f0a1b2c3d4f9": msg("18c3f0a1b2c3d4f9", "Re: REQ-001", [])}
    (item,) = g.buscar("REQ-001", svc=FakeGmail(vazio))
    assert item.texto is None and "sem texto" in item.erro


def test_sem_login_pede_login(tmp_path, monkeypatch):
    pytest.importorskip("google_auth_oauthlib")
    monkeypatch.setenv("PROCURERISK_GMAIL_DIR", str(tmp_path))
    with pytest.raises(g.ErroGmail, match="login"):
        g.credenciais()


# ---------- rota do servidor local ----------

@pytest.fixture
def servidor(monkeypatch):
    spec = importlib.util.spec_from_file_location("servidor_site", RAIZ / "site" / "servidor.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    falso = SimpleNamespace(ErroGmail=g.ErroGmail, credenciais=lambda: None, como_dicts=g.como_dicts,
                            buscar=lambda codigo, ja_vistas: g.buscar(codigo, svc=FakeGmail(), ja_vistas=ja_vistas),
                            varrer=lambda inicio, fim, termo: g.varrer(inicio, fim, termo, svc=FakeGmail()))
    monkeypatch.setattr(mod, "gmail", lambda: falso)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(mod.Manipulador, directory=str(RAIZ / "site")))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def pedir(url, **cab):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=cab), timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def test_rota_gmail_local(servidor):
    st, d = pedir(servidor + "/api/gmail/propostas?codigo=REQ-001&vistas=18c3f0a1b2c3d4a1", Referer=servidor + "/app.html")
    assert st == 200 and [p["id"] for p in d["propostas"]] == ["18c3f0a1b2c3d4b2:1", "18c3f0a1b2c3d4c3"]
    assert pedir(servidor + "/api/gmail/status")[1] == {"conectado": True}


def test_rota_gmail_bloqueia_outros_sites(servidor):
    assert pedir(servidor + "/api/gmail/propostas?codigo=REQ-001", Origin="https://site-malicioso.example")[0] == 403
    assert pedir(servidor + "/api/gmail/status", Host="atacante.example:8000")[0] == 403


def test_rota_varredura_por_periodo(servidor):
    st, d = pedir(servidor + "/api/gmail/varrer?inicio=2026-12-01&fim=2026-12-13&termo=")
    assert st == 200 and len(d["propostas"]) == 3 and all("assunto" in p for p in d["propostas"])
    assert pedir(servidor + "/api/gmail/varrer?inicio=ontem&fim=2026-12-13")[0] == 400
    st, d = pedir(servidor + "/api/gmail/varrer?inicio=2026-12-13&fim=2026-12-01")
    assert "anterior" in d["erro"]
