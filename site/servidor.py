"""Servidor local da plataforma ProcureRisk.

Serve a pasta do site e repassa consultas de preço à API pública de Dados
Abertos do Compras.gov.br, que não aceita chamadas feitas direto do navegador.

Uso:
    python servidor.py            # http://localhost:8000
    python servidor.py --porta 8080

Escuta apenas em 127.0.0.1. Só repassa códigos numéricos do catálogo para dois
endpoints fixos; nenhum outro endereço pode ser consultado por aqui.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
from datetime import date
import urllib.parse
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PASTA = Path(__file__).resolve().parent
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
    if str(PASTA.parent) not in sys.path:
        sys.path.insert(0, str(PASTA.parent))
    from cotacao import gmail as g
    return g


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

    def responder_json(self, status: int, corpo: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        partes = urllib.parse.urlsplit(self.path)
        if partes.path == "/api/status":
            return self.responder_json(200, b'{"ok": true}')
        if partes.path.startswith("/api/gmail/"):
            return self.rota_gmail(partes)
        if partes.path in ROTAS:
            codigo = urllib.parse.parse_qs(partes.query).get("codigo", [""])[0]
            if not codigo.isdigit() or len(codigo) > 10:
                return self.responder_json(400, '{"erro": "Código do catálogo inválido."}'.encode())
            caminho, montar = ROTAS[partes.path]
            try:
                return self.responder_json(200, buscar(caminho, montar(codigo)))
            except urllib.error.HTTPError as e:
                return self.responder_json(502, json.dumps({"erro": f"A API pública respondeu {e.code}."}).encode())
            except Exception:  # noqa: BLE001 - qualquer falha de rede vira 502 claro
                return self.responder_json(502, '{"erro": "Não foi possível consultar a API pública agora."}'.encode())
        return super().do_GET()

    def rota_gmail(self, partes) -> None:
        # Só a própria plataforma, aberta neste computador, pode ler e-mails por aqui
        # (bloqueia DNS rebinding e páginas de outros sites).
        host = (self.headers.get("Host") or "").split(":")[0]
        origem = self.headers.get("Origin") or self.headers.get("Referer") or ""
        locais = ("localhost", "127.0.0.1")
        if host not in locais or (origem and urllib.parse.urlsplit(origem).hostname not in locais):
            return self.responder_json(403, '{"erro": "Acesso permitido só a partir deste computador."}'.encode())
        try:
            g = gmail()
        except ImportError:
            return self.responder_json(200, json.dumps({"conectado": False, "erro": "Integração com o Gmail não encontrada."}).encode())
        q = urllib.parse.parse_qs(partes.query)
        try:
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
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrado.")


if __name__ == "__main__":
    main()
