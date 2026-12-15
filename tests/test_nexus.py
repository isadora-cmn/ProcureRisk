"""Leitura sob demanda sem acessar a caixa real."""
import base64
from unittest.mock import MagicMock

import pytest

from cotacao.gmail import original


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
