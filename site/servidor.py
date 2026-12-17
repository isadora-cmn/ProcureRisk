"""Servidor local da plataforma ProcureRisk.

Serve a pasta do site e repassa consultas de preço à API pública de Dados
Abertos do Compras.gov.br, que não aceita chamadas feitas direto do navegador.

Uso:
    python servidor.py            # http://localhost:8000
    python servidor.py --porta 8080

Escuta apenas em 127.0.0.1. Só repassa códigos numéricos do catálogo para dois
endpoints fixos; nenhum outro endereço pode ser consultado por aqui.

A plataforma (app.html) e as rotas /api/ exigem login (cotacao/acesso.py). Na
primeira vez, a tela de entrada pede para criar a conta de administrador.
"""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import threading
import time
import urllib.error
from datetime import date
import urllib.parse
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from http.cookies import SimpleCookie
from pathlib import Path

PASTA = Path(__file__).resolve().parent
if str(PASTA.parent) not in sys.path:
    sys.path.insert(0, str(PASTA.parent))
from cotacao import acesso  # noqa: E402

SESSOES = acesso.Sessoes()
COOKIE = "pr_sessao"
PROTEGIDAS = ("/app.html",)                       # páginas que só abrem com login
API_PROTEGIDA = ("/api/gmail/", "/api/ia/", "/api/precos", "/api/catalogo", "/api/eventos", "/api/fornecedores", "/api/analises", "/api/emails")
LOCAIS = ("localhost", "127.0.0.1")
API = "https://dadosabertos.compras.gov.br"
ROTAS = {
    "/api/precos": ("/modulo-pesquisa-preco/1_consultarMaterial",
                    lambda c: {"pagina": 1, "tamanhoPagina": 100, "tipo": "codigoItemCatalogo", "codigo": c}),
    "/api/catalogo": ("/modulo-material/4_consultarItemMaterial",
                      lambda c: {"pagina": 1, "tamanhoPagina": 10, "codigoItem": c}),
}
CACHE: dict[str, tuple[float, bytes]] = {}
CACHE_SEGUNDOS = 600
_ID_GMAIL = re.compile(r"^[0-9a-f]{6,32}$")


def gmail():
    """Integração opcional (cotacao/gmail.py). Importada só quando a plataforma pede."""
    from cotacao import gmail as g
    return g


_TESTES_TRAVA = threading.Lock()  # uma rodada de testes por vez
# Página "Testes ao vivo" (testes-ao-vivo.html): a suíte inteira, sempre o mesmo comando, sem nada vindo da página.
COMANDO_TESTES = [sys.executable, "-m", "pytest", "-v", "--color=no", "-p", "no:cacheprovider"]
_IA_TRAVA = threading.Lock()  # uma resposta por vez: a GPU só aguenta um modelo gerando
LIMITE_IA = 300_000           # bytes; o pedido leva o histórico e as análises do navegador
ROTAS_ANALISES = ("/api/analises", "/api/analises/excluir")
LIMITE_ANALISE = 2_100_000     # bytes; a análise inteira com os textos das propostas (cotacao/analises_banco.py)


def ia():
    """Assistente local (cotacao/assistente.py). Importado só quando a plataforma pede."""
    from cotacao import assistente
    return assistente


def aquecer_ia() -> None:
    """Prepara o índice das fontes em segundo plano, para a primeira pergunta não esperar."""
    try:
        a = ia()
        if a.status().get("disponivel"):
            a.indice()
    except Exception:  # noqa: BLE001 - sem IA a plataforma segue no modo regras
        pass


def buscar(caminho: str, params: dict) -> bytes:
    url = API + caminho + "?" + urllib.parse.urlencode(params)
    agora = time.time()
    if url in CACHE and agora - CACHE[url][0] < CACHE_SEGUNDOS:
        return CACHE[url][1]
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "ProcureRisk-lab/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        corpo = resp.read()
    json.loads(corpo)  # garante que é JSON antes de repassar
    CACHE[url] = (agora, corpo)
    return corpo


class Manipulador(SimpleHTTPRequestHandler):
    def log_message(self, formato, *args):  # log sem conteúdo de consultas
        print(f"[{self.log_date_time_string()}] {self.command} {self.path.split('?')[0]} -> {args[1] if len(args) > 1 else ''}")

    def end_headers(self):
        # proteções básicas em todas as respostas
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "same-origin")
        if (self.path.split("?")[0] or "/").endswith((".html", "/")):
            self.send_header("Cache-Control", "no-store")
        elif (self.path.split("?")[0]).endswith((".css", ".js")):
            self.send_header("Cache-Control", "no-cache")  # confere a versão a cada visita: nada de estilo velho
        super().end_headers()

    def responder_json(self, status: int, corpo: bytes, cookie: str | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(corpo)))
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(corpo)

    def json(self, status: int, dados: dict, cookie: str | None = None) -> None:
        self.responder_json(status, json.dumps(dados, ensure_ascii=False).encode(), cookie)

    # ---------- sessão ----------
    def token(self) -> str | None:
        c = SimpleCookie()
        try:
            c.load(self.headers.get("Cookie") or "")
        except Exception:  # noqa: BLE001 - cookie malformado = sem sessão
            return None
        return c[COOKIE].value if COOKIE in c else None

    def usuario(self) -> dict | None:
        return SESSOES.obter(self.token())

    def origem_local(self) -> bool:
        """Bloqueia DNS rebinding e pedidos vindos de páginas de outros sites."""
        host = (self.headers.get("Host") or "").split(":")[0]
        origem = self.headers.get("Origin") or self.headers.get("Referer") or ""
        return host in LOCAIS and (not origem or urllib.parse.urlsplit(origem).hostname in LOCAIS)

    def do_GET(self):
        partes = urllib.parse.urlsplit(self.path)
        if partes.path == "/api/status":
            return self.responder_json(200, b'{"ok": true}')
        if partes.path == "/api/auth/eu":
            u = self.usuario()
            if u:
                u = dict(u, foto=acesso.tem_foto(u["login"]))
            return self.json(200, {"usuario": u, "primeiro_acesso": not acesso.existe_conta()})
        if partes.path in PROTEGIDAS and not self.usuario():
            volta = urllib.parse.quote(partes.path.lstrip("/") + (("?" + partes.query) if partes.query else ""))
            self.send_response(302)
            self.send_header("Location", "/entrar.html?volta=" + volta)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        if partes.path.startswith(API_PROTEGIDA) or partes.path.startswith("/api/auth/"):
            if not self.origem_local():
                return self.responder_json(403, '{"erro": "Acesso permitido só a partir deste computador."}'.encode())
            u = self.usuario()
            if not u:
                return self.json(401, {"erro": "Sua sessão terminou. Entre de novo.", "login": True})
            if partes.path == "/api/auth/usuarios":
                if u["papel"] != "admin":
                    return self.json(403, {"erro": "Só administradores gerenciam contas."})
                return self.json(200, {"usuarios": acesso.listar()})
            if partes.path == "/api/auth/foto":
                foto = acesso.ler_foto(u["login"])
                if not foto:
                    return self.json(404, {"erro": "Sem foto."})
                self.send_response(200)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(foto)))
                self.send_header("Cache-Control", "private, no-store")
                self.end_headers()
                self.wfile.write(foto)
                return None
        if partes.path == "/api/ia/status":
            try:
                st = ia().status()
            except ImportError:
                st = {"disponivel": False, "motivo": "Assistente local não encontrado."}
            st["ocupada"] = _IA_TRAVA.locked()
            return self.json(200, st)
        if partes.path.startswith("/api/gmail/"):
            return self.rota_gmail(partes)
        if partes.path == "/api/fornecedores":
            return self.rota_fornecedores()
        if partes.path == "/api/emails":
            q = urllib.parse.parse_qs(partes.query)
            return self.rota_emails(q.get("modo", [""])[0], q.get("codigo", [""])[0][:60])
        if partes.path == "/api/analises":
            modo = urllib.parse.parse_qs(partes.query).get("modo", [""])[0]
            return self.rota_analises(lambda m, c: {"analises": m.listar(c, modo), "apagadas": m.apagadas(c, modo)})
        if partes.path == "/api/eventos":
            analise = urllib.parse.parse_qs(partes.query).get("analise", [""])[0]
            if not analise or len(analise) > 100:
                return self.json(400, {"erro": "Informe a análise."})
            return self.rota_eventos(lambda m, c: {"eventos": m.listar(c, analise)})
        if partes.path in ROTAS:
            codigo = urllib.parse.parse_qs(partes.query).get("codigo", [""])[0]
            if not codigo.isdigit() or len(codigo) > 10:
                return self.responder_json(400, '{"erro": "Código do catálogo inválido."}'.encode())
            caminho, montar = ROTAS[partes.path]
            if partes.path == "/api/precos":
                return self.rota_precos(codigo, caminho, montar(codigo))
            try:
                return self.responder_json(200, buscar(caminho, montar(codigo)))
            except urllib.error.HTTPError as e:
                return self.responder_json(502, json.dumps({"erro": f"A API pública respondeu {e.code}."}).encode())
            except Exception:  # noqa: BLE001 - qualquer falha de rede vira 502 claro
                return self.responder_json(502, '{"erro": "Não foi possível consultar a API pública agora."}'.encode())
        return super().do_GET()

    # ---------- contas ----------
    def do_POST(self):
        partes = urllib.parse.urlsplit(self.path)
        try:
            tam = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            tam = -1
        limite = LIMITE_IA if partes.path in ("/api/ia/perguntar", "/api/ia/ler") else 400_000 if partes.path in ("/api/auth/foto", "/api/eventos") else LIMITE_ANALISE if partes.path in ROTAS_ANALISES else 10_000
        if not 0 <= tam <= limite:
            self.close_connection = True
            resto = min(tam, 4_000_000)  # descarta o corpo antes de responder (no Windows, senão a conexão cai)
            while resto > 0:
                lido = self.rfile.read(min(resto, 65536))
                if not lido:
                    break
                resto -= len(lido)
            return self.json(413, {"erro": "Pedido grande demais."})
        bruto = self.rfile.read(tam)  # lê antes de responder (no Windows, responder antes derruba a conexão)
        if not partes.path.startswith("/api/auth/") and partes.path not in ("/api/ia/perguntar", "/api/ia/ler", "/api/eventos", "/api/testes") + ROTAS_ANALISES:
            return self.json(404, {"erro": "Rota desconhecida."})
        if not self.origem_local():
            return self.json(403, {"erro": "Acesso permitido só a partir deste computador."})
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            return self.json(415, {"erro": "Envie JSON."})
        try:
            dados = json.loads(bruto or b"{}")
            if not isinstance(dados, dict):
                raise ValueError
        except ValueError:
            return self.json(400, {"erro": "JSON inválido."})
        txt = lambda k: str(dados.get(k) or "")  # noqa: E731
        if partes.path == "/api/ia/ler":
            if not self.usuario():
                return self.json(401, {"erro": "Sua sessão terminou. Entre de novo.", "login": True})
            return self.rota_ler(dados)
        if partes.path == "/api/eventos":
            if not self.usuario():
                return self.json(401, {"erro": "Sua sessão terminou. Entre de novo.", "login": True})
            return self.rota_eventos(lambda m, c: {"gravados": m.gravar(c, dados.get("eventos"))})
        if partes.path in ROTAS_ANALISES:
            if not self.usuario():
                return self.json(401, {"erro": "Sua sessão terminou. Entre de novo.", "login": True})
            if partes.path == "/api/analises/excluir":
                return self.rota_analises(lambda m, c: {"excluida": m.excluir(c, dados.get("modo"), txt("id"))})
            versao = dados.get("versao")
            if versao is not None and (isinstance(versao, bool) or not isinstance(versao, int)):
                return self.json(400, {"erro": "Versão inválida."})
            return self.rota_analises(lambda m, c: {"analise": m.salvar(c, dados.get("modo"), dados.get("documento"), versao)})
        if partes.path == "/api/testes":
            return self.rota_testes()
        if partes.path == "/api/ia/perguntar":
            if not self.usuario():
                return self.json(401, {"erro": "Sua sessão terminou. Entre de novo.", "login": True})
            return self.rota_ia(dados)
        cookie_base = f"{COOKIE}={{}}; HttpOnly; SameSite=Strict; Path=/"
        try:
            if partes.path == "/api/auth/entrar":
                u = acesso.verificar(txt("login"), txt("senha"))
                if not u:
                    return self.json(401, {"erro": "Login ou senha incorretos."})
                SESSOES.encerrar(self.token())  # nova sessão a cada entrada
                return self.json(200, {"usuario": u}, cookie_base.format(SESSOES.criar(u)) + f"; Max-Age={acesso.SESSAO_MAX_S}")
            if partes.path == "/api/auth/sair":
                SESSOES.encerrar(self.token())
                return self.json(200, {"ok": True}, cookie_base.format("") + "; Max-Age=0")
            if partes.path == "/api/auth/primeiro-acesso":
                if acesso.existe_conta():
                    return self.json(409, {"erro": "A conta de administrador já foi criada. Entre com ela."})
                u = acesso.criar(txt("login"), txt("nome"), txt("senha"), "admin")
                return self.json(200, {"usuario": u}, cookie_base.format(SESSOES.criar(u)) + f"; Max-Age={acesso.SESSAO_MAX_S}")
            u = self.usuario()
            if not u:
                return self.json(401, {"erro": "Sua sessão terminou. Entre de novo.", "login": True})
            if partes.path == "/api/auth/foto":
                bruto_img = txt("imagem")
                if not bruto_img.startswith("data:image/jpeg;base64,"):
                    return self.json(400, {"erro": "Envie a foto em JPEG."})
                try:
                    dados_img = base64.b64decode(bruto_img.split(",", 1)[1], validate=True)
                except ValueError:
                    return self.json(400, {"erro": "Imagem inválida."})
                acesso.salvar_foto(u["login"], dados_img)
                return self.json(200, {"ok": True})
            if partes.path == "/api/auth/foto/remover":
                acesso.remover_foto(u["login"])
                return self.json(200, {"ok": True})
            if partes.path == "/api/auth/senha":
                acesso.trocar_senha(u["login"], txt("atual"), txt("nova"))
                return self.json(200, {"ok": True})
            if u["papel"] != "admin":
                return self.json(403, {"erro": "Só administradores gerenciam contas."})
            if partes.path == "/api/auth/usuarios":
                return self.json(200, {"usuario": acesso.criar(txt("login"), txt("nome"), txt("senha"), txt("papel") or "comprador")})
            if partes.path == "/api/auth/usuarios/ativo":
                if txt("login") == u["login"]:
                    return self.json(400, {"erro": "Você não pode desativar a própria conta."})
                conta = acesso.definir_ativo(txt("login"), bool(dados.get("ativo")))
                if not conta["ativo"]:
                    SESSOES.encerrar_de(conta["login"])
                return self.json(200, {"usuario": conta})
        except acesso.ErroAcesso as e:
            return self.json(400, {"erro": str(e)})
        return self.json(404, {"erro": "Rota desconhecida."})

    def rota_eventos(self, acao) -> None:
        """Registro de eventos do Chronos no PostgreSQL (cotacao/eventos.py). Sem banco, responde 503
        e o navegador segue só com o registro local."""
        from cotacao import banco, eventos
        try:
            if not banco.url(obrigatoria=False):
                return self.json(503, {"erro": "Banco não configurado.", "semBanco": True})
            with banco.conectar() as conexao:
                return self.json(200, acao(eventos, conexao))
        except eventos.EventoInvalido as e:
            return self.json(400, {"erro": str(e)})
        except banco.ErroBanco as e:
            return self.json(503, {"erro": str(e), "semBanco": True})
        except Exception:  # noqa: BLE001 - ex.: migração 008 não aplicada
            return self.json(503, {"erro": "Não foi possível usar o registro de eventos no banco. Rode: python -m cotacao.banco migrar", "semBanco": True})

    def rota_analises(self, acao) -> None:
        """Análises da plataforma no banco (cotacao/analises_banco.py). Sem banco, responde 503
        e a tela segue guardando no navegador. Versão velha responde 409 com a análise atual."""
        from cotacao import analises_banco, banco
        try:
            if not banco.url(obrigatoria=False):
                return self.json(503, {"erro": "Banco não configurado.", "semBanco": True})
            with banco.conectar() as conexao:
                return self.json(200, acao(analises_banco, conexao))
        except analises_banco.AnaliseInvalida as e:
            return self.json(400, {"erro": str(e)})
        except analises_banco.Conflito as e:
            return self.json(409, {"erro": str(e), "conflito": True, "atual": e.atual})
        except Exception:  # noqa: BLE001 - banco desligado ou migração 010 não aplicada
            return self.json(503, {"erro": "Não foi possível usar as análises no banco. Confira o endereço no .env e rode: python -m cotacao.banco migrar", "semBanco": True})

    def rota_emails(self, modo: str, codigo: str) -> None:
        """E-mails de propostas do banco para importar numa análise (cotacao/emails_banco.py).
        Só leitura. Sem banco, responde 503 e o quadro avisa que o banco está desligado."""
        from cotacao import banco, emails_banco
        try:
            if not banco.url(obrigatoria=False):
                return self.json(503, {"erro": "Banco não configurado.", "semBanco": True})
            with banco.conectar() as conexao:
                return self.json(200, emails_banco.listar(conexao, modo, codigo))
        except emails_banco.ModoInvalido as e:
            return self.json(400, {"erro": str(e)})
        except Exception:  # noqa: BLE001 - banco desligado ou migração 006 não aplicada
            return self.json(503, {"erro": "Não foi possível ler os e-mails do banco. Confira o endereço no .env e rode: python -m cotacao.banco migrar", "semBanco": True})

    def rota_fornecedores(self) -> None:
        """Empresas reais do banco (cotacao/fornecedores_banco.py), com a situação na Receita.
        Sem banco, responde 503 e a tela segue só com a consulta de CNPJ na hora."""
        from cotacao import banco, fornecedores_banco
        try:
            if not banco.url(obrigatoria=False):
                return self.json(503, {"erro": "Banco não configurado.", "semBanco": True})
            with banco.conectar() as conexao:
                return self.json(200, fornecedores_banco.listar(conexao))
        except Exception:  # noqa: BLE001 - banco desligado ou migração 005 não aplicada
            return self.json(503, {"erro": "Não foi possível ler os fornecedores do banco. Confira se o PostgreSQL está ligado e rode: python -m cotacao.banco migrar", "semBanco": True})

    def rota_precos(self, codigo: str, caminho: str, params: dict) -> None:
        """Preços públicos (D08: só referência). Com banco ligado (cotacao/precos_banco.py), preços
        recentes saem do banco; senão vêm da API pública e são guardados no banco; se a API falhar,
        sai o que o banco já tinha. Sem banco, funciona como antes. Nos dois caminhos, o nome e o
        CPF de pessoa física saem antes de chegar à tela."""
        from cotacao import precos_banco
        with precos_banco.BancoOpcional() as bd:
            guardado = bd.recente(codigo)
            if guardado:
                return self.json(200, guardado)
            try:
                corpo = buscar(caminho, params)
            except Exception as e:  # noqa: BLE001 - falha de rede ou HTTP: reserva do banco ou 502 claro
                reserva = bd.reserva(codigo)
                if reserva:
                    return self.json(200, reserva)
                if isinstance(e, urllib.error.HTTPError):
                    return self.responder_json(502, json.dumps({"erro": f"A API pública respondeu {e.code}."}).encode())
                return self.responder_json(502, '{"erro": "Não foi possível consultar a API pública agora."}'.encode())
            bd.guardar(codigo, corpo, API + caminho + "?" + urllib.parse.urlencode(params))
            return self.json(200, bd.marcar_situacao(precos_banco.sem_dados_pessoais(json.loads(corpo))))

    def rota_ler(self, dados: dict) -> None:
        """Agente de propostas: a Cota lê UM e-mail e devolve os campos com o trecho de origem.

        Cada e-mail é lido sozinho (uma injeção num e-mail não afeta outro) e todo valor sem
        trecho literal no e-mail é descartado (conferir_evidencias). Sem a IA local, responde
        {"ok": false, "offline": true} e a plataforma fica com a leitura por regras.
        """
        from cotacao.extractors import FalhaExtracao, conferir_evidencias
        from cotacao.extrator_ia import ExtratorCota
        texto, arquivo = str(dados.get("texto") or ""), str(dados.get("arquivo") or "")[:200] or None
        if not _IA_TRAVA.acquire(timeout=600):  # fila: uma leitura por vez na GPU
            return self.json(200, {"ok": False, "erro": "A IA está ocupada."})
        t0 = time.time()
        try:
            res = conferir_evidencias(ExtratorCota().extrair(texto, arquivo), texto)
        except FalhaExtracao as e:
            return self.json(200, {"ok": False, "offline": True, "erro": str(e)})
        finally:
            _IA_TRAVA.release()
        if not res.ok:
            return self.json(200, {"ok": False, "erro": res.erro})
        return self.json(200, {"ok": True, "segundos": round(time.time() - t0, 1), "avisos": res.avisos,
                               "campos": {k: {"valor": c.valor, "evidencia": c.evidencia} for k, c in res.campos.items()}})

    def rota_ia(self, dados: dict) -> None:
        """Responde em NDJSON: um evento JSON por linha, enviado assim que fica pronto."""
        lista = lambda k: [x for x in (dados.get(k) or []) if isinstance(x, dict)][:50]  # noqa: E731
        if not _IA_TRAVA.acquire(timeout=1):
            return self.json(429, {"erro": "A IA está respondendo outra pergunta. Tente de novo em instantes."})
        try:
            a = ia()
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            caiu = False

            def parar() -> bool:
                return caiu

            for ev in a.responder(str(dados.get("pergunta") or ""), historico=lista("historico"),
                                  analises=lista("analises"), modo=str(dados.get("modo") or "guiado"), parar=parar):
                try:
                    self.wfile.write(json.dumps(ev, ensure_ascii=False).encode() + b"\n")
                    self.wfile.flush()
                except OSError:  # a pessoa fechou a página ou clicou em parar
                    caiu = True
                    break
        except ImportError:
            return self.json(200, {"tipo": "erro", "texto": "Assistente local não encontrado."})
        finally:
            _IA_TRAVA.release()
        return None

    def rota_testes(self) -> None:
        """Roda a suíte de testes e manda a saída linha por linha, enquanto roda (página testes-ao-vivo.html).

        Só deste computador (origem_local, JSON obrigatório) e sempre o mesmo comando: a página
        não escolhe nada. Uma rodada por vez; se a página fechar, a rodada para.
        """
        import os
        import subprocess
        if not _TESTES_TRAVA.acquire(blocking=False):
            return self.json(429, {"erro": "Os testes já estão rodando. Espere terminar."})
        proc = None
        try:
            env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUNBUFFERED="1")
            proc = subprocess.Popen(COMANDO_TESTES, cwd=str(PASTA.parent), env=env, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            self.wfile.write(("$ python -m pytest -v\n").encode())
            self.wfile.flush()
            for linha in proc.stdout:
                try:
                    self.wfile.write(linha)
                    self.wfile.flush()
                except OSError:  # a página foi fechada: para a rodada
                    proc.kill()
                    return None
            codigo = proc.wait()
            try:
                self.wfile.write(f"\n[fim: código {codigo}]\n".encode())
                self.wfile.flush()
            except OSError:
                pass
        finally:
            if proc and proc.poll() is None:
                proc.kill()
            _TESTES_TRAVA.release()
        return None

    def rota_gmail(self, partes) -> None:
        try:
            g = gmail()
        except ImportError:
            return self.responder_json(200, json.dumps({"conectado": False, "erro": "Integração com o Gmail não encontrada."}).encode())
        q = urllib.parse.parse_qs(partes.query)
        try:
            if partes.path == "/api/gmail/original":
                mid, _, numero = q.get("id", [""])[0].partition(":")
                if not _ID_GMAIL.fullmatch(mid) or not re.fullmatch(r"[1-9][0-9]{0,3}", numero):
                    return self.json(400, {"erro": "Identificador inválido"})
                try:
                    tipo, dados = g.original(mid, int(numero))
                except Exception:
                    return self.json(404, {"erro": "Anexo indisponível"})
                self.send_response(200)
                self.send_header("Content-Type", tipo)
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Cache-Control", "private, no-store")
                self.send_header("Content-Length", str(len(dados)))
                self.end_headers()
                return self.wfile.write(dados)
            if partes.path == "/api/gmail/status":
                g.credenciais()
                return self.responder_json(200, b'{"conectado": true}')
            if partes.path == "/api/gmail/propostas":
                vistas = {v for v in q.get("vistas", [""])[0].split(",") if _ID_GMAIL.match(v)}
                itens = g.buscar(q.get("codigo", [""])[0], ja_vistas=vistas)
                return self.responder_json(200, json.dumps({"propostas": g.como_dicts(itens)}, ensure_ascii=False).encode())
            if partes.path == "/api/gmail/varrer":
                try:
                    inicio = date.fromisoformat(q.get("inicio", [""])[0])
                    fim = date.fromisoformat(q.get("fim", [""])[0])
                except ValueError:
                    return self.responder_json(400, '{"erro": "Datas inválidas: use AAAA-MM-DD."}'.encode())
                itens = g.varrer(inicio, fim, q.get("termo", [""])[0], codigo=q.get("codigo", [""])[0])
                return self.responder_json(200, json.dumps({"propostas": g.como_dicts(itens)}, ensure_ascii=False).encode())
        except g.ErroGmail as e:
            return self.responder_json(200, json.dumps({"conectado": False, "erro": str(e)}, ensure_ascii=False).encode())
        return self.responder_json(404, b'{"erro": "Rota desconhecida."}')


def main() -> None:
    ap = argparse.ArgumentParser(description="Servidor local da plataforma ProcureRisk")
    ap.add_argument("--porta", type=int, default=8000)
    args = ap.parse_args()
    servidor = ThreadingHTTPServer(("127.0.0.1", args.porta), partial(Manipulador, directory=str(PASTA)))
    print(f"ProcureRisk rodando em http://localhost:{args.porta}/  (plataforma: /app.html)  Ctrl+C para sair")
    threading.Thread(target=aquecer_ia, daemon=True).start()
    if not acesso.existe_conta():
        print(f"Primeiro uso: abra http://localhost:{args.porta}/entrar.html para criar a conta de administrador.")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrado.")


if __name__ == "__main__":
    main()
