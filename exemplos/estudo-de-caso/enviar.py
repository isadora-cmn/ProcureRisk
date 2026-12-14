"""Envia as 30 ofertas FICTÍCIAS do estudo de caso de uma conta Gmail de teste ("fornecedor")
para outra conta de teste ("comprador"), que depois é conectada ao ProcureRisk.

Sem --enviar, só mostra o que seria enviado (nada sai do computador):

    python exemplos/estudo-de-caso/enviar.py

Para enviar de verdade (use SOMENTE contas de teste):

    $env:REMETENTE_EMAIL     = "conta-fornecedor-teste@gmail.com"
    $env:REMETENTE_SENHA_APP = "senha de app de 16 letras"   # Conta Google > Segurança > Senhas de app
    $env:DESTINO_EMAIL       = "conta-comprador-teste@gmail.com"
    python exemplos/estudo-de-caso/enviar.py --enviar

Opções: --somente 201-01-alfa,202-04-ni (envia só esses ids) · --pausa 3 (segundos entre envios).
A senha fica só na variável de ambiente: não vai para o repositório nem para o log.
O conteúdo dos e-mails também não é impresso; só id, assunto e anexo.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import smtplib
import ssl
import sys
import time
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from pathlib import Path

PASTA = Path(__file__).resolve().parent
SMTP_HOST, SMTP_PORTA = "smtp.gmail.com", 465
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def carregar(somente: set[str] | None = None) -> list[dict]:
    dados = json.loads((PASTA / "manifesto.json").read_text(encoding="utf-8"))
    msgs = dados["mensagens"]
    if somente:
        desconhecidos = somente - {m["id"] for m in msgs}
        if desconhecidos:
            raise SystemExit(f"Ids não encontrados no manifesto: {', '.join(sorted(desconhecidos))}")
        msgs = [m for m in msgs if m["id"] in somente]
    return msgs


def montar(m: dict, remetente: str, destino: str) -> EmailMessage:
    msg = EmailMessage()
    # From é a conta de teste; Reply-To identifica o fornecedor fictício (o ProcureRisk usa o Reply-To)
    msg["From"] = f"{m['fornecedor']} <{remetente}>"
    msg["To"] = destino
    msg["Reply-To"] = m["replyTo"]
    msg["Subject"] = m["assunto"]
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain="procurerisk.example")
    msg.set_content(m["corpo"])
    if m.get("anexo"):
        arq = PASTA / "anexos" / m["anexo"]
        tipo = ("application", "pdf") if arq.suffix == ".pdf" else ("text", "plain")
        msg.add_attachment(arq.read_bytes(), maintype=tipo[0], subtype=tipo[1], filename=arq.name)
    return msg


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Envia as ofertas fictícias do estudo de caso (padrão: só simula).")
    ap.add_argument("--enviar", action="store_true", help="envia de verdade (sem isso, só simula)")
    ap.add_argument("--somente", help="ids separados por vírgula")
    ap.add_argument("--pausa", type=float, default=3.0, help="segundos entre envios (padrão 3)")
    a = ap.parse_args(argv)

    somente = {s.strip() for s in a.somente.split(",") if s.strip()} if a.somente else None
    msgs = carregar(somente)

    if not a.enviar:
        print(f"SIMULAÇÃO: {len(msgs)} mensagem(ns) seriam enviadas. Nada foi enviado.\n")
        for m in msgs:
            print(f"  {m['id']:<26} {m['assunto']}" + (f"  [anexo: {m['anexo']}]" if m.get("anexo") else ""))
        print("\nPara enviar de verdade: defina REMETENTE_EMAIL, REMETENTE_SENHA_APP e DESTINO_EMAIL e use --enviar.")
        return 0

    remetente = os.environ.get("REMETENTE_EMAIL", "").strip()
    senha = os.environ.get("REMETENTE_SENHA_APP", "").replace(" ", "")
    destino = os.environ.get("DESTINO_EMAIL", "").strip()
    faltando = [n for n, v in (("REMETENTE_EMAIL", remetente), ("REMETENTE_SENHA_APP", senha), ("DESTINO_EMAIL", destino)) if not v]
    if faltando:
        print(f"Faltam variáveis de ambiente: {', '.join(faltando)}", file=sys.stderr)
        return 2
    if not (_EMAIL.match(remetente) and _EMAIL.match(destino)):
        print("REMETENTE_EMAIL ou DESTINO_EMAIL não parece um endereço de e-mail.", file=sys.stderr)
        return 2
    if remetente.lower() == destino.lower():
        print("Use duas contas diferentes: uma de fornecedor (envia) e uma de comprador (recebe).", file=sys.stderr)
        return 2

    enviados = 0
    try:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORTA, context=ssl.create_default_context()) as smtp:
            smtp.login(remetente, senha)
            for i, m in enumerate(msgs):
                smtp.send_message(montar(m, remetente, destino))
                enviados += 1
                print(f"  enviado {enviados}/{len(msgs)}: {m['id']}")
                if i < len(msgs) - 1:
                    time.sleep(max(0.0, a.pausa))
    except smtplib.SMTPAuthenticationError:
        print("O Gmail recusou o login. Confira a senha de app (precisa da verificação em duas etapas ativa).", file=sys.stderr)
        return 1
    except (smtplib.SMTPException, OSError) as e:
        print(f"Falha no envio depois de {enviados} mensagem(ns): {type(e).__name__}", file=sys.stderr)
        return 1
    print(f"\n{enviados} mensagem(ns) enviada(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
