"""E-mails do banco para importar numa análise (cotacao/emails_banco.py e a rota /api/emails).

Usa os e-mails do próprio projeto (pasta exemplos/), fictícios e públicos. Os testes com banco
usam DATABASE_URL_TESTE (fixture de test_banco)."""
import json

import pytest

from cotacao import banco, coleta_emails, emails_banco
from tests.test_acesso import chamar, srv  # noqa: F401  (fixtures reaproveitadas)
from tests.test_banco import conexao  # noqa: F401
from tests.test_precos_banco import _entrar


def carregar(c):
    coleta_emails.gravar_emails(c, coleta_emails.ler_emails())


def test_modo_invalido(conexao):  # noqa: F811
    with pytest.raises(emails_banco.ModoInvalido):
        emails_banco.listar(conexao, "outro")


def test_reais_traz_so_os_publicos(conexao):  # noqa: F811
    carregar(conexao)
    d = emails_banco.listar(conexao, "reais", "REQ-PUB-01")
    assert len(d["emails"]) == 15 and {e["requisicao"] for e in d["emails"]} == {"REQ-PUB"}
    weg = next(e for e in d["emails"] if e["codigo"] == "r01-weg")
    assert weg["fornecedor"] == "WEG" and weg["anexo"] == "r01-weg.pdf" and weg["fonteUrl"]
    assert "Transformador a seco 500 kVA" in weg["texto"] and len(weg["texto"]) > 1000   # corpo e texto do PDF


def test_simulados_traz_os_do_codigo_e_nunca_os_publicos(conexao):  # noqa: F811
    carregar(conexao)
    d = emails_banco.listar(conexao, "simulados", "req-201")
    assert len(d["emails"]) == 10 and {e["requisicao"] for e in d["emails"]} == {"REQ-201"}
    assert "R$ 182,00" in next(e for e in d["emails"] if e["codigo"] == "201-01-alfa")["texto"]
    assert {"codigo": "REQ-301", "emails": 20} in d["codigos"]
    assert not any(c["codigo"] == "REQ-PUB" for c in d["codigos"])          # os modos nunca se misturam
    assert emails_banco.listar(conexao, "simulados", "REQ-999")["emails"] == []


def test_sem_remetente_e_sem_dados_pessoais(conexao):  # noqa: F811
    carregar(conexao)
    texto = json.dumps(emails_banco.listar(conexao, "simulados", "REQ-201"), ensure_ascii=False)
    assert "remetente" not in texto and "@alfa-sensores" not in texto


# ---------- rota /api/emails ----------

def test_rota_exige_login_e_responde_503_sem_banco(srv, monkeypatch):  # noqa: F811
    url, _ = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    assert chamar(url + "/api/emails?modo=reais")[0] == 401
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/emails?modo=reais", cookie=cookie)
    assert st == 503 and json.loads(corpo)["semBanco"] is True


def test_rota_lista_os_emails(srv, conexao, monkeypatch):  # noqa: F811
    url, _ = srv
    carregar(conexao)
    conexao.commit()
    esquema = conexao.execute("SHOW search_path").fetchone()[0].strip('"')
    base = banco.url("DATABASE_URL_TESTE", obrigatoria=False)
    monkeypatch.setenv("DATABASE_URL", f"{base}{'&' if '?' in base else '?'}options=-csearch_path%3D{esquema}")
    cookie = _entrar(url)
    st, _, corpo = chamar(url + "/api/emails?modo=simulados&codigo=REQ-202", cookie=cookie)
    assert st == 200 and len(json.loads(corpo)["emails"]) == 10
    assert chamar(url + "/api/emails?modo=outro", cookie=cookie)[0] == 400
