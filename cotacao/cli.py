"""CLI do Tech Design §4:

    python -m cotacao requisicao.json emails/ --riscos riscos.json --saida resultado.json

Sem --riscos, opera como Cotação Certa (só custo direto). A revisão humana é
interativa no terminal; --confirmar-tudo faz o mesmo que o botão "Confirmar todas"
da plataforma (útil para demonstração e CI). Cancelar não produz recomendação.

Códigos de saída: 0 ok · 1 entrada inválida · 130 cancelado.
"""
from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict
from pathlib import Path
from typing import Callable

from . import VERSAO_REGRAS, __version__
from . import observability as obs
from .extractors import CAMPOS, Extrator, FalhaExtracao, conferir_evidencias, criar_extrator
from .alertas import verificar as verificar_alertas
from .motor import analisar
from .pdf import ErroPdf, texto_do_pdf
from .planilha import texto_de_csv
from .pricing import normalizar_nome
from .reporting import relatorio_json, relatorio_texto
from .schemas import ErroEntrada, Premissa, Proposta, Requisicao, ler_json, premissas_de_dict, requisicao_de_dict
from .validation import validar_requisicao

LIMITE_EMAIL_BYTES = 100 * 1024
LIMITE_PROPOSTAS = 20


class Cancelado(Exception):
    pass


# ---------- leitura ----------

def ler_requisicao(caminho: Path) -> Requisicao:
    req = requisicao_de_dict(ler_json(caminho, "Arquivo da requisição"))
    v = validar_requisicao(req)
    if not v.ok:
        raise ErroEntrada("Requisição inválida: " + " ".join(v.erros.values()))
    return req


def ler_emails(pasta: Path) -> list[tuple[str, str | None, str | None]]:
    """Devolve (nome_arquivo, texto, erro). Um arquivo ruim não derruba os outros."""
    if not pasta.exists():
        raise ErroEntrada(f"Pasta de e-mails não encontrada: {pasta}")
    if not pasta.is_dir():
        raise ErroEntrada(f"Informe uma pasta com os e-mails em .txt: {pasta}")
    arquivos = sorted(p for p in pasta.iterdir() if p.suffix.lower() in (".txt", ".pdf", ".csv") and p.is_file() and not p.is_symlink())
    if not arquivos:
        raise ErroEntrada(f"Nenhum arquivo .txt, .csv ou .pdf em {pasta}. Sem propostas não há comparação.")
    if len(arquivos) > LIMITE_PROPOSTAS:
        raise ErroEntrada(f"Há {len(arquivos)} arquivos; o limite é {LIMITE_PROPOSTAS} propostas por execução.")
    saida = []
    for arq in arquivos:
        if arq.suffix.lower() == ".pdf":
            try:
                texto = texto_do_pdf(arq)
            except ErroPdf as e:
                saida.append((arq.name, None, str(e)))
                continue
            if len(texto.encode("utf-8")) > LIMITE_EMAIL_BYTES:
                saida.append((arq.name, None, "O texto do PDF passa do limite de 100 KB."))
            else:
                saida.append((arq.name, texto, None))
            continue
        if arq.stat().st_size > LIMITE_EMAIL_BYTES:
            saida.append((arq.name, None, "O texto passa do limite de 100 KB por e-mail."))
            continue
        try:
            texto = arq.read_text(encoding="utf-8-sig")
            saida.append((arq.name, texto_de_csv(texto) if arq.suffix.lower() == ".csv" else texto, None))
        except UnicodeDecodeError:
            saida.append((arq.name, None, "O arquivo não está em UTF-8."))
    return saida


def montar_proposta(nome: str, texto: str | None, erro: str | None, extrator: Extrator) -> Proposta:
    pid = Path(nome).stem
    p = Proposta(id=pid, fornecedor=pid, arquivo=nome, texto=texto or "")
    if erro:
        p.erro = erro
        return p
    try:
        ex = conferir_evidencias(extrator.extrair(texto or "", nome), texto or "")
    except FalhaExtracao as e:  # CA18: falha do provedor não afeta as outras propostas
        p.erro = f"Extração indisponível ({e}). Preencha os campos manualmente."
        return p
    p.avisos = list(ex.avisos)
    if not ex.ok:
        p.erro = ex.erro
    for k, campo in (ex.campos or {}).items():
        if campo.valor is not None:
            setattr(p, k, str(campo.valor))
        if campo.evidencia:
            p.evidencias[k] = campo.evidencia
            p.origem[k] = "extrator"
        if campo.inicio is not None:
            p.posicoes[k] = [campo.inicio, campo.fim]
    p.fornecedor = p.fornecedor or pid
    return p


def associar_riscos(premissas: dict[str, Premissa], propostas: list[Proposta]) -> tuple[dict[str, Premissa], list[str]]:
    """Chave do riscos.json = id da proposta (nome do arquivo) ou nome do fornecedor."""
    por_id = {p.id: p for p in propostas}
    por_nome = {normalizar_nome(p.fornecedor): p for p in propostas}
    saida, sobras = {}, []
    for chave, prem in premissas.items():
        alvo = por_id.get(chave) or por_nome.get(normalizar_nome(chave))
        if alvo:
            saida[alvo.id] = prem
        else:
            sobras.append(chave)
    return saida, sobras


# ---------- revisão humana (RF03) ----------

def confirmar_em_lote(p: Proposta, req: Requisicao) -> None:
    """Mesmo efeito de confirmarProposta(..., emLote=true) da plataforma."""
    p.confirmada = True
    if p.item_confere is None:
        p.item_confere = True
    if p.quantidade_confere is None and (not p.quantidade or str(p.quantidade) == str(req.quantidade)):
        p.quantidade_confere = True


ROTULOS = {"fornecedor": "Fornecedor", "preco": "Preço unitário (R$)", "frete": "Frete (R$)", "prazo": "Prazo (dias corridos)",
           "quantidade": "Quantidade citada", "cnpj": "CNPJ", "pagamento": "Pagamento (informativo)"}


def revisar(propostas: list[Proposta], req: Requisicao, entrada: Callable[[str], str] | None = None, out: Callable[[str], None] = print) -> None:
    entrada = entrada or input

    def perguntar(msg: str) -> str:
        try:
            return entrada(msg).strip()
        except (EOFError, KeyboardInterrupt) as e:
            raise Cancelado() from e

    def sim_nao(msg: str, padrao: bool | None) -> bool | None:
        dica = {True: "S/n/?", False: "s/N/?", None: "s/n/?"}[padrao]
        r = perguntar(f"  {msg} [{dica}] ").lower()
        if r == "":
            return padrao
        return True if r in ("s", "sim", "y") else False if r in ("n", "nao", "não") else None

    for i, p in enumerate(propostas, start=1):
        out(f"\n[{i}/{len(propostas)}] {p.arquivo} · {p.fornecedor}")
        if p.erro:
            out(f"  ! {p.erro}")
        for a in p.avisos:
            out(f"  ! {a}")
        for k in CAMPOS:
            v = getattr(p, k)
            ev = p.evidencias.get(k)
            out(f"  {ROTULOS[k]:<24} {v if v is not None else '—':<14} {('“' + ev + '”') if ev else ''}")
        while True:
            op = perguntar("  [c]onfirmar  [e]ditar  e[x]cluir  [p]ular (fica pendente)  [q] cancelar: ").lower()
            if op in ("q", "sair"):
                raise Cancelado()
            if op == "p":
                break
            if op == "x":
                motivo = perguntar("  Motivo da exclusão (fica no relatório): ") or "sem motivo informado"
                p.excluida, p.motivo_exclusao = True, f"Excluída pelo comprador: {motivo}."
                break
            if op == "e":
                out("  Enter mantém o valor; '-' apaga.")
                for k in ("fornecedor", "preco", "frete", "prazo", "pagamento", "cnpj"):
                    atual = getattr(p, k)
                    novo = perguntar(f"  {ROTULOS[k]} [{atual if atual is not None else ''}]: ")
                    if novo == "":
                        continue
                    setattr(p, k, None if novo == "-" else novo)
                    p.origem[k] = "manual"
                continue
            if op == "c":
                p.confirmada = True
                p.item_confere = sim_nao(f'O item confere com "{req.item}"?', True if p.item_confere is None else p.item_confere)
                igual = not p.quantidade or str(p.quantidade) == str(req.quantidade)
                if not igual:
                    out(f"  O e-mail cita {p.quantidade}; foram solicitados {req.quantidade}.")
                p.quantidade_confere = sim_nao("A quantidade confere?", True if igual else None)
                for rq in req.requisitos:
                    r = perguntar(f'  Requisito "{rq.nome}": [a]tende / [n]ão atende / [?] não verificado: ').lower()
                    if r == "a":
                        p.requisitos[rq.id] = "ok"
                    elif r == "n":
                        p.requisitos[rq.id] = "incompativel"
                    else:
                        p.requisitos.pop(rq.id, None)
                break


# ---------- principal ----------

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m cotacao", description="ProcureRisk · Cotação Certa: compara propostas com regras determinísticas.")
    ap.add_argument("requisicao", type=Path, help="requisicao.json (id, item, quantidade, prazo_maximo_dias, requisitos)")
    ap.add_argument("emails", type=Path, help="pasta com as propostas: e-mails .txt ou planilhas .csv (UTF-8, até 100 KB) ou PDF com texto (até 5 MB); até 20")
    ap.add_argument("--riscos", type=Path, help="riscos.json com p, L e fonte por fornecedor (ativa o ranking econômico)")
    ap.add_argument("--saida", type=Path, help="grava o relatório completo em JSON neste arquivo")
    ap.add_argument("--json", action="store_true", help="imprime o relatório em JSON em vez de texto")
    ap.add_argument("--confirmar-tudo", action="store_true", help="aceita os dados extraídos sem revisão interativa (como 'Confirmar todas')")
    ap.add_argument("--extrator", choices=["local", "cota", "ia"], help="local (padrão, sem rede) ou ia (Claude, P2); também via PROCURERISK_EXTRATOR")
    ap.add_argument("--log", default="WARNING", choices=["DEBUG", "INFO", "WARNING", "ERROR"], help="nível dos logs operacionais (stderr)")
    ap.add_argument("--version", action="version", version=f"%(prog)s {__version__} · regras v{VERSAO_REGRAS}")
    args = ap.parse_args(argv)

    obs.configurar(args.log)
    execucao = obs.novo_id_execucao()
    try:
        extrator: Extrator = criar_extrator(args.extrator)
    except ValueError as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 1

    try:
        with obs.etapa(execucao, "leitura"):
            req = ler_requisicao(args.requisicao)
            emails = ler_emails(args.emails)
            premissas = premissas_de_dict(ler_json(args.riscos, "Arquivo de riscos")) if args.riscos else {}

        with obs.etapa(execucao, "extracao", extrator=extrator.nome, propostas=len(emails)):
            propostas = [montar_proposta(n, t, e, extrator) for n, t, e in emails]

        riscos, sobras = associar_riscos(premissas, propostas)
        for s in sobras:
            print(f"Aviso: premissa \"{s}\" do arquivo de riscos não corresponde a nenhuma proposta.", file=sys.stderr)

        if args.confirmar_tudo:
            for p in propostas:
                if not p.excluida:
                    confirmar_em_lote(p, req)
        elif sys.stdin.isatty():
            print("Revise os dados extraídos. Cada valor mostra o trecho de origem; nada foi presumido.")
            revisar(propostas, req)
        else:
            print("Aviso: sem terminal interativo e sem --confirmar-tudo; as propostas ficam pendentes.", file=sys.stderr)

        with obs.etapa(execucao, "regras", propostas=len(propostas)):
            res = analisar(req, propostas, riscos)
        obs.evento(execucao, "resultado", validas=len(res.validas), pendentes=len(res.pendentes),
                   eliminadas=len(res.eliminadas), provisoria=res.provisoria, economico=res.ranking_economico is not None)

        dados = relatorio_json(execucao, req, propostas, res, extrator.nome)
        alertas = verificar_alertas(propostas)
        dados["alertas"] = [asdict(a) for a in alertas]
        if args.saida:
            args.saida.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")
        if args.json:
            print(json.dumps(dados, ensure_ascii=False, indent=2))
        else:
            print(relatorio_texto(req, res))
            for a in alertas:
                print(f"\nALERTA ({'proposta repetida' if a.tipo == 'repetida' else 'propostas diferentes da mesma empresa'}): {a.mensagem}")
        if args.saida:
            print(f"\nRelatório gravado em {args.saida}", file=sys.stderr)
        return 0
    except ErroEntrada as e:
        obs.evento(execucao, "fim", status="erro", erro="entrada")
        print(f"Erro: {e}", file=sys.stderr)
        return 1
    except (Cancelado, KeyboardInterrupt):
        print("\nAnálise cancelada. Nenhuma recomendação foi gerada.", file=sys.stderr)
        return 130
