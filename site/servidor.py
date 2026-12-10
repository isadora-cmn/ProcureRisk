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
import time
import urllib.error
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
