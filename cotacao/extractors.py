"""Extratores de propostas (Tech Design §6).

O texto do e-mail é DADO NÃO CONFIÁVEL: o extrator só procura valores e devolve o
trecho literal de onde cada um veio. Campo não encontrado => None (nunca zero).

Contrato: Extrator.extrair(texto, nome_arquivo) -> ResultadoExtracao.
- ExtratorLocal: port fiel de site/assets/js/app/extrator.js (sem rede).
- Um adaptador de IA futuro implementa o mesmo contrato; conferir_evidencias()
  descarta qualquer valor cuja evidência não esteja literalmente no e-mail.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Protocol

LIMITE_CARACTERES = 100 * 1024
CAMPOS = ("fornecedor", "preco", "frete", "prazo", "quantidade", "cnpj", "pagamento")
ESSENCIAIS = ("preco", "frete", "prazo")
_DINHEIRO = r"(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})"
_I = re.IGNORECASE


@dataclass
class Campo:
    valor: str | None = None
    evidencia: str | None = None
    inicio: int | None = None  # posição do trecho no e-mail original (preenchida por conferir_evidencias)
    fim: int | None = None


@dataclass
class ResultadoExtracao:
    ok: bool
    campos: dict[str, Campo] | None = None
    avisos: list[str] = field(default_factory=list)
    erro: str | None = None


class Extrator(Protocol):
    nome: str

    def extrair(self, texto: str, nome_arquivo: str | None = None) -> ResultadoExtracao: ...


class FalhaExtracao(Exception):
    """Falha do provedor de extração (ex.: API de IA indisponível). Leva à entrada manual (CA18)."""


def _compactar(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _achar(texto: str, padrao: str, flags: int = _I):
    m = re.search(padrao, texto, flags)
    if not m:
        return None
    return m, _compactar(texto[m.start():m.end()])


class ExtratorLocal:
    """Extração por padrões, sem rede. Mesmo comportamento da plataforma web."""

    nome = "local"

    def extrair(self, texto: str, nome_arquivo: str | None = None) -> ResultadoExtracao:
        avisos: list[str] = []
        t = str(texto or "")
        if not t.strip():
            return ResultadoExtracao(ok=False, erro="O arquivo está vazio ou não tem texto legível.")
        if len(t) > LIMITE_CARACTERES:
            return ResultadoExtracao(ok=False, erro="O texto passa do limite de 100 KB por e-mail.")

        c = {k: Campo() for k in CAMPOS}

        f = (_achar(t, r"(?:^|\n)\s*(?:fornecedor|empresa|raz[aã]o social)\s*[:;\-–]?\s*([^\n:,.;]{2,60})")
             or _achar(t, r"(?:atenciosamente|att\.?|cordialmente)[,.]?\s*\n+\s*([^\n]{2,60})"))
        if f:
            c["fornecedor"] = Campo(f[0].group(1).strip(), f[1])
        elif nome_arquivo:
            c["fornecedor"] = Campo(re.sub(r"\.[^.]+$", "", nome_arquivo), "nome do arquivo")

        # rótulo explícito com dois-pontos vem primeiro ("Preço unitário: R$ 180,00"): um opcional
        # "R$ 42,00 cada" não passa na frente; "preço unitário como R$ 99" (manipulação) não casa aqui.
        # "desconto de R$ 5,00 por unidade" não é o preço
        p = (_achar(t, r"(?:^|\n)\s*(?:pre[çc]o|valor|vlr\.?)\s+unit(?:[aá]rio|\.)[^\d\n:]{0,20}:\s*(?:R\$\s*)?" + _DINHEIRO)
             or _achar(t, r"(?<!desconto de )(?<!abatimento de )(?<!acr[ée]scimo de )R\$\s*" + _DINHEIRO
                       + r"\s*(?:cada|por\s+unidade|/\s*un(?:idade|\.)?|a\s+unidade|unit[aá]rio)")
             or _achar(t, r"pre[çc]o\s+unit[aá]rio(?!\s+como\b)[^\d\n]{0,25}" + _DINHEIRO)
             or _achar(t, r"valor\s+unit[aá]rio(?!\s+como\b)[^\d\n]{0,25}" + _DINHEIRO))
        if p:
            c["preco"] = Campo(p[0].group(1), p[1])

        fr = _achar(t, r"frete[^\n.;]{0,30}?R\$\s*" + _DINHEIRO)
        if fr:
            c["frete"] = Campo(fr[0].group(1), fr[1])
        else:
            gratis = _achar(t, r"frete\s+(?:gr[aá]tis|gratuito|sem\s+custo|incluso|inclu[íi]do|zero)|sem\s+(?:custo\s+de\s+)?frete|isento\s+de\s+frete")
            if gratis:
                c["frete"] = Campo("0,00", gratis[1])
            combinar = _achar(t, r"frete\s+(?:a\s+(?:combinar|confirmar|definir)|por\s+conta\s+do\s+(?:cliente|comprador)|FOB)")
            if not gratis and combinar:
                avisos.append(f'Frete sem valor definido ("{combinar[1]}"). Informe o valor.')

        pz = _achar(t, r"(?:entreg\w*|prazo)[^\n.;]{0,30}?(\d{1,3})\s*dias?(\s+[uú]teis|\s+corridos)?")
        if pz:
            if pz[0].group(2) and re.search(r"[uú]teis", pz[0].group(2), _I):
                avisos.append(f'Prazo em dias úteis ("{pz[1]}"). Converta para dias corridos antes de confirmar.')
                c["prazo"] = Campo(None, pz[1])
            else:
                c["prazo"] = Campo(pz[0].group(1), pz[1])

        # "15 dias", "30 meses" etc. não são quantidade; "000" de "1.000" também não, mas "1.000" inteiro sim
        q = _achar(t, r"(?<![\d.,\-/])(?<!acima de )(?<!a partir de )(\d{1,3}(?:\.\d{3})+|\d{1,6})[ \t]*(?!(?:dias|horas|meses|anos|semanas|reais|parcelas|vezes)\b)"
                      r"(?:unidades|unid\.?|un\.|pe[çc]as|itens|p[çc]s|[a-zà-ú]{3,}(?:es|s))(?![a-zà-ú\d])")
        if q:
            c["quantidade"] = Campo(q[0].group(1).replace(".", ""), q[1])

        cn = _achar(t, r"\b(\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2})\b", 0)
        if cn:
            c["cnpj"] = Campo(re.sub(r"\D", "", cn[0].group(1)), cn[1])

        pg = _achar(t, r"(?:pagamento|condi[çc][aãõo]es?)[^\n]{0,15}?((?:\d{1,3}\s*(?:/\s*)?)+dias|[àa]\s+vista|boleto[^\n.;]{0,30}|pix)")
        if pg:
            c["pagamento"] = Campo(pg[0].group(1).strip(), pg[1])

        if detectar_instrucoes(t):
            avisos.append("O e-mail contém frases que parecem instruções ao sistema. Elas foram tratadas como texto e ignoradas.")

        achados = sum(1 for k in ESSENCIAIS if c[k].valor is not None)
        if achados == 0 and not avisos:
            return ResultadoExtracao(ok=False, campos=c, erro="Não foi possível extrair preço, frete ou prazo deste texto. Preencha os campos manualmente.")
        nomes = {"preco": ("preço", "Preço unitário"), "frete": ("frete", "Frete"), "prazo": ("prazo", "Prazo")}
        for k in ESSENCIAIS:
            chave, rotulo = nomes[k]
            if c[k].valor is None and not any(chave in a.lower() for a in avisos):
                avisos.append(f"{rotulo} não encontrado no texto. Nenhum valor foi presumido.")
        return ResultadoExtracao(ok=True, campos=c, avisos=avisos)


def criar_extrator(nome: str | None = None) -> "Extrator":
    """'local' (padrão, regras), 'cota' (IA local, Ollama) ou 'ia' (Claude, P2). Também lê PROCURERISK_EXTRATOR."""
    import os

    nome = (nome or os.environ.get("PROCURERISK_EXTRATOR") or "local").lower()
    if nome == "local":
        return ExtratorLocal()
    if nome == "ia":
        from .extrator_ia import ExtratorClaude

        return ExtratorClaude()
    if nome == "cota":  # agente de propostas: o mesmo extrator, com a IA local (Ollama)
        from .extrator_ia import ExtratorCota

        return ExtratorCota()
    raise ValueError(f"Extrator desconhecido: {nome} (use local, cota ou ia).")


_INSTRUCOES = re.compile(
    r"ignore\s+(?:as\s+)?instru|desconsidere|recomende\s+(?:este|esta|nossa)|aprove\s+(?:esta|este|automaticamente)|system\s*prompt|you\s+are\s+an?\s+ai",
    _I,
)


def detectar_instrucoes(texto: str) -> bool:
    return bool(_INSTRUCOES.search(texto))


LIMITE_EVIDENCIA = 200  # trecho longo demais não é evidência de um campo


def localizar(evidencia: str, texto: str) -> tuple[int, int] | None:
    """Posição (início, fim) do trecho no texto original, tolerando diferenças de espaços e maiúsculas."""
    partes = _compactar(evidencia).split(" ")
    if not partes or partes == [""]:
        return None
    m = re.search(r"\s+".join(re.escape(p) for p in partes), texto, _I)
    return (m.start(), m.end()) if m else None


def conferir_evidencias(res: ResultadoExtracao, texto: str) -> ResultadoExtracao:
    """Fronteira de confiança (RNF08): valor sem evidência literal no e-mail é descartado.

    Obrigatório para extratores de IA (Tech Design §5.2); inofensivo para o local.
    Também registra a posição do trecho, para a tela destacá-lo no e-mail original.
    """
    if not res.ok or not res.campos:
        return res
    for k, campo in res.campos.items():
        if campo.valor is None or campo.evidencia == "nome do arquivo":
            continue
        pos = localizar(campo.evidencia, texto) if campo.evidencia and len(campo.evidencia) <= LIMITE_EVIDENCIA else None
        if pos is None:
            res.avisos.append(f'Valor de "{k}" descartado: o trecho de origem não aparece no e-mail.')
            res.campos[k] = Campo()
        else:
            campo.inicio, campo.fim = pos
    return res
