"""Leitura sob demanda sem acessar a caixa real."""
import base64
from unittest.mock import MagicMock

import pytest

from cotacao.gmail import original

from .test_acesso import srv  # noqa: F401  (fixture do servidor)


def test_original_por_posicao_mime():
    svc = MagicMock()
    api = svc.users().messages()
    api.get.return_value.execute.return_value = {"payload": {"parts": [
        {"filename": "foto.png"},
        {"filename": "a.csv", "body": {"data": "YQ=="}},
        {"filename": "b.pdf", "body": {"attachmentId": "xyz"}},
    ]}}
    pdf = b"%PDF-1.7"
    api.attachments().get.return_value.execute.return_value = {"data": base64.urlsafe_b64encode(pdf).decode()}
    assert original("abcdef", 1, svc)[1] == b"a"
    assert original("abcdef", 2, svc) == ("application/pdf", pdf)
    api.attachments().get.assert_called_once_with(userId="me", messageId="abcdef", id="xyz")
    with pytest.raises(ValueError):
        original("abcdef", 0, svc)
    with pytest.raises(ValueError):
        original("abcdef", 3, svc)


def test_rota_do_anexo_exige_login_e_id_valido(srv, monkeypatch):  # noqa: F811
    from types import SimpleNamespace

    from .test_acesso import chamar
    url, mod = srv
    pedidos = []

    def original(mid, numero):
        pedidos.append((mid, numero))
        if numero == 9:
            raise ValueError("Anexo inexistente")
        return "application/pdf", b"%PDF-1.7 teste"

    monkeypatch.setattr(mod, "gmail", lambda: SimpleNamespace(original=original))
    assert chamar(url + "/api/gmail/original?id=abcdef:1")[0] == 401
    _, cab, _ = chamar(url + "/api/auth/primeiro-acesso", {"login": "ana", "nome": "Ana", "senha": "segredo123"})
    cookie = cab["Set-Cookie"].split(";")[0]

    st, cab, corpo = chamar(url + "/api/gmail/original?id=abcdef:1", cookie=cookie)
    assert st == 200 and corpo.startswith(b"%PDF-") and cab["Content-Type"] == "application/pdf"
    assert cab["Cache-Control"] == "private, no-store" and cab["X-Content-Type-Options"] == "nosniff"
    assert chamar(url + "/api/gmail/original?id=abcdef:9", cookie=cookie)[0] == 404
    for ruim in ("xyz:1", "abcdef:0", "abcdef", "abcdef:1x", "ABCDEF:1", "abcdef:12345"):
        assert chamar(url + "/api/gmail/original?id=" + ruim, cookie=cookie)[0] == 400, ruim
    assert pedidos == [("abcdef", 1), ("abcdef", 9)]
