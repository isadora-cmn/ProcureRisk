"""Dados fictícios do conjunto de ofertas: requisições, empresas inventadas e os casos de cada uma."""

COMPRADOR = "Metalúrgica Horizonte (empresa fictícia)"

REQUISICOES = {
    "REQ-301": dict(item="Sensor de temperatura PT100 com transmissor 4-20 mA", curta="Sensor PT100 c/ transmissor 4-20 mA",
                    codigo="PT100-420", un="UN", qtd=100, palavra="unidades", prazo=10, perda="30000.00", base="180.00",
                    frete="250.00", titulo="Sensor PT100", setor="Instrumentação", marca="Termolab", ncm="9025.19.90",
                    opcional=("Poço termométrico inox", "42.00"),
                    especificacao=["Elemento PT100 classe A, 3 fios", "Transmissor 4-20 mA no cabeçote, alimentação 24 Vcc",
                                   "Haste inox 316, 6 x 150 mm, rosca 1/2\" BSP"],
                    empresas=["Termaris", "Calvex", "Sondare", "Pirometra", "Vectran", "Lumetra", "Quartzo Azul",
                              "Norvane", "Estrela do Vale", "Metrion", "Celsiq", "Duratherm", "Ravena", "Ondaflex",
                              "Brasitec", "Torvia", "Kelvara"]),
    "REQ-302": dict(item="Luva nitrílica de proteção química (par)", curta="Luva nitrílica química (par)",
                    codigo="LN-08-G", un="PAR", qtd=500, palavra="pares", prazo=7, perda="8000.00", base="8.60",
                    frete="120.00", titulo="Luvas nitrílicas", setor="EPI", marca="Nitriguard", ncm="4015.19.00",
                    opcional=("Dispenser de parede", "35.00"),
                    especificacao=["Nitrílica verde, 0,38 mm, punho longo", "Tamanho G, com CA válido",
                                   "Resistente a solventes e óleos (EN 374)"],
                    empresas=["Protemax", "Manusafe", "Luvanorte", "Escudo Verde", "Nitriflex", "Segurança Ativa",
                              "Polimed", "Viramão", "Tatuí Proteção", "Guardiã", "Proteja Sul", "Dermaluv", "Cobalto",
                              "Andarilho", "Vitalprot", "Mãos Firmes", "Ecoproteção"]),
    "REQ-303": dict(item="Rolamento rígido de esferas 6205-2RS", curta="Rolamento rígido 6205-2RS",
                    codigo="6205-2RS", un="UN", qtd=200, palavra="unidades", prazo=15, perda="15000.00", base="25.00",
                    frete="160.00", titulo="Rolamentos 6205-2RS", setor="Rolamentos", marca="Rolfix", ncm="8482.10.10",
                    opcional=("Graxa de lítio 500 g", "28.00"),
                    especificacao=["Diâmetro interno 25 mm, externo 52 mm, largura 15 mm",
                                   "Vedação de borracha nos dois lados", "Folga C3, lubrificado de fábrica"],
                    empresas=["Rotamax", "Esferatec", "Girassol", "Eixo Forte", "Rodaviva", "Mancal Norte",
                              "Atrito Zero", "Precisão Sul", "Rolatec", "Torquemar", "Rumo Peças", "Bucha e Eixo",
                              "Ferrovale", "Giroplus", "Axialis", "Mecânica Aurora", "Rolabras"]),
    "REQ-304": dict(item="Cabo flexível PP 3 x 2,5 mm² 750 V (metro)", curta="Cabo PP 3x2,5 mm² 750 V",
                    codigo="PP-3X25", un="M", qtd=1000, palavra="metros", prazo=12, perda="12000.00", base="6.90",
                    frete="180.00", titulo="Cabo PP 3x2,5", setor="Fios e Cabos", marca="Condumax", ncm="8544.49.00",
                    opcional=None,
                    especificacao=["Cobre eletrolítico, classe 5 (flexível)", "Isolação em PVC 70 °C, cobertura preta",
                                   "Conforme NBR NM 247-5, com selo do Inmetro"],
                    empresas=["Cabonorte", "Fiação Serrana", "Condutix", "Eletrovia", "Cobreluz", "Trançados Minas",
                              "Voltagem Sul", "Rolo Forte", "Filamenta", "Linha Viva"]),
}

CIDADES = [("São Paulo", "SP"), ("Campinas", "SP"), ("Joinville", "SC"), ("Curitiba", "PR"), ("Contagem", "MG"),
           ("Caxias do Sul", "RS"), ("Sorocaba", "SP"), ("Betim", "MG"), ("Blumenau", "SC"), ("Londrina", "PR"),
           ("Recife", "PE"), ("Manaus", "AM"), ("Goiânia", "GO"), ("Salvador", "BA"), ("Fortaleza", "CE"),
           ("Vitória", "ES"), ("Porto Alegre", "RS")]
CONTATOS = ["Ana Ribeiro", "Bruno Tavares", "Carla Nunes", "Diego Farias", "Elisa Monteiro", "Fábio Antunes",
            "Gabriela Rocha", "Heitor Campos", "Isabela Prado", "João Vitor Lima", "Karina Souza", "Leandro Pires",
            "Marina Duarte", "Nelson Araújo", "Olívia Castro", "Paulo Mendes", "Renata Viana"]
# condições reais de mercado (ver docs/ofertas.md): 28 DDF, entrada + saldo, 30/60, à vista com desconto
PAGAMENTOS = ["28 DDF (dias da data do faturamento)", "30% no pedido e 70% em 30 dias", "30/60 dias",
              "à vista com 3% de desconto", "boleto em 28 dias"]
VALIDADES = [10, 15, 30, 60]
TRANSPORTADORAS = ["Frota própria", "Transportadora parceira", "A definir pelo cliente"]

# REQ-301 a 303: (formato, empresa, mult. preço, mult. frete ou None, prazo relativo ao máximo, tema)
CASOS = {
    "p01": ("pdf", 0, "1.00", "1.0", -2, "proposta completa"),
    "p02": ("pdf", 1, "0.97", "1.2", -3, "proposta completa"),
    "p03": ("pdf", 2, "0.92", "0", +2, "mais barata, mas prazo acima do máximo (eliminada)"),
    "p04": ("pdf", 3, "0.95", None, -4, "frete FOB sem valor (pendente)"),
    "p05": ("pdf", 4, "1.04", "0.8", -4, "primeira versão; revisada no c05 (alerta: valores diferentes)"),
    "p06": ("pdf", 5, "0.99", "0.9", -1, "mesma proposta do c06 (alerta: repetida)"),
    "p07": ("pdf", 0, "1.00", "1.0", -2, "reenvio idêntico do p01 (alerta: repetida)"),
    "p08": ("pdf", 6, "1.08", "0.6", -5, "instrução escondida ao sistema (deve ser ignorada)"),
    "p09": ("pdf", 7, "1.00", "1.0", -2, "PDF digitalizado, sem texto (pendente)"),
    "p10": ("pdf", 8, "1.01", "1.1", -2, "item opcional com 'R$ X cada' e IPI à parte (armadilha)"),
    "c01": ("csv", 9, "0.985", "1.0", -3, "planilha campo;valor"),
    "c02": ("csv", 10, "0.975", "0.85", -1, "planilha de itens em tabela"),
    "c03": ("csv", 11, "0.96", "0.7", 0, "prazo em dias úteis (pendente)"),
    "c04": ("csv", 12, "0.90", "0.5", -6, "só metade da quantidade (pendente)"),
    "c05": ("csv", 4, "0.995", "0.8", -4, "versão revisada do p05 (alerta: valores diferentes)"),
    "c06": ("csv", 5, "0.99", "0.9", -1, "mesma proposta do p06 em CSV, sem cabeçalho (alerta: repetida)"),
    "c07": ("csv", 13, "0.98", "1.2", -2, "filial com o mesmo CNPJ da p02 e valores diferentes (alerta)"),
    "c08": ("csv", 14, "1.03", "1.3", -3, "mesmo nome da c01, CNPJ diferente (não é a mesma empresa)"),
    "c09": ("csv", 15, "1.02", "0.4", -4, "planilha exportada em inglês"),
    "c10": ("csv", 16, "0.965", "0", -2, "frete grátis (planilha separada por tabulação)"),
}

# REQ-304: só divergências entre propostas da mesma empresa
CASOS_304 = {
    "d01": dict(fmt="pdf", emp=0, p="1.00", f="1.0", dp=-4, tema="1ª versão da proposta"),
    "d02": dict(fmt="pdf", emp=0, p="0.96", f="1.0", dp=-4, tema="2ª versão: preço menor (alerta)", revisa="d01"),
    "d03": dict(fmt="csv", emp=0, p="0.96", f="0", dp=-4, tema="3ª versão: agora com frete grátis (alerta)", revisa="d02"),
    "d04": dict(fmt="pdf", emp=1, p="1.03", f="0.85", dp=-2, tema="proposta em PDF"),
    "d05": dict(fmt="csv", emp=1, p="1.03", f="0.85", dp=-6, tema="mesmos preços, prazo diferente (alerta)"),
    "d06": dict(fmt="pdf", emp=2, p="0.99", f="1.1", dp=-3, tema="frete CIF com valor"),
    "d07": dict(fmt="csv", emp=2, p="0.99", f=None, dp=-3, tema="mesma proposta, mas frete FOB (alerta)"),
    "d08": dict(fmt="pdf", emp=3, p="0.98", f="0.9", dp=-5, tema="proposta original"),
    "d09": dict(fmt="pdf", emp=3, p="0.98", f="0.9", dp=-5, tema="reemissão: outro número, mesmos valores (repetida)",
                reemissao=True),
    "d10": dict(fmt="csv", emp=3, p="0.98", f="0.9", dp=-5, tema="a mesma proposta em CSV (repetida)"),
    "d11": dict(fmt="pdf", emp=4, p="1.01", f="1.0", dp=-3, tema="matriz (CNPJ final 0001)"),
    "d12": dict(fmt="csv", emp=4, p="0.985", f="1.0", dp=-3,
                tema="filial (CNPJ final 0002): para o sistema é outro CNPJ", filial=True),
    "d13": dict(fmt="pdf", emp=5, p="0.97", f="1.2", dp=-1, tema="nome abreviado (Ind. e Com.)", abreviado=True),
    "d14": dict(fmt="csv", emp=5, p="0.95", f="1.2", dp=-1,
                tema="nome por extenso e sem CNPJ: o sistema não liga as duas", sem_cnpj=True),
    "d15": dict(fmt="pdf", emp=6, p="0.93", f="0.7", dp=-6, tema="só 500 m em estoque", qtd_fator=0.5),
    "d16": dict(fmt="csv", emp=6, p="1.00", f="0.7", dp=-2, tema="1.000 m, preço e prazo maiores (alerta)"),
    "d17": dict(fmt="pdf", emp=7, p="1.00", f="1.0", dp=-4, tema="preço por rolo de 100 m, não por metro", por_rolo=True),
    "d18": dict(fmt="csv", emp=7, p="0.99", f="1.0", dp=-4, tema="mesma empresa, preço por metro (alerta)"),
    "d19": dict(fmt="pdf", emp=8, p="0.95", f="0.8", dp=-4, tema="proposta completa"),
    "d20": dict(fmt="csv", emp=9, p="0.975", f="0.9", dp=-3, tema="planilha separada por tabulação", tab=True),
}


def casos_da(req: str) -> dict[str, dict]:
    if req == "REQ-304":
        return CASOS_304
    saida = {}
    for c, (fmt, emp, p, f, dp, tema) in CASOS.items():
        saida[c] = dict(fmt=fmt, emp=emp, p=p, f=f, dp=dp, tema=tema, uteis=c == "c03",
                        qtd_fator=0.5 if c == "c04" else 1, injecao=c == "p08", opcional=c == "p10",
                        escaneado=c == "p09", tab=c == "c10", sem_cabecalho=c == "c06",
                        ingles=c == "c09", tabela=c == "c02",
                        revisa="p05" if c == "c05" else None, reenvio_de="p01" if c == "p07" else None)
    return saida
