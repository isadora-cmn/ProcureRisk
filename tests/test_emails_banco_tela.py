"""Quadro "E-mails do banco" no passo Propostas (site/assets/js/app/emails-banco.js), com o servidor
de verdade e o banco de teste. Roda no Edge (ou no Chrome, se não houver Edge).

Usa os e-mails do próprio projeto (pasta exemplos/). Usa DATABASE_URL_TESTE (fixture de test_banco)."""
import pytest

from tests.test_acesso import srv  # noqa: F401  (fixture reaproveitada)
from tests.test_banco import conexao  # noqa: F401
from tests.test_emails_banco import carregar
from tests.test_precos_banco import _entrar

pytest.importorskip("playwright.sync_api")
from tests.test_sincronia import esperar, navegador, no_esquema, pessoa  # noqa: E402,F401


def abrir_passo_2(pg, codigo):
    return pg.evaluate("""(codigo) => {
        var a = PRDados.novaAnalise();
        Object.assign(a.requisicao, { codigo: codigo, item: 'Sensor PT100', quantidade: '100', prazoMaximo: '10' });
        PRDados.salvarAnalise(a);
        location.hash = '#/analise/' + a.id + '/2';
        return a.id;
    }""", codigo)


def linhas(pg):
    return pg.locator("#painel-emails-banco tbody tr").count()


def test_simulados_mostra_os_emails_do_codigo_e_importa(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    carregar(conexao)
    conexao.commit()
    no_esquema(conexao, monkeypatch)
    pg = pessoa(navegador, url, _entrar(url))
    id_ = abrir_passo_2(pg, "REQ-201")
    assert esperar(lambda: linhas(pg) == 10)
    pg.click('#painel-emails-banco [data-act="banco-email-importar"][data-cod="201-01-alfa"]')
    assert esperar(lambda: pg.evaluate(f"PRDados.obterAnalise('{id_}').propostas.length") == 1)
    p = pg.evaluate(f"PRDados.obterAnalise('{id_}').propostas[0]")
    assert p["origemEmail"]["id"] == "banco-201-01-alfa" and p["preco"] == "182,00"   # a leitura pegou o preço
    assert esperar(lambda: "Na análise" in pg.inner_text("#painel-emails-banco"))
    pg.click('#painel-emails-banco [data-act="banco-email-todos"]')
    assert esperar(lambda: pg.evaluate(f"PRDados.obterAnalise('{id_}').propostas.length") == 10)
    assert not pg.erros


def test_proposta_removida_pode_ser_importada_de_novo(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    carregar(conexao)
    conexao.commit()
    no_esquema(conexao, monkeypatch)
    pg = pessoa(navegador, url, _entrar(url))
    id_ = abrir_passo_2(pg, "REQ-201")
    assert esperar(lambda: linhas(pg) == 10)
    botao = '#painel-emails-banco [data-act="banco-email-importar"][data-cod="201-01-alfa"]'
    pg.click(botao)
    assert esperar(lambda: pg.evaluate(f"PRDados.obterAnalise('{id_}').propostas.length") == 1)
    pg.evaluate(f"var a = PRDados.obterAnalise('{id_}'); a.propostas = []; PRDados.salvarAnalise(a); PRApp.rerender()")
    assert esperar(lambda: pg.locator(botao).count() == 1)
    pg.click(botao)
    assert esperar(lambda: pg.evaluate(f"PRDados.obterAnalise('{id_}').propostas.length") == 1)


def test_simulados_sem_emails_do_codigo_diz_onde_ha(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    carregar(conexao)
    conexao.commit()
    no_esquema(conexao, monkeypatch)
    pg = pessoa(navegador, url, _entrar(url))
    abrir_passo_2(pg, "REQ-999")
    assert esperar(lambda: "Há e-mails para" in (pg.inner_text("#painel-emails-banco") if pg.locator("#painel-emails-banco").count() else ""))
    assert "REQ-201 (10)" in pg.inner_text("#painel-emails-banco") and "REQ-PUB" not in pg.inner_text("#painel-emails-banco")


def test_reais_mostra_os_publicos_e_marca_os_que_ja_estao(srv, conexao, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    carregar(conexao)
    conexao.commit()
    no_esquema(conexao, monkeypatch)
    pg = pessoa(navegador, url, _entrar(url))
    pg.evaluate("PRDados.definirModo('reais')")
    id_ = pg.evaluate("PRApp.abrirExemplo('transformador', true); PRDados.listarAnalises()[0].id")
    pg.evaluate(f"location.hash = '#/analise/{id_}/2'")
    assert esperar(lambda: linhas(pg) == 15)
    texto = pg.inner_text("#painel-emails-banco")
    assert texto.count("Na análise") == 3                       # WEG, Romagnole e Comtrafo já vêm no exemplo
    assert "Gradilcolor" in texto and "Alfa Sensores" not in texto   # só públicos: os modos nunca se misturam
    assert pg.locator('#painel-emails-banco [data-act="banco-email-todos"]').count() == 0   # cada público é de um item


def test_sem_banco_o_quadro_avisa_e_o_resto_funciona(srv, navegador, monkeypatch):  # noqa: F811
    url, _ = srv
    monkeypatch.delenv("DATABASE_URL", raising=False)
    from cotacao import banco
    monkeypatch.setattr(banco, "ler_env", lambda *a, **k: {})
    pg = pessoa(navegador, url, _entrar(url))
    abrir_passo_2(pg, "REQ-201")
    assert esperar(lambda: "Banco de dados desligado" in (pg.inner_text("#painel-emails-banco") if pg.locator("#painel-emails-banco").count() else ""))
    assert not pg.erros
