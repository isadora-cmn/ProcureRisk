"""Dez modelos de proposta comercial em PDF, inspirados em formatos reais do mercado brasileiro.

Cada empresa fictícia usa um modelo e uma paleta. Todos ocupam a página inteira: cabeçalho, dados do
fornecedor (os que a IN SEGES 65/2021 pede num orçamento: CNPJ, endereço, telefone, e-mail, data e
responsável), itens, condições comerciais, condições gerais e assinatura.

  1 faixa      faixa colorida no topo, resumo e observações
  2 carta      carta formal em Times, valores no texto corrido
  3 erp        "ORÇAMENTO DE VENDA" impresso por sistema, em Courier, com NCM, IPI e ICMS por item
  4 tecnica    proposta técnico-comercial em seções numeradas (objeto, especificação, preço...)
  5 publica    "PROPOSTA DE PREÇOS" no formato pedido em compras públicas, com declaração
  6 formulario formulário de cotação do comprador, preenchido pelo fornecedor
  7 proforma   fatura pro forma bilíngue (português/inglês)
  8 lateral    barra lateral colorida com os dados da empresa
  9 catalogo   tabela de preços do distribuidor, com o item cotado destacado
 10 balcao     orçamento simples de balcão, numerado, com linhas pontilhadas
"""
from __future__ import annotations

from pdfkit import Pagina, largura

PALETAS = [((0.11, 0.30, 0.55), (0.90, 0.94, 0.98)), ((0.05, 0.45, 0.40), (0.90, 0.97, 0.95)),
           ((0.50, 0.18, 0.35), (0.98, 0.92, 0.95)), ((0.70, 0.35, 0.05), (0.99, 0.95, 0.89)),
           ((0.22, 0.22, 0.28), (0.93, 0.93, 0.95))]
CINZA, PRETO, BRANCO = (0.45, 0.45, 0.45), (0.1, 0.1, 0.1), (1, 1, 1)
NOMES = ["faixa", "carta", "erp", "tecnica", "publica", "formulario", "proforma", "lateral", "catalogo", "balcao"]

CLAUSULAS = [
    "Os preços estão em reais e incluem ICMS. A substituição tributária (ICMS-ST), quando aplicável, não está inclusa.",
    "Pagamentos em atraso sofrem multa de 2% e juros de 1% ao mês, calculados sobre o valor em aberto.",
    "O pedido de compra deve citar o número desta proposta e o CNPJ de faturamento.",
    "Devoluções somente com autorização prévia, na embalagem original e acompanhadas da nota fiscal.",
    "Avarias de transporte devem ser registradas no canhoto da nota fiscal no ato do recebimento.",
    "Os produtos atendem às normas técnicas aplicáveis e seguem com certificado de qualidade do fabricante.",
    "A garantia não cobre mau uso, instalação inadequada, ambiente agressivo não informado ou desgaste natural.",
    "Cancelamentos após o faturamento estão sujeitos à cobrança dos custos logísticos já incorridos.",
    "Após o vencimento desta proposta, preços e disponibilidade devem ser confirmados antes do pedido.",
    "Recebimento em horário comercial, de segunda a sexta-feira, mediante agendamento com o almoxarifado.",
    "O faturamento é feito por boleto bancário emitido junto com a nota fiscal eletrônica.",
    "Esta proposta não tem valor fiscal. A nota fiscal é emitida somente após a confirmação do pedido.",
    "O aceite pode ser feito por e-mail, com a identificação do responsável pela compra.",
    "Materiais com prazo de validade são entregues com pelo menos 80% da validade definida pelo fabricante.",
    "Quantidades e especificações diferentes das cotadas exigem nova proposta.",
    "Informações técnicas e catálogos estão disponíveis mediante solicitação ao departamento comercial.",
    "A empresa declara não empregar menores em trabalho noturno, perigoso ou insalubre.",
    "Eventuais divergências entre esta proposta e o pedido de compra devem ser comunicadas antes do faturamento.",
]


def preencher(pg: Pagina, y: float, x: float, larg: float, limite: float, inicio: int, tam=8.5, fonte="H",
              titulo="Condições gerais de fornecimento", fonte_titulo="HB", cor=PRETO, numerar=True) -> float:
    """Condições gerais até perto do rodapé: garante a página cheia."""
    pg.texto(x, y, titulo, tam + 2, fonte_titulo, cor)
    y -= tam * 2
    n = 0
    while y > limite + tam * 2.5:
        texto = CLAUSULAS[(inicio + n) % len(CLAUSULAS)]
        prefixo = f"{n + 1}. " if numerar else "• "
        y = pg.paragrafo(x, y, prefixo + texto, larg, tam, fonte) - tam * 0.35
        n += 1
        if n >= len(CLAUSULAS):
            break
    return y


def rodape(pg: Pagina, d: dict, fonte="H"):
    pg.linha(40, 42, 555, 42, (0.8, 0.8, 0.8))
    pg.texto(40, 30, f"Documento fictício para testes do ProcureRisk · CNPJ inválido de propósito · {d['numero']}",
             7, fonte, CINZA)
    pg.texto(555, 30, "Página 1 de 1", 7, fonte, CINZA, direita=True)


def assinatura(pg: Pagina, x: float, y: float, d: dict, fonte="H"):
    pg.linha(x, y, x + 200, y, (0.3, 0.3, 0.3))
    pg.texto(x, y - 12, d["contato"], 9, fonte)
    pg.texto(x, y - 23, f"Departamento comercial · {d['fantasia_doc']}", 8, fonte, CINZA)


def tabela(pg: Pagina, y: float, cols: list[tuple[float, str]], linhas: list[list[str]], tam=8.5, fonte="H",
           fonte_cab="HB", fundo=None, grade=False, x0=40, x1=555, altura=17, zebra=None) -> float:
    if fundo:
        pg.ret(x0, y - 5, x1 - x0, altura, fundo)
    for x, h in cols:
        pg.texto(x, y, h, tam, fonte_cab)
    y -= altura
    for i, ln in enumerate(linhas):
        if zebra and i % 2:
            pg.ret(x0, y - 5, x1 - x0, altura, zebra)
        for (x, _), s in zip(cols, ln):
            pg.texto(x, y, s, tam, fonte)
        if grade:
            pg.linha(x0, y - 5, x1, y - 5, (0.75, 0.75, 0.75))
        y -= altura
    return y


def _itens(d: dict) -> list[list[str]]:
    linhas = [["1", d["codigo"], d["curta"], d["un_doc"], d["qtd_doc"], d["preco_doc"], "R$ " + d["subtotal"]]]
    if d["opcional"]:
        nome, preco = d["opcional"]
        linhas.append(["2", "OPC-01", f"{nome} (opcional)", "UN", "1", preco, preco])
    return linhas


def _obs(pg, y, d, x=40, larg=515, tam=8.5, fonte="H"):
    for s in d["obs"]:
        y = pg.paragrafo(x, y, s, larg, tam, fonte) - 2
    return y


# ------------------------------------------------------------------ 1 faixa
def faixa(pg: Pagina, d: dict, cor, claro):
    pg.ret(0, 762, 595, 80, cor)
    pg.texto(40, 808, d["fantasia_doc"], 21, "HB", BRANCO)
    pg.texto(40, 788, f"{d['razao']} · {d['endereco']}", 8.5, "H", BRANCO)
    pg.texto(40, 775, f"{d['contato']} · {d['email']} · {d['telefone']}", 8.5, "H", BRANCO)
    y = 735
    pg.texto(40, y, f"PROPOSTA COMERCIAL Nº {d['numero']}", 14, "HB", cor); y -= 20
    for s in [f"Empresa: {d['fantasia_doc']}", d["cnpj_linha"], f"Cliente: {d['cliente']}",
              f"Referência: {d['req']} · {d['titulo']}", f"Emissão: {d['emissao']} · Validade da proposta: {d['validade']} dias"]:
        if s:
            pg.texto(40, y, s, 9.5); y -= 14
    y -= 8
    cols = [(45, "Item"), (75, "Código"), (140, "Descrição"), (340, "Un."), (372, "Qtd."), (412, "Preço unit."), (488, "Total")]
    y = tabela(pg, y, cols, _itens(d), fundo=claro, grade=True) - 8
    pg.texto(40, y, "Resumo", 11, "HB", cor); y -= 16
    for s in [d["qtd_linha"], d["preco_linha"], d["frete_linha"], d["total_linha"], d["prazo_linha"],
              f"Condição de pagamento: {d['pagamento']}", f"Garantia: {d['garantia']} meses", f"Marca/fabricante: {d['marca']}"]:
        pg.texto(40, y, s, 9.5); y -= 14
    y -= 6
    if d["obs"]:
        pg.texto(40, y, "Observações", 11, "HB", cor); y -= 15
        y = _obs(pg, y, d) - 6
    y = preencher(pg, y, 40, 515, 120, d["semente"], cor=cor)
    assinatura(pg, 40, 85, d)
    rodape(pg, d)


# ------------------------------------------------------------------ 2 carta
def carta(pg: Pagina, d: dict, cor, claro):
    pg.texto(297, 800, d["fantasia_doc"].upper(), 18, "TB", cor, centro=True)
    pg.texto(297, 784, f"{d['razao']} · {d['cnpj_curto']}", 9, "T", CINZA, centro=True)
    pg.texto(297, 772, f"{d['endereco']} · {d['telefone']} · {d['email']}", 8.5, "T", CINZA, centro=True)
    pg.linha(60, 762, 535, 762, cor, 1.2)
    y = 735
    pg.texto(535, y, f"{d['cidade']}, {d['emissao']}", 10.5, "T", direita=True); y -= 26
    for s in [f"À {d['cliente']}", "Departamento de Compras", f"Ref.: {d['req']} · Proposta nº {d['numero']}"]:
        pg.texto(60, y, s, 10.5, "T"); y -= 15
    y -= 12
    pg.texto(60, y, "Prezados Senhores,", 10.5, "T"); y -= 22
    corpo = (f"Em atenção à sua solicitação, temos a satisfação de apresentar nossa proposta para o fornecimento de "
             f"{d['qtd_texto']} de {d['item'].lower()}, {d['preco_prosa']}, totalizando R$ {d['subtotal']} em mercadorias.")
    y = pg.paragrafo(60, y, corpo, 475, 10.5, "T") - 10
    y = pg.paragrafo(60, y, f"{d['frete_prosa']} A entrega será feita em {d['prazo_prosa']}, a contar do recebimento do "
                     f"pedido. Condição de pagamento: {d['pagamento']}. Garantia de {d['garantia']} meses. "
                     f"Esta proposta é válida por {d['validade']} dias.", 475, 10.5, "T") - 10
    for s in d["obs"]:
        y = pg.paragrafo(60, y, s, 475, 10.5, "T") - 6
    y -= 6
    y = preencher(pg, y, 60, 475, 175, d["semente"], tam=9.5, fonte="T", fonte_titulo="TB",
                  titulo="Condições gerais", cor=cor, numerar=False)
    pg.texto(60, 150, "Colocamo-nos à disposição para quaisquer esclarecimentos.", 10.5, "T")
    pg.texto(60, 128, "Atenciosamente,", 10.5, "T")
    pg.texto(60, 112, d["fantasia_doc"], 10.5, "TB")
    assinatura(pg, 60, 80, d, "T")
    rodape(pg, d, "T")


# ------------------------------------------------------------------ 3 erp
def erp(pg: Pagina, d: dict, cor, claro):
    pg.ret(30, 742, 535, 72, None, PRETO, 1)
    pg.texto(40, 796, d["fantasia_doc"].upper(), 13, "CB")
    pg.texto(40, 782, d["razao"], 8, "C")
    pg.texto(40, 771, d["endereco"], 8, "C")
    pg.texto(40, 760, f"{d['cnpj_linha'] or 'CNPJ: (não informado)'}", 8, "C")
    pg.texto(40, 749, f"Fone {d['telefone']}  {d['email']}", 8, "C")
    pg.texto(555, 796, "ORÇAMENTO DE VENDA", 12, "CB", direita=True)
    pg.texto(555, 780, f"Nº {d['numero']}", 10, "CB", direita=True)
    pg.texto(555, 766, f"Emissão {d['emissao']}", 8, "C", direita=True)
    pg.texto(555, 755, f"Validade {d['validade']} dias", 8, "C", direita=True)
    y = 722
    pg.ret(30, y - 6, 535, 18, None, (0.5, 0.5, 0.5), 0.5)
    pg.texto(34, y, f"Fornecedor: {d['fantasia_doc']}", 8, "C")
    y -= 20
    campos = [("Cliente", d["cliente"]), ("Pedido cliente", d["req"]), ("Vendedor", d["contato"]),
              ("Cond. pagto", d["pagamento"]), ("Transportadora", d["transportadora"]), ("Moeda", "Real (BRL)")]
    for i, (k, v) in enumerate(campos):
        xx = 34 if i % 2 == 0 else 300
        pg.ret(xx - 4, y - 6, 262, 18, None, (0.5, 0.5, 0.5), 0.5)
        pg.texto(xx, y, f"{k}: {v}"[:44], 8, "C")
        if i % 2:
            y -= 20
    y -= 8
    cols = [(34, "It"), (52, "Código"), (118, "Descrição"), (300, "NCM"), (356, "Un"), (378, "Qtde"),
            (414, "IPI%"), (444, "Vlr.Unit"), (500, "Vlr.Total")]
    linhas = [[a, b, c[:26], d["ncm"], dd, q, "0,00" if not d["opcional"] else "5,00", p, t]
              for a, b, c, dd, q, p, t in _itens(d)]
    pg.ret(30, y - 5, 535, 16, (0.85, 0.85, 0.85))
    y = tabela(pg, y, cols, linhas, tam=7.5, fonte="C", fonte_cab="CB", grade=True, x0=30, x1=565, altura=16) - 6
    pg.ret(330, y - 62, 235, 72, None, PRETO, 0.8)
    for k, v in [("Total mercadorias", d["subtotal"]), ("Frete", d["frete_valor"]), ("IPI", "0,00"),
                 ("TOTAL GERAL", d["total"])]:
        pg.texto(338, y, k, 8, "CB" if k == "TOTAL GERAL" else "C")
        pg.texto(558, y, v, 8, "CB" if k == "TOTAL GERAL" else "C", direita=True)
        y -= 15
    y -= 22
    pg.texto(34, y, "OBSERVAÇÕES DO VENDEDOR", 9, "CB"); y -= 13
    for s in [d["qtd_linha"], d["preco_linha"], d["frete_linha"], d["prazo_linha"]] + d["obs"]:
        y = pg.paragrafo(34, y, s, 525, 8, "C") - 1
    y -= 10
    y = preencher(pg, y, 34, 525, 110, d["semente"], tam=7.5, fonte="C", fonte_titulo="CB",
                  titulo="CONDIÇÕES GERAIS")
    pg.texto(34, 88, "Aceite do cliente: ______________________________   Data: ____/____/______", 8, "C")
    pg.texto(34, 66, f"Emitido por {d['contato']} em {d['emissao']} 10:42 · Sistema de gestão v7.3", 7, "C", CINZA)
    rodape(pg, d, "C")


# ------------------------------------------------------------------ 4 tecnica
def tecnica(pg: Pagina, d: dict, cor, claro):
    pg.ret(40, 790, 6, 36, cor)
    pg.texto(54, 812, d["fantasia_doc"], 16, "HB", cor)
    pg.texto(54, 797, "Proposta técnico-comercial", 10, "H", CINZA)
    pg.texto(555, 812, d["numero"], 10, "HB", direita=True)
    pg.texto(555, 797, d["emissao"], 9, "H", CINZA, direita=True)
    pg.linha(40, 782, 555, 782, cor, 1)
    y = 760

    def secao(titulo):
        nonlocal y
        y -= 4
        pg.texto(40, y, titulo, 10.5, "HB", cor); y -= 15

    secao("1. PROPONENTE")
    for s in [f"Fornecedor: {d['fantasia_doc']}", f"Razão social: {d['razao']}", d["cnpj_linha"], f"Endereço: {d['endereco']}",
              f"Responsável: {d['contato']} · {d['email']} · {d['telefone']}"]:
        if s:
            pg.texto(52, y, s, 9); y -= 13
    secao("2. OBJETO")
    y = pg.paragrafo(52, y, f"Fornecimento de {d['qtd_texto']} de {d['item'].lower()}, conforme solicitação "
                     f"{d['req']} de {d['cliente']}.", 500, 9) - 4
    secao("3. ESPECIFICAÇÃO TÉCNICA")
    for s in d["especificacao"]:
        pg.texto(52, y, f"• {s}", 9); y -= 13
    secao("4. PREÇO")
    for s in [d["qtd_linha"], d["preco_linha"], f"Valor das mercadorias: R$ {d['subtotal']}", d["frete_linha"],
              d["total_linha"]]:
        pg.texto(52, y, s, 9); y -= 13
    secao("5. CONDIÇÕES COMERCIAIS")
    for s in [d["prazo_linha"], f"Condição de pagamento: {d['pagamento']}", f"Garantia: {d['garantia']} meses",
              f"Validade da proposta: {d['validade']} dias"] + d["obs"]:
        y = pg.paragrafo(52, y, s, 500, 9) - 1
    y -= 4
    y = preencher(pg, y, 40, 515, 130, d["semente"], titulo="6. CONDIÇÕES GERAIS", cor=cor)
    pg.texto(40, 112, "7. ACEITE", 10.5, "HB", cor)
    assinatura(pg, 40, 80, d)
    pg.linha(330, 80, 530, 80, (0.3, 0.3, 0.3))
    pg.texto(330, 68, "De acordo (cliente)", 9)
    rodape(pg, d)


# ------------------------------------------------------------------ 5 publica
def publica(pg: Pagina, d: dict, cor, claro):
    pg.texto(297, 805, "PROPOSTA DE PREÇOS", 15, "HB", PRETO, centro=True)
    pg.texto(297, 789, f"Pesquisa de preços · Referência {d['req']}", 9.5, "H", CINZA, centro=True)
    y = 765
    dados = [("Razão social", d["razao"]), ("Nome fantasia", d["fantasia_doc"]),
             ("CNPJ", d["cnpj"] or "(não informado)"), ("Endereço", d["endereco"]), ("Telefone", d["telefone"]),
             ("E-mail", d["email"]), ("Responsável", d["contato"]), ("Data de emissão", d["emissao"])]
    for k, v in dados:
        pg.ret(40, y - 6, 140, 18, claro, (0.6, 0.6, 0.6), 0.5)
        pg.ret(180, y - 6, 375, 18, None, (0.6, 0.6, 0.6), 0.5)
        pg.texto(46, y, k, 8.5, "HB")
        pg.texto(186, y, v, 8.5)
        y -= 18
    y -= 14
    cols = [(46, "Item"), (78, "Descrição"), (300, "Unid."), (340, "Qtd."), (382, "Valor unitário (R$)"), (480, "Valor total (R$)")]
    linhas = [[a, f"{c} ({b})"[:40], dd, q, p.replace("R$ ", ""), t.replace("R$ ", "")] for a, b, c, dd, q, p, t in _itens(d)]
    y = tabela(pg, y, cols, linhas, fundo=claro, grade=True) - 10
    for s in [d["qtd_linha"], d["preco_linha"].replace("Preço unitário", "Valor unitário"), d["frete_linha"],
              d["total_linha"].replace("Total da proposta", "Valor global da proposta"), d["prazo_linha"],
              f"Condição de pagamento: {d['pagamento']}", f"Validade da proposta: {d['validade']} dias"] + d["obs"]:
        y = pg.paragrafo(40, y, s, 515, 9) - 1
    y -= 8
    y = pg.paragrafo(40, y, "DECLARAÇÃO: declaramos que nos preços propostos estão incluídas todas as despesas com "
                     "tributos, encargos sociais, embalagem, seguro e demais custos do fornecimento, exceto quando "
                     "indicado acima.", 515, 8.5, "HB") - 8
    y = preencher(pg, y, 40, 515, 125, d["semente"], titulo="Informações complementares", cor=PRETO)
    pg.texto(297, 108, f"{d['cidade']}, {d['emissao']}", 9.5, "H", centro=True)
    pg.linha(197, 80, 397, 80, (0.3, 0.3, 0.3))
    pg.texto(297, 68, f"{d['contato']} · {d['fantasia_doc']}", 9, "H", centro=True)
    rodape(pg, d)


# ------------------------------------------------------------------ 6 formulario
def formulario(pg: Pagina, d: dict, cor, claro):
    pg.ret(40, 770, 515, 50, claro, cor, 1)
    pg.texto(52, 800, "SOLICITAÇÃO DE COTAÇÃO", 14, "HB", cor)
    pg.texto(52, 784, f"{d['cliente']} · {d['req']} · {d['titulo']}", 9)
    pg.texto(543, 800, "Formulário COMP-07 rev.3", 8, "H", CINZA, direita=True)
    pg.texto(543, 784, "Preenchimento pelo fornecedor", 8, "H", CINZA, direita=True)
    y = 745
    campos = [("Fornecedor", d["fantasia_doc"]), ("Razão social", d["razao"]), ("CNPJ", d["cnpj"] or ""),
              ("Contato", f"{d['contato']} · {d['telefone']}"), ("E-mail", d["email"]),
              ("Item solicitado", d["item"]), ("Quantidade", d["qtd_texto"]),
              ("Preço unitário (R$)" if not d["por_rolo"] else "Preço por rolo de 100 m (R$)", d["preco_sem_rs"]),
              ("Frete", d["frete_form"]), ("Prazo de entrega", d["prazo_prosa"]), ("Condição de pagamento", d["pagamento"]),
              ("Validade da proposta", f"{d['validade']} dias"), ("Garantia", f"{d['garantia']} meses"),
              ("Data", d["emissao"])]
    for k, v in campos:
        pg.texto(40, y, f"{k}:", 9, "HB")
        pg.linha(165, y - 3, 555, y - 3, (0.6, 0.6, 0.6), 0.5, tracejada=True)
        pg.texto(170, y, v, 9.5, "C", (0.05, 0.15, 0.45))
        y -= 20
    y -= 6
    pg.texto(40, y, "Observações do fornecedor:", 9, "HB"); y -= 14
    for s in d["obs"] or ["Sem observações."]:
        y = pg.paragrafo(48, y, s, 500, 9, "C", (0.05, 0.15, 0.45)) - 2
    y -= 8
    y = preencher(pg, y, 40, 515, 125, d["semente"], titulo="Condições do comprador (aceitas pelo fornecedor)", cor=cor)
    pg.texto(40, 100, "Assinatura e carimbo do fornecedor:", 9, "HB")
    assinatura(pg, 40, 75, d)
    rodape(pg, d)


# ------------------------------------------------------------------ 7 proforma
def proforma(pg: Pagina, d: dict, cor, claro):
    pg.texto(40, 805, "PRO FORMA INVOICE", 20, "HB", cor)
    pg.texto(40, 788, "Fatura pro forma · sem valor fiscal", 9, "H", CINZA)
    pg.texto(555, 805, d["fantasia_doc"], 13, "HB", direita=True)
    pg.texto(555, 790, d["razao"], 8, "H", CINZA, direita=True)
    pg.texto(555, 778, d["cnpj_linha"] or "", 8, "H", CINZA, direita=True)
    pg.texto(555, 766, d["endereco"], 8, "H", CINZA, direita=True)
    pg.texto(40, 752, f"Fornecedor: {d['fantasia_doc']}", 9, "HB")
    y = 735
    pg.ret(40, y - 50, 250, 62, claro)
    pg.ret(305, y - 50, 250, 62, claro)
    pg.texto(48, y, "Bill to / Faturar para", 8.5, "HB", cor)
    pg.texto(48, y - 15, d["cliente"], 9)
    pg.texto(48, y - 28, f"Reference / Referência: {d['req']}", 9)
    pg.texto(313, y, "Invoice / Documento", 8.5, "HB", cor)
    pg.texto(313, y - 15, f"Nº {d['numero']} · Date / Data: {d['emissao']}", 9)
    pg.texto(313, y - 28, f"Valid for / Validade: {d['validade']} dias", 9)
    pg.texto(313, y - 41, f"Contact: {d['contato']} · {d['email']}", 8)
    y -= 75
    cols = [(46, "#"), (62, "Code / Código"), (150, "Description / Descrição"), (360, "Qty / Qtd."),
            (410, "Unit / Unitário"), (488, "Amount / Total")]
    linhas = [[a, b, c, f"{q} {dd}", p, t] for a, b, c, dd, q, p, t in _itens(d)]
    y = tabela(pg, y, cols, linhas, fundo=cor, fonte_cab="HB", grade=True, zebra=claro)
    # cabeçalho em branco sobre a faixa colorida
    y -= 10
    for s in [d["qtd_linha"].replace("Quantidade", "Quantity / Quantidade"),
              d["preco_linha"].replace("Preço unitário", "Unit price / Preço unitário"),
              d["frete_linha"].replace("Frete", "Freight / Frete", 1), d["total_linha"],
              d["prazo_linha"].replace("Prazo de entrega", "Delivery / Prazo de entrega"),
              f"Payment / Pagamento: {d['pagamento']}", f"Warranty / Garantia: {d['garantia']} meses"] + d["obs"]:
        y = pg.paragrafo(40, y, s, 515, 9) - 1
    y -= 8
    pg.texto(40, y, "Bank details / Dados bancários (fictícios)", 9.5, "HB", cor); y -= 13
    pg.texto(40, y, f"Banco Exemplo S.A. · Agência 0000 · Conta 00000-0 · Favorecido: {d['razao']}", 8.5); y -= 18
    y = preencher(pg, y, 40, 515, 110, d["semente"], titulo="Terms / Condições", cor=cor)
    assinatura(pg, 40, 80, d)
    rodape(pg, d)


# ------------------------------------------------------------------ 8 lateral
def lateral(pg: Pagina, d: dict, cor, claro):
    # conteúdo principal primeiro (ordem de leitura), barra lateral depois
    x, larg = 205, 350
    y = 800
    pg.texto(x, y, "Orçamento", 22, "HB", cor); y -= 18
    pg.texto(x, y, f"Nº {d['numero']} · {d['emissao']} · válido por {d['validade']} dias", 9, "H", CINZA); y -= 26
    for s in [f"Empresa: {d['fantasia_doc']}", f"Para: {d['cliente']}", f"Referência: {d['req']} · {d['titulo']}"]:
        pg.texto(x, y, s, 9.5); y -= 14
    y -= 8
    cols = [(x + 5, "Descrição"), (x + 175, "Qtd."), (x + 215, "Unitário"), (x + 285, "Total")]
    linhas = [[c, f"{q} {dd}", p, t] for _, _, c, dd, q, p, t in _itens(d)]
    y = tabela(pg, y, cols, linhas, tam=8.5, fundo=claro, grade=True, x0=x, x1=555) - 10
    for s in [d["qtd_linha"], d["preco_linha"], d["frete_linha"], d["total_linha"], d["prazo_linha"],
              f"Pagamento: {d['pagamento']}", f"Garantia: {d['garantia']} meses"] + d["obs"]:
        y = pg.paragrafo(x, y, s, larg, 9.5) - 1
    y -= 10
    y = preencher(pg, y, x, larg, 110, d["semente"], cor=cor)
    assinatura(pg, x, 80, d)
    pg.ret(0, 0, 180, 842, cor)
    yy = 790
    for s, t, f in [(d["fantasia_doc"], 15, "HB"), ("", 6, "H"), ("Razão social", 7.5, "HB"), (d["razao"], 8, "H"),
                    ("CNPJ", 7.5, "HB"), (d["cnpj"] or "não informado", 8, "H"), ("Endereço", 7.5, "HB"),
                    (d["endereco"], 8, "H"), ("Contato", 7.5, "HB"), (d["contato"], 8, "H"), (d["telefone"], 8, "H"),
                    (d["email"], 7.5, "H")]:
        if s:
            yy = pg.paragrafo(20, yy, s, 145, t, f, BRANCO) - 3
        else:
            yy -= 10
    pg.texto(20, 40, "Desde 2009", 8, "H", BRANCO)
    pg.texto(205, 30, f"Documento fictício para testes do ProcureRisk · {d['numero']} · Página 1 de 1", 7, "H", CINZA)


# ------------------------------------------------------------------ 9 catalogo
def catalogo(pg: Pagina, d: dict, cor, claro):
    pg.ret(40, 790, 515, 34, cor)
    pg.texto(52, 802, f"{d['fantasia_doc']} · Tabela de preços e cotação", 14, "HB", BRANCO)
    pg.texto(543, 802, d["emissao"], 9, "H", BRANCO, direita=True)
    y = 772
    for s in [f"Empresa: {d['fantasia_doc']}", f"{d['cnpj_curto']} · {d['telefone']} · {d['email']}",
              f"Cotação {d['numero']} para {d['cliente']} · {d['req']}"]:
        pg.texto(40, y, s, 9); y -= 13
    y -= 6
    pg.texto(40, y, "Item cotado", 11, "HB", cor); y -= 15
    for s in [f"{d['item']} ({d['codigo']})", d["qtd_linha"], d["preco_linha"], d["frete_linha"], d["total_linha"],
              d["prazo_linha"], f"Pagamento: {d['pagamento']} · Validade: {d['validade']} dias"] + d["obs"]:
        y = pg.paragrafo(40, y, s, 515, 9.5) - 1
    y -= 10
    pg.texto(40, y, "Linha de produtos (referência, sem compromisso de estoque)", 10, "HB", cor); y -= 16
    cols = [(46, "Código"), (130, "Produto"), (400, "Un."), (440, "Tabela (R$)"), (505, "Estoque")]
    linhas = []
    for i, (cod, nome, preco) in enumerate(d["catalogo"]):
        linhas.append([cod, nome, "UN" if i % 3 else "CX", preco, "sim" if i % 4 else "sob consulta"])
    y = tabela(pg, y, cols, linhas, tam=8, fundo=claro, zebra=(0.97, 0.97, 0.97)) - 6
    y = preencher(pg, y, 40, 515, 110, d["semente"], cor=cor)
    assinatura(pg, 40, 80, d)
    rodape(pg, d)


# ------------------------------------------------------------------ 10 balcao
def balcao(pg: Pagina, d: dict, cor, claro):
    pg.ret(40, 740, 515, 82, None, cor, 1.5)
    pg.texto(52, 798, d["fantasia_doc"], 17, "TB", cor)
    pg.texto(52, 782, f"Razão social: {d['razao']} · {d['cnpj_curto']}", 8.5, "T")
    pg.texto(52, 769, d["endereco"], 8.5, "T")
    pg.texto(52, 756, f"Fone/WhatsApp {d['telefone']} · {d['email']}", 8.5, "T")
    pg.texto(543, 798, "ORÇAMENTO", 13, "TB", PRETO, direita=True)
    pg.texto(543, 780, f"Nº {d['numero']}", 13, "TB", (0.75, 0.1, 0.1), direita=True)
    y = 718
    for k, v in [("Cliente", d["cliente"]), ("A/C", "Compras"), ("Data", d["emissao"]), ("Ref.", d["req"])]:
        pg.texto(40, y, f"{k}:", 10, "TB")
        pg.linha(95, y - 3, 555, y - 3, (0.6, 0.6, 0.6), 0.5, tracejada=True)
        pg.texto(100, y, v, 10, "T")
        y -= 19
    y -= 8
    cols = [(46, "Qtde."), (100, "Discriminação"), (400, d["unit_curto"]), (480, "Total")]
    linhas = [[f"{q} {dd}", c, p, t] for _, _, c, dd, q, p, t in _itens(d)]
    y = tabela(pg, y, cols, linhas, tam=9.5, fonte="T", fonte_cab="TB", grade=True) - 10
    for s in [d["qtd_linha"], d["balcao_preco"], d["frete_linha"], d["total_linha"],
              f"Entrega: {d['prazo_prosa']}", f"Pagamento: {d['pagamento']}", f"Validade: {d['validade']} dias"] + d["obs"]:
        y = pg.paragrafo(40, y, s, 515, 10, "T") - 1
    y -= 10
    y = preencher(pg, y, 40, 515, 115, d["semente"], tam=9, fonte="T", fonte_titulo="TB", titulo="Observações gerais",
                  cor=cor, numerar=False)
    pg.texto(40, 96, "Obrigado pela preferência!", 11, "TB", cor)
    assinatura(pg, 330, 80, d, "T")
    rodape(pg, d, "T")


MODELOS = [faixa, carta, erp, tecnica, publica, formulario, proforma, lateral, catalogo, balcao]


def desenhar(d: dict, modelo: int, paleta: int) -> bytes:
    pg = Pagina()
    cor, claro = PALETAS[paleta % len(PALETAS)]
    MODELOS[modelo % len(MODELOS)](pg, d, cor, claro)
    return pg.pdf()


def digitalizado(modelo: int, semente: int) -> bytes:
    """Página escaneada: só manchas cinza, sem texto (simula um PDF de imagem)."""
    pg = Pagina()
    pg.ret(0, 0, 595, 842, (0.96, 0.95, 0.93))
    pg.ret(40, 760, 515, 60, (0.78, 0.78, 0.78))
    y = 735
    for i in range(34):
        larg = 180 + ((i * 97 + semente * 31) % 330)
        pg.ret(40 + (i % 3) * 4, y, larg, 7, (0.62, 0.62, 0.62))
        y -= 18 + (i % 4 == 0) * 8
        if y < 70:
            break
    pg.ret(380, 60, 150, 40, (0.7, 0.72, 0.8))
    return pg.pdf(com_texto=False)
