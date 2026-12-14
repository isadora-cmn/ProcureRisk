"""CLI de ponta a ponta com os exemplos versionados em exemplos/ (CA08, CA09, CA19, CA20)."""
import json

import pytest

from cotacao.cli import main, montar_proposta, revisar
from cotacao.extractors import ExtratorLocal
from tests.conftest import EXEMPLOS, req

PRD = EXEMPLOS / "prd"
PEND = EXEMPLOS / "pendencia"


def test_exemplo_prd_sem_risco_cotacao_certa(capsys):
    assert main([str(PRD / "requisicao.json"), str(PRD / "emails"), "--confirmar-tudo"]) == 0
    out = capsys.readouterr().out
    assert "C: R$ 8.000,00 | 15 dias | ELIMINADA" in out
    assert "Ranking-base: A, B" in out
    assert "Recomendação por custo direto: A (R$ 10.000,00)" in out
    assert "Gerente" in out


def test_exemplo_prd_com_risco_procurerisk(tmp_path, capsys):
    saida = tmp_path / "resultado.json"
    codigo = main([str(PRD / "requisicao.json"), str(PRD / "emails"), "--riscos", str(PRD / "riscos.json"),
                   "--saida", str(saida), "--confirmar-tudo"])
    assert codigo == 0
    out = capsys.readouterr().out
    assert "Ranking econômico: B (R$ 13.000,00), A (R$ 16.000,00)" in out
    assert "Diferença esperada: R$ 3.000,00" in out

    dados = json.loads(saida.read_text(encoding="utf-8"))  # CA19
    assert dados["versaoRegras"] == "2.0"
    assert dados["recomendacao"]["fornecedor"] == "B"
    assert dados["recomendacao"]["criterio"] == "economico"
    assert dados["alcada"]["papel"] == "Gerente"
    assert dados["propostas"][0]["evidencias"]["preco"] == "R$ 99,00 cada"
    assert {p["situacao"] for p in dados["propostas"]} == {"valida", "eliminada"}


def test_exemplo_pendencia_fica_provisorio_ou_sem_recomendacao(capsys):
    assert main([str(PEND / "requisicao.json"), str(PEND / "emails"), "--confirmar-tudo", "--json"]) == 0
    dados = json.loads(capsys.readouterr().out)
    situacoes = {p["fornecedor"]: p["situacao"] for p in dados["propostas"]}
    # requisito 9 V não foi conferido em lote, frete a combinar, prazo em dias úteis: nada é presumido
    assert set(situacoes.values()) == {"pendente"}
    assert dados["recomendacao"] is None


def test_ca08_requisicao_invalida_sai_com_codigo_1_sem_traceback(tmp_path, capsys):
    r = tmp_path / "req.json"
    r.write_text('{"item": "X", "quantidade": 2.5, "prazo_maximo_dias": 5}', encoding="utf-8")
    assert main([str(r), str(PRD / "emails")]) == 1
    err = capsys.readouterr().err
    assert "Quantidade deve ser um número inteiro" in err
    assert "Traceback" not in err


@pytest.mark.parametrize("conteudo,trecho", [
    (None, "não encontrado"),
    ("", "vazio"),
    ("{quebrado", "não é um JSON válido"),
])
def test_ca09_arquivos_invalidos(tmp_path, capsys, conteudo, trecho):
    r = tmp_path / "req.json"
    if conteudo is not None:
        r.write_text(conteudo, encoding="utf-8")
    assert main([str(r), str(PRD / "emails")]) == 1
    assert trecho in capsys.readouterr().err


def test_ca09_pasta_sem_txt(tmp_path, capsys):
    assert main([str(PRD / "requisicao.json"), str(tmp_path)]) == 1
    assert "Nenhum arquivo .txt" in capsys.readouterr().err


def test_logs_nao_vazam_conteudo_comercial(capsys):
    main([str(PRD / "requisicao.json"), str(PRD / "emails"), "--confirmar-tudo", "--log", "INFO"])
    err = capsys.readouterr().err
    assert '"etapa": "regras"' in err
    for sensivel in ("99,00", "Fornecedor", "sensores", "10.000"):
        assert sensivel not in err


def test_revisao_interativa_edita_e_confirma():
    p = montar_proposta("z.txt", "Fornecedor Z\nPreço R$ 50,00 cada. Entrega rápida.", None, ExtratorLocal())
    respostas = iter(["e", "", "", "30,00", "7", "", "", "c", "", ""])
    revisar([p], req(10, 10), entrada=lambda _: next(respostas), out=lambda _: None)
    assert (p.frete, p.prazo, p.confirmada) == ("30,00", "7", True)
    assert p.origem["frete"] == "manual"


def test_cancelar_nao_gera_recomendacao(monkeypatch, capsys):
    monkeypatch.setattr("sys.stdin.isatty", lambda: True)
    monkeypatch.setattr("builtins.input", lambda _: "q")
    assert main([str(PRD / "requisicao.json"), str(PRD / "emails")]) == 130
    assert "Nenhuma recomendação" in capsys.readouterr().err
