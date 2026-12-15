"""Fundação temporal (specs/003-fundacao-temporal-chronos): registro de eventos, reconstrução sem
estado inventado, sem vazamento do futuro e comparação de momentos.

O código testado é o JavaScript da plataforma (site/assets/js/app/tempo.js), executado no Edge
pelo Playwright. Sem Edge/Playwright o arquivo é pulado. Só dados fictícios."""
from pathlib import Path

import pytest

sync_api = pytest.importorskip("playwright.sync_api")

URL = (Path(__file__).resolve().parent.parent / "site" / "app.html").as_uri() + "?demo=1#/inicio"


@pytest.fixture(scope="module")
def pagina():
    with sync_api.sync_playwright() as pw:
        try:
            nav = pw.chromium.launch(channel="msedge", headless=True)
        except Exception as erro:  # pragma: no cover - depende da máquina
            pytest.skip(f"Edge indisponível: {erro}")
        pg = nav.new_page()
        erros = []
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.goto(URL)
        pg.evaluate("localStorage.clear()")
        pg.reload()
        pg.wait_for_function("window.PRTempo && window.PRDados && window.PRRegras")
        pg.erros = erros
        yield pg
        nav.close()


def js(pg, codigo):
    return pg.evaluate("() => {" + codigo + "}")


def test_carrega_sem_erros(pagina):
    assert pagina.erros == []
    assert js(pagina, "return typeof PRTempo.eventosDe") == "function"


def test_nova_analise_registra_abertura_e_proposta_com_data_do_email(pagina):
    r = js(pagina, """
      localStorage.removeItem(PRTempo.CHAVE);
      const a = PRDados.novaAnalise(); a.id = 'T-NOVA'; a.requisicao.item = 'Relé'; a.requisicao.quantidade = '10';
      PRDados.salvarAnalise(a);
      a.propostas.push({id:'P1', arquivo:'x.eml', fornecedor:'Alfa', preco:'10,00', frete:'1,00', prazo:'3', quantidade:'10',
        evidencias:{preco:'R$ 10,00 cada'}, origem:{preco:'extrator'}, requisitos:{}, confirmada:false, excluida:false,
        origemEmail:{id:'m1', data:'2026-11-03T10:00:00Z', assunto:'Proposta'}});
      PRDados.salvarAnalise(a);
      const ev = PRTempo.registrados('T-NOVA');
      return ev.map(e => [e.tipo, e.dataEfetiva, e.origem, e.fonte.tipo, e.evidencia && e.evidencia.preco || null, e.seq]);
    """)
    assert r[0][0] == "requisicao_criada" and r[0][2] == "registrado"
    assert r[1][:5] == ["proposta_recebida", "2026-11-03T10:00:00.000Z", "registrado", "email", "R$ 10,00 cada"]
    assert [x[5] for x in r] == [1, 2]


def test_preco_alterado_guarda_antes_depois_e_salvar_sem_mudanca_nao_gera_evento(pagina):
    r = js(pagina, """
      const a = PRDados.obterAnalise('T-NOVA');
      a.passo = 3; PRDados.salvarAnalise(a);             // só navegação: nada muda nos dados
      const n0 = PRTempo.registrados('T-NOVA').length;
      a.propostas[0].preco = '9,00'; PRDados.salvarAnalise(a);
      const ev = PRTempo.registrados('T-NOVA');
      const u = ev[ev.length - 1];
      return {n0, n1: ev.length, tipo: u.tipo, campo: u.campo, antes: u.antes, depois: u.depois,
              dif: PRTempo.diferencaValor('preco', u.antes, u.depois).pct};
    """)
    assert r["n0"] == 2 and r["n1"] == 3
    assert (r["tipo"], r["campo"], r["antes"], r["depois"]) == ("preco_alterado", "preco", "10,00", "9,00")
    assert r["dif"] == "−10,0%"


def test_reproduzir_o_registro_devolve_exatamente_o_estado_salvo(pagina):
    r = js(pagina, """
      const a = PRDados.obterAnalise('T-NOVA');
      a.propostas[0].confirmada = true; a.riscos.P1 = {p:'0,1', L:'100,00', fonte:'teste', natureza:'Hipótese'};
      PRDados.salvarAnalise(a);
      const evs = PRTempo.eventosDe(a);
      return [JSON.stringify(PRTempo.estadoAte(evs, evs.length)), JSON.stringify(PRTempo.estadoAnalise(PRDados.obterAnalise('T-NOVA')))];
    """)
    assert r[0] == r[1]


def test_analise_antiga_sem_registro_e_reconstruida_so_com_fontes_reais(pagina):
    r = js(pagina, """
      localStorage.removeItem(PRTempo.CHAVE);
      // análise antiga: gravada direto, como antes do registro existir
      const a = PRDados.novaAnalise(); a.id = 'T-ANTIGA'; a.criadaEm = '2026-10-01T09:00:00.000Z';
      a.requisicao = {codigo:'REQ-9', item:'Relé 24 V', quantidade:'200', prazoMaximo:'12', catmat:'', requisitos:[]};
      a.propostas = [
        {id:'Q1', arquivo:'eta.txt', texto:'Fornecedor: Eta\\n200 relés a R$ 12,40 cada, frete R$ 60,00, entrega em 9 dias.',
         fornecedor:'Eta', preco:'12,00', frete:'60,00', prazo:'9', quantidade:'200', requisitos:{}, evidencias:{}, origem:{preco:'manual'},
         itemConfere:true, quantidadeConfere:true, confirmada:true, excluida:false, origemEmail:{id:'e1', data:'2026-10-02T08:00:00Z'}},
        {id:'Q2', arquivo:'entrada manual', texto:'', fornecedor:'Nu', preco:'13,00', frete:'10,00', prazo:'5', quantidade:'200',
         requisitos:{}, evidencias:{}, origem:{}, itemConfere:true, quantidadeConfere:true, confirmada:true, excluida:false}];
      a.atualizadaEm = '2026-10-05T18:00:00.000Z';
      const m = JSON.parse(localStorage.getItem('procurerisk.analises.v1') || '{}'); m[a.id] = a;
      localStorage.setItem('procurerisk.analises.v1', JSON.stringify(m));
      const evs = PRTempo.eventosDe(a);
      const final = PRTempo.estadoAte(evs, evs.length);
      const rec = evs.filter(e => e.tipo === 'proposta_recebida');
      const precoRev = evs.find(e => e.tipo === 'preco_alterado');
      return {origens: [...new Set(evs.map(e => e.origem))], igual: JSON.stringify(final) === JSON.stringify(PRTempo.estadoAnalise(a)),
        rec: rec.map(e => [e.propostaId, e.dataEfetiva, e.dataConhecimento, e.dataIncerta, e.valoresDe, e.depois.preco]),
        precoRev: precoRev && [precoRev.antes, precoRev.depois, precoRev.dataConhecimento, precoRev.dataIncerta],
        aprox: !!evs[0].conteudoAproximado};
    """)
    assert r["origens"] == ["reconstruido"]
    assert r["igual"], "reproduzir a reconstrução precisa chegar ao estado salvo"
    # Eta: valores lidos do documento recebido, na data do e-mail; Nu: sem data, só no último momento certo
    assert r["rec"][0] == ["Q1", "2026-10-02T08:00:00.000Z", "2026-10-02T08:00:00.000Z", False, "documento", "12,40"]
    assert r["rec"][1] == ["Q2", None, "2026-10-05T18:00:00.000Z", True, "registro", "13,00"]
    # A correção humana 12,40 -> 12,00 aparece como revisão, com data incerta (registrada até o último salvamento)
    assert r["precoRev"] == ["12,40", "12,00", "2026-10-05T18:00:00.000Z", True]
    assert r["aprox"]


def test_primeiro_salvamento_de_analise_antiga_guarda_o_estado_anterior_real(pagina):
    r = js(pagina, """
      const a = PRDados.obterAnalise('T-ANTIGA');
      a.propostas[1].frete = '12,00'; PRDados.salvarAnalise(a);
      const reg = PRTempo.registrados('T-ANTIGA');
      const evs = PRTempo.eventosDe(PRDados.obterAnalise('T-ANTIGA'));
      return {tipos: reg.map(e => e.tipo), t0: reg[0].dataConhecimento,
        igual: JSON.stringify(PRTempo.estadoAte(evs, evs.length)) === JSON.stringify(PRTempo.estadoAnalise(PRDados.obterAnalise('T-ANTIGA'))),
        ultimo: [evs[evs.length-1].tipo, evs[evs.length-1].origem]};
    """)
    assert r["tipos"] == ["estado_conhecido", "campo_alterado"]
    assert r["t0"] == "2026-10-05T18:00:00.000Z"
    assert r["igual"]
    assert r["ultimo"] == ["campo_alterado", "registrado"]


def test_sem_vazamento_do_futuro(pagina):
    r = js(pagina, """
      const {eventos} = PRTempo.demonstracao();
      const q = PRTempo.linhaDoTempo(eventos);
      let vazou = [];
      // em cada quadro, todo valor presente veio de evento já conhecido naquele momento
      for (let k = 1; k <= eventos.length; k++) {
        const t = eventos[k-1].dataConhecimento;
        const futuros = eventos.filter(e => e.dataConhecimento > t);
        const est = q[k].estado;
        futuros.forEach(e => {
          if (e.tipo === 'proposta_recebida' && est.propostas.some(p => p.id === e.propostaId)) vazou.push([k, e.n]);
          if (e.tipo === 'preco_alterado') { const p = est.propostas.find(p => p.id === e.propostaId); if (p && p.preco === e.depois) vazou.push([k, e.n]); }
        });
      }
      const antes = PRTempo.estadoEm(eventos, '2026-11-08T09:00:00.000Z').estado.propostas.find(p => p.id === 'PA').preco;
      const depois = PRTempo.estadoEm(eventos, '2026-11-08T10:00:00.000Z').estado.propostas.find(p => p.id === 'PA').preco;
      const nada = PRTempo.estadoEm(eventos, '2026-01-01T00:00:00.000Z');
      return {vazou, antes, depois, nada: [nada.k, nada.estado.propostas.length]};
    """)
    assert r["vazou"] == []
    assert (r["antes"], r["depois"]) == ("410,00", "379,00")
    assert r["nada"] == [0, 0]


def test_demonstracao_lideres_seguem_o_motor_de_regras(pagina):
    r = js(pagina, """
      const {eventos} = PRTempo.demonstracao();
      const q = PRTempo.linhaDoTempo(eventos);
      const nomes = q.map(x => x.lider ? x.res.recomendacao.fornecedor : null);
      const seq = nomes.filter((n, i) => i === 0 || n !== nomes[i-1]);
      const gama = q[q.length-1].res.propostas.find(p => p.id === 'PC');
      return {seq, gama: [gama.situacao, gama.motivos.join(' ')], todosDemo: eventos.every(e => e.origem === 'demonstracao'),
        datasOrdenadas: eventos.every((e, i) => i === 0 || eventos[i-1].dataConhecimento <= e.dataConhecimento),
        criterioFinal: q[q.length-1].res.criterio, relevantes: q.filter(PRTempo.relevante).length};
    """)
    assert r["seq"] == [None, "Alfa Medição", "Beta Instrumentos", "Alfa Medição", "Beta Instrumentos", "Épsilon Industrial"]
    assert r["gama"][0] == "eliminada" and "prazo" in r["gama"][1].lower()
    assert r["todosDemo"] and r["datasOrdenadas"]
    assert r["criterioFinal"] == "economico"
    assert r["relevantes"] >= 10


def test_revisao_salva_junta_vira_um_unico_evento(pagina):
    r = js(pagina, """
      const {eventos} = PRTempo.demonstracao();
      const rev = eventos.filter(e => e.tipo === 'proposta_revisada' && e.propostaId === 'PA');
      return rev.map(e => [e.campo, e.antes, e.depois]);
    """)
    assert r == [["revisao", {"itemConfere": None, "quantidadeConfere": None, "confirmada": False},
                  {"itemConfere": True, "quantidadeConfere": True, "confirmada": True}]]


def test_comparar_dois_momentos(pagina):
    r = js(pagina, """
      const {eventos} = PRTempo.demonstracao();
      const q = PRTempo.linhaDoTempo(eventos);
      const iDelta = eventos.findIndex(e => e.tipo === 'proposta_revisada' && e.propostaId === 'PD' && e.depois.confirmada === true) + 1;
      const c = PRTempo.comparar(q[iDelta], q[q.length-1]);
      const alfa = c.mudancas.find(m => m.id === 'PA');
      const delta = c.mudancas.find(m => m.id === 'PD');
      return {add: c.adicionadas.map(x => x.nome), rem: c.removidas.length, lider: [c.lider.aNome, c.lider.bNome],
        alfa: alfa.campos.map(x => [x.campo, x.antes, x.depois, x.dif.sinal + x.dif.texto, x.dif.pct]),
        delta: delta.situacao, riscos: c.riscos.length};
    """)
    assert r["add"] == ["Épsilon Industrial"] and r["rem"] == 0
    assert r["lider"] == ["Beta Instrumentos", "Épsilon Industrial"]
    assert r["alfa"] == [["preco", "410,00", "379,00", "−R$ 31,00", "−7,6%"]]
    assert r["delta"] == {"antes": "valida", "depois": "excluida"}
    assert r["riscos"] == 4


def test_excluir_analise_apaga_o_registro_dela(pagina):
    r = js(pagina, """
      PRDados.excluirAnalise('T-NOVA');
      return [PRTempo.registrados('T-NOVA').length, PRTempo.registrados('T-ANTIGA').length > 0];
    """)
    assert r == [0, True]


def test_registro_com_falha_nunca_impede_salvar(pagina):
    r = js(pagina, """
      const orig = localStorage.setItem.bind(localStorage);
      const a = PRDados.obterAnalise('T-ANTIGA'); a.propostas[1].prazo = '6';
      // registro corrompido: salvar a análise continua funcionando
      orig(PRTempo.CHAVE, '{corrompido');
      PRDados.salvarAnalise(a);
      return [PRDados.obterAnalise('T-ANTIGA').propostas[1].prazo, localStorage.getItem(PRTempo.CHAVE)];
    """)
    assert r == ["6", "{corrompido"], "salva a análise e não sobrescreve o registro ilegível"
    assert pagina.erros == []


# ---------- SPEC-004: melhorias do Chronos ----------

def test_resumo_em_uma_frase_segue_o_motor_de_regras(pagina):
    r = js(pagina, """
      const d = PRTempo.demonstracao(), q = PRTempo.linhaDoTempo(d.eventos);
      return {ini: PRTempo.resumo(q, 0), um: PRTempo.resumo(q, 1), fim: PRTempo.resumo(q), dois: PRTempo.resumo(q, 2)};
    """)
    assert r["ini"].startswith("Antes do primeiro evento")
    assert "nenhuma proposta" in r["um"]
    assert r["dois"].startswith("Sem recomendação") and "1 pendente" in r["dois"]
    fim = r["fim"]
    assert fim.startswith("Épsilon Industrial lidera pelo menor custo esperado (R$ 19.600,00)")
    assert "R$ 250,00 à frente de Beta Instrumentos" in fim
    assert "quando o comprador revisou a proposta de Épsilon Industrial" in fim
    assert "mudou 4 vezes" in fim


def test_exemplo_tem_datas_diferentes_e_fica_marcado_como_ficticio(pagina):
    r = js(pagina, """
      localStorage.removeItem(PRTempo.CHAVE);
      PRApp.abrirExemplo('prd');
      const a = PRDados.listarAnalises()[0];
      const evs = PRTempo.eventosDe(a);
      const rec = evs.filter(e => e.tipo === 'proposta_recebida');
      return {exemplo: a.exemplo, criada: a.criadaEm, agora: new Date().toISOString(),
              datas: rec.map(e => e.dataConhecimento), efetivas: rec.map(e => e.dataEfetiva),
              origens: [...new Set(evs.map(e => e.origem))], tipos: evs.map(e => e.tipo)};
    """)
    assert r["exemplo"] == "prd"
    datas = r["datas"]
    assert len(datas) == 3 and len(set(datas)) == 3 and datas == sorted(datas)
    assert datas == r["efetivas"]
    assert r["criada"] < datas[0] < r["agora"]
    assert r["origens"] == ["demonstracao"]
    assert r["tipos"][0] == "requisicao_criada"
