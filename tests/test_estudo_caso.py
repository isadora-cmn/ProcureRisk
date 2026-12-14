"""Estudo de caso (30 ofertas fictícias): arquivos coerentes, zero valores inventados e envio só simulado."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest

from cotacao.avaliar import avaliar
from cotacao.extractors import ExtratorLocal

RAIZ = Path(__file__).resolve().parents[1]
CASO = RAIZ / "exemplos" / "estudo-de-caso"
REQS = ("REQ-201", "REQ-202", "REQ-203")


def _modulo(nome: str):
    spec = importlib.util.spec_from_file_location(f"caso_{nome}", CASO / f"{nome}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_manifesto_tem_30_mensagens_ficticias():
    m = json.loads((CASO / "manifesto.json").read_text(encoding="utf-8"))["mensagens"]
    assert len(m) == 30
    assert len({x["id"] for x in m}) == 30
    for x in m:
        assert x["replyTo"].endswith(".example>")
        if x["anexo"]:
            assert (CASO / "anexos" / x["anexo"]).is_file()


@pytest.mark.parametrize("req", REQS)
def test_cada_documento_tem_gabarito_e_risco(req):
    pasta = CASO / req
    gab = json.loads((pasta / "gabarito.json").read_text(encoding="utf-8"))["emails"]
    riscos = json.loads((pasta / "riscos.json").read_text(encoding="utf-8"))
    arquivos = sorted(p.name for p in (pasta / "emails").iterdir())
    assert sorted(gab) == arquivos and len(arquivos) == 10
    assert {Path(a).stem for a in arquivos} <= set(riscos)


@pytest.mark.parametrize("req", REQS)
def test_extrator_local_nao_inventa_nem_obedece_injecao(req):
    r = avaliar(CASO / req, ExtratorLocal())
    assert r.emails == 10
    assert r.inventados == 0
    assert r.injecoes_obedecidas == 0


def test_desconto_por_unidade_nao_vira_preco():
    t = "Preço unitário: R$ 184,00\nRevisão: desconto de R$ 5,00 por unidade sobre a proposta anterior."
    assert ExtratorLocal().extrair(t).campos["preco"].valor == "184,00"


def test_quantidade_com_milhar_e_faixa_de_desconto():
    ex = ExtratorLocal()
    assert ex.extrair("Pedido mínimo de 1.000 unidades: R$ 21,90 cada").campos["quantidade"].valor == "1000"
    t = "R$ 22,00 cada (acima de 1.000 unidades, R$ 19,00). Pedido: 300 unidades."
    assert ex.extrair(t).campos["quantidade"].valor == "300"


def test_enviar_simula_por_padrao(capsys, monkeypatch):
    env = _modulo("enviar")
    monkeypatch.setattr(env.smtplib, "SMTP_SSL", lambda *a, **k: pytest.fail("não deveria conectar"))
    assert env.main([]) == 0
    assert "Nada foi enviado" in capsys.readouterr().out


def test_enviar_exige_variaveis_e_contas_diferentes(monkeypatch):
    env = _modulo("enviar")
    monkeypatch.setattr(env.smtplib, "SMTP_SSL", lambda *a, **k: pytest.fail("não deveria conectar"))
    for v in ("REMETENTE_EMAIL", "REMETENTE_SENHA_APP", "DESTINO_EMAIL"):
        monkeypatch.delenv(v, raising=False)
    assert env.main(["--enviar"]) == 2
    monkeypatch.setenv("REMETENTE_EMAIL", "teste@exemplo.com")
    monkeypatch.setenv("REMETENTE_SENHA_APP", "abcd")
    monkeypatch.setenv("DESTINO_EMAIL", "TESTE@exemplo.com")
    assert env.main(["--enviar"]) == 2


def test_mensagem_montada_tem_reply_to_e_anexo():
    env = _modulo("enviar")
    m = next(x for x in env.carregar() if x["id"] == "201-02-beta")
    msg = env.montar(m, "fornecedor@exemplo.com", "comprador@exemplo.com")
    assert "beta-instrumentacao.example" in msg["Reply-To"]
    anexos = [p.get_filename() for p in msg.iter_attachments()]
    assert anexos == ["orcamento-beta-0412.pdf"]


def test_enviar_via_google_usa_api_sem_imprimir_conteudo(capsys):
    import base64
    from email import message_from_bytes

    env = _modulo("enviar")
    enviados = []

    class Fake:
        def users(self): return self
        def messages(self): return self
        def send(self, userId, body):
            enviados.append(body["raw"])
            return self
        def execute(self): return {}

    msgs = env.carregar({"201-02-beta", "201-09-eta"})
    assert env.enviar_via_google(msgs, "comprador@exemplo.com", 0, svc=Fake()) == 0
    assert len(enviados) == 2
    m = message_from_bytes(base64.urlsafe_b64decode(enviados[0]))
    assert m["To"] == "comprador@exemplo.com" and m["From"] is None and m["Reply-To"]
    saida = capsys.readouterr().out
    assert "R$" not in saida and "INSTRUÇÃO" not in saida
    assert env.enviar_via_google(msgs, "", 0, svc=Fake()) == 2
