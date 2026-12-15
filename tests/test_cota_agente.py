"""Agente de propostas (Cota): cliente local, extrator, rota /api/ia/ler e chave da demo. Sem rede."""
import json

import pytest

from cotacao import demo_cota
from cotacao.extractors import FalhaExtracao, conferir_evidencias, criar_extrator
from cotacao.extrator_ia import SCHEMA_LOCAL, SISTEMA_LOCAL, ExtratorCota
from cotacao.ia import ClienteOllama, ErroIA

from .test_acesso import chamar, srv  # noqa: F401  (fixture do servidor)
from .test_ia import EMAIL, FakeCliente, campos_ia


def test_cota_usa_prompt_e_schema_locais():
    cli = FakeCliente(campos_ia(preco=("120,00", "R$ 120,00 por unidade"), prazo=("7", "entrega em 7 dias corridos")))
    ex = conferir_evidencias(ExtratorCota(cli).extrair(EMAIL, "alfa.txt"), EMAIL)
    assert ex.campos["preco"].valor == "120,00" and ex.campos["prazo"].valor == "7"
    assert "<email_nao_confiavel>" in cli.chamadas[0]
    assert list(SCHEMA_LOCAL["properties"]["campos"]["properties"]["preco"]["properties"])[0] == "evidencia"
    assert "dias ÚTEIS" in SISTEMA_LOCAL or "dias úteis" in SISTEMA_LOCAL.lower()


def test_cota_descarta_valor_sem_trecho_no_email():
    cli = FakeCliente(campos_ia(preco=("99,00", "R$ 99,00 por unidade")))
    ex = conferir_evidencias(ExtratorCota(cli).extrair(EMAIL, "alfa.txt"), EMAIL)
    assert ex.campos["preco"].valor is None


def test_cota_sem_ollama_vira_falha_de_extracao():
    with pytest.raises(FalhaExtracao):
        ExtratorCota(FakeCliente(erro=ErroIA("A IA local (Ollama) não está rodando."))).extrair(EMAIL, "a.txt")


def test_criar_extrator_cota():
    assert isinstance(criar_extrator("cota"), ExtratorCota)


def test_cliente_ollama_fora_do_ar_da_erro_claro():
    cli = ClienteOllama(url="127.0.0.1:9", timeout=2)
    assert cli.url == "http://127.0.0.1:9"
    with pytest.raises(ErroIA, match="não está rodando"):
        cli.json("s", "u", {"type": "object"})


def test_cliente_ollama_monta_pedido(monkeypatch):
    enviado = {}

    class Resp:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return json.dumps({"message": {"content": '{"ok": 1}'}, "done_reason": "stop"}).encode()

    def falso(req, timeout):
        enviado.update(json.loads(req.data))
        return Resp()

    monkeypatch.setattr("urllib.request.urlopen", falso)
    assert ClienteOllama(modelo="m").json("sis", "usu", {"type": "object"}) == {"ok": 1}
    assert enviado["model"] == "m" and enviado["think"] is False and enviado["format"] == {"type": "object"}
    assert enviado["options"]["temperature"] == 0


def test_chave_da_demo_e_fnv1a_igual_ao_navegador():
    assert demo_cota.chave("abc") == "1a47e90b"
    assert demo_cota.chave("  a\r\nb  ") == demo_cota.chave("a\nb")


def test_emails_de_exemplo_sao_lidos_do_dados_js():
    emails = demo_cota.emails_de_exemplo()
    assert len(emails) >= 10 and all(nome.endswith(".txt") and texto for nome, texto in emails)


def _entrar(url):
    st, cab, _ = chamar(url + "/api/auth/primeiro-acesso", {"login": "ana", "nome": "Ana", "senha": "segredo123"})
    assert st == 200
    return cab["Set-Cookie"].split(";")[0]


def test_rota_ler_exige_login_e_devolve_campos(srv, monkeypatch):  # noqa: F811
    url, _ = srv
    assert chamar(url + "/api/ia/ler", {"texto": EMAIL})[0] == 401
    cookie = _entrar(url)

    resp = campos_ia(preco=("120,00", "R$ 120,00 por unidade"), frete=("1,00", "trecho que não existe"))

    class Falso(ExtratorCota):
        def __init__(self, cliente=None):
            super().__init__(FakeCliente(resp))

    monkeypatch.setattr("cotacao.extrator_ia.ExtratorCota", Falso)
    st, _, corpo = chamar(url + "/api/ia/ler", {"texto": EMAIL, "arquivo": "alfa.txt"}, cookie=cookie)
    d = json.loads(corpo)
    assert st == 200 and d["ok"] is True
    assert d["campos"]["preco"] == {"valor": "120,00", "evidencia": "R$ 120,00 por unidade"}
    assert d["campos"]["frete"]["valor"] is None  # evidência inventada é descartada


def test_rota_ler_sem_ia_avisa_offline(srv, monkeypatch):  # noqa: F811
    url, _ = srv
    cookie = _entrar(url)
    monkeypatch.setenv("OLLAMA_HOST", "http://127.0.0.1:9")
    monkeypatch.setenv("PROCURERISK_IA_TIMEOUT_S", "2")
    d = json.loads(chamar(url + "/api/ia/ler", {"texto": EMAIL}, cookie=cookie)[2])
    assert d["ok"] is False and d["offline"] is True
