"""Busca respostas de fornecedores no Gmail (somente leitura).

    python -m cotacao.gmail login                 # uma vez: abre o navegador para autorizar
    python -m cotacao.gmail listar REQ-001        # mostra o que chegou com REQ-001 no assunto
    python -m cotacao.gmail baixar REQ-001 pasta  # grava as propostas em .txt para a CLI

Como funciona: o comprador envia o pedido de cotação com o código da requisição no
assunto. As respostas chegam na caixa de entrada com "Re: ... REQ-001". Cada anexo
PDF ou .txt vira uma proposta; sem anexo, o corpo do e-mail vira a proposta (sem o
trecho citado do pedido original).

Credenciais ficam FORA do repositório, em ~/.procurerisk/ (ou PROCURERISK_GMAIL_DIR):
- credentials.json: baixado do Google Cloud (cliente OAuth do tipo "App para computador");
- token.json: criado no primeiro login. Apague para desconectar.
Permissão pedida: gmail.readonly (ler). O sistema não envia, apaga nem marca e-mails.
Requer o extra: pip install -e ".[gmail]".
"""
from __future__ import annotations

import argparse
import base64
import html
import os
import re
import sys
from dataclasses import asdict, dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .pdf import ErroPdf, texto_de_bytes
from .planilha import texto_de_csv

ESCOPOS = ["https://www.googleapis.com/auth/gmail.readonly"]
LIMITE_TEXTO = 100 * 1024
LIMITE_MENSAGENS = 20
_CODIGO = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$")


class ErroGmail(Exception):
    pass


@dataclass
class PropostaEmail:
    id: str          # id da mensagem do Gmail (+ ":n" quando vem de anexo)
    arquivo: str     # nome do anexo ou "e-mail: <assunto>"
    remetente: str
    data: str
    texto: str | None = None
    erro: str | None = None
    assunto: str = ""


def pasta_credenciais() -> Path:
    return Path(os.environ.get("PROCURERISK_GMAIL_DIR") or Path.home() / ".procurerisk")


# ---------- autenticação ----------

def _libs():
    try:
        from google.auth.exceptions import RefreshError
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
    except ImportError as e:
        raise ErroGmail('Integração com o Gmail indisponível: instale com pip install -e ".[gmail]".') from e
    return RefreshError, Request, Credentials, InstalledAppFlow, build


def credenciais(interativo: bool = False):
    RefreshError, Request, Credentials, InstalledAppFlow, _ = _libs()
    pasta = pasta_credenciais()
    token = pasta / "token.json"
    creds = None
    if token.exists():
        creds = Credentials.from_authorized_user_file(str(token), ESCOPOS)
    if creds and creds.valid:
        return creds
    if creds and creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
            token.write_text(creds.to_json(), encoding="utf-8")
            return creds
        except RefreshError:
            creds = None  # no modo de teste do Google, o login vale 7 dias
    if not interativo:
        raise ErroGmail("Gmail não conectado ou login expirado. Rode: python -m cotacao.gmail login")
    segredo = pasta / "credentials.json"
    if not segredo.exists():
        raise ErroGmail(f"Coloque o credentials.json baixado do Google Cloud em {segredo}")
    creds = InstalledAppFlow.from_client_secrets_file(str(segredo), ESCOPOS).run_local_server(port=0, open_browser=True)
    pasta.mkdir(parents=True, exist_ok=True)
    token.write_text(creds.to_json(), encoding="utf-8")
    return creds


def servico(creds=None):
    *_, build = _libs()
    return build("gmail", "v1", credentials=creds or credenciais(), cache_discovery=False)


# ---------- leitura das mensagens ----------

def consulta(codigo: str, dias: int = 30) -> str:
    if not _CODIGO.match(codigo or ""):
        raise ErroGmail("Código da requisição inválido: use letras, números, ponto, hífen ou sublinhado.")
    return f'in:inbox subject:"{codigo}" newer_than:{int(dias)}d'


def _b64(dados: str) -> bytes:
    return base64.urlsafe_b64decode(dados + "=" * (-len(dados) % 4))


def _cabecalho(msg: dict, nome: str) -> str:
    for h in msg.get("payload", {}).get("headers", []):
        if h.get("name", "").lower() == nome.lower():
            return h.get("value", "")
    return ""


def _partes(parte: dict):
    yield parte
    for p in parte.get("parts", []) or []:
        yield from _partes(p)


def _html_para_texto(s: str) -> str:
    s = re.sub(r"(?is)<(script|style).*?</\1>", "", s)
    s = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>", "\n", s)
    return html.unescape(re.sub(r"<[^>]+>", "", s))


def sem_citacao(texto: str) -> str:
    """Corta o pedido original citado na resposta: ele traz números do comprador, não do fornecedor."""
    linhas = []
    for linha in texto.splitlines():
        if re.match(r"^\s*(Em .{5,200} escreveu:|On .{5,200} wrote:|-{2,}\s*(Mensagem original|Original Message))", linha):
            break
        if linha.lstrip().startswith(">"):
            continue
        linhas.append(linha)
    return "\n".join(linhas).strip()


def _corpo(msg: dict) -> str:
    texto, html_ = "", ""
    for p in _partes(msg.get("payload", {})):
        if p.get("filename"):
            continue
        dados = (p.get("body") or {}).get("data")
        if not dados:
            continue
        if p.get("mimeType") == "text/plain" and not texto:
            texto = _b64(dados).decode("utf-8", "replace")
        elif p.get("mimeType") == "text/html" and not html_:
            html_ = _b64(dados).decode("utf-8", "replace")
    return sem_citacao(texto or _html_para_texto(html_))


def propostas_da_mensagem(svc: Any, msg: dict) -> list[PropostaEmail]:
    mid = msg["id"]
    # Reply-To identifica o contato quando a oferta sai de um endereço genérico
    # (no-reply de ERP, conta de envio compartilhada); sem ele, vale o From.
    remetente = _cabecalho(msg, "Reply-To") or _cabecalho(msg, "From")
    data, assunto = _cabecalho(msg, "Date"), _cabecalho(msg, "Subject")
    saida: list[PropostaEmail] = []
    anexos = [p for p in _partes(msg.get("payload", {})) if p.get("filename", "").lower().endswith((".pdf", ".txt", ".csv"))]
    for n, p in enumerate(anexos, start=1):
        nome = p["filename"]
        item = PropostaEmail(f"{mid}:{n}", nome, remetente, data, assunto=assunto)
        try:
            corpo = p.get("body") or {}
            if corpo.get("attachmentId"):
                dados = _b64(svc.users().messages().attachments().get(userId="me", messageId=mid, id=corpo["attachmentId"]).execute()["data"])
            else:
                dados = _b64(corpo.get("data", ""))
            texto = texto_de_bytes(dados) if nome.lower().endswith(".pdf") else dados.decode("utf-8-sig")
            if nome.lower().endswith(".csv"):
                texto = texto_de_csv(texto)
            if len(texto.encode("utf-8")) > LIMITE_TEXTO:
                item.erro = "O texto passa do limite de 100 KB."
            else:
                item.texto = texto
        except ErroPdf as e:
            item.erro = str(e)
        except UnicodeDecodeError:
            item.erro = "O anexo .txt/.csv não está em UTF-8."
        saida.append(item)
    if not anexos:
        corpo = _corpo(msg)
        item = PropostaEmail(mid, f"e-mail: {assunto[:80]}", remetente, data, assunto=assunto)
        if not corpo:
            item.erro = "E-mail sem texto e sem anexo PDF, .txt ou .csv."
        elif len(corpo.encode("utf-8")) > LIMITE_TEXTO:
            item.erro = "O texto passa do limite de 100 KB."
        else:
            item.texto = corpo
        saida.append(item)
    return saida


TERMOS_PADRAO = ("orçamento", "orcamento", "cotação", "cotacao", "proposta", "proforma")
LIMITE_VARREDURA = 50
LIMITE_DIAS_VARREDURA = 366


def consulta_periodo(inicio: date, fim: date, termo: str = "") -> str:
    """Caixa de entrada no período, só o que parece orçamento: palavras-chave ou PDF anexo."""
    if fim < inicio:
        raise ErroGmail("A data final é anterior à inicial.")
    if (fim - inicio).days > LIMITE_DIAS_VARREDURA:
        raise ErroGmail("Escolha um período de até 1 ano.")
    termo = (termo or "").strip()
    if termo and not re.fullmatch(r"[\w .,/-]{1,60}", termo):
        raise ErroGmail("Palavra-chave inválida: use letras, números e espaços.")
    # "before:" do Gmail é exclusivo: soma um dia para incluir a data final
    base = f"in:inbox after:{inicio:%Y/%m/%d} before:{fim + timedelta(days=1):%Y/%m/%d}"
    if termo:
        return f'{base} "{termo}"'
    return base + " ({" + " ".join(TERMOS_PADRAO) + "} OR filename:pdf)"


def varrer(inicio: date, fim: date, termo: str = "", svc: Any = None, ja_vistas: set[str] | None = None) -> list[PropostaEmail]:
    """Varredura por período: devolve candidatas para o comprador escolher quais importar."""
    return _executar(consulta_periodo(inicio, fim, termo), svc, ja_vistas, LIMITE_VARREDURA)


def buscar(codigo: str, svc: Any = None, ja_vistas: set[str] | None = None, dias: int = 30) -> list[PropostaEmail]:
    """Propostas que chegaram para a requisição, ignorando mensagens já processadas."""
    return _executar(consulta(codigo, dias), svc, ja_vistas, LIMITE_MENSAGENS)


def _executar(q: str, svc: Any, ja_vistas: set[str] | None, maximo: int) -> list[PropostaEmail]:
    svc = svc or servico()
    ja_vistas = ja_vistas or set()
    try:
        r = svc.users().messages().list(userId="me", q=q, maxResults=maximo).execute()
        saida: list[PropostaEmail] = []
        for ref in reversed(r.get("messages", []) or []):  # mais antigas primeiro
            if ref["id"] in ja_vistas:
                continue
            msg = svc.users().messages().get(userId="me", id=ref["id"], format="full").execute()
            saida.extend(propostas_da_mensagem(svc, msg))
        return saida
    except ErroGmail:
        raise
    except Exception as e:  # noqa: BLE001 - erros HTTP/rede da biblioteca do Google
        status = getattr(getattr(e, "resp", None), "status", None)
        raise ErroGmail(f"O Gmail respondeu com erro {status}." if status else "Não foi possível consultar o Gmail agora.") from e


# ---------- linha de comando ----------

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao.gmail", description="Propostas de fornecedores a partir do Gmail (somente leitura).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("login", help="autoriza o acesso de leitura (abre o navegador)")
    p_l = sub.add_parser("listar", help="mostra as respostas com o código no assunto")
    p_l.add_argument("codigo")
    p_b = sub.add_parser("baixar", help="grava as propostas em .txt para python -m cotacao")
    p_b.add_argument("codigo")
    p_b.add_argument("pasta", type=Path)
    p_v = sub.add_parser("varrer", help="procura orçamentos na caixa de entrada num período (AAAA-MM-DD)")
    p_v.add_argument("inicio", type=date.fromisoformat)
    p_v.add_argument("fim", type=date.fromisoformat)
    p_v.add_argument("--termo", default="", help="palavra-chave em vez de orçamento/cotação/proposta/PDF")
    args = ap.parse_args(argv)
    try:
        if args.cmd == "login":
            credenciais(interativo=True)
            print(f"Gmail conectado. Token salvo em {pasta_credenciais() / 'token.json'} (fora do repositório).")
            return 0
        if args.cmd == "varrer":
            itens = varrer(args.inicio, args.fim, args.termo)
            for it in itens:
                print(f"- {it.data} · {it.assunto[:60]} · {it.arquivo} · " + ("ok" if it.texto else f"erro: {it.erro}"))
            print(f"{len(itens)} candidata(s) no período.")
            return 0
        itens = buscar(args.codigo)
        if not itens:
            print(f'Nenhuma resposta com "{args.codigo}" no assunto nos últimos 30 dias.')
            return 0
        if args.cmd == "listar":
            for it in itens:
                print(f"- {it.arquivo} · {it.data} · " + ("ok" if it.texto else f"erro: {it.erro}"))
            return 0
        args.pasta.mkdir(parents=True, exist_ok=True)
        for it in itens:
            if it.texto:
                nome = re.sub(r"[^\w.-]+", "_", it.id) + ".txt"
                (args.pasta / nome).write_text(it.texto, encoding="utf-8")
        print(f"{sum(1 for i in itens if i.texto)} proposta(s) gravada(s) em {args.pasta}.")
        return 0
    except ErroGmail as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1


def como_dicts(itens: list[PropostaEmail]) -> list[dict]:
    return [asdict(i) for i in itens]


if __name__ == "__main__":
    sys.exit(main())
