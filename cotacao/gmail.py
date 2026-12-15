"""Busca respostas de fornecedores no Gmail (somente leitura).

    python -m cotacao.gmail login                 # uma vez: abre o navegador para autorizar
    python -m cotacao.gmail listar REQ-001        # mostra o que chegou com REQ-001 no assunto
    python -m cotacao.gmail baixar REQ-001 pasta  # grava as propostas em .txt para a CLI

Como funciona: o comprador envia o pedido de cotação com o código da requisição no
assunto. As respostas chegam na caixa de entrada com "Re: ... REQ-001". Quando a
resposta vem sem o código, a varredura procura o código na mesma conversa (o pedido
enviado antes) e marca a atribuição para o comprador confirmar; se não achar, a
proposta entra como "sem código". Cada anexo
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
    conversa: str = ""        # threadId do Gmail
    codigo: str | None = None  # código da requisição ligado a esta proposta
    codigo_origem: str = ""    # "assunto", "texto", "conversa" (precisa de confirmação) ou "" (sem código)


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


_MSGID = re.compile(r"<([\w.!#$%&'*+/=?^`{|}~@-]{3,200})>")


def _tem_codigo(texto: str, codigo: str) -> bool:
    return bool(re.search(r"(?<![\w-])" + re.escape(codigo) + r"(?![\w-])", texto or "", re.I))


def codigo_na_conversa(svc: Any, msg: dict, codigo: str) -> bool:
    """O código aparece numa mensagem anterior da conversa (o pedido de cotação enviado)?

    Olha as outras mensagens da mesma conversa (threadId) e as que o e-mail responde
    (In-Reply-To/References), mesmo quando o fornecedor trocou o assunto. Só lê o assunto.
    """
    vistos = {msg.get("id")}
    tid = msg.get("threadId")
    if tid:
        try:
            t = svc.users().threads().get(userId="me", id=tid, format="metadata", metadataHeaders=["Subject"]).execute()
            for m in t.get("messages", []) or []:
                if m.get("id") not in vistos and _tem_codigo(_cabecalho(m, "Subject"), codigo):
                    return True
                vistos.add(m.get("id"))
        except Exception:  # noqa: BLE001 - sem a conversa, segue para as referências
            pass
    refs = _MSGID.findall(_cabecalho(msg, "In-Reply-To") + " " + _cabecalho(msg, "References"))
    for ref in list(dict.fromkeys(refs))[-5:]:
        try:
            r = svc.users().messages().list(userId="me", q=f"rfc822msgid:{ref}", maxResults=1).execute()
            for m in r.get("messages", []) or []:
                if m["id"] in vistos:
                    continue
                orig = svc.users().messages().get(userId="me", id=m["id"], format="metadata", metadataHeaders=["Subject"]).execute()
                if _tem_codigo(_cabecalho(orig, "Subject"), codigo):
                    return True
        except Exception:  # noqa: BLE001
            continue
    return False


def atribuir_codigo(svc: Any, msg: dict, itens: list[PropostaEmail], codigo: str) -> None:
    """Liga as propostas de uma mensagem ao código da requisição, dizendo de onde ele veio."""
    if not codigo:
        return
    if _tem_codigo(_cabecalho(msg, "Subject"), codigo):
        origem = "assunto"
    elif any(_tem_codigo(i.texto or "", codigo) for i in itens):
        origem = "texto"
    elif codigo_na_conversa(svc, msg, codigo):
        origem = "conversa"
    else:
        origem = ""
    for i in itens:
        i.codigo, i.codigo_origem = (codigo if origem else None), origem


def _anexos(msg: dict) -> list[dict]:
    return [p for p in _partes(msg.get("payload", {}))
            if p.get("filename", "").lower().endswith((".pdf", ".txt", ".csv"))]


def original(mid: str, numero: int, svc: Any = None) -> tuple[str, bytes]:
    """Mesma ordem MIME usada na importação, sem gravar o anexo em disco."""
    svc = svc or servico()
    api = svc.users().messages()
    msg = api.get(userId="me", id=mid, format="full").execute()
    anexos = _anexos(msg)
    if not 1 <= numero <= len(anexos):
        raise ValueError("Anexo inexistente")
    parte = anexos[numero - 1]
    corpo = parte.get("body") or {}
    if corpo.get("attachmentId"):
        corpo = api.attachments().get(userId="me", messageId=mid, id=corpo["attachmentId"]).execute()
    dados = _b64(corpo["data"])
    if parte["filename"].lower().endswith(".pdf"):
        if not dados.startswith(b"%PDF-"):
            raise ValueError("PDF inválido")
        return "application/pdf", dados
    return "text/plain; charset=utf-8", dados


def propostas_da_mensagem(svc: Any, msg: dict) -> list[PropostaEmail]:
    mid = msg["id"]
    # Reply-To identifica o contato quando a oferta sai de um endereço genérico
    # (no-reply de ERP, conta de envio compartilhada); sem ele, vale o From.
    remetente = _cabecalho(msg, "Reply-To") or _cabecalho(msg, "From")
    data, assunto = _cabecalho(msg, "Date"), _cabecalho(msg, "Subject")
    conversa = msg.get("threadId", "")
    saida: list[PropostaEmail] = []
    anexos = _anexos(msg)
    for n, p in enumerate(anexos, start=1):
        nome = p["filename"]
        item = PropostaEmail(f"{mid}:{n}", nome, remetente, data, assunto=assunto, conversa=conversa)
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
        item = PropostaEmail(mid, f"e-mail: {assunto[:80]}", remetente, data, assunto=assunto, conversa=conversa)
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


def varrer(inicio: date, fim: date, termo: str = "", svc: Any = None, ja_vistas: set[str] | None = None,
           codigo: str = "") -> list[PropostaEmail]:
    """Varredura por período: devolve candidatas para o comprador escolher quais importar.

    Com o código da requisição, cada candidata diz se o código está no assunto, no texto,
    só na conversa (pedido enviado antes: o comprador confirma) ou em lugar nenhum.
    """
    codigo = (codigo or "").strip()
    if codigo and not _CODIGO.match(codigo):
        raise ErroGmail("Código da requisição inválido: use letras, números, ponto, hífen ou sublinhado.")
    return _executar(consulta_periodo(inicio, fim, termo), svc, ja_vistas, LIMITE_VARREDURA, codigo)


def buscar(codigo: str, svc: Any = None, ja_vistas: set[str] | None = None, dias: int = 30) -> list[PropostaEmail]:
    """Propostas que chegaram para a requisição, ignorando mensagens já processadas."""
    return _executar(consulta(codigo, dias), svc, ja_vistas, LIMITE_MENSAGENS, codigo)


def _executar(q: str, svc: Any, ja_vistas: set[str] | None, maximo: int, codigo: str = "") -> list[PropostaEmail]:
    svc = svc or servico()
    ja_vistas = ja_vistas or set()
    try:
        r = svc.users().messages().list(userId="me", q=q, maxResults=maximo).execute()
        saida: list[PropostaEmail] = []
        for ref in reversed(r.get("messages", []) or []):  # mais antigas primeiro
            if ref["id"] in ja_vistas:
                continue
            msg = svc.users().messages().get(userId="me", id=ref["id"], format="full").execute()
            itens = propostas_da_mensagem(svc, msg)
            atribuir_codigo(svc, msg, itens, codigo)
            saida.extend(itens)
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
    p_v.add_argument("--codigo", default="", help="código da requisição: diz se cada e-mail tem o código (ou só a conversa)")
    args = ap.parse_args(argv)
    try:
        if args.cmd == "login":
            credenciais(interativo=True)
            print(f"Gmail conectado. Token salvo em {pasta_credenciais() / 'token.json'} (fora do repositório).")
            return 0
        if args.cmd == "varrer":
            itens = varrer(args.inicio, args.fim, args.termo, codigo=args.codigo)
            for it in itens:
                cod = ""
                if args.codigo:
                    cod = {"assunto": " · código no assunto", "texto": " · código no texto",
                           "conversa": " · código só na conversa (confirme)"}.get(it.codigo_origem, " · sem código válido")
                print(f"- {it.data} · {it.assunto[:60]} · {it.arquivo} · " + ("ok" if it.texto else f"erro: {it.erro}") + cod)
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
