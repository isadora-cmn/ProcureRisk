"""Robô de coleta, parte dos e-mails: carrega no banco as requisições e os e-mails de propostas do projeto.

Só entram dados que o projeto já usa e que podem ser guardados (constituição, item VI; PRD, RNF04):
- e-mails fictícios, criados para teste (exemplos/prd, pendencia, pdf, corpus, estudo-de-caso, ofertas);
- propostas públicas reais, publicadas por órgãos públicos, com a fonte e os dados pessoais
  mascarados (exemplos/publicas, docs/publicas.md).
E-mails reais do Gmail não passam por aqui: eles trazem informação comercial sigilosa.

Uso: python -m cotacao.coleta emails
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
EXEMPLOS = RAIZ / "exemplos"


# ---------- requisições ----------

@dataclass
class RequisicaoExemplo:
    codigo: str
    item: str
    quantidade: int
    prazo_maximo_dias: int
    catmat: str | None
    requisitos: list[tuple[str, str]]
    arquivo_origem: str


def ler_requisicoes(pasta: Path = EXEMPLOS) -> list[RequisicaoExemplo]:
    """Requisições dos arquivos requisicao.json. A mesma requisição em duas pastas entra uma vez só."""
    vistas: dict[str, RequisicaoExemplo] = {}
    for arquivo in sorted(pasta.rglob("requisicao.json")):
        dados = json.loads(arquivo.read_text(encoding="utf-8"))
        codigo = str(dados.get("id") or "").strip()
        if not codigo or codigo in vistas:
            continue
        vistas[codigo] = RequisicaoExemplo(
            codigo=codigo,
            item=str(dados["item"]).strip(),
            quantidade=int(dados["quantidade"]),
            prazo_maximo_dias=int(dados["prazo_maximo_dias"]),
            catmat=str(dados.get("catmat") or "").strip() or None,
            requisitos=[(str(r["id"]), str(r["nome"])) for r in dados.get("requisitos") or []],
            arquivo_origem=arquivo.relative_to(pasta.parent).as_posix(),
        )
    return list(vistas.values())


def gravar_requisicoes(conexao, requisicoes: list[RequisicaoExemplo]) -> int:
    """Grava as requisições (marcadas como fictícias, migração 007) e os requisitos; uma que já existe não é alterada."""
    novas = 0
    with conexao.transaction():
        for r in requisicoes:
            linha = conexao.execute(
                "INSERT INTO requisicoes (codigo, item, quantidade, prazo_maximo_dias, catmat, natureza) "
                "VALUES (%s, %s, %s, %s, %s, 'ficticio') ON CONFLICT (codigo) DO NOTHING RETURNING id",
                (r.codigo, r.item, r.quantidade, r.prazo_maximo_dias, r.catmat)).fetchone()
            if linha is None:
                continue
            novas += 1
            for codigo, nome in r.requisitos:
                conexao.execute("INSERT INTO requisitos (requisicao_id, codigo, nome) VALUES (%s, %s, %s)",
                                (linha[0], codigo, nome))
    return novas


# ---------- e-mails de propostas ----------

CONJUNTOS_COM_MANIFESTO = ("estudo-de-caso", "ofertas", "publicas")
CONJUNTOS_EM_PASTA = ("prd", "pendencia", "pdf", "corpus")
_COLUNAS_EMAIL = ("codigo", "requisicao_codigo", "fornecedor", "remetente", "assunto", "corpo", "anexo",
                  "texto_anexo", "natureza", "fonte", "fonte_url", "tema", "arquivo_origem")
_ROTULOS_FORNECEDOR = ("fornecedor:", "empresa:")


@dataclass
class EmailProposta:
    codigo: str
    requisicao_codigo: str | None
    fornecedor: str
    remetente: str | None
    assunto: str | None
    corpo: str
    anexo: str | None
    texto_anexo: str | None
    natureza: str
    fonte: str | None
    fonte_url: str | None
    tema: str | None
    arquivo_origem: str


def texto_do_arquivo(caminho: Path) -> str | None:
    """Texto de um anexo (TXT, CSV ou PDF). None quando não há texto: PDF digitalizado ou sem o pypdf."""
    if not caminho.is_file():
        return None
    if caminho.suffix.lower() == ".pdf":
        try:
            from .pdf import texto_do_pdf
            texto = texto_do_pdf(caminho)
        except Exception:  # noqa: BLE001 - sem pypdf, PDF digitalizado ou inválido: fica sem texto
            return None
    else:
        try:
            texto = caminho.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            texto = caminho.read_text(encoding="latin-1")
    return texto.strip() or None


def fornecedor_do_texto(texto: str, padrao: str) -> str:
    """Nome do fornecedor pela primeira linha ("Fornecedor: X", "Empresa: X" ou "Fornecedor A")."""
    primeira = next((linha.strip() for linha in texto.splitlines() if linha.strip()), "")
    for rotulo in _ROTULOS_FORNECEDOR:
        if primeira.lower().startswith(rotulo):
            nome = primeira[len(rotulo):].split(" — CNPJ")[0].split(" - CNPJ")[0].strip()
            return nome or padrao
    if primeira.lower().startswith("fornecedor ") and len(primeira) <= 40:
        return primeira
    return padrao


def ler_emails_com_manifesto(pasta_conjunto: Path, base: Path) -> list[EmailProposta]:
    manifesto = pasta_conjunto / "manifesto.json"
    mensagens = json.loads(manifesto.read_text(encoding="utf-8"))["mensagens"]
    publico = pasta_conjunto.name == "publicas"
    fontes: dict[str, dict] = {}
    if publico:
        dados = json.loads((pasta_conjunto / "fontes.json").read_text(encoding="utf-8"))
        fontes = {f["id"]: f for f in dados["propostas"]}
    emails = []
    for m in mensagens:
        anexo = m.get("anexo") or None
        fonte = fontes.get(m["id"], {})
        emails.append(EmailProposta(
            codigo=m["id"],
            requisicao_codigo=m.get("requisicao") or None,
            fornecedor=m["fornecedor"],
            remetente=m.get("replyTo") or None,
            assunto=m.get("assunto") or None,
            corpo=m.get("corpo") or "",
            anexo=anexo,
            texto_anexo=texto_do_arquivo(pasta_conjunto / "anexos" / anexo) if anexo else None,
            natureza="publico" if publico else "ficticio",
            fonte=f"{fonte['fonte']}, páginas {fonte['paginas']}" if fonte else None,
            fonte_url=fonte.get("url"),
            tema=m.get("tema") or None,
            arquivo_origem=manifesto.relative_to(base).as_posix(),
        ))
    return emails


def ler_emails_em_pasta(pasta_conjunto: Path, base: Path) -> list[EmailProposta]:
    requisicao = pasta_conjunto / "requisicao.json"
    codigo_req = json.loads(requisicao.read_text(encoding="utf-8")).get("id") if requisicao.is_file() else None
    emails = []
    for arquivo in sorted((pasta_conjunto / "emails").iterdir()):
        if not arquivo.is_file():
            continue
        texto = texto_do_arquivo(arquivo)
        eh_texto = arquivo.suffix.lower() == ".txt"
        emails.append(EmailProposta(
            codigo=f"{pasta_conjunto.name}-{arquivo.stem}",
            requisicao_codigo=codigo_req,
            fornecedor=fornecedor_do_texto(texto or "", f"{pasta_conjunto.name} {arquivo.stem}"),
            remetente=None,
            assunto=None,
            corpo=(texto or "") if eh_texto else "",
            anexo=None if eh_texto else arquivo.name,
            texto_anexo=None if eh_texto else texto,
            natureza="ficticio",
            fonte=None,
            fonte_url=None,
            tema="corpus de avaliação da leitura" if pasta_conjunto.name == "corpus" else None,
            arquivo_origem=arquivo.relative_to(base).as_posix(),
        ))
    return emails


def ler_emails(pasta: Path = EXEMPLOS) -> list[EmailProposta]:
    """Todos os e-mails de propostas do projeto, fictícios e públicos."""
    emails: list[EmailProposta] = []
    for nome in CONJUNTOS_COM_MANIFESTO:
        if (pasta / nome / "manifesto.json").is_file():
            emails += ler_emails_com_manifesto(pasta / nome, pasta.parent)
    for nome in CONJUNTOS_EM_PASTA:
        if (pasta / nome / "emails").is_dir():
            emails += ler_emails_em_pasta(pasta / nome, pasta.parent)
    return emails


def gravar_emails(conexao, emails: list[EmailProposta]) -> int:
    """Grava os e-mails e devolve quantos são novos. Um e-mail já carregado não é duplicado."""
    sql = (f"INSERT INTO emails_propostas ({', '.join(_COLUNAS_EMAIL)}) "
           f"VALUES ({', '.join(['%s'] * len(_COLUNAS_EMAIL))}) ON CONFLICT (codigo) DO NOTHING")
    novos = 0
    with conexao.transaction():
        for email in emails:
            novos += conexao.execute(sql, [getattr(email, c) for c in _COLUNAS_EMAIL]).rowcount
    return novos
