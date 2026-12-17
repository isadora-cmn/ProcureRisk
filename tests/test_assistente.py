"""Testes do assistente local (cotacao/assistente.py) sem precisar do Ollama: o modelo é simulado."""
import importlib.util
import json
import random
import threading
from functools import partial
from tests.servidor_teste import ServidorTeste as ThreadingHTTPServer
from pathlib import Path

import pytest

from cotacao import assistente as ia

RAIZ = Path(__file__).resolve().parent.parent


# ---------- busca ----------

def test_fatiar_cria_trechos_por_secao_e_regras_atomicas():
    texto = "# PRD\n\n## 8. Regras\n\n- RN01: custo direto D = P × Q + F.\n- RN02: frete ausente deixa a proposta pendente.\n- RN03: valor que falta nunca vira zero.\n\n## 9. Outra\n\nTexto qualquer sobre outro assunto, com palavras suficientes para virar trecho."
    trechos = ia.fatiar("docs/prd.md", texto)
    rotulos = [t.rotulo for t in trechos]
    assert any("RN02" in r for r in rotulos), rotulos
    assert any("9. Outra" in r for r in rotulos)


def test_bm25_prefere_o_documento_certo():
    docs = [ia.tokens(t) for t in ("frete ausente deixa pendente", "alçada do gerente até vinte mil", "cadastro de fornecedor")]
    notas = ia.BM25(docs).pontuar(ia.tokens("o que acontece sem frete"))
    assert max(range(3), key=notas.__getitem__) == 0


def test_rrf_junta_rankings():
    out = dict(ia.rrf([[0, 1, 2], [1, 0, 2]]))
    assert out[0] == out[1] > out[2]


def test_busca_bm25_nas_fontes_reais():
    idx = ia.Indice.construir(com_vetores=False)
    achou = idx.buscar("Quem aprova compra acima de vinte mil reais?", modo="bm25")
    assert any("alçada" in normal or "alcada" in normal for normal in (ia.normalizar(f["trecho"].para_busca) for f in achou))


# ---------- pós-checagem ----------

def _ctx(*textos):
    ctx = ia.Contexto()
    for t in textos:
        ctx.nova("docs/prd.md", t, "doc")
    return ctx


def test_conferir_remove_citacao_inventada_e_avisa_valor_sem_origem():
    ctx = _ctx("Acima de R$ 20.000,00 aprova a diretoria.")
    limpo, citadas, avisos = ia.conferir("A diretoria aprova acima de R$ 20.000,00 [S1] [S9]. Custa R$ 999,00.", ctx)
    assert "[S9]" not in limpo and citadas == ["S1"]
    assert len(avisos) == 1 and "R$ 999,00" in avisos[0]


def test_conferir_aceita_recusa_sem_citar():
    _, _, avisos = ia.conferir("Não encontrei isso nas fontes.", _ctx("x"))
    assert avisos == []
    _, _, avisos = ia.conferir("Resposta sem citar nada.", _ctx("x"))
    assert avisos == ["A resposta não citou nenhuma fonte."]


# ---------- raciocínio guiado ----------

def test_separador_raciocinio_aguenta_tags_quebradas():
    txt = "<raciocinio>1) pede frete\n2) [S1] diz pendente\n</raciocinio>\nFica pendente [S1]."
    rnd = random.Random(7)
    for _ in range(300):
        s, out, i = ia.SeparadorRaciocinio(), [], 0
        while i < len(txt):
            n = rnd.randint(1, 6)
            out += s.add(txt[i:i + n])
            i += n
        out += s.fim()
        assert "".join(t for k, t in out if k == "pensamento") == "1) pede frete\n2) [S1] diz pendente\n"
        assert "".join(t for k, t in out if k == "texto") == "\nFica pendente [S1]."


def test_separador_aceita_tag_com_acento_e_texto_sem_tag():
    s = ia.SeparadorRaciocinio()
    out = s.add("<raciocínio>pensei</raciocínio>ok") + s.fim()
    assert out == [("pensamento", "pensei"), ("texto", "ok")]
    s = ia.SeparadorRaciocinio()
    assert "".join(t for _, t in s.add("só resposta < 5") + s.fim()) == "só resposta < 5"


# ---------- conversa com modelo simulado ----------

class FakeResp:
    def __init__(self, linhas):
        self.linhas = [json.dumps(x).encode() + b"\n" for x in linhas]

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def __iter__(self):
        return iter(self.linhas)


@pytest.fixture
def modelo_falso(monkeypatch):
    """Cada chamada a /api/chat consome a próxima lista de pedaços de `roteiro`."""
    roteiro, pedidos = [], []

    def post(caminho, corpo, timeout=600):
        assert caminho == "/api/chat"
        pedidos.append(corpo)
        return FakeResp(roteiro.pop(0))
    monkeypatch.setattr(ia, "_post", post)
    idx = ia.Indice.construir(com_vetores=False)
    return roteiro, pedidos, idx


def _msg(conteudo="", **extra):
    return {"message": {"content": conteudo, **extra}, "done": False}


FIM = {"message": {"content": ""}, "done": True, "eval_count": 10, "eval_duration": 1e9}


def test_modo_guiado_separa_pensamento_da_resposta(modelo_falso):
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([_msg("<racioc"), _msg("inio>Pede o frete.</ra"), _msg("ciocinio>\nFica **pendente** [S1]."), FIM])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", modo="guiado", idx=idx))
    assert evs[0]["tipo"] == "fontes" and evs[0]["fontes"]
    assert "".join(e["texto"] for e in evs if e["tipo"] == "pensamento") == "Pede o frete."
    fim = evs[-1]
    assert fim["tipo"] == "fim" and fim["resposta"] == "Fica **pendente** [S1]." and fim["citadas"] == ["S1"]
    assert pedidos[0]["think"] is False and "<raciocinio>" in pedidos[0]["messages"][0]["content"]


def test_modo_profundo_usa_pensamento_nativo_e_corta_se_longo(modelo_falso, monkeypatch):
    roteiro, pedidos, idx = modelo_falso
    monkeypatch.setattr(ia, "LIMITE_PENSAMENTO", 20)
    roteiro.append([_msg(thinking="pensando " * 5)])
    roteiro.append([_msg("Fica pendente [S1]."), FIM])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", modo="profundo", idx=idx))
    assert pedidos[0]["think"] is True and pedidos[1]["think"] is False
    assert any(e["tipo"] == "aviso" and "longo" in e["texto"] for e in evs)
    assert evs[-1]["resposta"] == "Fica pendente [S1]."


def test_ferramenta_de_alcada_vira_fonte_citavel(modelo_falso):
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([_msg(tool_calls=[{"function": {"name": "calcular_alcada", "arguments": {"valor": "12000"}}}]), FIM])
    roteiro.append([_msg("Quem aprova é o gerente [S7]."), FIM])
    evs = list(ia.responder("Quem aprova uma compra de R$ 12.000?", modo="direto", idx=idx))
    fer = next(e for e in evs if e["tipo"] == "ferramenta")
    assert fer["nome"] == "calcular_alcada" and "Gerente" in fer["resultado"]
    sid = fer["fontes"][0]["id"]
    assert pedidos[1]["messages"][-1]["role"] == "tool"
    assert evs[-1]["tipo"] == "fim"
    assert ("[S7]" in evs[-1]["resposta"]) == (sid == "S7")


def test_pergunta_fora_do_assunto_e_recusada_sem_chamar_o_modelo(modelo_falso, monkeypatch):
    roteiro, pedidos, idx = modelo_falso
    monkeypatch.setattr(ia, "montar_contexto", lambda p, a, i: (ia.Contexto(), {"dados": 0, "melhor_cos": 0.1, "melhor_bm25": 0.2}))
    evs = list(ia.responder("Qual a capital da Mongólia?", idx=idx))
    assert evs[-1]["recusou"] is True and pedidos == []


def test_ollama_desligado_vira_erro_claro(monkeypatch):
    def post(*a, **k):
        raise ia.ErroIA("O Ollama não está rodando neste computador.")
    monkeypatch.setattr(ia, "_post", post)
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", idx=ia.Indice.construir(com_vetores=False)))
    assert evs[-1]["tipo"] == "erro" and evs[-1]["texto"] == "O Ollama não está rodando neste computador."


# ---------- rotas do servidor ----------

@pytest.fixture
def srv(monkeypatch, tmp_path):
    monkeypatch.setenv("PROCURERISK_DIR", str(tmp_path))
    spec = importlib.util.spec_from_file_location("servidor_ia", RAIZ / "site" / "servidor.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.acesso._erros.clear()
    mod.acesso.criar("ana", "Ana", "segredo123", "admin")
    recebido = {}

    def responder(pergunta, historico=None, analises=None, modo="guiado", parar=None):
        recebido.update(pergunta=pergunta, modo=modo, analises=analises)
        yield {"tipo": "texto", "texto": "Olá"}
        yield {"tipo": "fim", "resposta": "Olá", "citadas": []}
    monkeypatch.setattr(ia, "responder", responder)
    monkeypatch.setattr(ia, "status", lambda: {"disponivel": True, "modelo": "falso"})
    s = ThreadingHTTPServer(("127.0.0.1", 0), partial(mod.Manipulador, directory=str(RAIZ / "site")))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{s.server_address[1]}", mod, recebido
    s.shutdown()


def _chamar(url, dados=None, cookie=None):
    import urllib.error
    import urllib.request
    cab = {"Cookie": cookie} if cookie else {}
    corpo = None
    if dados is not None:
        corpo = json.dumps(dados).encode()
        cab["Content-Type"] = "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=corpo, headers=cab), timeout=10) as r:
            return r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def test_rotas_da_ia_exigem_login_e_transmitem_eventos(srv):
    url, mod, recebido = srv
    assert _chamar(url + "/api/ia/status")[0] == 401
    assert _chamar(url + "/api/ia/perguntar", {"pergunta": "oi"})[0] == 401
    _, cab, _ = _chamar(url + "/api/auth/entrar", {"login": "ana", "senha": "segredo123"})
    cookie = cab["Set-Cookie"].split(";")[0]
    st, _, corpo = _chamar(url + "/api/ia/status", cookie=cookie)
    assert st == 200 and json.loads(corpo) == {"disponivel": True, "modelo": "falso", "ocupada": False}

    st, cab, corpo = _chamar(url + "/api/ia/perguntar", {"pergunta": "oi", "modo": "profundo", "analises": [{"id": "a"}, 3]}, cookie=cookie)
    assert st == 200 and cab["Content-Type"].startswith("application/x-ndjson")
    evs = [json.loads(l) for l in corpo.decode().splitlines()]
    assert [e["tipo"] for e in evs] == ["texto", "fim"]
    assert recebido == {"pergunta": "oi", "modo": "profundo", "analises": [{"id": "a"}]}


def test_ia_ocupada_responde_429_e_pedido_grande_413(srv):
    url, mod, _ = srv
    _, cab, _ = _chamar(url + "/api/auth/entrar", {"login": "ana", "senha": "segredo123"})
    cookie = cab["Set-Cookie"].split(";")[0]
    assert _chamar(url + "/api/ia/perguntar", {"pergunta": "x" * 400_000}, cookie=cookie)[0] == 413
    mod._IA_TRAVA.acquire()
    try:
        assert _chamar(url + "/api/ia/perguntar", {"pergunta": "oi"}, cookie=cookie)[0] == 429
    finally:
        mod._IA_TRAVA.release()


def test_chamada_de_ferramenta_malformada_refaz_sem_ferramentas(modelo_falso, monkeypatch):
    roteiro, pedidos, idx = modelo_falso
    original = ia._post

    def post(caminho, corpo, timeout=600):
        if "tools" in corpo:
            pedidos.append(corpo)
            raise ia.ErroIA("O Ollama respondeu 500: qwen3.5 tool call parsing failed")
        return original(caminho, corpo, timeout)
    monkeypatch.setattr(ia, "_post", post)
    roteiro.append([_msg("Fica pendente [S1]."), FIM])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", modo="direto", idx=idx))
    assert [e["tipo"] for e in evs].count("reinicio") == 1
    assert "tools" in pedidos[0] and "tools" not in pedidos[1]
    assert evs[-1]["tipo"] == "fim" and evs[-1]["resposta"] == "Fica pendente [S1]."


def test_erro_no_meio_do_fluxo_vira_evento_de_erro(modelo_falso):
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([{"error": "sem memória"}])
    roteiro.append([{"error": "sem memória"}])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", modo="direto", idx=idx))
    assert evs[-1]["tipo"] == "erro" and "sem memória" in evs[-1]["texto"]


def test_modo_padrao_e_guiado(modelo_falso):
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([_msg("<raciocinio>frete ausente</raciocinio>Fica pendente [S1]."), FIM])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", idx=idx))
    assert evs[-1]["modo"] == "guiado" and pedidos[0]["think"] is False
    assert "<raciocinio>" in pedidos[0]["messages"][0]["content"]
    assert any(e["tipo"] == "pensamento" for e in evs)


def test_resposta_vazia_tenta_de_novo_no_formato_simples(modelo_falso):
    """O modelo pequeno às vezes encerra sem escrever nada (visto na amostra de tests/simular_conversas.py --ia)."""
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([FIM])
    roteiro.append([_msg("Fica pendente [S1]."), FIM])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", idx=idx))
    assert [e["tipo"] for e in evs].count("reinicio") == 1
    assert "<raciocinio>" not in pedidos[1]["messages"][0]["content"] and "tools" not in pedidos[1]
    assert evs[-1]["tipo"] == "fim" and evs[-1]["resposta"] == "Fica pendente [S1]."


def test_resposta_vazia_duas_vezes_vira_recusa_e_nao_caixa_em_branco(modelo_falso):
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([FIM])
    roteiro.append([FIM])
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", idx=idx))
    assert evs[-1]["tipo"] == "fim" and evs[-1]["recusou"] and evs[-1]["resposta"].startswith("Não consegui")


def test_ollama_travado_encerra_por_tempo(modelo_falso, monkeypatch):
    roteiro, pedidos, idx = modelo_falso

    class Travado(FakeResp):
        def __iter__(self):
            raise TimeoutError("timed out")
    monkeypatch.setattr(ia, "_post", lambda c, corpo, timeout=600: Travado([]))
    evs = list(ia.responder("O que acontece se o fornecedor não informar o frete?", idx=idx))
    assert evs[-1]["tipo"] == "erro" and "demorou" in evs[-1]["texto"]


@pytest.mark.parametrize("errado, certo", [("cuso espeado", "custo esperado"), ("rgra de alcada", "regra de alcada"),
                                           ("proosta eliminada", "proposta eliminada"), ("motr de regrs", "motor de regras")])
def test_busca_corrige_erro_de_digitacao(errado, certo):
    idx = ia.Indice.construir(com_vetores=False)
    assert idx.corrigir(errado) == certo


def test_busca_com_erro_acha_o_mesmo_trecho():
    idx = ia.Indice.construir(com_vetores=False)
    limpo = idx.buscar("o que é custo esperado?", modo="bm25")[0]["trecho"].id
    assert idx.buscar("o que é cuso espeado?", modo="bm25")[0]["trecho"].id == limpo


def test_tabela_vira_frase_com_o_nome_da_coluna():
    """Sem isso a IA lia "frete a combinar vira zero" (o problema de hoje) como se fosse o que o ProcureRisk faz."""
    t = "Antes\n| Hoje | Com o ProcureRisk |\n|---|---|\n| Frete vira zero | Fica em branco |\nDepois"
    assert ia.tabelas_em_frases(t) == "Antes\n- Hoje: Frete vira zero · Com o ProcureRisk: Fica em branco\nDepois"
    assert ia.tabelas_em_frases("sem | tabela aqui") == "sem | tabela aqui"
    assert "Hoje: Frete vira zero" in ia._fonte_xml("S1", "README.md", t)


def test_texto_reescrito_depois_da_ferramenta_nao_sai_duplicado(modelo_falso):
    roteiro, pedidos, idx = modelo_falso
    roteiro.append([_msg("Fica no navegador [S1].", tool_calls=[{"function": {"name": "calcular_alcada", "arguments": {"valor": "100"}}}]), FIM])
    roteiro.append([_msg("Fica no navegador [S1]."), FIM])
    evs = list(ia.responder("Onde ficam salvos os dados?", modo="direto", idx=idx))
    assert evs[-1]["resposta"] == "Fica no navegador [S1]."


def test_limites_de_alcada_do_glossario_nao_viram_aviso():
    ctx = ia.Contexto()
    ctx.nova("docs/prd.md › RN02", "Prazo maior que o máximo elimina a proposta.", "doc")
    _, _, avisos = ia.conferir("Até R$ 5.000,00 aprova o comprador; acima de R$ 20.000,00, a diretoria [S1].", ctx)
    assert not avisos
    _, _, avisos = ia.conferir("Custa R$ 7.777,00 [S1].", ctx)
    assert avisos and "7.777,00" in avisos[0]
