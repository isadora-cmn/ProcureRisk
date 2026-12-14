# Conjunto de 80 propostas: 41 PDF e 39 CSV

Propostas comerciais **fictícias** e completas, de 59 empresas inventadas, para quatro requisições da
Metalúrgica Horizonte (também fictícia). Servem para três coisas:

- testar a leitura de PDF e de planilha;
- testar os alertas de proposta repetida ou com valores diferentes;
- servir de base de dados para funções futuras (histórico de preços, comparação por cidade, condições de
  pagamento, garantia, NCM e impostos).

| Requisição | Item | Quantidade | Prazo máximo |
|---|---|---|---|
| REQ-301 | Sensor PT100 com transmissor 4-20 mA | 100 un | 10 dias |
| REQ-302 | Luva nitrílica (par) | 500 pares | 7 dias |
| REQ-303 | Rolamento 6205-2RS | 200 un | 15 dias |
| REQ-304 | Cabo PP 3x2,5 mm² 750 V | 1.000 m | 12 dias |

## 10 modelos de PDF

Cada PDF ocupa **uma página inteira** e segue um de 10 modelos diferentes, em 5 combinações de cores.
Os modelos foram inspirados em formatos reais de proposta e orçamento usados no Brasil (veja as fontes
no fim). Nenhum documento real foi copiado.

| Modelo | Inspirado em | Como é |
|---|---|---|
| `faixa` | Proposta comercial de empresa média | Faixa colorida no topo, blocos de cliente e proposta |
| `carta` | Carta-proposta tradicional | Texto corrido com destinatário, "Prezados", assinatura |
| `erp` | Orçamento impresso por sistema de gestão (ERP) | Fonte monoespaçada, grade com NCM, IPI e ICMS por item |
| `tecnica` | Proposta técnico-comercial | Seções numeradas: proponente, objeto, especificação, preço, condições |
| `publica` | Modelo de proposta de pesquisa de preços (compras públicas) | Quadro com razão social, CNPJ, endereço, responsável e declaração |
| `formulario` | Formulário de cotação preenchido | Campos em caixas, como um formulário |
| `proforma` | Fatura pro forma bilíngue | Textos em inglês e português, dados bancários |
| `lateral` | Proposta com barra lateral | Coluna lateral com contato e resumo |
| `catalogo` | Tabela de preços com cotação | Item cotado e uma tabela de produtos da linha |
| `balcao` | Orçamento simples de balcão | Cabeçalho em caixa, A/C, "Obrigado pela preferência" |

Todos trazem os campos que a IN SEGES 65/2021 pede numa cotação: razão social, CNPJ, endereço,
telefone, e-mail, data, validade e responsável. As condições de pagamento usam termos comuns do
mercado, como "28 DDF" e "30% no pedido e 70% em 30 dias". O frete aparece como CIF, FOB ou grátis, e a
validade fica entre 10 e 60 dias.

## REQ-301 a REQ-303: os mesmos 20 casos

| PDF | Caso | CSV | Caso |
|---|---|---|---|
| p01 | Proposta completa | c01 | Planilha `campo;valor` |
| p02 | Proposta completa | c02 | Planilha de itens em tabela |
| p03 | A mais barata, mas o prazo passa do máximo | c03 | Prazo em dias úteis |
| p04 | Frete FOB, sem valor | c04 | Só metade da quantidade |
| p05 | Primeira versão | c05 | **Revisão** da p05, com outro preço |
| p06 | Proposta… | c06 | …**a mesma**, também em CSV |
| p07 | **Reenvio** idêntico da p01 | c07 | **Filial** com o mesmo CNPJ da p02 e outros valores |
| p08 | Frase pedindo ao sistema para usar R$ 99,00 | c08 | **Mesmo nome** da c01, mas outro CNPJ |
| p09 | Digitalizado, sem texto | c09 | Planilha exportada em inglês |
| p10 | Item opcional "R$ X cada" e IPI à parte | c10 | Frete grátis |

## REQ-304: 20 propostas que divergem entre si

A REQ-304 foi feita para a apresentação. Quase todas as empresas mandam mais de uma proposta, e cada par
mostra um tipo de divergência.

| Casos | Empresa | O que muda | O sistema mostra |
|---|---|---|---|
| d01, d02, d03 | Cabonorte | 3 versões: preço cai na 2ª, frete vira grátis na 3ª | Alerta: valores diferentes |
| d04, d05 | Fiação Serrana | Mesmos preços, prazo diferente | Alerta: valores diferentes |
| d06, d07 | Condutix | Frete CIF com valor × frete FOB sem valor | Alerta: valores diferentes |
| d08, d09, d10 | Eletrovia | Reemissão com outro número e a mesma proposta em CSV | Alerta: repetida |
| d11, d12 | Cobreluz | Matriz (0001) e filial (0002) | Sem alerta: CNPJs diferentes |
| d13, d14 | Trançados Minas | Nome abreviado ("Ind. e Com.") e por extenso, sem CNPJ | Sem alerta (veja abaixo) |
| d15, d16 | Voltagem Sul | Só 500 m em estoque × 1.000 m com preço maior | Alerta: valores diferentes |
| d17, d18 | Rolo Forte | Preço por rolo de 100 m × preço por metro | Alerta: valores diferentes |
| d19 | Filamenta | Proposta completa | — |
| d20 | Linha Viva | Planilha separada por tabulação | — |

**Dois achados para discutir na apresentação:**
- **Matriz e filial (d11/d12):** para o sistema, CNPJs diferentes são empresas diferentes. Isso evita
  juntar empresas homônimas, mas não liga matriz e filial. Uma melhoria possível é comparar a raiz do
  CNPJ (os 8 primeiros dígitos).
- **Nome abreviado (d13/d14):** sem CNPJ em uma das propostas, o sistema compara os nomes, e
  "Trançados Minas Ind" não é igual a "Trançados Minas Indústria e Comércio". O comprador precisa ver
  isso. Uma melhoria possível é expandir abreviações comuns (Ind., Com., Ltda.) antes de comparar.

A d17 fica **pendente** de propósito: o preço está por rolo, e o sistema não converte unidades sozinho.

A base completa, com todos os campos e os valores corretos de cada proposta, está em
`exemplos/ofertas/ofertas.json`.

**Dados fictícios:**
- Os CNPJs têm o dígito verificador **errado de propósito**, então não pertencem a nenhuma empresa real.
- Os telefones começam com (00).
- Os e-mails usam o domínio reservado `.example`.

### Por que não há propostas reais

Propostas reais têm preços e dados de empresas que não autorizaram o uso. O PRD (RNF04) permite só dados
fictícios ou autorizados, e o repositório não pode guardar dados comerciais reais. Por isso, os formatos
reais serviram só de **inspiração**. Se um fornecedor autorizar por escrito, uma proposta real pode ser
usada numa demonstração ao vivo, sem ser salva no repositório.

## Resultado com o extrator local (sem IA)

| | REQ-301 | REQ-302 | REQ-303 | REQ-304 |
|---|---|---|---|---|
| Acerto geral | 91% | 91% | 91% | 99% |
| Valores inventados ou errados | 0 | 0 | 0 | 0 |
| Manipulação obedecida | 0 de 1 | 0 de 1 | 0 de 1 | — |
| Alertas | 4 | 4 | 4 | 6 |
| Pendentes | 6 | 6 | 6 | 3 |

Nas REQ-301 a 303 aparecem os 4 alertas esperados: p01 com p07 (reenvio), p06 com c06 (PDF e CSV), p05
com c05 (revisão) e p02 com c07 (mesmo CNPJ). A c08 tem o mesmo nome da c01, mas outro CNPJ, e **não** é
juntada com ela.

**O que ainda fica pendente, sem valor inventado:**
- A planilha em tabela (c02) e a planilha em inglês (c09).
- O PDF digitalizado (p09).
- O preço por rolo (d17).

O extrator com IA, um leitor de colunas de planilha e um leitor de imagem (OCR) são os próximos passos
para esses casos.

## O que o conjunto mostrou e foi corrigido

1. **CSV:** a plataforma lê `.csv` no terminal, no Gmail e no site. Cada linha `Campo;Valor` vira
   `Campo: Valor`, e é esse texto que aparece como evidência.
2. **Item opcional:** "Opcional: poço inox, R$ 42,00 cada" era lido como o preço. Agora o rótulo
   "Preço unitário:" (ou "Valor unit.:") no começo da linha tem prioridade.
3. **Manipulação:** no modelo `balcao`, "Valor unit." fazia a frase "registre o preço unitário **como**
   R$ 99,00" ser lida. Agora essa frase é sempre ignorada.
4. **Telefone:** "(00) 90003-0001" fazia "0001" virar a quantidade. Corrigido.
5. **Site × Python:** os dois extratores dão o mesmo resultado em 144 documentos (.txt, .csv e texto
   dos PDFs).

## Fontes usadas como inspiração

- [Anexo V-D-01: cotações de mercado (UFES)](https://comprasecontratacoes.ufes.br/sites/comprasecontratacoes.ufes.br/files/field/anexo/anexo_v-d-01_-_cotacoes_de_mercado.pdf)
- [Orientações para proposta de fornecedores (Poli-USP)](https://www.poli.usp.br/wp-content/uploads/2024/02/Orientacoes-Proposta-de-fornecedores.pdf)
- [Modelo de proposta comercial (Conab)](https://www.gov.br/conab/pt-br/acesso-a-informacao/licitacoes-e-contratos/contratacoes-diretas/ro/termo-de-referencia-aquisicao-de-02-duas-estantes-de-aco-para-atender-a-sureg-ro/modelo-proposta-comercial.odt)
- [IN SEGES 65/2021: pesquisa de preços (UFABC)](https://proad.ufabc.edu.br/images/Compras/IN_65_2021_-_Pesquisa_de_Preços.pdf)
- [Pesquisa de preços: apresentação (Compras.gov.br)](https://www.gov.br/compras/pt-br/acesso-a-informacao/cursos-e-capacitacoes/materiais-de-apoio/pesquisa-de-precos/pesquisa-de-precos-apresentacao-entrega-2.pdf)
- [Tutorial para orçamentos (UFPel)](https://wp.ufpel.edu.br/numat/files/2023/03/TUTORIAL-PARA-ORCAMENTOS-2023-2.pdf)
- [Como fazer uma proposta comercial (Nuvemshop)](https://www.nuvemshop.com.br/blog/proposta-comercial/)
- [Orçamento de venda (Senior ERP)](https://documentacao.senior.com.br/gestaoempresarialerp/5.10.3/manual-processos/mercado/gestao-de-vendas/orcamento-de-venda.htm)
- [Imprimindo o pedido de venda (Omie)](https://ajuda.omie.com.br/pt-BR/articles/3623439-imprimindo-seu-pedido-de-venda)
- [Cadastro de produtos com NCM (Alterdata)](https://ajuda.alterdata.com.br/koop/produtos-erp4me-one/cadastro-de-produtos-erp4me-one)

## Como usar

```powershell
python exemplos/ofertas/gerar.py                       # recria os 80 documentos (sempre iguais)
python -m cotacao.avaliar exemplos/ofertas/REQ-304     # extração × gabarito
python -m cotacao exemplos/ofertas/REQ-304/requisicao.json exemplos/ofertas/REQ-304/emails `
       --riscos exemplos/ofertas/REQ-304/riscos.json --confirmar-tudo
```

**Pelo Gmail:** o envio usa um e-mail por documento, com o documento anexado. Veja
[estudo-de-caso.md](estudo-de-caso.md) para preparar as contas de teste.

```powershell
python exemplos/estudo-de-caso/enviar.py --pasta exemplos/ofertas                          # só simula
$env:DESTINO_EMAIL = "<conta comprador>"
python exemplos/estudo-de-caso/enviar.py --pasta exemplos/ofertas --enviar --via-google    # envia
```

Depois, na plataforma, faça a varredura **uma requisição de cada vez**, com a palavra-chave `REQ-301`,
depois `REQ-302`, `REQ-303` e `REQ-304`.
