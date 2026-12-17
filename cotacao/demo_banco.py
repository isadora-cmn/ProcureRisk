"""Cópia dos dados públicos do banco para a demonstração online (Vercel).

No Vercel não há servidor Python nem banco: a demonstração (site/assets/js/demo.js) lê estes
arquivos no lugar das rotas /api/precos, /api/catalogo, /api/fornecedores e /api/emails.
Só entra o que já é público e passou pelos filtros de privacidade da plataforma:

- preços do Compras.gov.br guardados pelo robô (pessoa física e CPF saem, como na tela);
- descrição do item no catálogo público (CATMAT);
- empresas do banco com os dados públicos da Receita;
- e-mails de propostas: os públicos (Reais, com dados pessoais mascarados) e os fictícios (Simulados).

Como o link é público, a cópia é mais rígida que a tela local: em empresa individual (MEI) cuja
razão social é o nome da pessoa, o nome vira "Empresa individual (nome omitido)", e todo telefone
nos e-mails vira pontos.

Nunca entram as análises e decisões de quem usa a plataforma, contas, Gmail ou a IA.
Os modos seguem separados: cada arquivo de e-mail é de um modo só.

Uso (com DATABASE_URL no .env):  python -m cotacao.demo_banco
Depois, confira os arquivos em site/assets/demo/banco/ e faça o commit.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from cotacao import banco, emails_banco, fornecedores_banco, precos_banco

PASTA = Path(__file__).resolve().parent.parent / "site" / "assets" / "demo" / "banco"
API = "https://dadosabertos.compras.gov.br"
_CODIGO = re.compile(r"^[A-Za-z0-9_-]{1,60}$")
NOME_OMITIDO = "Empresa individual (nome omitido)"
_MEI = re.compile(r"^\s*\d{2}\.?\d{3}\.?\d{3}\s")   # razão social de MEI: raiz do CNPJ + nome da pessoa
_EMPRESA = re.compile(r"\b(LTDA|EIRELI|S/?A|ME|EPP|COM[EÉ]RCIO|SERVI[CÇ]OS|IND[UÚ]STRIA|SOLU[CÇ][OÕ]ES|"
                      r"DISTRIBUIDORA|EQUIPAMENTOS|INSTRUMENTOS|PRODU[CÇ][OÕ]ES|EMPREENDIMENTOS|TECNOLOGIA)\b", re.I)
_TELEFONE = re.compile(r"\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b")


def nome_publico(nome):
    """Nome de empresa para o link público: some o nome de pessoa (MEI ou nome sem cara de empresa)."""
    if not isinstance(nome, str) or not nome.strip():
        return nome
    if _MEI.match(nome) or not _EMPRESA.search(nome):
        return NOME_OMITIDO
    return nome


def sem_telefone(texto):
    return _TELEFONE.sub(lambda m: re.sub(r"\d", "•", m.group(0)), texto) if isinstance(texto, str) else texto


def _emails(dados: dict) -> dict:
    for e in dados.get("emails", []):
        for campo in ("texto", "assunto", "tema"):
            e[campo] = sem_telefone(e.get(campo))
    return dados


def _gravar(nome: str, dados) -> None:
    (PASTA / nome).write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":"), default=str), encoding="utf-8")


def _catalogo(catmat: str) -> dict | None:
    url = API + "/modulo-material/4_consultarItemMaterial?" + urllib.parse.urlencode({"pagina": 1, "tamanhoPagina": 10, "codigoItem": catmat})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"Accept": "application/json"}), timeout=30) as r:
            return json.loads(r.read())
    except Exception:  # noqa: BLE001 - sem catálogo, a tela usa a descrição que veio com os preços
        return None


def exportar() -> dict:
    """Grava a cópia e devolve o resumo do que foi gravado."""
    if PASTA.exists():
        shutil.rmtree(PASTA)
    PASTA.mkdir(parents=True)
    resumo: dict = {"precos": [], "emailsSimulados": []}
    with banco.conectar() as c:
        catmats = [str(l[0]) for l in c.execute("SELECT DISTINCT catmat FROM precos_publicos ORDER BY 1").fetchall()]
        for catmat in catmats:
            dados = precos_banco.resposta(c, catmat)
            if not dados:
                continue
            dados = precos_banco.sem_dados_pessoais(dados)
            for item in dados["resultado"]:
                item["nomeFornecedor"] = nome_publico(item.get("nomeFornecedor"))
            dados["fonte"] = ("Cópia do banco do ProcureRisk para a demonstração online: preços do Compras.gov.br "
                              "coletados pelo robô até a data abaixo")
            _gravar(f"precos-{catmat}.json", dados)
            cat = _catalogo(catmat)
            if cat:
                _gravar(f"catalogo-{catmat}.json", cat)
            resumo["precos"].append({"catmat": catmat, "registros": len(dados["resultado"]), "descricao": dados["resultado"][0].get("descricaoItem")})

        forn = fornecedores_banco.listar(c)
        for f in forn.get("fornecedores", []):
            f["razaoSocial"] = nome_publico(f.get("razaoSocial"))
            if f["razaoSocial"] == NOME_OMITIDO:
                f["nomeFantasia"] = None
        _gravar("fornecedores.json", forn)
        resumo["fornecedores"] = len(forn.get("fornecedores", []))

        reais = _emails(emails_banco.listar(c, "reais", ""))
        _gravar("emails-reais.json", reais)
        resumo["emailsReais"] = len(reais.get("emails", []))

        sim = emails_banco.listar(c, "simulados", "")
        _gravar("emails-simulados.json", sim)   # sem código: só a lista de códigos que têm e-mail
        for item in sim.get("codigos", []):
            codigo = str(item.get("codigo") or "")
            if not _CODIGO.match(codigo):
                continue
            _gravar(f"emails-simulados-{codigo.upper()}.json", _emails(emails_banco.listar(c, "simulados", codigo)))
            resumo["emailsSimulados"].append(codigo.upper())

        resumo["copiadoEm"] = c.execute("SELECT now()").fetchone()[0].isoformat()
    _gravar("indice.json", resumo)
    return resumo


if __name__ == "__main__":
    try:
        r = exportar()
    except Exception as e:  # noqa: BLE001
        sys.exit(f"Não foi possível copiar do banco: {e}")
    print(json.dumps(r, ensure_ascii=False, indent=2))
